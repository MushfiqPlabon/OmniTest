"""SQLAlchemy ORM tables for quizzes (`quizzes`), questions (`questions`), and attempts (`quiz_attempts`)."""

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base, CurriculumMixin, TimestampMixin, utc_now
from app.modules.auth.models import User


class Quiz(Base, CurriculumMixin, TimestampMixin):
    """Collection of practice questions grouped by subject, topic, and difficulty."""

    __tablename__ = "quizzes"
    __table_args__ = (
        Index("ix_quizzes_subj_diff_id", "subject", "difficulty", "id"),
        Index("ix_quizzes_diff_id", "difficulty", "id"),
        Index("ix_quizzes_title_trgm", "title", postgresql_using="gin", postgresql_ops={"title": "gin_trgm_ops"}),
        Index("ix_quizzes_topic_trgm", "topic", postgresql_using="gin", postgresql_ops={"topic": "gin_trgm_ops"}),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)

    questions: Mapped[list["Question"]] = relationship(
        "Question",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="Question.order_num",
    )


class Question(Base):
    """Single multiple-choice, fill-in-the-blank, or short-answer question inside a quiz."""

    __tablename__ = "questions"
    __table_args__ = (Index("ix_questions_quiz_order", "quiz_id", "order_num"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    quiz_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[str] = mapped_column(String(50), nullable=False, default="mcq")
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[list[str] | None] = mapped_column(JSONB, nullable=True)
    correct_answer: Mapped[str] = mapped_column(Text, nullable=False)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    order_num: Mapped[int] = mapped_column(Integer, default=1, nullable=False)


class QuizAttempt(Base):
    """Recorded student submission and graded score for a quiz."""

    __tablename__ = "quiz_attempts"
    __table_args__ = (
        Index("ix_quiz_attempts_user_id_desc", "user_id", "id"),
        Index("ix_quiz_attempts_quiz_id_desc", "quiz_id", "id"),
        Index("ix_quiz_attempts_completed_desc", "completed_at"),
        Index("ix_quiz_attempts_user_completed", "user_id", "completed_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    quiz_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey(User.id, ondelete="CASCADE"), nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    answers: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False, default=dict)
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    quiz: Mapped[Quiz] = relationship("Quiz")
