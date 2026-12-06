"""SQLAlchemy declarative base, shared timestamps, and async database URL helper.

Why this stays separate from `database.py`:
`alembic/env.py` and ORM models import `Base`, `TimestampMixin`, and
`normalize_async_database_url` here without instantiating `Settings()`.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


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
    # `hide_password=False` avoids SQLAlchemy masking the password as `***`.
    return parsed.render_as_string(hide_password=False)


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
