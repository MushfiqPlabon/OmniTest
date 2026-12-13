"""SQLAlchemy ORM tables for user roles and accounts (`roles` and `users`)."""

from sqlalchemy import Boolean, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base, TimestampMixin


class Role(Base):
    """Access-control role lookup table (`student` or `admin`)."""

    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)


class User(Base, TimestampMixin):
    """Registered user account storing Argon2id password hashes and role link."""

    __tablename__ = "users"
    __table_args__ = (
        Index("ix_users_role_id_id_desc", "role_id", "id"),
        Index("ix_users_created_at_desc", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    role_id: Mapped[int] = mapped_column(Integer, ForeignKey("roles.id", ondelete="RESTRICT"), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # `lazy="joined"` loads `user.role` in the same SQL query so async routes never lazy-load.
    role: Mapped[Role] = relationship("Role", lazy="joined")

    @property
    def role_name(self) -> str:
        """Return user's role name with `'student'` fallback."""
        return self.role.name if self.role else "student"

    @property
    def is_admin(self) -> bool:
        """Return `True` when this account holds the `'admin'` role."""
        return self.role_name == "admin"
