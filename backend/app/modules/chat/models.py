"""SQLAlchemy ORM tables for persistent tutor conversations (`chat_sessions` and `chat_messages`)."""

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import CreatedAtMixin, IdBase
from app.core.schemas import JsonDict
from app.modules.auth.models import User


class ChatSession(IdBase, CreatedAtMixin):
    """Named conversation thread owned by a single logged-in user."""

    __tablename__ = "chat_sessions"
    __table_args__ = (Index("ix_chat_sessions_user_id_desc", "user_id", "id"),)

    user_id: Mapped[int] = mapped_column(Integer, ForeignKey(User.id, ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False, default="New Study Session")

    # Ordering by `ChatMessage.id` preserves turn order even when timestamps match.
    messages: Mapped[list["ChatMessage"]] = relationship(
        "ChatMessage",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ChatMessage.id",
    )


class ChatMessage(IdBase, CreatedAtMixin):
    """Individual chat turn (`user` or `assistant`) plus JSONB log of executed tool calls."""

    __tablename__ = "chat_messages"
    __table_args__ = (Index("ix_chat_messages_session_id_id", "session_id", "id"),)

    session_id: Mapped[int] = mapped_column(Integer, ForeignKey("chat_sessions.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls: Mapped[list[JsonDict] | None] = mapped_column(JSONB, nullable=True)
