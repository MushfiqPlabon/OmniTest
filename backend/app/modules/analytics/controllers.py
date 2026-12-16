"""HTTP endpoints for SQL-computed student/admin analytics and Unlimited CSV export (`/api/v1/analytics`)."""

import csv
import io
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.exceptions import PaymentRequiredError
from app.modules.analytics.admin_schemas import AdminAnalyticsResponse, StudentRosterItem
from app.modules.analytics.repositories import AnalyticsRepository
from app.modules.analytics.schemas import StudentAnalyticsResponse
from app.modules.auth.dependencies import CurrentUser, require_admin
from app.modules.billing.plans import PLAN_CATALOG, resolve_plan_tier

router = APIRouter(prefix="/analytics", tags=["Analytics"])


def get_analytics_repo(session: AsyncSession = Depends(get_db_session)) -> AnalyticsRepository:
    """Create a per-request `AnalyticsRepository`."""
    return AnalyticsRepository(session)


AnalyticsRepoDep = Annotated[AnalyticsRepository, Depends(get_analytics_repo)]


@router.get("/me", response_model=StudentAnalyticsResponse, status_code=status.HTTP_200_OK)
async def get_my_analytics(current_user: CurrentUser, repo: AnalyticsRepoDep) -> StudentAnalyticsResponse:
    """Return SQL-computed readiness analytics, gating Readiness Forecast to Pro/Unlimited."""
    data = await repo.get_student_analytics(current_user.id)
    spec = PLAN_CATALOG[resolve_plan_tier(current_user.active_plan, current_user.is_admin)]
    if not spec.advanced_analytics:
        return data.model_copy(update={"forecast": None})
    return data


@router.get("/me/export", status_code=status.HTTP_200_OK)
async def export_my_progress_csv(current_user: CurrentUser, repo: AnalyticsRepoDep) -> Response:
    """Download unified quiz + essay history as CSV (requires Unlimited Mastery or Admin)."""
    spec = PLAN_CATALOG[resolve_plan_tier(current_user.active_plan, current_user.is_admin)]
    if not spec.csv_export:
        raise PaymentRequiredError("CSV progress exports require the Unlimited Mastery plan. Upgrade in Billing.")
    rows = await repo.get_progress_export_rows(current_user.id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["type", "subject", "title", "score", "max_score", "recorded_at"])
    writer.writerows(rows)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="omnitest-progress.csv"'},
    )


@router.get(
    "/admin",
    response_model=AdminAnalyticsResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def get_admin_analytics(repo: AnalyticsRepoDep) -> AdminAnalyticsResponse:
    """Return uncapped institutional cohort analytics (admin only)."""
    return await repo.get_admin_analytics()


@router.get(
    "/students",
    response_model=list[StudentRosterItem],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def get_student_roster(repo: AnalyticsRepoDep) -> list[StudentRosterItem]:
    """Return full student directory with SQL window z-scores (admin only)."""
    return await repo.get_roster()
