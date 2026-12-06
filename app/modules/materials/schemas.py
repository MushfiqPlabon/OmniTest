"""Pydantic request and response schemas for study materials and RAG search chunks."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.schemas import DifficultyLevel, PatchModel, SlugField


class MaterialCreate(BaseModel):
    """Request body for creating a new study material document."""

    title: str = Field(..., min_length=2, max_length=255)
    subject: SlugField
    topic: SlugField
    difficulty: DifficultyLevel = "medium"
    content: str = Field(..., min_length=10, max_length=200_000)
    source: str | None = Field(default=None, max_length=255)


class MaterialUpdate(PatchModel):
    """Partial update payload (`PATCH`); omitted fields stay unchanged, `source: null` clears source."""

    nullable_fields = frozenset({"source"})

    title: str | None = Field(default=None, min_length=2, max_length=255)
    subject: SlugField | None = None
    topic: SlugField | None = None
    difficulty: DifficultyLevel | None = None
    content: str | None = Field(default=None, min_length=10, max_length=200_000)
    source: str | None = Field(default=None, max_length=255)


class MaterialResponse(BaseModel):
    """Public representation of a stored study material record."""

    id: int
    title: str
    subject: str
    topic: str
    difficulty: str
    content: str
    source: str | None
    created_by: int | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class KnowledgeChunkResponse(BaseModel):
    """Single matched text chunk returned by pgvector similarity search."""

    id: int
    material_id: int
    material_title: str | None = None
    content: str
    chunk_index: int
    similarity: float | None = None


class IngestResponse(BaseModel):
    """Confirmation payload after splitting and embedding a study material into chunks."""

    status: Literal["success"] = "success"
    material_id: int
    chunks_created: int = Field(ge=0)
