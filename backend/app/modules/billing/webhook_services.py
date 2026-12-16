"""Idempotent payment completion and webhook verification services (Stripe, SSLCommerz, Demo)."""

from datetime import UTC, datetime, timedelta

from app.core.config import settings
from app.core.exceptions import NotFoundError, ValidationError
from app.core.security import log_security_event
from app.modules.auth.models import User
from app.modules.billing import sslcommerz_gateway, stripe_gateway
from app.modules.billing.repositories import BillingRepository, SubscriptionPatch
from app.modules.billing.schemas import BillingMeResponse
from app.modules.billing.services import BillingService


class BillingWebhookService:
    """Processes Demo completions, Stripe signed webhooks, and SSLCommerz Order Validation."""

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
        tier = plan if plan in ("pro", "institutional") else "pro"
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

    async def handle_stripe_webhook(self, raw_body: bytes, signature: str) -> None:
        """Verify Stripe HMAC signature and apply subscription state once per event ID."""
        event = stripe_gateway.verify_webhook_event(raw_body, signature)
        first_seen = await self.repo.record_webhook_once("stripe", str(event.id), str(event.type))
        if not first_seen:
            await self.repo.session.rollback()
            return
        data_obj = event.data.object
        if event.type == "checkout.session.completed":
            session_id = str(getattr(data_obj, "id", ""))
            customer_id = getattr(data_obj, "customer", None)
            sub_id = getattr(data_obj, "subscription", None)
            if (payment := await self.repo.get_payment_by_ref(session_id)) is not None:
                payment.status = "succeeded"
                await self.repo.session.commit()
                await self._activate_plan(
                    payment.user_id,
                    payment.plan,
                    "stripe",
                    str(customer_id) if customer_id else None,
                    str(sub_id) if sub_id else None,
                )
        elif event.type in ("customer.subscription.deleted", "invoice.payment_failed"):
            cust_id = getattr(data_obj, "customer", None)
            if cust_id and (sub := await self.repo.get_subscription_by_customer(str(cust_id))):
                deleted = event.type == "customer.subscription.deleted"
                patch = SubscriptionPatch(
                    plan="free" if deleted else sub.plan,
                    status="canceled" if deleted else "past_due",
                    provider="stripe",
                    customer_id=str(cust_id),
                )
                await self.repo.upsert_subscription(sub.user_id, patch)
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
