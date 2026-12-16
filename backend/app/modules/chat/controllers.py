"""HTTP endpoints for AI Tutor Chat (`/api/v1/chat`).

When it runs: On chat turns (`POST /chat`) and session history list/get/delete calls.
How & why: Validates chat messages with Pydantic, verifies authentication with
`get_current_user`, and passes `current_user.id` directly so callers cannot spoof owners.
"""

from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.sse import EventSourceResponse, ServerSentEvent
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.dependencies import HistoryPaging
from app.modules.auth.dependencies import CurrentUser
from app.modules.chat.repositories import ChatRepository
from app.modules.chat.schemas import ChatRequest, ChatResponse, SessionDetailResponse, SessionResponse
from app.modules.chat.services import ChatService, PreparedTurn
from app.modules.materials.controllers import get_material_service
from app.modules.materials.services import MaterialService

router = APIRouter(prefix="/chat", tags=["AI Tutor Chat & RAG"])


def get_chat_service(
    session: AsyncSession = Depends(get_db_session),
    material_service: MaterialService = Depends(get_material_service),
) -> ChatService:
    """Assemble `ChatService` with chat history storage and RAG material search."""
    return ChatService(ChatRepository(session), material_service)


ChatServiceDep = Annotated[ChatService, Depends(get_chat_service)]


@router.post("", response_model=ChatResponse, status_code=status.HTTP_200_OK)
async def chat(payload: ChatRequest, current_user: CurrentUser, service: ChatServiceDep) -> ChatResponse:
    """Multi-turn AI tutor chat with hybrid RAG retrieval and database tool calling."""
    return await service.chat(current_user.id, payload)


async def _prepare_stream(
    payload: ChatRequest, current_user: CurrentUser, service: ChatServiceDep
) -> tuple[int, PreparedTurn]:
    user_id = current_user.id
    return user_id, await service.prepare_stream(user_id, payload)


@router.post("/stream", response_class=EventSourceResponse, status_code=status.HTTP_200_OK)
async def stream_chat(
    service: ChatServiceDep,
    prepared_turn: Annotated[tuple[int, PreparedTurn], Depends(_prepare_stream)],
) -> AsyncGenerator[ServerSentEvent]:
    """Stream AI tutor token deltas, tool status, and completion metadata as Server-Sent Events."""
    user_id, prepared = prepared_turn
    async for event in service.iter_stream(user_id, prepared):
        yield event


@router.get("/sessions", response_model=list[SessionResponse], status_code=status.HTTP_200_OK)
async def list_chat_sessions(
    current_user: CurrentUser,
    service: ChatServiceDep,
    paging: HistoryPaging,
) -> list[SessionResponse]:
    """List saved chat sessions belonging strictly to the logged-in user."""
    return await service.list_sessions(current_user.id, limit=paging.limit, offset=paging.offset)


@router.get("/sessions/{session_id}", response_model=SessionDetailResponse, status_code=status.HTTP_200_OK)
async def get_chat_session(session_id: int, current_user: CurrentUser, service: ChatServiceDep) -> SessionDetailResponse:
    """Fetch a single chat session and its full message transcript (owner-only)."""
    return await service.get_session(session_id, current_user.id)


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_chat_session(session_id: int, current_user: CurrentUser, service: ChatServiceDep) -> None:
    """Delete a single chat session and its messages (owner-only)."""
    await service.delete_session(session_id, current_user.id)
