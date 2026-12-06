"""Async database queries for quizzes, questions, and student quiz attempts.

Why `selectinload` is used here:
Async SQLAlchemy cannot lazily load `quiz.questions` outside an open query,
so `selectinload(...)` fetches related rows in a single batched SELECT.
"""

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository, compute_score_stats
from app.core.schemas import normalize_optional_slug
from app.modules.quizzes.models import Quiz, QuizAttempt


class QuizRepository(BaseRepository[Quiz]):
    """Inherits quiz CRUD from `BaseRepository` and loads attempts/stats."""

    model = Quiz

    async def get_attempts(
        self,
        quiz_id: int | None = None,
        user_id: int | None = None,
        subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
        *,
        include_quiz: bool = True,
    ) -> list[QuizAttempt]:
        """List quiz attempts filtered by quiz, user, and/or subject, newest first."""
        stmt = select(QuizAttempt)
        if include_quiz:
            stmt = stmt.options(selectinload(QuizAttempt.quiz))
        clean_subject = normalize_optional_slug(subject)
        if clean_subject is not None:
            stmt = stmt.join(QuizAttempt.quiz).where(Quiz.subject == clean_subject)
        if quiz_id is not None:
            stmt = stmt.where(QuizAttempt.quiz_id == quiz_id)
        if user_id is not None:
            stmt = stmt.where(QuizAttempt.user_id == user_id)
        stmt = stmt.order_by(QuizAttempt.completed_at.desc()).limit(limit).offset(offset)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def get_progress_stats(self, user_id: int, subject: str | None = None) -> tuple[int, float]:
        """Compute total attempt count and mean percentage directly in PostgreSQL."""
        return await compute_score_stats(
            self.session, QuizAttempt, user_id, parent_rel=QuizAttempt.quiz, parent_subject_col=Quiz.subject, subject=subject
        )
