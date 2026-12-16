"""Database queries for subscriptions, payment ledger, webhook deduplication, and 1-RTT quotas."""

from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.repository import BaseRepository
from app.modules.billing.models import Payment, Subscription, WebhookEvent
from app.modules.chat.models import ChatMessage, ChatSession
from app.modules.essays.models import Essay
from app.modules.quizzes.models import Quiz


@dataclass(frozen=True, slots=True)
class SubscriptionPatch:
    """Fields applied when upserting a user's single subscription row."""

    plan: str
    status: str
    provider: str
    customer_id: str | None = None
    subscription_id: str | None = None
    period_end: datetime | None = None
    cancel_at_period_end: bool = False


def _utc_day_start() -> datetime:
    now = datetime.now(UTC)
    return datetime(now.year, now.month, now.day, tzinfo=UTC)


class BillingRepository(BaseRepository[Subscription]):
    """Persistence and 1-RTT quota aggregation queries for billing."""

    model = Subscription

    def __init__(self, session: AsyncSession):
        super().__init__(session)

    async def get_subscription(self, user_id: int) -> Subscription | None:
        """Fetch a user's subscription row if present."""
        return (await self.session.execute(select(Subscription).where(Subscription.user_id == user_id))).scalar_one_or_none()

    async def get_subscription_by_customer(self, customer_id: str) -> Subscription | None:
        """Lookup a subscription by Stripe customer ID."""
        stmt = select(Subscription).where(Subscription.provider_customer_id == customer_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def upsert_subscription(self, user_id: int, patch: SubscriptionPatch) -> Subscription:
        """Atomically create or update a user's single subscription row."""
        values = {
            "user_id": user_id,
            "plan": patch.plan,
            "status": patch.status,
            "provider": patch.provider,
            "provider_customer_id": patch.customer_id,
            "provider_subscription_id": patch.subscription_id,
            "current_period_end": patch.period_end,
            "cancel_at_period_end": patch.cancel_at_period_end,
        }
        stmt = (
            pg_insert(Subscription)
            .values(values)
            .on_conflict_do_update(index_elements=["user_id"], set_={k: v for k, v in values.items() if k != "user_id"})
            .returning(Subscription)
            .execution_options(populate_existing=True)
        )
        sub = (await self.session.execute(stmt)).scalar_one()
        await self.session.commit()
        return sub

    async def save_payment(self, payment: Payment) -> Payment:
        """Insert a payment row and return the refreshed ORM record."""
        self.session.add(payment)
        await self.session.commit()
        await self.session.refresh(payment)
        return payment

    async def get_payment_by_ref(self, provider_ref: str) -> Payment | None:
        """Fetch one payment by gateway transaction reference."""
        return (await self.session.execute(select(Payment).where(Payment.provider_ref == provider_ref))).scalar_one_or_none()

    async def get_payment_by_id(self, payment_id: int, user_id: int) -> Payment | None:
        """Fetch an owned payment row by ID."""
        stmt = select(Payment).where(Payment.id == payment_id, Payment.user_id == user_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_payment_by_id_or_ref(self, user_id: int, provider_ref: str) -> Payment | None:
        """Fetch an owned payment row by gateway transaction/session reference."""
        stmt = select(Payment).where(Payment.user_id == user_id, Payment.provider_ref == provider_ref)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_recent_payments(self, user_id: int, limit: int = 20) -> list[Payment]:
        """List recent transactions newest-first for a user."""
        stmt = select(Payment).where(Payment.user_id == user_id).order_by(Payment.id.desc()).limit(limit)
        return list((await self.session.execute(stmt)).scalars())

    async def record_webhook_once(self, provider: str, event_id: str, event_type: str) -> bool:
        """Atomically record a webhook event; returns `False` if already processed."""
        stmt = (
            pg_insert(WebhookEvent)
            .values(provider=provider, event_id=event_id, event_type=event_type)
            .on_conflict_do_nothing(constraint="uq_webhook_events_provider_event")
            .returning(WebhookEvent.id)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none() is not None

    async def get_plan_and_daily_usage(self, user_id: int) -> tuple[str, int, int, int]:
        """Fetch `(active_plan, chat_today, essays_today, quiz_gen_today)` in 1 SQL round-trip."""
        day_start = _utc_day_start()
        sub_plan = (
            select(Subscription.plan)
            .where(Subscription.user_id == user_id, Subscription.status.in_(("active", "trialing")))
            .limit(1)
            .scalar_subquery()
        )
        chat_cnt = (
            select(func.count(ChatMessage.id))
            .join(ChatSession, ChatSession.id == ChatMessage.session_id)
            .where(ChatSession.user_id == user_id, ChatMessage.role == "user", ChatMessage.created_at >= day_start)
            .scalar_subquery()
        )
        essay_cnt = select(func.count(Essay.id)).where(Essay.user_id == user_id, Essay.created_at >= day_start).scalar_subquery()
        quiz_cnt = select(func.count(Quiz.id)).where(Quiz.created_by == user_id, Quiz.created_at >= day_start).scalar_subquery()
        row = (await self.session.execute(select(sub_plan, chat_cnt, essay_cnt, quiz_cnt))).one()
        return (str(row[0] or "free"), int(row[1] or 0), int(row[2] or 0), int(row[3] or 0))
