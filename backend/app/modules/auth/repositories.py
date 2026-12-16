"""Async database queries for users and roles (`AuthRepository`)."""

from sqlalchemy import exists, select
from sqlalchemy import update as sa_update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import defer

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.exceptions import ConflictError
from app.core.repository import BaseRepository
from app.core.schemas import normalize_optional_slug
from app.modules.auth.models import Role, User
from app.modules.auth.schemas import UserResponse


class AuthRepository(BaseRepository[User]):
    """Inherits `get_by_id` and `save` from `BaseRepository` and adds auth queries."""

    model = User

    async def is_active_user(self, user_id: int) -> bool:
        """Return whether a user row exists and is active without loading columns or role."""
        stmt = select(User.is_active).where(User.id == user_id)
        return bool((await self.session.execute(stmt)).scalar_one_or_none())

    async def get_active_auth_user(self, user_id: int) -> User | None:
        """Load one user + role for bearer verification without transferring `password_hash`."""
        return await self.get_by_id(user_id, options=(defer(User.password_hash),))

    async def get_login_credentials(self, email: str) -> tuple[int, str, str, bool, str] | None:
        """Fetch only the 5 columns needed for login without hydrating full ORM entities."""
        stmt = (
            select(User.id, User.email, Role.name, User.is_active, User.password_hash)
            .join(User.role)
            .where(User.email == email)
        )
        row = (await self.session.execute(stmt)).first()
        return (int(row[0]), str(row[1]), str(row[2]), bool(row[3]), str(row[4])) if row else None

    async def get_signup_prereqs(self, email: str) -> tuple[int | None, bool]:
        """Return `(student_role_id, email_already_exists)` in one SQL round-trip."""
        stmt = select(Role.id, exists(select(1).where(User.email == email))).where(Role.name == "student")
        row = (await self.session.execute(stmt)).first()
        if row is None:
            return None, False
        return int(row[0]), bool(row[1])

    async def create_user(self, email: str, password_hash: str, full_name: str, role_id: int) -> User:
        """Insert a new user row and commit, translating unique email violations to 409 Conflict."""
        user = User(email=email, password_hash=password_hash, full_name=full_name, role_id=role_id)
        try:
            return await self.save(user)
        except IntegrityError:
            await self.session.rollback()
            raise ConflictError("User with this email already exists") from None

    async def list_users(
        self,
        role: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[UserResponse]:
        """List registered accounts via single `JOIN roles` projection (no `password_hash`)."""
        stmt = select(
            User.id, User.email, User.full_name, Role.name.label("role"), User.is_active, User.created_at
        ).join(User.role)
        clean_role = normalize_optional_slug(role)
        if clean_role is not None:
            stmt = stmt.where(Role.name == clean_role)
        stmt = stmt.order_by(User.id.desc()).limit(limit).offset(offset)
        rows = (await self.session.execute(stmt)).all()
        return [
            UserResponse(id=uid, email=em, full_name=fn, role=rn, is_active=act, created_at=ts)
            for uid, em, fn, rn, act, ts in rows
        ]

    async def set_active_by_id(self, user_id: int, is_active: bool) -> UserResponse | None:
        """Toggle `is_active` and return public user fields in one `UPDATE ... FROM roles ... RETURNING` query."""
        stmt = (
            sa_update(User)
            .where(User.id == user_id, User.role_id == Role.id)
            .values(is_active=is_active)
            .returning(User.id, User.email, User.full_name, Role.name, User.is_active, User.created_at)
        )
        row = (await self.session.execute(stmt)).first()
        await self.session.commit()
        if row is None:
            return None
        uid, em, fn, rn, act, ts = row
        return UserResponse(id=uid, email=em, full_name=fn, role=rn, is_active=act, created_at=ts)
