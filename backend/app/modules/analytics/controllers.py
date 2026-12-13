"""HTTP endpoints for SQL-computed student and admin analytics (`/api/v1/analytics`)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.modules.analytics.admin_schemas import AdminAnalyticsResponse, StudentRosterItem
from app.modules.analytics.repositories import AnalyticsRepository
from app.modules.analytics.schemas import StudentAnalyticsResponse
from app.modules.analytics.services import AnalyticsService
from app.modules.auth.dependencies import CurrentUser, require_admin

router = APIRouter(prefix="/analytics", tags=["Analytics"])


def get_analytics_service(session: AsyncSession = Depends(get_db_session)) -> AnalyticsService:
    """Create a per-request `AnalyticsService` backed by `AnalyticsRepository`."""
    return AnalyticsService(AnalyticsRepository(session))


AnalyticsServiceDep = Annotated[AnalyticsService, Depends(get_analytics_service)]


@router.get("/me", response_model=StudentAnalyticsResponse, status_code=status.HTTP_200_OK)
async def get_my_analytics(current_user: CurrentUser, service: AnalyticsServiceDep) -> StudentAnalyticsResponse:
    """Return SQL-computed readiness analytics for the logged-in user."""
    return await service.get_student_analytics(current_user.id)


@router.get(
    "/admin",
    response_model=AdminAnalyticsResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def get_admin_analytics(service: AnalyticsServiceDep) -> AdminAnalyticsResponse:
    """Return uncapped institutional cohort analytics (admin only)."""
    return await service.get_admin_analytics()


@router.get(
    "/students",
    response_model=list[StudentRosterItem],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def get_student_roster(service: AnalyticsServiceDep) -> list[StudentRosterItem]:
    """Return full student directory with SQL window z-scores (admin only)."""
    return await service.get_student_roster()
