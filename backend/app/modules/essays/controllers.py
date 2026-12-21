"""HTTP endpoints for essay prompts and AI essay grading (`/api/v1/essays`)."""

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
from app.modules.billing.controllers import BillingServiceDep
from app.modules.essays.repositories import EssayRepository
from app.modules.essays.schemas import (
    EssayPromptFilter,
    EssayResponse,
    EssaySubmit,
    PromptCreate,
    PromptResponse,
    PromptUpdate,
)
from app.modules.essays.services import EssayService

router = APIRouter(prefix="/essays", tags=["Essay Practice & Evaluation"])


def get_essay_service(session: AsyncSession = Depends(get_db_session)) -> EssayService:
    """Create a per-request `EssayService` backed by `EssayRepository`."""
    return EssayService(EssayRepository(session))


EssayServiceDep = Annotated[EssayService, Depends(get_essay_service)]


@router.post("/prompts", response_model=PromptResponse, status_code=status.HTTP_201_CREATED)
async def create_prompt(
    payload: PromptCreate,
    current_user: AdminUser,
    service: EssayServiceDep,
) -> PromptResponse:
    """Create a new essay writing prompt with a scoring rubric (admin only)."""
    return await service.create_prompt(payload, user_id=current_user.id)


@router.get(
    "/prompts",
    response_model=Page[PromptResponse],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_user)],
)
async def list_prompts(
    service: EssayServiceDep,
    filters: Annotated[EssayPromptFilter, FilterDepends(EssayPromptFilter)],
    params: PageParams,
) -> Page[PromptResponse]:
    """List available essay prompts with pagination and filters."""
    return await service.list_prompts(filters=filters, params=params)


@router.get(
    "/prompts/{prompt_id}",
    response_model=PromptResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_user)],
)
async def get_prompt(prompt_id: int, service: EssayServiceDep) -> PromptResponse:
    """Fetch a single essay prompt and its grading rubric by ID."""
    return await service.get_prompt_by_id(prompt_id)


@router.patch(
    "/prompts/{prompt_id}",
    response_model=PromptResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def update_prompt(prompt_id: int, payload: PromptUpdate, service: EssayServiceDep) -> PromptResponse:
    """Partially update an essay prompt's text, metadata, or rubric (admin only)."""
    return await service.update_prompt(prompt_id, payload)


@router.delete(
    "/prompts/{prompt_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_prompt(prompt_id: int, current_user: AdminUser, service: EssayServiceDep) -> None:
    """Delete an essay prompt and all student essays written for it (admin only)."""
    await service.delete_prompt(prompt_id)
    log_security_event("essay_prompt_deleted", prompt_id=prompt_id, admin_id=current_user.id)


@router.post("/prompts/{prompt_id}/submit", response_model=EssayResponse, status_code=status.HTTP_201_CREATED)
async def submit_essay(
    prompt_id: int,
    payload: EssaySubmit,
    current_user: CurrentUser,
    service: EssayServiceDep,
    billing: BillingServiceDep,
) -> EssayResponse:
    """Grade the student's essay submission via AI and store feedback & scores."""
    await billing.enforce_quota(current_user, "essay")
    return await service.evaluate_and_submit_essay(prompt_id, current_user.id, payload)


@router.get(
    "",
    response_model=KeysetPage[EssayResponse],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def list_all_essays(
    service: EssayServiceDep,
    paging: KeysetPaging,
    user_id: int | None = None,
    subject: str | None = None,
) -> KeysetPage[EssayResponse]:
    """List keyset-paginated graded essays for institutional oversight (admin only)."""
    return await service.get_student_essays(
        user_id=user_id, subject=subject, limit=paging.limit, before_id=paging.before_id
    )


@router.get("/my", response_model=KeysetPage[EssayResponse], status_code=status.HTTP_200_OK)
async def get_my_essays(
    current_user: CurrentUser,
    service: EssayServiceDep,
    paging: KeysetPaging,
) -> KeysetPage[EssayResponse]:
    """Return keyset-paginated graded essay submissions written by the logged-in user."""
    return await service.get_student_essays(
        current_user.id, limit=paging.limit, before_id=paging.before_id
    )
