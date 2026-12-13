"""Pydantic schemas for AI Tutor Chat requests, responses, tool args, and transcripts."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.schemas import DifficultyLevel, QuestionType, SlugField
from app.integrations.llm.tools import ToolCallRecord


class GenerateQuizArgs(BaseModel):
    """Validated inputs for creating an AI-generated practice quiz."""

    subject: SlugField = Field(..., description="Subject (e.g. math, science, writing)")
    topic: SlugField = Field(..., description="Specific topic (e.g. algebra, genetics)")
    difficulty: DifficultyLevel = Field(default="medium", description="Difficulty: easy, medium, or hard")
    num_questions: int = Field(default=5, ge=1, le=10, description="Number of questions (1-10)")
    question_type: QuestionType = Field(default="mcq", description="Question format: mcq, fill_blank, or short_answer")


class SearchMaterialsArgs(BaseModel):
    """Validated inputs for semantic vector search over study guides."""

    query: str = Field(..., min_length=1, max_length=500, description="Search query for study materials")
    limit: int = Field(default=5, ge=1, le=20, description="Maximum chunks to return (1-20)")


class GetProgressArgs(BaseModel):
    """Validated inputs for querying a student's quiz and essay progress."""

    subject: str | None = Field(default=None, max_length=100, description="Optional subject filter")


class ChatMessageSchema(BaseModel):
    """Single incoming message turn in `ChatRequest.history` (bounded at 8,000 chars)."""

    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=8000)


class StoredChatMessageSchema(BaseModel):
    """Persisted message turn returned from `GET /chat/sessions/{id}` (no truncation cap)."""

    role: str
    content: str

    model_config = ConfigDict(from_attributes=True)


class ChatRequest(BaseModel):
    """Incoming student question with optional recent turns and persistent `session_id`."""

    message: str = Field(..., min_length=1, max_length=4000, description="Student's chat message")
    history: list[ChatMessageSchema] = Field(
        default_factory=list, max_length=40, description="Previous conversation turns for multi-turn chat"
    )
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
