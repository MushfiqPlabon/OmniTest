"""AI Tutor Chat orchestration for RAG context, tools, and thread management."""

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_TURNS, MIN_RAG_SIMILARITY
from app.core.exceptions import NotFoundError
from app.integrations.llm.chat import chat_with_tools
from app.modules.chat.repositories import ChatRepository
from app.modules.chat.schemas import (
    ChatRequest,
    ChatResponse,
    SessionDetailResponse,
    SessionResponse,
)
from app.modules.chat.tools import build_chat_tools
from app.modules.materials.services import MaterialService

TUTOR_SYSTEM_INSTRUCTION = """You are an expert GED and Digital SAT tutor.
Your role is to help students learn by answering questions, generating practice quizzes, and searching study materials.

Guidelines:
- Ground curriculum answers in the provided study materials and cite their document titles.
- If no relevant study materials were found, explicitly inform the student that no matching study materials were found in the knowledge base instead of guessing from memory.
- Use `search_study_materials` when a follow-up question needs additional guide content.
- Use `generate_practice_quiz` when the student asks to generate or create a practice quiz.
- Use `get_student_progress` when the student asks about their quiz or essay scores or progress.
- Keep explanations clear, accurate, and encouraging.
"""


def format_tutor_prompt(message: str, rag_context: str | None) -> str:
    """Wrap the student's question together with retrieved RAG study chunks."""
    context_block = (
        f"<study_materials>\n{rag_context}\n</study_materials>"
        if rag_context
        else "No relevant study materials were found in the knowledge base."
    )
    return f"{context_block}\n\nQuestion: {message}"


class ChatService:
    """Orchestrates chat sessions, pgvector RAG context, Gemini tool calling, and persistence."""

    def __init__(self, chat_repo: ChatRepository, material_service: MaterialService):
        self.chat_repo = chat_repo
        self.material_service = material_service

    async def _resolve_session_and_history(
        self, user_id: int, req: ChatRequest
    ) -> tuple[int | None, list[dict[str, str]]]:
        """Validate owned session (when provided) and build prior turns in at most 1 SQL query."""
        explicit_history = [{"role": h.role, "content": h.content} for h in req.history]
        if req.session_id is None:
            return None, explicit_history
        if explicit_history:
            session = await self.chat_repo.get_owned_session(req.session_id, user_id, include_messages=False)
            if not session:
                raise NotFoundError(f"Chat session with id {req.session_id} not found")
            return session.id, explicit_history
        recent = await self.chat_repo.get_owned_session_with_recent(req.session_id, user_id, limit=MAX_HISTORY_TURNS)
        if recent is None:
            raise NotFoundError(f"Chat session with id {req.session_id} not found")
        return req.session_id, recent

    async def _build_rag_context(self, query: str) -> tuple[str | None, list[str]]:
        """Retrieve up to 3 relevant study chunks (`similarity >= MIN_RAG_SIMILARITY`) and titles."""
        relevant = await self.material_service.search_chunks(query, limit=3, min_similarity=MIN_RAG_SIMILARITY)
        if not relevant:
            return None, []
        blocks = [
            f"[Chunk #{chunk.chunk_index} ({chunk.material_title or 'Study Guide'})]: {chunk.content}"
            for chunk in relevant
        ]
        titles = list(dict.fromkeys(c.material_title for c in relevant if c.material_title))
        return "\n---\n".join(blocks), titles

    async def chat(self, user_id: int, req: ChatRequest) -> ChatResponse:
        """Handle a tutor chat turn: fetch RAG context, run Gemini + tools, save transcript."""
        session_id, history = await self._resolve_session_and_history(user_id, req)
        rag_context, sources = await self._build_rag_context(req.message)
        await self.chat_repo.release_transaction()

        user_prompt = format_tutor_prompt(req.message, rag_context)
        reply, tool_calls_executed = await chat_with_tools(
            TUTOR_SYSTEM_INSTRUCTION, user_prompt, history, build_chat_tools(user_id)
        )
        serialized_calls = [tc.model_dump() for tc in tool_calls_executed]
        turns = [("user", req.message, None), ("assistant", reply, serialized_calls)]
        if session_id is None:
            session_id = (await self.chat_repo.create_session_with_messages(user_id, req.message[:40], turns)).id
        else:
            await self.chat_repo.add_messages(session_id, turns)
        return ChatResponse(
            message=reply,
            session_id=session_id,
            tool_calls=tool_calls_executed,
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
        session = await self.chat_repo.get_owned_session(session_id, user_id, include_messages=True)
        if not session:
            raise NotFoundError(f"Chat session with id {session_id} not found")
        return SessionDetailResponse.model_validate(session)

    async def delete_session(self, session_id: int, user_id: int) -> None:
        """Delete one owned chat thread in SQL (Postgres cascades messages)."""
        deleted = await self.chat_repo.delete_owned_session(session_id, user_id)
        if not deleted:
            raise NotFoundError(f"Chat session with id {session_id} not found")
