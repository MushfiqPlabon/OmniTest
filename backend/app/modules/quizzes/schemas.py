"""Pydantic schemas and filter definition for quizzes, questions, and graded attempts.

Security separation:
`QuestionResponse` omits both `correct_answer` and `explanation` while taking
a quiz; answers and explanations are revealed in `AttemptResponse` only after
submission.
"""

from datetime import datetime

from fastapi_filter.contrib.sqlalchemy import Filter
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.filters import SearchFilterFields
from app.core.schemas import CurriculumCreateBase, CurriculumResponseBase, CurriculumUpdateBase, QuestionType
from app.modules.quizzes.models import Quiz


class QuizFilter(SearchFilterFields):
    """Filters for Quiz list queries."""

    class Constants(Filter.Constants):
        model = Quiz
        search_model_fields = ["title", "topic"]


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

    title: str | None = Field(default=None, min_length=2, max_length=255)


class QuizResponse(CurriculumResponseBase):
    """Summary metadata for one quiz without its nested question list."""

    title: str


class QuizWithQuestionsResponse(QuizResponse):
    """Full quiz payload including ordered questions."""

    questions: list[QuestionResponse] = Field(default_factory=list)


class AttemptCreate(BaseModel):
    """Student answers keyed by canonical numeric question ID strings."""

    answers: dict[str, str] = Field(..., description="Mapping of question_id to student answer string")

    @field_validator("answers", mode="after")
    @classmethod
    def _validate_question_id_keys(cls, value: dict[str, str]) -> dict[str, str]:
        """Validate and normalize keys to canonical integer strings (`422` on bad/duplicate keys)."""
        normalized: dict[str, str] = {}
        for raw_key, ans in value.items():
            try:
                qid = str(int(raw_key.strip()))
            except ValueError:
                raise ValueError(f"Question ID key '{raw_key}' must be an integer string") from None
            if qid in normalized:
                raise ValueError(f"Duplicate answer key for question ID {qid}")
            normalized[qid] = ans
        return normalized


class AttemptDetailItem(BaseModel):
    """Per-question grading breakdown returned after submitting a quiz."""

    question_id: int
    prompt: str
    student_answer: str
    correct_answer: str
    is_correct: bool
    explanation: str | None = None


class AttemptSummaryResponse(BaseModel):
    """Compact summary row used on `GET /quizzes/{id}/attempts`."""

    id: int
    user_id: int
    student_name: str | None = None
    student_email: str | None = None
    score: int
    max_score: int
    completed_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AttemptResponse(AttemptSummaryResponse):
    """Full graded quiz result including percentage score and per-question feedback."""

    quiz_id: int
    percentage: float
    feedback: str
    details: list[AttemptDetailItem]


class UserAttemptSummaryResponse(AttemptSummaryResponse):
    """Attempt summary enriched with parent quiz metadata for user analytics."""

    quiz_id: int
    quiz_title: str | None = None
    quiz_subject: str | None = None
    percentage: float = 0.0
