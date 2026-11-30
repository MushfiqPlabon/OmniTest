"""Async database queries for users and roles (`AuthRepository`).

Why SQL lives here instead of `services.py`:
Keeping SQLAlchemy `select()` statements isolated in repositories makes business
logic easier to read and keeps DB access consistent across all modules.
"""

from sqlalchemy import select

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.modules.auth.models import Role, User


class AuthRepository(BaseRepository[User]):
    """Inherits `get_by_id` and `save` from `BaseRepository` and adds email/role lookups."""

    model = User

    async def get_user_by_email(self, email: str) -> User | None:
        """Look up a user case-insensitively by email, returning `None` if absent."""
        # Normalize email at query time so `"User@Test.com"` matches `"user@test.com"`.
        stmt = select(User).where(User.email == email.strip().lower())
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_user_by_id(self, user_id: int) -> User | None:
        """Fetch a user by numeric primary key (`sub` claim in JWT tokens)."""
        return await self.get_by_id(user_id)

    async def get_role_by_name(self, name: str) -> Role | None:
        """Fetch a `Role` record by name (for example `"student"` or `"admin"`)."""
        stmt = select(Role).where(Role.name == name)
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def create_user(self, email: str, password_hash: str, full_name: str, role_id: int) -> User:
        """Insert a new user row, commit immediately, and refresh DB-generated fields (`id`, timestamps)."""
        user = User(
            email=email,
            password_hash=password_hash,
            full_name=full_name,
            role_id=role_id,
        )
        return await self.create(user)

    async def list_users(
        self,
        role: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[User]:
        """List registered accounts (optionally filtered by role name), newest first."""
        stmt = select(User)
        if role is not None:
            stmt = stmt.join(User.role).where(Role.name == role.strip().lower())
        stmt = stmt.order_by(User.created_at.desc()).limit(limit).offset(offset)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())
