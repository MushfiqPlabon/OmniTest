"""SQLAlchemy ORM tables for roles, accounts, and one-time verification/reset tokens."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, desc, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import IdBase, TimestampMixin
from app.modules.billing.models import Subscription


class Role(IdBase):
    """Access-control role lookup table (`student` or `admin`)."""

    __tablename__ = "roles"

    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)


class User(IdBase, TimestampMixin):
    """Registered user account storing Argon2id hashes, email verification, and TOTP 2FA state."""

    __tablename__ = "users"
    __table_args__ = (Index("ix_users_role_id_id_desc", "role_id", desc("id")),)

    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    role_id: Mapped[int] = mapped_column(Integer, ForeignKey("roles.id", ondelete="RESTRICT"), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    totp_secret_enc: Mapped[str | None] = mapped_column(String(255), nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    totp_last_step: Mapped[int | None] = mapped_column(Integer, nullable=True)
    totp_failed_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    totp_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    backup_code_hashes: Mapped[list[str] | None] = mapped_column(JSONB, nullable=True)

    # `lazy="joined"` loads `user.role` and `user.subscription` in 1 SQL query.
    role: Mapped[Role] = relationship("Role", lazy="joined")
    subscription: Mapped[Subscription | None] = relationship("Subscription", uselist=False, lazy="joined", viewonly=True)

    @property
    def role_name(self) -> str:
        """Return user's role name with `'student'` fallback."""
        return self.role.name if self.role else "student"

    @property
    def is_admin(self) -> bool:
        """Return `True` when this account holds the `'admin'` role."""
        return self.role_name == "admin"

    @property
    def email_verified(self) -> bool:
        """Return `True` once the user's email address has been confirmed."""
        return self.email_verified_at is not None

    @property
    def active_plan(self) -> str:
        """Return resolved subscription tier (`unlimited` for admins or active subscribers)."""
        if self.is_admin:
            return "unlimited"
        if self.subscription and self.subscription.status in ("active", "trialing"):
            return self.subscription.plan
        return "free"

    @property
    def backup_codes_remaining(self) -> int:
        """Return count of unconsumed single-use 2FA backup codes."""
        return len(self.backup_code_hashes or [])


class AuthToken(IdBase):
    """Hashed single-use token for email verification and password resets."""

    __tablename__ = "auth_tokens"
    __table_args__ = (Index("ix_auth_tokens_user_purpose_created", "user_id", "purpose", desc("created_at")),)

    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    purpose: Mapped[str] = mapped_column(String(30), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
