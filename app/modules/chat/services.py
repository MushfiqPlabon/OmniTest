"""AI Tutor Chat orchestration for RAG context, tools, and thread management.

When it runs: Called on `POST /chat` turns and session list/get/delete calls.
How & why: Verifies thread ownership (`404` on invalid/unowned IDs), falls back to
stored DB turns when `history` is omitted, releases DB transactions before Gemini
calls, locks `user_id` into tools, and persists both turns.
"""

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_TURNS, MIN_RAG_SIMILARITY
from app.core.database import release_transaction
from app.core.exceptions import NotFoundError
from app.integrations.llm.chat import chat_with_tools
from app.modules.chat.models import ChatSession
from app.modules.chat.repositories import ChatRepository
from app.modules.chat.schemas import (
    ChatRequest,
    ChatResponse,
    SessionDetailResponse,
    SessionResponse,
    StoredChatMessageSchema,
    ToolCallRecord,
)
from app.modules.chat.tools import build_chat_tools
from app.modules.materials.services import MaterialService


def _dedupe_titles(chunks: list) -> list[str]:
    """Collect unique study material titles in retrieval order in O(k) time."""
    seen: set[str] = set()
    titles: list[str] = []
    for chunk in chunks:
        title = chunk.material_title
        if title and title not in seen:
            seen.add(title)
            titles.append(title)
    return titles


class ChatService:
    """Orchestrates chat sessions, pgvector RAG context, Gemini tool calling, and persistence."""

    def __init__(self, chat_repo: ChatRepository, material_service: MaterialService):
        self.chat_repo = chat_repo
        self.material_service = material_service

    async def _get_owned_session(
        self, session_id: int, user_id: int, *, include_messages: bool = False
    ) -> ChatSession:
        """Load one chat thread or raise HTTP 404 if missing or owned by another user."""
        session = await self.chat_repo.get_owned_session(session_id, user_id, include_messages=include_messages)
        if not session:
            raise NotFoundError(f"Chat session with id {session_id} not found")
        return session

    async def _resolve_session_and_history(
        self, user_id: int, req: ChatRequest
    ) -> tuple[int, list[dict[str, str]]]:
        """Validate/create a thread and build prior turns without loading unneeded messages."""
        explicit_history = [{"role": h.role, "content": h.content} for h in req.history]
        if req.session_id is not None:
            session = await self._get_owned_session(req.session_id, user_id, include_messages=False)
            if explicit_history:
                return session.id, explicit_history
            recent = await self.chat_repo.get_recent_messages(session.id, limit=MAX_HISTORY_TURNS)
            return session.id, [{"role": m.role, "content": m.content} for m in recent]

        title = req.message[:40] if req.message else "Study Session"
        created = await self.chat_repo.create_session(user_id, title)
        return created.id, explicit_history

    async def _build_rag_context(self, query: str) -> tuple[str | None, list[str]]:
        """Retrieve up to 3 relevant study chunks (`similarity >= MIN_RAG_SIMILARITY`) and titles."""
        relevant = await self.material_service.search_chunks(query, limit=3, min_similarity=MIN_RAG_SIMILARITY)
        if not relevant:
            return None, []
        blocks = [
            f"[Chunk #{chunk.chunk_index} ({chunk.material_title or 'Study Guide'})]: {chunk.content}"
            for chunk in relevant
        ]
        return "\n---\n".join(blocks), _dedupe_titles(relevant)

    async def chat(self, user_id: int, req: ChatRequest) -> ChatResponse:
        """Handle a tutor chat turn: fetch RAG context, run Gemini + tools, save transcript."""
        session_id, history = await self._resolve_session_and_history(user_id, req)
        rag_context, sources = await self._build_rag_context(req.message)

        # End the read transaction before waiting on Gemini so Postgres pool connections stay free.
        await release_transaction(self.chat_repo.session)

        reply, tool_calls_executed = await chat_with_tools(req.message, history, rag_context, build_chat_tools(user_id))
        await self.chat_repo.add_messages(
            session_id,
            [("user", req.message, None), ("assistant", reply, tool_calls_executed)],
        )
        return ChatResponse(
            message=reply,
            session_id=session_id,
            tool_calls=[ToolCallRecord.model_validate(tc) for tc in tool_calls_executed],
            sources=sources,
        )

    async def list_sessions(
        self,
        user_id: int,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[SessionResponse]:
        """List saved chat conversations belonging to the logged-in user."""
        sessions = await self.chat_repo.list_user_sessions(user_id, limit=limit, offset=offset)
        return [SessionResponse.model_validate(session) for session in sessions]

    async def get_session(self, session_id: int, user_id: int) -> SessionDetailResponse:
        """Load one chat thread with messages, or raise HTTP 404 if missing/unowned."""
        session = await self._get_owned_session(session_id, user_id, include_messages=True)
        messages = [StoredChatMessageSchema(role=msg.role, content=msg.content) for msg in session.messages]
        return SessionDetailResponse(
            id=session.id,
            user_id=session.user_id,
            title=session.title,
            created_at=session.created_at,
            messages=messages,
        )

    async def delete_session(self, session_id: int, user_id: int) -> None:
        """Delete one owned chat thread in SQL (Postgres cascades messages)."""
        deleted = await self.chat_repo.delete_owned_session(session_id, user_id)
        if not deleted:
            raise NotFoundError(f"Chat session with id {session_id} not found")
