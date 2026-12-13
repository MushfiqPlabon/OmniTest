"""Async database queries for quizzes, questions, and slim keyset-paginated attempts."""

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository, slice_keyset
from app.core.schemas import normalize_optional_slug
from app.core.utils import calculate_percentage
from app.modules.auth.models import User
from app.modules.quizzes.models import Quiz, QuizAttempt
from app.modules.quizzes.schemas import AttemptSummaryResponse, UserAttemptSummaryResponse


class QuizRepository(BaseRepository[Quiz]):
    """Inherits quiz CRUD from `BaseRepository` and loads slim attempts via single JOINs."""

    model = Quiz

    async def get_with_questions_or_404(self, quiz_id: int) -> Quiz:
        """Load one quiz with its ordered questions in one query batch, or raise 404."""
        return await self.get_or_404(quiz_id, "Quiz", options=(selectinload(Quiz.questions),))

    async def save_attempt(self, attempt: QuizAttempt) -> QuizAttempt:
        """Persist a graded quiz attempt and return the committed row."""
        self.session.add(attempt)
        await self.session.commit()
        return attempt

    async def get_user_attempts(
        self,
        *,
        user_id: int | None = None,
        subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> tuple[list[UserAttemptSummaryResponse], int | None]:
        """Fetch slim attempt summaries via single `JOIN quizzes` + O(log N) keyset cursor."""
        stmt = select(
            QuizAttempt.id,
            QuizAttempt.user_id,
            QuizAttempt.quiz_id,
            QuizAttempt.score,
            QuizAttempt.max_score,
            QuizAttempt.completed_at,
            Quiz.title,
            Quiz.subject,
        ).join(QuizAttempt.quiz)

        clean_subject = normalize_optional_slug(subject)
        if clean_subject is not None:
            stmt = stmt.where(Quiz.subject == clean_subject)
        if user_id is not None:
            stmt = stmt.where(QuizAttempt.user_id == user_id)
        if before_id is not None:
            stmt = stmt.where(QuizAttempt.id < before_id)

        stmt = stmt.order_by(QuizAttempt.id.desc()).limit(limit + 1)
        rows = (await self.session.execute(stmt)).all()
        items = [
            UserAttemptSummaryResponse(
                id=aid,
                user_id=uid,
                quiz_id=qid,
                quiz_title=qtitle,
                quiz_subject=qsubj,
                score=score,
                max_score=max_score,
                percentage=calculate_percentage(score, max_score),
                completed_at=completed_at,
            )
            for aid, uid, qid, score, max_score, completed_at, qtitle, qsubj in rows
        ]
        return slice_keyset(items, limit, lambda item: item.id)

    async def get_quiz_attempts(
        self,
        quiz_id: int,
        *,
        user_id: int | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> tuple[list[AttemptSummaryResponse], int | None]:
        """Fetch attempts for one quiz with student identity in a single `LEFT JOIN users`."""
        stmt = (
            select(
                QuizAttempt.id,
                QuizAttempt.user_id,
                User.full_name,
                User.email,
                QuizAttempt.score,
                QuizAttempt.max_score,
                QuizAttempt.completed_at,
            )
            .outerjoin(User, QuizAttempt.user_id == User.id)
            .where(QuizAttempt.quiz_id == quiz_id)
        )
        if user_id is not None:
            stmt = stmt.where(QuizAttempt.user_id == user_id)
        if before_id is not None:
            stmt = stmt.where(QuizAttempt.id < before_id)

        stmt = stmt.order_by(QuizAttempt.id.desc()).limit(limit + 1)
        rows = (await self.session.execute(stmt)).all()
        items = [
            AttemptSummaryResponse(
                id=aid,
                user_id=uid,
                student_name=sname,
                student_email=semail,
                score=score,
                max_score=max_score,
                completed_at=completed_at,
            )
            for aid, uid, sname, semail, score, max_score, completed_at in rows
        ]
        return slice_keyset(items, limit, lambda item: item.id)
