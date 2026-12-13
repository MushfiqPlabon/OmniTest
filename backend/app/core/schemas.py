"""Shared Pydantic schemas, normalized field types, and reusable response bases."""

from datetime import datetime
from typing import Annotated, Any, ClassVar, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationInfo, field_validator

DifficultyLevel = Literal["easy", "medium", "hard"]
QuestionType = Literal["mcq", "fill_blank", "short_answer"]

# Pydantic 2.14 Rust-accelerated strip + lowercase slug validation.
SlugField = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=2, max_length=100),
]


def normalize_optional_slug(value: Any) -> str | None:
    """Normalize optional string query parameters, turning blank values into `None`."""
    if value is None:
        return None
    clean = str(value).strip().lower()
    return clean or None


class PatchModel(BaseModel):
    """Base schema for PATCH payloads: omitted fields stay unset, explicit JSON nulls fail 422."""

    nullable_fields: ClassVar[frozenset[str]] = frozenset()

    @field_validator("*", mode="before")
    @classmethod
    def _reject_null_values(cls, value: Any, info: ValidationInfo) -> Any:
        if value is None and info.field_name not in cls.nullable_fields:
            raise ValueError("Field cannot be null")
        return value


class CurriculumCreateBase(BaseModel):
    """Shared creation fields for curriculum items (materials, quizzes, prompts)."""

    subject: SlugField
    topic: SlugField
    difficulty: DifficultyLevel = "medium"


class CurriculumUpdateBase(PatchModel):
    """Shared PATCH fields for curriculum items."""

    subject: SlugField | None = None
    topic: SlugField | None = None
    difficulty: DifficultyLevel | None = None


class CurriculumResponseBase(BaseModel):
    """Shared response fields for curriculum items."""

    id: int
    subject: str
    topic: str
    difficulty: str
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
    details: dict[str, Any] = Field(default_factory=dict)
