"""Async PostgreSQL engine, session factory, and transaction helpers.

Switches automatically to `NullPool` when `DB_USE_NULL_POOL=true` or running on Vercel
Serverless so ephemeral functions never exhaust Neon/cloud connection limits.
"""

import os
from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings


def _build_engine() -> AsyncEngine:
    echo = settings.LOG_LEVEL.upper() == "DEBUG"
    if settings.DB_USE_NULL_POOL or os.getenv("VERCEL"):
        return create_async_engine(settings.DATABASE_URL, echo=echo, poolclass=NullPool)
    return create_async_engine(settings.DATABASE_URL, echo=echo, pool_pre_ping=True, pool_recycle=240)


engine = _build_engine()
AsyncSessionLocal = async_sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


async def release_transaction(session: AsyncSession) -> None:
    """Close any open read transaction before waiting on a slow AI API call."""
    if session.in_transaction():
        await session.rollback()


async def get_db_session() -> AsyncGenerator[AsyncSession]:
    """Yield one async database session per HTTP request and roll back on errors."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
