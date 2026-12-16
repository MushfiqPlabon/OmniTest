"""HTTP endpoints for AI Tutor Chat (`/api/v1/chat`).

When it runs: On chat turns (`POST /chat`) and session history list/get/delete calls.
How & why: Validates chat messages with Pydantic, verifies authentication with
`get_current_user`, and passes `current_user.id` directly so callers cannot spoof owners.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse

from app.core.dependencies import HistoryPaging
from app.modules.auth.dependencies import CurrentUser
from app.modules.chat.dependencies import get_chat_service
from app.modules.chat.schemas import ChatRequest, ChatResponse, SessionDetailResponse, SessionResponse
from app.modules.chat.services import ChatService

router = APIRouter(prefix="/chat", tags=["AI Tutor Chat & RAG"])
ChatServiceDep = Annotated[ChatService, Depends(get_chat_service)]


@router.post("", response_model=ChatResponse, status_code=status.HTTP_200_OK)
async def chat(payload: ChatRequest, current_user: CurrentUser, service: ChatServiceDep) -> ChatResponse:
    """Multi-turn AI tutor chat with hybrid RAG retrieval and database tool calling."""
    return await service.chat(current_user.id, payload)


@router.post("/stream", status_code=status.HTTP_200_OK)
async def stream_chat(payload: ChatRequest, current_user: CurrentUser, service: ChatServiceDep) -> StreamingResponse:
    """Stream AI tutor token deltas, tool status, and completion metadata as Server-Sent Events."""
    return StreamingResponse(
        await service.start_stream(current_user.id, payload),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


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
