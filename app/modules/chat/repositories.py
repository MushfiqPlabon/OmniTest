"""Async database queries for chat sessions and persistent message history."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.modules.chat.models import ChatMessage, ChatSession


class ChatRepository(BaseRepository[ChatSession]):
    """Handles chat session CRUD and batched message persistence."""

    model = ChatSession

    async def create_session(self, user_id: int, title: str) -> ChatSession:
        """Create and persist a new conversation thread for `user_id`."""
        return await self.create(ChatSession(user_id=user_id, title=title))

    async def get_session(self, session_id: int) -> ChatSession | None:
        """Load one chat session with all of its messages eagerly loaded."""
        return await self.get_by_id(session_id, options=(selectinload(ChatSession.messages),))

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
            ChatMessage(
                session_id=session_id,
                role=role,
                content=content,
                tool_calls=tool_calls,
            )
            for role, content, tool_calls in items
        ]
        self.session.add_all(msgs)
        await self.session.commit()
