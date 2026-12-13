"""Async database queries for chat sessions and persistent message history."""

from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_TURNS
from app.core.repository import BaseRepository
from app.modules.chat.models import ChatMessage, ChatSession


class ChatRepository(BaseRepository[ChatSession]):
    """Handles chat session CRUD and batched message persistence."""

    model = ChatSession

    async def get_owned_session(
        self, session_id: int, user_id: int, *, include_messages: bool = False
    ) -> ChatSession | None:
        """Load an owned chat session, skipping messages unless `include_messages=True`."""
        stmt = select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == user_id)
        if include_messages:
            stmt = stmt.options(selectinload(ChatSession.messages))
        res = await self.session.execute(stmt)
        return res.scalars().first()

    async def get_recent_messages(self, session_id: int, limit: int = MAX_HISTORY_TURNS) -> list[ChatMessage]:
        """Fetch only the newest `limit` turns in chronological order for prompt context."""
        stmt = (
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.id.desc())
            .limit(limit)
        )
        res = await self.session.execute(stmt)
        return list(reversed(res.scalars().all()))

    async def delete_owned_session(self, session_id: int, user_id: int) -> bool:
        """Delete one owned session in SQL (Postgres cascades child messages) and report success."""
        stmt = (
            delete(ChatSession)
            .where(ChatSession.id == session_id, ChatSession.user_id == user_id)
            .returning(ChatSession.id)
        )
        deleted_id = (await self.session.execute(stmt)).scalar_one_or_none()
        await self.session.commit()
        return deleted_id is not None

    async def list_user_sessions(
        self,
        user_id: int,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[ChatSession]:
        """Return chat sessions belonging to a user, newest first."""
        stmt = (
            select(ChatSession)
            .where(ChatSession.user_id == user_id)
            .order_by(ChatSession.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def add_messages(
        self,
        session_id: int,
        items: list[tuple[str, str, list[dict[str, Any]] | None]],
    ) -> None:
        """Persist user and assistant messages together in a single database commit."""
        msgs = [
            ChatMessage(session_id=session_id, role=role, content=content, tool_calls=tool_calls)
            for role, content, tool_calls in items
        ]
        self.session.add_all(msgs)
        await self.session.commit()

    async def create_session_with_messages(
        self,
        user_id: int,
        title: str,
        items: list[tuple[str, str, list[dict[str, Any]] | None]],
    ) -> ChatSession:
        """Create a new chat session and its initial turns atomically in one commit."""
        session = ChatSession(
            user_id=user_id,
            title=title,
            messages=[ChatMessage(role=r, content=c, tool_calls=t) for r, c, t in items],
        )
        return await self.save(session)
