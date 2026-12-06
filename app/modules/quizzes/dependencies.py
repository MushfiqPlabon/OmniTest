"""FastAPI dependency factories for the quizzes module (`QuizRepository` -> `QuizService`)."""

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.services import QuizService


def get_quiz_service(session: AsyncSession = Depends(get_db_session)) -> QuizService:
    """Provide a `QuizService` instance wired with `QuizRepository`."""
    return QuizService(QuizRepository(session))
