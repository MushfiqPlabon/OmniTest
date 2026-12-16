"""Pricing tier catalog, daily AI quotas, and feature entitlements."""

from dataclasses import dataclass
from typing import Literal

PlanTier = Literal["free", "pro", "unlimited"]
PaidPlanTier = Literal["pro", "unlimited"]
CurrencyCode = Literal["USD", "BDT"]
ProviderName = Literal["stripe", "sslcommerz", "demo"]
QuotaMetric = Literal["chat", "essay", "quiz_gen"]


@dataclass(frozen=True, slots=True)
class PlanSpec:
    """Immutable specification for one subscription tier, quotas, and entitlements."""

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
    features: tuple[str, ...]

    def limit_for(self, metric: QuotaMetric) -> int | None:
        """Return the daily limit for `metric`, or `None` when unlimited."""
        if metric == "chat":
            return self.daily_chat_limit
        if metric == "essay":
            return self.daily_essay_limit
        return self.daily_quiz_gen_limit


PLAN_CATALOG: dict[PlanTier, PlanSpec] = {
    "free": PlanSpec(
        id="free",
        name="Starter Free",
        tagline="Essential daily GED & Digital SAT practice",
        usd_minor=0,
        bdt_minor=0,
        daily_chat_limit=15,
        daily_essay_limit=5,
        daily_quiz_gen_limit=3,
        advanced_analytics=False,
        csv_export=False,
        mcp_access=False,
        features=(
            "15 AI Tutor messages / day",
            "5 AI essay evaluations / day",
            "3 AI practice quiz generations / day",
            "Spaced-repetition review & study library",
        ),
    ),
    "pro": PlanSpec(
        id="pro",
        name="Student Pro",
        tagline="Higher daily AI capacity + Readiness Simulator",
        usd_minor=900,
        bdt_minor=99000,
        daily_chat_limit=100,
        daily_essay_limit=25,
        daily_quiz_gen_limit=15,
        advanced_analytics=True,
        csv_export=False,
        mcp_access=False,
        features=(
            "100 AI Tutor messages / day",
            "25 AI essay evaluations / day",
            "15 AI practice quiz generations / day",
            "Linear regression Forecast & What-If Simulator",
        ),
    ),
    "unlimited": PlanSpec(
        id="unlimited",
        name="Unlimited Mastery",
        tagline="Zero daily caps, CSV exports & external MCP API",
        usd_minor=1900,
        bdt_minor=199000,
        daily_chat_limit=None,
        daily_essay_limit=None,
        daily_quiz_gen_limit=None,
        advanced_analytics=True,
        csv_export=True,
        mcp_access=True,
        features=(
            "Unlimited AI Tutor, essay grading & quiz generation",
            "Readiness Forecast & What-If Simulator",
            "One-click CSV progress report exports",
            "Bearer-authenticated /mcp API client access",
        ),
    ),
}


def resolve_plan_tier(name: str | None, is_admin: bool = False) -> PlanTier:
    """Resolve an arbitrary tier string into a canonical `PlanTier`."""
    if is_admin or name == "unlimited":
        return "unlimited"
    if name == "pro":
        return "pro"
    return "free"
