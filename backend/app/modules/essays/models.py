"""SQLAlchemy ORM tables for essay writing prompts (`essay_prompts`) and student submissions (`essays`)."""

from datetime import datetime
from typing import TypedDict

from sqlalchemy import DateTime, ForeignKey, Index, Integer, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import CurriculumMixin, IdBase, ScoredModel, TimestampMixin, utc_now
from app.modules.auth.models import User


class RubricCriterionDict(TypedDict):
    """Typed JSONB dictionary shape for a single rubric criterion."""

    name: str
    max: int
    desc: str


class EssayRubricDict(TypedDict):
    """Typed JSONB dictionary shape for `essay_prompts.rubric`."""

    max_score: int
    criteria: list[RubricCriterionDict]


class EssayPrompt(IdBase, CurriculumMixin, TimestampMixin):
    """Essay question with its structured JSONB grading rubric (criteria + max score)."""

    __tablename__ = "essay_prompts"
    __table_args__ = (
        Index("ix_essay_prompts_subj_diff_id", "subject", "difficulty", "id"),
        Index("ix_essay_prompts_diff_id", "difficulty", "id"),
        Index("ix_essay_prompts_topic_trgm", "topic", postgresql_using="gin", postgresql_ops={"topic": "gin_trgm_ops"}),
        Index(
            "ix_essay_prompts_prompt_trgm",
            "prompt_text",
            postgresql_using="gin",
            postgresql_ops={"prompt_text": "gin_trgm_ops"},
        ),
    )

    prompt_text: Mapped[str] = mapped_column(Text, nullable=False)
    rubric: Mapped[EssayRubricDict] = mapped_column(JSONB, nullable=False)


class Essay(ScoredModel):
    """Student's written essay along with its AI score, rubric breakdown, and feedback."""

    __tablename__ = "essays"
    __table_args__ = (
        Index("ix_essays_user_id_desc", "user_id", "id"),
        Index("ix_essays_prompt_id_desc", "prompt_id", "id"),
        Index("ix_essays_created_desc", "created_at"),
        Index("ix_essays_user_created", "user_id", "created_at"),
    )

    user_id: Mapped[int] = mapped_column(Integer, ForeignKey(User.id, ondelete="CASCADE"), nullable=False)
    prompt_id: Mapped[int] = mapped_column(Integer, ForeignKey("essay_prompts.id", ondelete="CASCADE"), nullable=False)
    response_text: Mapped[str] = mapped_column(Text, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_score: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    feedback: Mapped[str] = mapped_column(Text, nullable=False)
    criteria_scores: Mapped[dict[str, float] | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    prompt: Mapped[EssayPrompt] = relationship("EssayPrompt")
