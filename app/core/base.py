"""SQLAlchemy declarative base and shared timestamp columns.

Why this is separate from `database.py`:
`alembic/env.py` and ORM models import `Base` and `TimestampMixin` here without
triggering `Settings()` at import time, so schema migrations only need `DATABASE_URL`.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utc_now() -> datetime:
    """Return the current UTC timestamp for SQLAlchemy column defaults."""
    return datetime.now(UTC)


class Base(DeclarativeBase):
    """Typed SQLAlchemy 2.0 declarative base inherited by all ORM tables."""


class TimestampMixin:
    """Shared `created_at` and `updated_at` UTC columns for domain tables."""

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )
