"""Async database queries for chat sessions and persistent message history."""

from collections.abc import Sequence

from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_TURNS
from app.core.repository import BaseRepository
from app.core.schemas import JsonDict, KeysetPage
from app.modules.chat.models import ChatMessage, ChatSession
from app.modules.chat.schemas import SessionResponse

type MessageItem = tuple[str, str, list[JsonDict] | None]


class ChatRepository(BaseRepository[ChatSession]):
    """Handles chat session CRUD, single-RTT recent history, and batched persistence."""

    model = ChatSession

    async def get_owned_session_with_messages(self, session_id: int, user_id: int) -> ChatSession | None:
        """Load an owned chat session with its `(role, content)` message transcript."""
        stmt = (
            select(ChatSession)
            .where(ChatSession.id == session_id, ChatSession.user_id == user_id)
            .options(
                selectinload(ChatSession.messages).load_only(
                    ChatMessage.id, ChatMessage.session_id, ChatMessage.role, ChatMessage.content
                )
            )
        )
        return (await self.session.execute(stmt)).scalars().first()

    async def get_owned_session_with_recent(
        self, session_id: int, user_id: int, limit: int = MAX_HISTORY_TURNS
    ) -> list[dict[str, str]] | None:
        """Verify ownership and fetch the newest `limit` `(role, content)` turns in 1 SQL round-trip."""
        stmt = (
            select(ChatSession.id, ChatMessage.role, ChatMessage.content)
            .outerjoin(ChatMessage, ChatMessage.session_id == ChatSession.id)
            .where(ChatSession.id == session_id, ChatSession.user_id == user_id)
            .order_by(ChatMessage.id.desc())
            .limit(limit)
        )
        rows = (await self.session.execute(stmt)).all()
        if not rows:
            return None
        return [{"role": role, "content": content} for _, role, content in reversed(rows) if role is not None]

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
        before_id: int | None = None,
    ) -> KeysetPage[SessionResponse]:
        """Return chat sessions belonging to a user via O(log N) keyset cursor."""
        stmt = select(ChatSession.id, ChatSession.user_id, ChatSession.title, ChatSession.created_at).where(
            ChatSession.user_id == user_id
        )
        return await self.keyset_page(stmt, ChatSession.id, limit=limit, before_id=before_id, schema=SessionResponse)

    async def add_messages(self, session_id: int, items: Sequence[MessageItem]) -> None:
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
        items: Sequence[MessageItem],
    ) -> ChatSession:
        """Create a new chat session and its initial turns atomically in one commit."""
        session = ChatSession(
            user_id=user_id,
            title=title,
            messages=[ChatMessage(role=r, content=c, tool_calls=t) for r, c, t in items],
        )
        return await self.save(session)
