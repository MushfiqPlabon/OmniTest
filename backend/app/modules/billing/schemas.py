"""Pydantic schemas for pricing tiers, quotas, subscriptions, payments, and checkouts."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.modules.billing.plans import CurrencyCode, PaidPlanTier, PlanTier, ProviderName


class PlanInfoResponse(BaseModel):
    """Public pricing tier metadata with minor currency prices (`cents` / `paisa`)."""

    id: PlanTier
    name: str
    tagline: str
    usd_minor: int
    bdt_minor: int
    daily_chat_limit: int | None
    daily_essay_limit: int | None
    daily_quiz_gen_limit: int | None
    advanced_analytics: bool
    csv_export: bool
    mcp_access: bool
    features: list[str]


class PlansCatalogResponse(BaseModel):
    """Catalog of plans plus which payment gateways are currently configured."""

    plans: list[PlanInfoResponse]
    stripe_enabled: bool
    sslcommerz_enabled: bool
    demo_enabled: bool


class QuotaBucket(BaseModel):
    """Daily consumption counter against optional plan limit (`None` = unlimited)."""

    used: int
    limit: int | None


class UsageSummary(BaseModel):
    """Today's UTC usage across the three metered AI workflows."""

    chat: QuotaBucket
    essay: QuotaBucket
    quiz_gen: QuotaBucket


class SubscriptionResponse(BaseModel):
    """Current subscription status for the signed-in user."""

    plan: PlanTier
    status: str
    provider: str
    current_period_end: datetime | None
    cancel_at_period_end: bool

    model_config = ConfigDict(from_attributes=True)


class PaymentResponse(BaseModel):
    """One recorded transaction in minor currency units."""

    id: int
    provider: str
    plan: str
    provider_ref: str
    amount_minor: int
    currency: str
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BillingMeResponse(BaseModel):
    """Combined subscription, today's usage quotas, and recent payments."""

    subscription: SubscriptionResponse
    usage: UsageSummary
    recent_payments: list[PaymentResponse]


class CheckoutRequest(BaseModel):
    """Request to start a checkout session on Stripe, SSLCommerz, or Instant Demo."""

    plan: PaidPlanTier
    provider: ProviderName
    currency: CurrencyCode = "USD"


class CheckoutResponse(BaseModel):
    """Redirect URL or demo payment reference returned after initiating checkout."""

    checkout_url: str
    provider: ProviderName
    payment_id: int
    provider_ref: str


class PortalResponse(BaseModel):
    """Customer portal URL for self-serve Stripe billing management."""

    portal_url: str
