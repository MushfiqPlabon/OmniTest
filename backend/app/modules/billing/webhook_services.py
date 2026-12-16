"""Idempotent payment completion and webhook verification services (Stripe, SSLCommerz, Demo)."""

from datetime import UTC, datetime, timedelta

from app.core.config import settings
from app.core.exceptions import NotFoundError, ValidationError
from app.core.security import log_security_event
from app.modules.auth.models import User
from app.modules.billing import sslcommerz_gateway, stripe_gateway
from app.modules.billing.plans import resolve_plan_tier
from app.modules.billing.repositories import BillingRepository, SubscriptionPatch
from app.modules.billing.schemas import BillingMeResponse
from app.modules.billing.services import BillingService


class BillingWebhookService:
    """Processes Demo completions, Stripe webhooks/sessions, and SSLCommerz Order Validation."""

    def __init__(self, repo: BillingRepository):
        self.repo = repo

    async def _activate_plan(
        self,
        user_id: int,
        plan: str,
        provider: str,
        customer_id: str | None = None,
        subscription_id: str | None = None,
    ) -> None:
        tier = resolve_plan_tier(plan)
        if tier == "free":
            tier = "pro"
        patch = SubscriptionPatch(
            plan=tier,
            status="active",
            provider=provider,
            customer_id=customer_id,
            subscription_id=subscription_id,
            period_end=datetime.now(UTC) + timedelta(days=30),
            cancel_at_period_end=False,
        )
        await self.repo.upsert_subscription(user_id, patch)
        log_security_event("subscription_activated", user_id=user_id, plan=tier, provider=provider)

    async def complete_demo_payment(self, user: User, payment_id: int) -> BillingMeResponse:
        """Complete a simulated payment through the exact idempotency + subscription pipeline."""
        if not settings.ENABLE_DEMO_BILLING:
            raise ValidationError("Demo billing mode is disabled")
        payment = await self.repo.get_payment_by_id(payment_id, user.id)
        if payment is None or payment.provider != "demo":
            raise NotFoundError("Demo payment session not found")
        if payment.status != "succeeded":
            if await self.repo.record_webhook_once("demo", f"demo_complete:{payment.provider_ref}", "demo.succeeded"):
                payment.status = "succeeded"
                await self.repo.session.commit()
                await self._activate_plan(user.id, payment.plan, "demo")
            else:
                await self.repo.session.rollback()
        return await BillingService(self.repo).get_billing_summary(user)

    async def verify_stripe_session(self, user: User, session_id: str) -> BillingMeResponse:
        """Verify a returning Stripe Checkout redirect server-side before updating local UI state."""
        session_obj = await stripe_gateway.retrieve_checkout_session(session_id)
        if str(getattr(session_obj, "client_reference_id", "") or "") != str(user.id):
            raise ValidationError("Checkout session does not belong to this account")
        if getattr(session_obj, "payment_status", None) != "paid":
            raise ValidationError("Payment has not completed yet")
        payment = await self.repo.get_payment_by_id_or_ref(user.id, session_id)
        if payment and await self.repo.record_webhook_once("stripe", f"session:{session_id}", "checkout.session.verified"):
            payment.status = "succeeded"
            await self.repo.session.commit()
            cust = getattr(session_obj, "customer", None)
            sub = getattr(session_obj, "subscription", None)
            await self._activate_plan(
                user.id, payment.plan, "stripe", str(cust) if cust else None, str(sub) if sub else None
            )
        return await BillingService(self.repo).get_billing_summary(user)

    async def _sync_stripe_subscription_event(self, event_type: str, data_obj: object) -> None:
        cust_id = getattr(data_obj, "customer", None)
        if not cust_id or (sub := await self.repo.get_subscription_by_customer(str(cust_id))) is None:
            return
        if event_type == "invoice.paid":
            patch = SubscriptionPatch(
                plan=sub.plan, status="active", provider="stripe", customer_id=str(cust_id),
                subscription_id=sub.provider_subscription_id, period_end=datetime.now(UTC) + timedelta(days=30),
            )
            await self.repo.upsert_subscription(sub.user_id, patch)
            return
        if event_type == "customer.subscription.updated":
            period_ts = getattr(data_obj, "current_period_end", None)
            period_end = datetime.fromtimestamp(int(period_ts), tz=UTC) if period_ts else sub.current_period_end
            patch = SubscriptionPatch(
                plan=sub.plan, status=str(getattr(data_obj, "status", sub.status)), provider="stripe",
                customer_id=str(cust_id), subscription_id=sub.provider_subscription_id,
                period_end=period_end, cancel_at_period_end=bool(getattr(data_obj, "cancel_at_period_end", False)),
            )
            await self.repo.upsert_subscription(sub.user_id, patch)
            return
        deleted = event_type == "customer.subscription.deleted"
        patch = SubscriptionPatch(
            plan="free" if deleted else sub.plan, status="canceled" if deleted else "past_due",
            provider="stripe", customer_id=str(cust_id),
        )
        await self.repo.upsert_subscription(sub.user_id, patch)

    async def handle_stripe_webhook(self, raw_body: bytes, signature: str) -> None:
        """Verify Stripe HMAC signature and apply subscription state once per event ID."""
        event = stripe_gateway.verify_webhook_event(raw_body, signature)
        if not await self.repo.record_webhook_once("stripe", str(event.id), str(event.type)):
            await self.repo.session.rollback()
            return
        data_obj = event.data.object
        if event.type == "checkout.session.completed":
            session_id = str(getattr(data_obj, "id", ""))
            if (payment := await self.repo.get_payment_by_ref(session_id)) is not None:
                payment.status = "succeeded"
                await self.repo.session.commit()
                cust, sub = getattr(data_obj, "customer", None), getattr(data_obj, "subscription", None)
                await self._activate_plan(
                    payment.user_id, payment.plan, "stripe", str(cust) if cust else None, str(sub) if sub else None
                )
        elif event.type in ("customer.subscription.updated", "customer.subscription.deleted", "invoice.payment_failed", "invoice.paid"):
            await self._sync_stripe_subscription_event(str(event.type), data_obj)
        await self.repo.session.commit()

    async def handle_sslcommerz_validation(self, tran_id: str, val_id: str, outcome: str) -> bool:
        """Validate SSLCommerz callback/IPN server-to-server before unlocking subscription."""
        payment = await self.repo.get_payment_by_ref(tran_id)
        if payment is None:
            return False
        if outcome != "success":
            if payment.status == "pending":
                payment.status = "failed"
                await self.repo.session.commit()
            return False
        if not await sslcommerz_gateway.validate_order(val_id, tran_id, payment.amount_minor, payment.currency):
            return False
        if await self.repo.record_webhook_once("sslcommerz", val_id or tran_id, "sslcommerz.valid"):
            payment.status = "succeeded"
            await self.repo.session.commit()
            await self._activate_plan(payment.user_id, payment.plan, "sslcommerz")
        return True
