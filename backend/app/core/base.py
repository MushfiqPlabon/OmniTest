"""SQLAlchemy declarative base, shared mixins, and async database URL helper.

Why this stays separate from `database.py`:
`alembic/env.py` and ORM models import `Base`, `TimestampMixin`, `CurriculumMixin`,
and `normalize_async_database_url` here without instantiating `Settings()`.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

DEFAULT_DATABASE_URL = "postgresql+asyncpg://omnitest:devpassword@localhost:5432/omnitest"


def utc_now() -> datetime:
    """Return the current UTC timestamp for SQLAlchemy column defaults."""
    return datetime.now(UTC)


def normalize_async_database_url(url: str) -> str:
    """Rewrite cloud `postgres://` URLs and libpq-only query params for asyncpg."""
    parsed = make_url(url.strip())
    if parsed.drivername in ("postgres", "postgresql"):
        parsed = parsed.set(drivername="postgresql+asyncpg")
    if parsed.query:
        clean_query = {
            ("ssl" if k == "sslmode" else k): v
            for k, v in parsed.query.items()
            if k != "channel_binding"
        }
        parsed = parsed.set(query=clean_query)
    return parsed.render_as_string(hide_password=False)


class Base(DeclarativeBase):
    """Typed SQLAlchemy 2.0 declarative base inherited by all ORM tables."""


class IdBase(Base):
    """Abstract declarative base providing a typed integer primary key `id`."""

    __abstract__ = True
    id: Mapped[int] = mapped_column(Integer, primary_key=True)


class ScoredModel(IdBase):
    """Abstract base for scored student submissions (`QuizAttempt`, `Essay`)."""

    __abstract__ = True
    user_id: Mapped[int]
    score: Mapped[int]
    max_score: Mapped[int]


class TimestampMixin:
    """Shared `created_at` and `updated_at` UTC columns for domain tables."""

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )


class CurriculumMixin:
    """Shared `subject`, `topic`, `difficulty`, and author FK columns."""

    subject: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    topic: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    difficulty: Mapped[str] = mapped_column(String(50), nullable=False, default="medium")
    created_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
