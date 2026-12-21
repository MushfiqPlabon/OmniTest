"""Pydantic schemas for AI Tutor Chat requests, SSE completion payloads, tool args, and transcripts."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.integrations.ai import ToolCallRecord


class SearchMaterialsArgs(BaseModel):
    """Validated inputs for semantic vector search over study guides."""

    query: str = Field(..., min_length=1, max_length=500, description="Search query for study materials")
    limit: int = Field(default=5, ge=1, le=20, description="Maximum chunks to return (1-20)")


class StoredChatMessageSchema(BaseModel):
    """Persisted message turn returned from `GET /chat/sessions/{id}`."""

    role: str
    content: str

    model_config = ConfigDict(from_attributes=True)


class ChatRequest(BaseModel):
    """Incoming student question with optional persistent `session_id`."""

    message: str = Field(..., min_length=1, max_length=4000, description="Student's chat message")
    session_id: int | None = Field(default=None, description="Optional chat session ID for persistence")


class ChatResponse(BaseModel):
    """Completed tutor response together with session ID, tool logs, and RAG source titles."""

    message: str
    session_id: int
    tool_calls: list[ToolCallRecord] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)


class SessionResponse(BaseModel):
    """Metadata summary for one saved conversation thread."""

    id: int
    user_id: int
    title: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SessionDetailResponse(SessionResponse):
    """Full conversation thread including saved messages in chronological order."""

    messages: list[StoredChatMessageSchema] = Field(default_factory=list)
