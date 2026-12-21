"""Shared Pydantic schemas, normalized field types, and reusable response bases."""

from collections.abc import Sequence
from datetime import datetime
from typing import Annotated, Literal

from pydantic import MISSING, BaseModel, ConfigDict, Field, JsonValue, StringConstraints
from pydantic_core import ErrorDetails

type JsonDict = dict[str, JsonValue]
type PatchField[T] = T | MISSING


def format_validation_errors(errors: Sequence[ErrorDetails]) -> list[JsonValue]:
    """Serialize Pydantic/FastAPI `ErrorDetails` records into strict `JsonValue` items."""
    return [{"loc": [str(p) for p in e["loc"]], "msg": str(e["msg"]), "type": str(e["type"])} for e in errors]

DifficultyLevel = Literal["easy", "medium", "hard"]
QuestionType = Literal["mcq", "fill_blank", "short_answer"]

# Pydantic 2.14 Rust-accelerated strip + lowercase slug validation.
SlugField = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=2, max_length=100),
]


def normalize_optional_slug(value: object) -> str | None:
    """Normalize optional string query parameters, turning blank values into `None`."""
    if value is None:
        return None
    clean = str(value).strip().lower()
    return clean or None


class CurriculumCreateBase(BaseModel):
    """Shared creation fields for curriculum items (materials, quizzes, prompts)."""

    subject: SlugField
    topic: SlugField
    difficulty: DifficultyLevel = "medium"


class CurriculumUpdateBase(BaseModel):
    """Shared PATCH fields for curriculum items (`MISSING` omits fields cleanly and rejects explicit nulls)."""

    subject: PatchField[SlugField] = MISSING
    topic: PatchField[SlugField] = MISSING
    difficulty: PatchField[DifficultyLevel] = MISSING


class CurriculumResponseBase(BaseModel):
    """Shared response fields for curriculum items."""

    id: int
    subject: str
    topic: str
    difficulty: DifficultyLevel
    created_by: int | None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class KeysetPage[T](BaseModel):
    """Cursor-paginated response envelope backed by keyset `id < before_id` queries."""

    items: list[T]
    next_before_id: int | None = None


class HealthResponse(BaseModel):
    """Payload returned by `/api/v1/health` readiness checks."""

    status: Literal["healthy"] = "healthy"
    service: str
    version: str
    environment: str


class ErrorResponse(BaseModel):
    """Consistent error envelope returned by all global exception handlers."""

    error: str
    message: str
    details: JsonDict = Field(default_factory=dict)
