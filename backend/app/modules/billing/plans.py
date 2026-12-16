"""Pricing tier catalog and daily usage quota definitions."""

from dataclasses import dataclass
from typing import Literal

PlanTier = Literal["free", "pro", "institutional"]
PaidPlanTier = Literal["pro", "institutional"]
CurrencyCode = Literal["USD", "BDT"]
ProviderName = Literal["stripe", "sslcommerz", "demo"]
QuotaMetric = Literal["chat", "essay", "quiz_gen"]


@dataclass(frozen=True, slots=True)
class PlanSpec:
    """Immutable specification for one subscription tier and its quotas."""

    id: PlanTier
    name: str
    tagline: str
    usd_minor: int
    bdt_minor: int
    daily_chat_limit: int | None
    daily_essay_limit: int | None
    daily_quiz_gen_limit: int | None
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
        tagline="Essential daily GED & SAT practice",
        usd_minor=0,
        bdt_minor=0,
        daily_chat_limit=15,
        daily_essay_limit=5,
        daily_quiz_gen_limit=3,
        features=(
            "15 AI Tutor messages / day",
            "5 AI essay gradings / day",
            "3 AI practice quiz generations / day",
            "Spaced-repetition review & study library",
        ),
    ),
    "pro": PlanSpec(
        id="pro",
        name="Student Pro",
        tagline="Unlimited AI tutoring, grading & adaptive drills",
        usd_minor=900,
        bdt_minor=99000,
        daily_chat_limit=None,
        daily_essay_limit=None,
        daily_quiz_gen_limit=None,
        features=(
            "Unlimited AI Tutor & Hybrid RAG citations",
            "Unlimited rubric-calibrated essay evaluations",
            "Unlimited AI practice quiz generation",
            "Full readiness analytics & what-if simulator",
        ),
    ),
    "institutional": PlanSpec(
        id="institutional",
        name="Institutional",
        tagline="Full cohort oversight & unlimited seat prep",
        usd_minor=2900,
        bdt_minor=299000,
        daily_chat_limit=None,
        daily_essay_limit=None,
        daily_quiz_gen_limit=None,
        features=(
            "Everything in Student Pro",
            "Admin cohort calibration & roster controls",
            "Curriculum authoring & live RAG indexing",
            "Priority support & audit exports",
        ),
    ),
}
