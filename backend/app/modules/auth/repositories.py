"""Async database queries for users and roles (`AuthRepository`)."""

from sqlalchemy import case, exists, func, select
from sqlalchemy import update as sa_update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import defer

from app.core.exceptions import ConflictError
from app.core.repository import BaseRepository
from app.modules.auth.models import Role, User
from app.modules.auth.schemas import UserResponse
from app.modules.billing.models import Subscription


def _plan_expr():
    return case(
        (Role.name == "admin", "unlimited"),
        (Subscription.status.in_(("active", "trialing")), Subscription.plan),
        else_="free",
    ).label("plan")


def _backup_cnt_expr():
    return func.coalesce(func.jsonb_array_length(User.backup_code_hashes), 0).label("backup_codes_remaining")


class AuthRepository(BaseRepository[User]):
    """Inherits `get_by_id` and `save` from `BaseRepository` and adds auth queries."""

    model = User

    async def is_active_user(self, user_id: int) -> bool:
        """Return whether a user row exists and is active without loading columns or role."""
        stmt = select(User.is_active).where(User.id == user_id)
        return bool((await self.session.execute(stmt)).scalar_one_or_none())

    async def get_active_auth_user(self, user_id: int) -> User | None:
        """Load one user + role + subscription for bearer verification without `password_hash`."""
        return await self.get_by_id(user_id, options=(defer(User.password_hash),))

    async def get_password_hash(self, user_id: int) -> str | None:
        """Fetch only the Argon2id `password_hash` column for explicit re-authentication."""
        stmt = select(User.password_hash).where(User.id == user_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def update_password_hash(self, user_id: int, password_hash: str) -> None:
        """Persist a new Argon2id `password_hash` directly and commit."""
        await self.session.execute(sa_update(User).where(User.id == user_id).values(password_hash=password_hash))
        await self.session.commit()

    async def get_by_email(self, email: str) -> User | None:
        """Load a user account by normalized email address."""
        return (await self.session.execute(select(User).where(User.email == email))).scalar_one_or_none()

    async def get_login_credentials(self, email: str) -> tuple[int, str, str, bool, bool, str] | None:
        """Fetch only the 6 columns needed for login without hydrating full ORM entities."""
        stmt = (
            select(User.id, User.email, Role.name, User.is_active, User.totp_enabled, User.password_hash)
            .join(User.role)
            .where(User.email == email)
        )
        row = (await self.session.execute(stmt)).first()
        return (int(row[0]), str(row[1]), str(row[2]), bool(row[3]), bool(row[4]), str(row[5])) if row else None

    async def get_signup_prereqs(self, email: str) -> tuple[int | None, bool]:
        """Return `(student_role_id, email_already_exists)` in one SQL round-trip."""
        stmt = select(Role.id, exists(select(1).where(User.email == email))).where(Role.name == "student")
        row = (await self.session.execute(stmt)).first()
        return (None, False) if row is None else (int(row[0]), bool(row[1]))

    async def create_user(self, email: str, password_hash: str, full_name: str, role_id: int) -> User:
        """Insert a new user row and commit, translating unique email violations to 409 Conflict."""
        user = User(email=email, password_hash=password_hash, full_name=full_name, role_id=role_id)
        try:
            return await self.save(user)
        except IntegrityError:
            await self.session.rollback()
            raise ConflictError("User with this email already exists") from None

    async def get_public_user(self, user_id: int) -> UserResponse | None:
        """Fetch one public user projection by primary key in O(1)."""
        stmt = (
            select(
                User.id, User.email, User.full_name, Role.name.label("role"), User.is_active,
                User.email_verified_at.is_not(None).label("email_verified"), User.totp_enabled,
                _plan_expr(), _backup_cnt_expr(), User.created_at,
            )
            .join(User.role)
            .outerjoin(Subscription, Subscription.user_id == User.id)
            .where(User.id == user_id)
        )
        row = (await self.session.execute(stmt)).mappings().first()
        return UserResponse.model_validate(row) if row else None

    async def set_active_by_id(self, user_id: int, is_active: bool) -> UserResponse | None:
        """Toggle `is_active` and return public user fields in one `UPDATE ... RETURNING` query."""
        stmt = (
            sa_update(User)
            .where(User.id == user_id, User.role_id == Role.id)
            .values(is_active=is_active)
            .returning(
                User.id, User.email, User.full_name, Role.name.label("role"), User.is_active,
                User.email_verified_at.is_not(None).label("email_verified"), User.totp_enabled, User.created_at,
            )
        )
        row = (await self.session.execute(stmt)).mappings().first()
        await self.session.commit()
        return UserResponse.model_validate(row) if row else None
