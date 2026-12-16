"""Pydantic request and response schemas for student quiz attempts and scoring."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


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
