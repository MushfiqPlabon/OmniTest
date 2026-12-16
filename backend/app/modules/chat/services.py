"""AI Tutor Chat orchestration for RAG context, SSE streaming, tools, and thread management."""

import logging
from collections.abc import AsyncGenerator, Sequence

from fastapi.sse import ServerSentEvent
from pydantic_ai import AgentRunResultEvent
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import (
    FunctionToolCallEvent,
    FunctionToolResultEvent,
    ModelMessage,
    PartDeltaEvent,
    PartStartEvent,
    TextPart,
    TextPartDelta,
)

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_TURNS, MIN_RAG_SIMILARITY
from app.core.exceptions import NotFoundError, map_ai_status
from app.integrations.ai import ToolCallRecord, extract_tool_calls, to_model_messages
from app.modules.chat.repositories import ChatRepository, MessageItem
from app.modules.chat.schemas import ChatRequest, ChatResponse, SessionDetailResponse, SessionResponse
from app.modules.chat.tools import get_tutor_agent
from app.modules.materials.services import MaterialService

logger = logging.getLogger("omnitest.chat")
type PreparedTurn = tuple[int | None, str, str, list[str], list[ModelMessage]]


def format_tutor_prompt(message: str, rag_context: str | None) -> str:
    """Wrap the student's question together with retrieved RAG study chunks."""
    ctx = f"<study_materials>\n{rag_context}\n</study_materials>" if rag_context else "No relevant study materials were found in the knowledge base."
    return f"{ctx}\n\nQuestion: {message}"


class ChatService:
    """Orchestrates chat sessions, hybrid RAG context, `pydantic-ai` execution/streaming, and persistence."""

    def __init__(self, chat_repo: ChatRepository, material_service: MaterialService):
        self.chat_repo = chat_repo
        self.material_service = material_service

    async def _resolve_session_and_history(self, user_id: int, req: ChatRequest) -> tuple[int | None, list[dict[str, str]]]:
        explicit_history = [{"role": h.role, "content": h.content} for h in req.history[-MAX_HISTORY_TURNS:]]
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
        relevant = await self.material_service.search_chunks(query, limit=3, min_similarity=MIN_RAG_SIMILARITY)
        if not relevant:
            return None, []
        blocks = [f"[Chunk #{c.chunk_index} ({c.material_title or 'Study Guide'})]: {c.content}" for c in relevant]
        titles = list(dict.fromkeys(c.material_title for c in relevant if c.material_title))
        return "\n---\n".join(blocks), titles

    async def _prepare_turn(self, user_id: int, req: ChatRequest) -> PreparedTurn:
        session_id, history = await self._resolve_session_and_history(user_id, req)
        rag_context, sources = await self._build_rag_context(req.message)
        await self.chat_repo.release_transaction()
        return session_id, req.message, format_tutor_prompt(req.message, rag_context), sources, to_model_messages(history)

    async def _persist_turn(
        self, user_id: int, session_id: int | None, prompt_text: str, reply: str, tool_calls: Sequence[ToolCallRecord]
    ) -> int:
        turns: list[MessageItem] = [("user", prompt_text, None), ("assistant", reply, [tc.model_dump() for tc in tool_calls])]
        if session_id is None:
            return (await self.chat_repo.create_session_with_messages(user_id, prompt_text[:40], turns)).id
        await self.chat_repo.add_messages(session_id, turns)
        return session_id

    async def chat(self, user_id: int, req: ChatRequest) -> ChatResponse:
        """Handle a complete tutor chat turn and persist transcript."""
        session_id, raw_msg, user_prompt, sources, history_msgs = await self._prepare_turn(user_id, req)
        result = await get_tutor_agent().run(user_prompt, deps=user_id, message_history=history_msgs)
        reply = result.output.strip() or "I am here to help you study."
        tool_calls = extract_tool_calls(result.new_messages())
        saved_id = await self._persist_turn(user_id, session_id, raw_msg, reply, tool_calls)
        return ChatResponse(message=reply, session_id=saved_id, tool_calls=tool_calls, sources=sources)

    async def prepare_stream(self, user_id: int, req: ChatRequest) -> PreparedTurn:
        """Validate session + RAG context before HTTP headers commit to `text/event-stream`."""
        return await self._prepare_turn(user_id, req)

    async def iter_stream(self, user_id: int, prepared: PreparedTurn) -> AsyncGenerator[ServerSentEvent]:
        """Yield `ServerSentEvent` objects for FastAPI `EventSourceResponse`."""
        session_id, raw_message, user_prompt, sources, history_msgs = prepared
        yield ServerSentEvent(data={"type": "meta", "sources": sources})
        final_reply = ""
        tool_calls: list[ToolCallRecord] = []
        try:
            async with get_tutor_agent().run_stream_events(user_prompt, deps=user_id, message_history=history_msgs) as events:
                async for ev in events:
                    if isinstance(ev, PartStartEvent) and isinstance(ev.part, TextPart) and ev.part.content:
                        yield ServerSentEvent(data={"type": "delta", "delta": ev.part.content})
                    elif isinstance(ev, PartDeltaEvent) and isinstance(ev.delta, TextPartDelta) and ev.delta.content_delta:
                        yield ServerSentEvent(data={"type": "delta", "delta": ev.delta.content_delta})
                    elif isinstance(ev, FunctionToolCallEvent):
                        yield ServerSentEvent(data={"type": "tool_start", "tool": ev.part.tool_name})
                    elif isinstance(ev, FunctionToolResultEvent):
                        yield ServerSentEvent(data={"type": "tool_end", "tool": ev.part.tool_name})
                    elif isinstance(ev, AgentRunResultEvent):
                        final_reply = str(ev.result.output).strip() or "I am here to help you study."
                        tool_calls = extract_tool_calls(ev.result.new_messages())
        except ModelHTTPError as exc:
            logger.warning("AI stream error %s (%s)", exc.status_code, exc.model_name)
            _, _, msg = map_ai_status(int(exc.status_code or 502))
            yield ServerSentEvent(data={"type": "error", "message": msg})
            return
        except Exception:
            logger.exception("Unhandled error during tutor SSE stream")
            yield ServerSentEvent(data={"type": "error", "message": "Tutor stream failed. Please try again."})
            return
        saved_id = await self._persist_turn(user_id, session_id, raw_message, final_reply, tool_calls)
        payload = ChatResponse(message=final_reply, session_id=saved_id, tool_calls=tool_calls, sources=sources).model_dump()
        yield ServerSentEvent(data={"type": "done", **payload})

    async def list_sessions(self, user_id: int, limit: int = DEFAULT_HISTORY_LIMIT, offset: int = 0) -> list[SessionResponse]:
        """List saved chat conversations belonging to the logged-in user."""
        return [SessionResponse.model_validate(s) for s in await self.chat_repo.list_user_sessions(user_id, limit=limit, offset=offset)]

    async def get_session(self, session_id: int, user_id: int) -> SessionDetailResponse:
        """Load one chat thread with messages, or raise HTTP 404 if missing/unowned."""
        session = await self.chat_repo.get_owned_session(session_id, user_id, include_messages=True)
        if not session:
            raise NotFoundError(f"Chat session with id {session_id} not found")
        return SessionDetailResponse.model_validate(session)

    async def delete_session(self, session_id: int, user_id: int) -> None:
        """Delete one owned chat thread in SQL (Postgres cascades messages)."""
        if not await self.chat_repo.delete_owned_session(session_id, user_id):
            raise NotFoundError(f"Chat session with id {session_id} not found")
