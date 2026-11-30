"""Pure Gemini tool schemas and `FunctionDeclaration` builder.

Why this exists:
Defines Pydantic-validated argument schemas and `ToolSpec` without importing any
domain services, keeping the integration layer completely independent of `app/modules/`.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from google.genai import types
from pydantic import BaseModel, Field

from app.core.schemas import DifficultyLevel, QuestionType


class GenerateQuizArgs(BaseModel):
    """Validated inputs for creating an AI-generated practice quiz."""

    subject: str = Field(..., min_length=2, max_length=100, description="Subject (e.g. math, science, writing)")
    topic: str = Field(..., min_length=2, max_length=100, description="Specific topic (e.g. algebra, genetics)")
    difficulty: DifficultyLevel = Field(default="medium", description="Difficulty: easy, medium, or hard")
    num_questions: int = Field(default=5, ge=1, le=10, description="Number of questions (1-10)")
    question_type: QuestionType = Field(default="mcq", description="Question format: mcq or short_answer")


class SearchMaterialsArgs(BaseModel):
    """Validated inputs for semantic vector search over study guides."""

    query: str = Field(..., min_length=1, max_length=500, description="Search query for study materials")
    limit: int = Field(default=5, ge=1, le=20, description="Maximum chunks to return (1-20)")


class GetProgressArgs(BaseModel):
    """Validated inputs for querying a student's quiz and essay progress."""

    subject: str | None = Field(default=None, max_length=100, description="Optional subject filter")


class ToolCallRecord(BaseModel):
    """Audit record of a validated DB tool executed during a tutor response."""

    tool: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    result: Any = None


@dataclass(frozen=True)
class ToolSpec:
    """Explicit pairing of Gemini schema metadata with a validated async handler."""

    name: str
    description: str
    args_schema: type[BaseModel]
    handler: Callable[[Any], Awaitable[dict[str, Any]]]


def build_function_declaration(spec: ToolSpec) -> types.FunctionDeclaration:
    """Convert a `ToolSpec` into a Gemini `FunctionDeclaration` exposing only safe args."""
    return types.FunctionDeclaration(
        name=spec.name,
        description=spec.description,
        parameters_json_schema=spec.args_schema.model_json_schema(),
    )
