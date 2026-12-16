"""Async database queries for quizzes, questions, and slim keyset-paginated attempts."""

from sqlalchemy import case, func, select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.core.schemas import KeysetPage, normalize_optional_slug
from app.modules.auth.models import User
from app.modules.quizzes.models import Quiz, QuizAttempt
from app.modules.quizzes.schemas import AttemptSummaryResponse, UserAttemptSummaryResponse


class QuizRepository(BaseRepository[Quiz]):
    """Inherits quiz CRUD from `BaseRepository` and loads slim attempts via single JOINs."""

    model = Quiz

    async def get_with_questions_or_404(self, quiz_id: int) -> Quiz:
        """Load one quiz with its ordered questions in one query batch, or raise 404."""
        return await self.get_or_404(quiz_id, "Quiz", options=(selectinload(Quiz.questions),))

    async def get_user_attempts(
        self,
        *,
        user_id: int | None = None,
        subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> KeysetPage[UserAttemptSummaryResponse]:
        """Fetch slim attempt summaries via single `JOIN quizzes` + O(log N) keyset cursor."""
        pct = case(
            (QuizAttempt.max_score > 0, func.round((QuizAttempt.score * 1000.0) / QuizAttempt.max_score) / 10.0),
            else_=0.0,
        ).label("percentage")
        stmt = select(
            QuizAttempt.id,
            QuizAttempt.user_id,
            QuizAttempt.quiz_id,
            Quiz.title.label("quiz_title"),
            Quiz.subject.label("quiz_subject"),
            QuizAttempt.score,
            QuizAttempt.max_score,
            pct,
            QuizAttempt.completed_at,
        ).join(QuizAttempt.quiz)

        if (clean_subject := normalize_optional_slug(subject)) is not None:
            stmt = stmt.where(Quiz.subject == clean_subject)
        if user_id is not None:
            stmt = stmt.where(QuizAttempt.user_id == user_id)
        return await self.keyset_page(
            stmt, QuizAttempt.id, limit=limit, before_id=before_id, schema=UserAttemptSummaryResponse
        )

    async def get_quiz_attempts(
        self,
        quiz_id: int,
        *,
        user_id: int | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> KeysetPage[AttemptSummaryResponse]:
        """Fetch attempts for one quiz with student identity in a single `JOIN users`."""
        stmt = (
            select(
                QuizAttempt.id,
                QuizAttempt.user_id,
                User.full_name.label("student_name"),
                User.email.label("student_email"),
                QuizAttempt.score,
                QuizAttempt.max_score,
                QuizAttempt.completed_at,
            )
            .join(User, QuizAttempt.user_id == User.id)
            .where(QuizAttempt.quiz_id == quiz_id)
        )
        if user_id is not None:
            stmt = stmt.where(QuizAttempt.user_id == user_id)
        return await self.keyset_page(
            stmt, QuizAttempt.id, limit=limit, before_id=before_id, schema=AttemptSummaryResponse
        )
