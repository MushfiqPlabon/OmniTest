"""Async database repository for hashed email verification and password reset tokens."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy import update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.repository import BaseRepository
from app.modules.auth.models import AuthToken


class AuthTokenRepository(BaseRepository[AuthToken]):
    """CRUD and single-use invalidation queries for `auth_tokens`."""

    model = AuthToken

    def __init__(self, session: AsyncSession):
        super().__init__(session)

    async def create_token(self, user_id: int, purpose: str, token_hash: str, expires_at: datetime) -> AuthToken:
        """Persist a hashed single-use token."""
        token = AuthToken(user_id=user_id, purpose=purpose, token_hash=token_hash, expires_at=expires_at)
        return await self.save(token)

    async def get_by_hash(self, token_hash: str, purpose: str) -> AuthToken | None:
        """Fetch an unused token row matching `(token_hash, purpose)`."""
        stmt = select(AuthToken).where(
            AuthToken.token_hash == token_hash,
            AuthToken.purpose == purpose,
            AuthToken.used_at.is_(None),
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_latest_created_at(self, user_id: int, purpose: str) -> datetime | None:
        """Return timestamp of the newest token for `(user_id, purpose)` to enforce cooldowns."""
        stmt = (
            select(AuthToken.created_at)
            .where(AuthToken.user_id == user_id, AuthToken.purpose == purpose)
            .order_by(AuthToken.created_at.desc())
            .limit(1)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def invalidate_user_tokens(self, user_id: int, purpose: str, now: datetime) -> None:
        """Mark all previously active tokens for `(user_id, purpose)` as used."""
        stmt = (
            sa_update(AuthToken)
            .where(AuthToken.user_id == user_id, AuthToken.purpose == purpose, AuthToken.used_at.is_(None))
            .values(used_at=now)
        )
        await self.session.execute(stmt)
        await self.session.commit()
