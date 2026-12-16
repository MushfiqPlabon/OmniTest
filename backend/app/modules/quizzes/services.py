"""Business logic for quiz CRUD, attempt grading, and AI quiz generation."""

from fastapi_pagination import Page, Params

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.schemas import KeysetPage
from app.integrations.ai import generate_structured
from app.modules.auth.models import User
from app.modules.chat.schemas import GenerateQuizArgs
from app.modules.quizzes.grading import grade_quiz_attempt, normalize_mcq_answer
from app.modules.quizzes.models import Question, Quiz, QuizAttempt
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.schemas import (
    AttemptCreate,
    AttemptResponse,
    AttemptSummaryResponse,
    GeneratedQuizDraft,
    QuestionCreate,
    QuizCreate,
    QuizFilter,
    QuizResponse,
    QuizUpdate,
    QuizWithQuestionsResponse,
    UserAttemptSummaryResponse,
)


def _to_question_row(q: QuestionCreate, idx: int) -> Question:
    """Convert a validated `QuestionCreate` schema into a `Question` ORM entity."""
    return Question(**q.model_dump(exclude={"order_num"}), order_num=q.order_num or idx)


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
        quiz = await self.repo.get_with_questions_or_404(quiz_id)
        return QuizWithQuestionsResponse.model_validate(quiz)

    async def list_quizzes(self, filters: QuizFilter, params: Params) -> Page[QuizResponse]:
        """Return paginated quizzes matching optional filters and keyword search."""
        return await self.repo.list_filtered(filters=filters, params=params, schema=QuizResponse)

    async def update_quiz(self, quiz_id: int, data: QuizUpdate) -> QuizResponse:
        """Partially update quiz metadata in a single SQL query."""
        updated = await self.repo.update_by_id(quiz_id, data.model_dump(exclude_unset=True), "Quiz")
        return QuizResponse.model_validate(updated)

    async def delete_quiz(self, quiz_id: int) -> None:
        """Delete a quiz and cascade-delete its questions and attempts."""
        await self.repo.delete_by_id(quiz_id, "Quiz")

    async def submit_attempt(self, quiz_id: int, user_id: int, data: AttemptCreate) -> AttemptResponse:
        """Grade a student's quiz answers against DB questions and save the attempt."""
        quiz = await self.repo.get_with_questions_or_404(quiz_id)
        score, max_score, percentage, feedback, details = grade_quiz_attempt(quiz, data.answers)
        row = QuizAttempt(quiz_id=quiz_id, user_id=user_id, score=score, max_score=max_score, answers=data.answers)
        attempt = await self.repo.save(row)
        return AttemptResponse(
            id=attempt.id,
            quiz_id=attempt.quiz_id,
            user_id=attempt.user_id,
            score=score,
            max_score=max_score,
            percentage=percentage,
            feedback=feedback,
            details=details,
            completed_at=attempt.completed_at,
        )

    async def get_attempts(
        self,
        user_id: int | None = None,
        subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> KeysetPage[UserAttemptSummaryResponse]:
        """Return slim keyset-paginated quiz attempt history."""
        items, next_cursor = await self.repo.get_user_attempts(
            user_id=user_id, subject=subject, limit=limit, before_id=before_id
        )
        return KeysetPage(items=items, next_before_id=next_cursor)

    async def get_attempts_for_quiz(
        self,
        quiz_id: int,
        current_user: User,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> KeysetPage[AttemptSummaryResponse]:
        """Return attempts for an existing quiz (admins see all; students see only theirs)."""
        target_user_id = None if current_user.is_admin else current_user.id
        items, next_cursor = await self.repo.get_quiz_attempts(
            quiz_id, user_id=target_user_id, limit=limit, before_id=before_id
        )
        if not items and before_id is None:
            await self.repo.ensure_exists(quiz_id, "Quiz")
        return KeysetPage(items=items, next_before_id=next_cursor)

    async def generate_ai_practice_quiz(self, user_id: int, args: GenerateQuizArgs) -> QuizWithQuestionsResponse:
        """Generate practice questions via AI from validated `GenerateQuizArgs` and persist."""
        await self.repo.release_transaction()
        prompt = (
            f"Generate {args.num_questions} {args.difficulty} {args.question_type} questions "
            f"about {args.topic} ({args.subject}).\n"
            'Return a JSON object {"questions": [...]} matching the schema. Each question must have: '
            "type (mcq|fill_blank|short_answer), prompt, options (4 options A-D for mcq, or null), "
            "correct_answer (single letter A-D for mcq), explanation, order_num (1..N)."
        )
        draft = await generate_structured(prompt, GeneratedQuizDraft)
        questions: list[Question] = []
        for idx, item in enumerate(draft.questions, start=1):
            row = _to_question_row(item, idx)
            if row.type == "mcq":
                row.correct_answer = normalize_mcq_answer(row.correct_answer)
            questions.append(row)
        questions.sort(key=lambda q: q.order_num)
        quiz = Quiz(
            title=f"AI Practice: {args.topic.title()} ({args.subject.title()})",
            subject=args.subject,
            topic=args.topic,
            difficulty=args.difficulty,
            created_by=user_id,
            questions=questions,
        )
        return QuizWithQuestionsResponse.model_validate(await self.repo.save(quiz))
