"""Async PostgreSQL engine, session factory, and transaction helpers.

What it provides:
1. `engine`: manages PostgreSQL connections using `asyncpg`.
2. `AsyncSessionLocal`: opens fresh async sessions for requests and background tools.
3. `release_transaction()`: ends read transactions before slow Gemini API network calls.
4. `get_db_session()`: FastAPI `Depends` helper supplying one request-scoped session.
"""

from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.base import Base, TimestampMixin, utc_now
from app.core.config import settings

# Recycle idle connections every 4 minutes and ping before checkout on cloud Postgres.
engine_kwargs: dict[str, Any] = {
    "echo": settings.LOG_LEVEL.upper() == "DEBUG",
    "future": True,
    "pool_pre_ping": True,
    "pool_recycle": 240,
}

engine = create_async_engine(settings.DATABASE_URL, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def release_transaction(session: AsyncSession) -> None:
    """Close any open read transaction before waiting on a slow Gemini API call."""
    if session.in_transaction():
        await session.rollback()


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """Yield one async database session per HTTP request and roll back on errors."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


__all__ = ["AsyncSessionLocal", "Base", "TimestampMixin", "engine", "get_db_session", "release_transaction", "utc_now"]
