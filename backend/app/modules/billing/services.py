"""Subscription, quota enforcement, checkout initiation, and portal services."""

import secrets

from app.core.config import settings
from app.core.exceptions import NotFoundError, PaymentRequiredError, ValidationError
from app.modules.auth.models import User
from app.modules.billing import sslcommerz_gateway, stripe_gateway
from app.modules.billing.models import Payment
from app.modules.billing.plans import PLAN_CATALOG, PlanSpec, QuotaMetric, resolve_plan_tier
from app.modules.billing.repositories import BillingRepository, SubscriptionPatch
from app.modules.billing.schemas import (
    BillingMeResponse,
    CheckoutRequest,
    CheckoutResponse,
    PaymentResponse,
    PlanInfoResponse,
    PlansCatalogResponse,
    QuotaBucket,
    SubscriptionResponse,
    UsageSummary,
)


def _spec_to_schema(spec: PlanSpec) -> PlanInfoResponse:
    return PlanInfoResponse(
        id=spec.id,
        name=spec.name,
        tagline=spec.tagline,
        usd_minor=spec.usd_minor,
        bdt_minor=spec.bdt_minor,
        daily_chat_limit=spec.daily_chat_limit,
        daily_essay_limit=spec.daily_essay_limit,
        daily_quiz_gen_limit=spec.daily_quiz_gen_limit,
        advanced_analytics=spec.advanced_analytics,
        csv_export=spec.csv_export,
        mcp_access=spec.mcp_access,
        features=list(spec.features),
    )


class BillingService:
    """Coordinates plan catalog, daily quota checks, checkouts, and cancellation."""

    def __init__(self, repo: BillingRepository):
        self.repo = repo

    def get_catalog(self) -> PlansCatalogResponse:
        """Return all pricing tiers and active payment gateway availability."""
        return PlansCatalogResponse(
            plans=[_spec_to_schema(PLAN_CATALOG[k]) for k in ("free", "pro", "unlimited")],
            stripe_enabled=bool(settings.STRIPE_SECRET_KEY),
            sslcommerz_enabled=bool(settings.SSLCOMMERZ_STORE_ID and settings.SSLCOMMERZ_STORE_PASS),
            demo_enabled=settings.ENABLE_DEMO_BILLING,
        )

    async def get_billing_summary(self, user: User) -> BillingMeResponse:
        """Return subscription state, today's UTC usage meters, and recent payments."""
        plan_name, chat_used, essay_used, quiz_used = await self.repo.get_plan_and_daily_usage(user.id)
        sub = await self.repo.get_subscription(user.id)
        payments = await self.repo.list_recent_payments(user.id)
        spec = PLAN_CATALOG[resolve_plan_tier(plan_name, user.is_admin)]
        sub_out = (
            SubscriptionResponse(
                plan=spec.id,
                status=sub.status if sub else "active",
                provider=sub.provider if sub else "free",
                current_period_end=sub.current_period_end if sub else None,
                cancel_at_period_end=sub.cancel_at_period_end if sub else False,
            )
            if sub or user.is_admin
            else SubscriptionResponse(
                plan="free", status="active", provider="free", current_period_end=None, cancel_at_period_end=False
            )
        )
        usage = UsageSummary(
            chat=QuotaBucket(used=chat_used, limit=spec.daily_chat_limit),
            essay=QuotaBucket(used=essay_used, limit=spec.daily_essay_limit),
            quiz_gen=QuotaBucket(used=quiz_used, limit=spec.daily_quiz_gen_limit),
        )
        return BillingMeResponse(
            subscription=sub_out,
            usage=usage,
            recent_payments=[PaymentResponse.model_validate(p) for p in payments],
        )

    async def enforce_quota(self, user: User, metric: QuotaMetric) -> None:
        """Reject requests with HTTP 402 when a user exceeds their plan's daily quota."""
        if user.is_admin:
            return
        plan_name, chat_used, essay_used, quiz_used = await self.repo.get_plan_and_daily_usage(user.id)
        spec = PLAN_CATALOG[resolve_plan_tier(plan_name, is_admin=False)]
        limit = spec.limit_for(metric)
        used = {"chat": chat_used, "essay": essay_used, "quiz_gen": quiz_used}[metric]
        if limit is not None and used >= limit:
            next_tier = "Student Pro" if spec.id == "free" else "Unlimited Mastery"
            raise PaymentRequiredError(
                f"Daily {spec.name} limit reached ({used}/{limit} {metric.replace('_', ' ')}). Upgrade to {next_tier} in Billing."
            )

    async def create_checkout(self, user: User, req: CheckoutRequest) -> CheckoutResponse:
        """Create a pending transaction and launch Stripe, SSLCommerz, or Demo checkout."""
        plan = PLAN_CATALOG[req.plan]
        if req.provider == "stripe" and req.currency != "USD":
            raise ValidationError("Stripe checkout supports USD in this workspace")
        if req.provider == "sslcommerz" and req.currency != "BDT":
            raise ValidationError("SSLCommerz checkout supports BDT in this workspace")
        if req.provider == "demo" and not settings.ENABLE_DEMO_BILLING:
            raise ValidationError("Demo billing mode is disabled")

        tran_ref = f"omni_{req.provider}_{user.id}_{secrets.token_hex(8)}"
        amount_minor = plan.bdt_minor if req.currency == "BDT" else plan.usd_minor
        ref = tran_ref
        if req.provider == "stripe":
            url, ref = await stripe_gateway.create_checkout_session(user, plan, tran_ref)
        elif req.provider == "sslcommerz":
            url = await sslcommerz_gateway.initiate_session(user, plan, tran_ref)
        else:
            url = f"{settings.APP_BASE_URL.rstrip('/')}/billing"

        payment = await self.repo.save_payment(
            Payment(user_id=user.id, provider=req.provider, plan=plan.id, provider_ref=ref, amount_minor=amount_minor, currency=req.currency)
        )
        return CheckoutResponse(checkout_url=url, provider=req.provider, payment_id=payment.id, provider_ref=ref)

    async def create_portal(self, user: User) -> str:
        """Open Stripe Customer Portal for an active Stripe subscriber."""
        sub = await self.repo.get_subscription(user.id)
        if not sub or sub.provider != "stripe" or not sub.provider_customer_id:
            raise ValidationError("No active Stripe customer found for this account")
        return await stripe_gateway.create_portal_session(sub.provider_customer_id)

    async def cancel_subscription(self, user: User) -> SubscriptionResponse:
        """Cancel active paid subscription (remotely on Stripe if applicable) back to Starter Free."""
        sub = await self.repo.get_subscription(user.id)
        if not sub or sub.plan == "free":
            raise NotFoundError("No active paid subscription to cancel")
        if sub.provider == "stripe" and sub.provider_subscription_id:
            await stripe_gateway.cancel_subscription(sub.provider_subscription_id)
        patch = SubscriptionPatch(plan="free", status="canceled", provider=sub.provider, cancel_at_period_end=False)
        return SubscriptionResponse.model_validate(await self.repo.upsert_subscription(user.id, patch))
