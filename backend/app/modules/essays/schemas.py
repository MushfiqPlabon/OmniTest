"""Pydantic schemas and filter definition for essay prompts, rubrics, and grading."""

from datetime import datetime
from typing import Annotated

from fastapi_filter.contrib.sqlalchemy import Filter
from pydantic import MISSING, BaseModel, ConfigDict, Field

from app.core.filters import SearchFilterFields
from app.core.schemas import CurriculumCreateBase, CurriculumResponseBase, CurriculumUpdateBase, PatchField
from app.modules.essays.models import EssayPrompt


class EssayPromptFilter(SearchFilterFields):
    """Filters for EssayPrompt list queries."""

    class Constants(Filter.Constants):
        model = EssayPrompt
        search_model_fields = ["topic", "prompt_text"]  # noqa: RUF012 (fastapi-filter Constants contract requires class list)


class RubricCriterion(BaseModel):
    """One graded dimension inside a rubric (e.g. Reading Comprehension up to 4 pts)."""

    name: str = Field(..., min_length=1, max_length=100)
    max: int = Field(ge=1)
    desc: str = ""


class EssayRubric(BaseModel):
    """Structured scoring rubric attached to each essay prompt."""

    max_score: int = Field(default=12, ge=1)
    criteria: list[RubricCriterion] = Field(default_factory=list)


def default_essay_rubric() -> EssayRubric:
    """Return the standard 12-point GED/SAT 3-part rubric."""
    return EssayRubric(
        max_score=12,
        criteria=[
            RubricCriterion(name="Reading Comprehension", max=4, desc="Evidence understanding"),
            RubricCriterion(name="Analysis & Reasoning", max=4, desc="Logic and critical thinking"),
            RubricCriterion(name="Writing & Style", max=4, desc="Clarity, grammar, structure"),
        ],
    )


class PromptCreate(CurriculumCreateBase):
    """Request body for creating a new essay prompt."""

    prompt_text: str = Field(..., min_length=10)
    rubric: EssayRubric = Field(default_factory=default_essay_rubric)


class PromptUpdate(CurriculumUpdateBase):
    """Partial `PATCH` payload for editing an existing essay prompt."""

    prompt_text: PatchField[Annotated[str, Field(min_length=10)]] = MISSING
    rubric: PatchField[EssayRubric] = MISSING


class PromptResponse(CurriculumResponseBase):
    """Public representation of a stored essay prompt and its rubric."""

    prompt_text: str
    rubric: EssayRubric


class EssaySubmit(BaseModel):
    """Student essay submission body (bounded between 20 and 15,000 chars)."""

    response_text: str = Field(..., min_length=20, max_length=15000, description="Student essay body text")


class CriterionScore(BaseModel):
    """Single rubric criterion score returned as a list item by structured AI output."""

    # List items avoid open `dict[str, float]` schemas that structured-output providers may reject.
    name: str
    score: float


class EssayEvaluationResult(BaseModel):
    """Validated JSON structure returned by AI when grading a student essay."""

    score: int = Field(ge=0)
    criteria_scores: list[CriterionScore] = Field(default_factory=list)
    feedback: str = Field(..., min_length=1)


class EssayResponse(BaseModel):
    """Saved essay grade, criterion breakdown, and feedback returned to the student."""

    id: int
    user_id: int
    prompt_id: int
    subject: str | None = None
    response_text: str
    score: int
    max_score: int
    feedback: str
    criteria_scores: dict[str, float] | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
