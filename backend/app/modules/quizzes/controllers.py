"""HTTP endpoints for practice quizzes, student submissions, and attempt history (`/api/v1/quizzes`)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi_filter import FilterDepends
from fastapi_pagination import Page
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.dependencies import KeysetPaging, PageParams
from app.core.schemas import KeysetPage
from app.core.security import log_security_event
from app.modules.auth.dependencies import AdminUser, CurrentUser, get_current_user, require_admin
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.schemas import (
    AttemptCreate,
    AttemptResponse,
    AttemptSummaryResponse,
    QuizCreate,
    QuizFilter,
    QuizResponse,
    QuizUpdate,
    QuizWithQuestionsResponse,
    UserAttemptSummaryResponse,
)
from app.modules.quizzes.services import QuizService

router = APIRouter(prefix="/quizzes", tags=["Quizzes"])


def get_quiz_service(session: AsyncSession = Depends(get_db_session)) -> QuizService:
    """Provide a `QuizService` instance wired with `QuizRepository`."""
    return QuizService(QuizRepository(session))


QuizServiceDep = Annotated[QuizService, Depends(get_quiz_service)]


@router.post("", response_model=QuizWithQuestionsResponse, status_code=status.HTTP_201_CREATED)
async def create_quiz(
    payload: QuizCreate,
    current_user: AdminUser,
    service: QuizServiceDep,
) -> QuizWithQuestionsResponse:
    """Create a quiz together with its list of questions (admin only)."""
    return await service.create_quiz(payload, user_id=current_user.id)


@router.get(
    "",
    response_model=Page[QuizResponse],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_user)],
)
async def list_quizzes(
    service: QuizServiceDep,
    filters: Annotated[QuizFilter, FilterDepends(QuizFilter)],
    params: PageParams,
) -> Page[QuizResponse]:
    """List quizzes with optional subject, topic, difficulty, keyword search, and paging."""
    return await service.list_quizzes(filters=filters, params=params)


@router.get(
    "/attempts",
    response_model=KeysetPage[UserAttemptSummaryResponse],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def list_all_quiz_attempts(
    service: QuizServiceDep,
    paging: KeysetPaging,
    user_id: int | None = None,
    subject: str | None = None,
) -> KeysetPage[UserAttemptSummaryResponse]:
    """Return keyset-paginated quiz attempts across all students (admin only)."""
    return await service.get_attempts(
        user_id=user_id, subject=subject, limit=paging.limit, before_id=paging.before_id
    )


@router.get("/attempts/my", response_model=KeysetPage[UserAttemptSummaryResponse], status_code=status.HTTP_200_OK)
async def list_my_quiz_attempts(
    current_user: CurrentUser,
    service: QuizServiceDep,
    paging: KeysetPaging,
) -> KeysetPage[UserAttemptSummaryResponse]:
    """Return keyset-paginated quiz attempts for the currently logged-in student."""
    return await service.get_attempts(
        user_id=current_user.id, limit=paging.limit, before_id=paging.before_id
    )


@router.get(
    "/{quiz_id}",
    response_model=QuizWithQuestionsResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_user)],
)
async def get_quiz(quiz_id: int, service: QuizServiceDep) -> QuizWithQuestionsResponse:
    """Load one quiz with its questions (correct answers and explanations stay hidden)."""
    return await service.get_quiz_by_id(quiz_id)


@router.patch(
    "/{quiz_id}",
    response_model=QuizResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def update_quiz(quiz_id: int, payload: QuizUpdate, service: QuizServiceDep) -> QuizResponse:
    """Partially update quiz metadata (admin only)."""
    return await service.update_quiz(quiz_id, payload)


@router.delete(
    "/{quiz_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_quiz(quiz_id: int, current_user: AdminUser, service: QuizServiceDep) -> None:
    """Delete a quiz plus its questions and recorded attempts (admin only)."""
    await service.delete_quiz(quiz_id)
    log_security_event("quiz_deleted", quiz_id=quiz_id, admin_id=current_user.id)


@router.post("/{quiz_id}/attempt", response_model=AttemptResponse, status_code=status.HTTP_201_CREATED)
async def submit_quiz_attempt(
    quiz_id: int,
    payload: AttemptCreate,
    current_user: CurrentUser,
    service: QuizServiceDep,
) -> AttemptResponse:
    """Grade the student's submitted quiz answers and persist the score."""
    return await service.submit_attempt(quiz_id, current_user.id, payload)


@router.get("/{quiz_id}/attempts", response_model=KeysetPage[AttemptSummaryResponse], status_code=status.HTTP_200_OK)
async def get_quiz_attempts(
    quiz_id: int,
    current_user: CurrentUser,
    service: QuizServiceDep,
    paging: KeysetPaging,
) -> KeysetPage[AttemptSummaryResponse]:
    """List keyset-paginated attempts for one quiz: admins see all students; students see theirs."""
    return await service.get_attempts_for_quiz(
        quiz_id, current_user, limit=paging.limit, before_id=paging.before_id
    )
