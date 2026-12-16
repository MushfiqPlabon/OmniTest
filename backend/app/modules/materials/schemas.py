"""Pydantic schemas and filter definitions for study materials and RAG chunks."""

from typing import Annotated, Literal

from fastapi_filter.contrib.sqlalchemy import Filter
from pydantic import MISSING, BaseModel, Field

from app.core.filters import SearchFilterFields
from app.core.schemas import CurriculumCreateBase, CurriculumResponseBase, CurriculumUpdateBase, PatchField
from app.modules.materials.models import StudyMaterial


class StudyMaterialFilter(SearchFilterFields):
    """Filters for StudyMaterial list queries."""

    class Constants(Filter.Constants):
        model = StudyMaterial
        search_model_fields = ["title", "content"]  # noqa: RUF012 (fastapi-filter Constants contract requires class list)


class MaterialUploadMeta(CurriculumCreateBase):
    """Multipart form metadata validated before uploaded file bytes are read."""

    title: str = Field(..., min_length=2, max_length=255)


class MaterialCreate(MaterialUploadMeta):
    """Request body for creating a new study material document."""

    content: str = Field(..., min_length=10, max_length=200_000)
    source: str | None = Field(default=None, max_length=255)


class MaterialUpdate(CurriculumUpdateBase):
    """Partial update payload (`PATCH`); omitted fields stay unchanged, `source: null` clears source."""

    title: PatchField[Annotated[str, Field(min_length=2, max_length=255)]] = MISSING
    content: PatchField[Annotated[str, Field(min_length=10, max_length=200_000)]] = MISSING
    source: PatchField[Annotated[str | None, Field(max_length=255)]] = MISSING


class MaterialSummaryResponse(CurriculumResponseBase):
    """Lightweight study material metadata returned by paginated list queries (omits `content` blob)."""

    title: str
    source: str | None


class MaterialResponse(MaterialSummaryResponse):
    """Full representation of a single stored study material record including `content`."""

    content: str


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
