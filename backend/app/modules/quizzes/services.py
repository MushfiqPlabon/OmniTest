"""Business logic for quiz CRUD, attempt grading, and AI quiz generation.

When & how: Manages quiz authoring and listing, scores student submissions via
pure helpers in `grading.py`, and generates validated quizzes via Gemini.
Why: Grades answers deterministically on the server so students cannot tamper with keys.
"""

from fastapi_pagination import Page, Params
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.database import release_transaction
from app.core.utils import calculate_percentage
from app.filters import QuizFilter
from app.integrations.llm.tools import GenerateQuizArgs
from app.modules.auth.models import User
from app.modules.quizzes.generator import generate_quiz_questions
from app.modules.quizzes.grading import grade_quiz_attempt
from app.modules.quizzes.models import Question, Quiz, QuizAttempt
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.schemas import (
    AttemptCreate,
    AttemptResponse,
    AttemptSummaryResponse,
    QuestionCreate,
    QuizCreate,
    QuizResponse,
    QuizUpdate,
    QuizWithQuestionsResponse,
    UserAttemptSummaryResponse,
)

_QUESTION_LOAD = (selectinload(Quiz.questions),)


def _to_question_row(q: QuestionCreate, idx: int) -> Question:
    """Convert a validated `QuestionCreate` schema into a `Question` ORM entity."""
    return Question(**q.model_dump(exclude={"order_num"}), order_num=q.order_num or idx)


def _to_user_attempt_summary(attempt: QuizAttempt) -> UserAttemptSummaryResponse:
    """Map a `QuizAttempt` ORM row to `UserAttemptSummaryResponse`."""
    quiz = attempt.quiz
    return UserAttemptSummaryResponse(
        id=attempt.id,
        user_id=attempt.user_id,
        quiz_id=attempt.quiz_id,
        quiz_title=quiz.title if quiz else None,
        quiz_subject=quiz.subject if quiz else None,
        score=attempt.score,
        max_score=attempt.max_score,
        percentage=calculate_percentage(attempt.score, attempt.max_score),
        completed_at=attempt.completed_at,
    )


class QuizService:
    """Coordinates quiz CRUD, attempt scoring, and AI practice quiz generation."""

    def __init__(self, repo: QuizRepository):
        self.repo = repo

    async def create_quiz(self, data: QuizCreate, user_id: int | None = None) -> QuizWithQuestionsResponse:
        """Persist a new quiz along with its ordered list of questions."""
        questions = sorted(
            (_to_question_row(q, idx) for idx, q in enumerate(data.questions, start=1)),
            key=lambda q: q.order_num,
        )
        quiz = Quiz(**data.model_dump(exclude={"questions"}), created_by=user_id, questions=questions)
        saved = await self.repo.save(quiz)
        return QuizWithQuestionsResponse.model_validate(saved)

    async def get_quiz_by_id(self, quiz_id: int) -> QuizWithQuestionsResponse:
        """Load one quiz with its questions or raise HTTP 404 NotFoundError."""
        quiz = await self.repo.get_or_404(quiz_id, "Quiz", options=_QUESTION_LOAD)
        return QuizWithQuestionsResponse.model_validate(quiz)

    async def list_quizzes(self, filters: QuizFilter | None = None, params: Params | None = None) -> Page[QuizResponse]:
        """Return paginated quizzes matching optional filters and keyword search."""
        return await self.repo.list_filtered(filters=filters, params=params, schema=QuizResponse)

    async def update_quiz(self, quiz_id: int, data: QuizUpdate) -> QuizResponse:
        """Partially update quiz metadata."""
        quiz = await self.repo.get_or_404(quiz_id, "Quiz")
        updated = await self.repo.update(quiz, data.model_dump(exclude_unset=True))
        return QuizResponse.model_validate(updated)

    async def delete_quiz(self, quiz_id: int) -> None:
        """Delete a quiz and cascade-delete its questions and attempts."""
        await self.repo.delete_by_id(quiz_id, "Quiz")

    async def submit_attempt(self, quiz_id: int, user_id: int, data: AttemptCreate) -> AttemptResponse:
        """Grade a student's quiz answers against DB questions and save the attempt."""
        quiz = await self.repo.get_or_404(quiz_id, "Quiz", options=_QUESTION_LOAD)
        score, max_score, percentage, feedback, details = grade_quiz_attempt(quiz, data.answers)
        row = QuizAttempt(quiz_id=quiz_id, user_id=user_id, score=score, max_score=max_score, answers=data.answers)
        attempt = await self.repo.save(row)
        return AttemptResponse(
            id=attempt.id, quiz_id=attempt.quiz_id, user_id=attempt.user_id, score=score,
            max_score=max_score, percentage=percentage, feedback=feedback, details=details,
            completed_at=attempt.completed_at,
        )

    async def get_attempts(
        self, user_id: int | None = None, subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT, offset: int = 0,
    ) -> list[UserAttemptSummaryResponse]:
        """Return quiz attempt history enriched with parent quiz metadata."""
        attempts = await self.repo.get_attempts(user_id=user_id, subject=subject, limit=limit, offset=offset)
        return [_to_user_attempt_summary(a) for a in attempts]

    async def get_attempts_for_quiz(
        self, quiz_id: int, current_user: User, limit: int = DEFAULT_HISTORY_LIMIT, offset: int = 0,
    ) -> list[AttemptSummaryResponse]:
        """Return attempts for an existing quiz (admins see all; students see only theirs)."""
        await self.repo.ensure_exists(quiz_id, "Quiz")
        is_admin = bool(current_user.role and current_user.role.name == "admin")
        target_user_id = None if is_admin else current_user.id
        attempts = await self.repo.get_attempts(
            quiz_id=quiz_id, user_id=target_user_id, limit=limit, offset=offset, include_quiz=False
        )
        return [AttemptSummaryResponse.model_validate(a) for a in attempts]

    async def generate_ai_practice_quiz(self, user_id: int, args: GenerateQuizArgs) -> QuizWithQuestionsResponse:
        """Generate practice questions via Gemini from validated `GenerateQuizArgs` and persist."""
        # End the read transaction before waiting on Gemini so Postgres pool connections stay free.
        await release_transaction(self.repo.session)
        questions = await generate_quiz_questions(args)
        quiz_dto = QuizCreate(
            title=f"AI Practice: {args.topic.title()} ({args.subject.title()})",
            subject=args.subject,
            topic=args.topic,
            difficulty=args.difficulty,
            questions=questions,
        )
        return await self.create_quiz(quiz_dto, user_id=user_id)
