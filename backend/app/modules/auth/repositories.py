"""Async database queries for users and roles (`AuthRepository`).

Why SQL lives here instead of `services.py`:
Keeping SQLAlchemy `select()` statements isolated in repositories makes business
logic easier to read and keeps DB access consistent across all modules.
"""

from sqlalchemy import select

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.core.schemas import normalize_optional_slug
from app.modules.auth.models import Role, User


class AuthRepository(BaseRepository[User]):
    """Inherits `get_by_id` and `save` from `BaseRepository` and adds email/role lookups."""

    model = User

    async def email_exists(self, email: str) -> bool:
        """Return `True` if any account already uses `email` (case-insensitive)."""
        stmt = select(User.id).where(User.email == email.strip().lower())
        return (await self.session.execute(stmt)).scalar_one_or_none() is not None

    async def get_user_by_email(self, email: str) -> User | None:
        """Look up a user case-insensitively by email, returning `None` if absent."""
        # Normalize email at query time so `"User@Test.com"` matches `"user@test.com"`.
        stmt = select(User).where(User.email == email.strip().lower())
        result = await self.session.execute(stmt)
        return result.scalars().first()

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
        return await self.save(user)

    async def list_users(
        self,
        role: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[User]:
        """List registered accounts (optionally filtered by role name), newest first."""
        stmt = select(User)
        clean_role = normalize_optional_slug(role)
        if clean_role is not None:
            stmt = stmt.join(User.role).where(Role.name == clean_role)
        stmt = stmt.order_by(User.created_at.desc()).limit(limit).offset(offset)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())
