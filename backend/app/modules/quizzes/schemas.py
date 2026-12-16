"""Pydantic schemas and filter definition for quizzes, questions, and graded attempts.

Security separation:
`QuestionResponse` omits both `correct_answer` and `explanation` while taking
a quiz; answers and explanations are revealed in `AttemptResponse` only after
submission.
"""

from typing import Annotated

from fastapi_filter.contrib.sqlalchemy import Filter
from pydantic import MISSING, BaseModel, ConfigDict, Field

from app.core.filters import SearchFilterFields
from app.core.schemas import (
    CurriculumCreateBase,
    CurriculumResponseBase,
    CurriculumUpdateBase,
    DifficultyLevel,
    PatchField,
    QuestionType,
    SlugField,
)
from app.modules.quizzes.attempt_schemas import AttemptCreate as AttemptCreate
from app.modules.quizzes.attempt_schemas import AttemptDetailItem as AttemptDetailItem
from app.modules.quizzes.attempt_schemas import AttemptResponse as AttemptResponse
from app.modules.quizzes.attempt_schemas import AttemptSummaryResponse as AttemptSummaryResponse
from app.modules.quizzes.attempt_schemas import UserAttemptSummaryResponse as UserAttemptSummaryResponse
from app.modules.quizzes.models import Quiz


class QuizFilter(SearchFilterFields):
    """Filters for Quiz list queries."""

    class Constants(Filter.Constants):
        model = Quiz
        search_model_fields = ["title", "topic"]  # noqa: RUF012 (fastapi-filter Constants contract requires class list)


class GenerateQuizArgs(BaseModel):
    """Validated inputs for creating an AI-generated practice quiz."""

    subject: SlugField = Field(..., description="Subject (e.g. math, science, writing)")
    topic: SlugField = Field(..., description="Specific topic (e.g. algebra, genetics)")
    difficulty: DifficultyLevel = Field(default="medium", description="Difficulty: easy, medium, or hard")
    num_questions: int = Field(default=5, ge=1, le=10, description="Number of questions (1-10)")
    question_type: QuestionType = Field(default="mcq", description="Question format: mcq, fill_blank, or short_answer")


class QuestionCreate(BaseModel):
    """Input schema for one question when creating a quiz."""

    type: QuestionType = "mcq"
    prompt: str = Field(..., min_length=3)
    options: list[str] | None = None
    correct_answer: str = Field(..., min_length=1)
    explanation: str | None = None
    order_num: int | None = Field(default=None, ge=1)


class QuestionResponse(BaseModel):
    """Question returned to students taking a quiz (hides `correct_answer` and `explanation`)."""

    id: int
    quiz_id: int
    type: QuestionType
    prompt: str
    options: list[str] | None
    order_num: int

    model_config = ConfigDict(from_attributes=True)


class QuizCreate(CurriculumCreateBase):
    """Request body for creating a quiz along with its questions."""

    title: str = Field(..., min_length=2, max_length=255)
    questions: list[QuestionCreate] = Field(..., min_length=1)


class GeneratedQuizDraft(BaseModel):
    """Structured AI output wrapper holding generated questions."""

    questions: list[QuestionCreate] = Field(..., min_length=1)


class QuizUpdate(CurriculumUpdateBase):
    """Partial `PATCH` payload for updating quiz metadata."""

    title: PatchField[Annotated[str, Field(min_length=2, max_length=255)]] = MISSING


class QuizResponse(CurriculumResponseBase):
    """Summary metadata for one quiz without its nested question list."""

    title: str


class QuizWithQuestionsResponse(QuizResponse):
    """Full quiz payload including ordered questions."""

    questions: list[QuestionResponse] = Field(default_factory=list)

