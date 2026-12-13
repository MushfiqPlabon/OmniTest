"""Async PostgreSQL analytics repository executing native SQL aggregations."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.queries import (
    ADMIN_DIFFICULTY_SQL,
    ADMIN_RECENT_FEED_SQL,
    ADMIN_SUMMARY_SQL,
    STUDENT_ROSTER_SQL,
)
from app.modules.analytics.queries_shared import (
    HEATMAP_SQL,
    STUDENT_RECENT_ATTEMPTS_SQL,
    STUDENT_RECENT_ESSAYS_SQL,
    STUDENT_STATS_AND_STREAK_SQL,
    SUBJECTS_SQL,
    TREND_AND_FORECAST_SQL,
)
from app.modules.analytics.admin_schemas import (
    CohortActivityItem,
    DifficultyMatrixRow,
    StudentRosterItem,
)
from app.modules.analytics.schemas import (
    HeatmapDay,
    PaceForecast,
    RecentAttemptItem,
    RecentEssayItem,
    SubjectMasteryRow,
)


def _clamp(val: float) -> int:
    return max(0, min(100, round(val)))


def _build_forecast(quiz_scores: list[int], slope: float | None, intercept: float | None) -> PaceForecast | None:
    """Turn SQL `REGR_SLOPE` and `REGR_INTERCEPT` into a clamped forecast horizon of +2."""
    n = len(quiz_scores)
    if n < 2 or slope is None or intercept is None:
        return None
    line = [_clamp(slope * i + intercept) for i in range(n + 2)]
    return PaceForecast(slope=float(slope), projected_next=_clamp(slope * n + intercept), forecast_line=line)


class AnalyticsRepository:
    """Executes read-only PostgreSQL 19 analytical queries."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_roster(self) -> list[StudentRosterItem]:
        """Compute per-student scores, z-scores, and activity timestamps in one SQL pass."""
        rows = (await self.session.execute(STUDENT_ROSTER_SQL)).mappings().all()
        return [
            StudentRosterItem(
                **row,
                at_risk=row["overall_avg"] is not None and (row["overall_avg"] < 60 or row["z_score"] <= -1.0),
            )
            for row in rows
        ]

    async def get_shared_series(
        self, uid: int | None
    ) -> tuple[list[SubjectMasteryRow], list[int], list[int], PaceForecast | None, list[HeatmapDay]]:
        """Fetch subject averages, 12-turn trend + SQL linear regression forecast, and 84-day heatmap."""
        params: dict[str, Any] = {"uid": uid}
        sub_rows = (await self.session.execute(SUBJECTS_SQL, params)).mappings().all()
        trend_row = (await self.session.execute(TREND_AND_FORECAST_SQL, params)).mappings().one()
        heat_rows = (await self.session.execute(HEATMAP_SQL, params)).mappings().all()

        subjects = [SubjectMasteryRow(**r) for r in sub_rows]
        q_scores = list(trend_row["quiz_scores"] or [])
        e_scores = list(trend_row["essay_scores"] or [])
        forecast = _build_forecast(q_scores, trend_row["slope"], trend_row["intercept"])
        heatmap = [HeatmapDay(**r) for r in heat_rows]
        return subjects, q_scores, e_scores, forecast, heatmap

    async def get_student_bundle(self, user_id: int) -> dict[str, Any]:
        """Fetch KPIs, gaps-and-islands streak, sorted scores, and recent 5 lists for one student."""
        stats = (await self.session.execute(STUDENT_STATS_AND_STREAK_SQL, {"uid": user_id})).mappings().one()
        att_rows = (await self.session.execute(STUDENT_RECENT_ATTEMPTS_SQL, {"uid": user_id})).mappings().all()
        ess_rows = (await self.session.execute(STUDENT_RECENT_ESSAYS_SQL, {"uid": user_id})).mappings().all()
        return {
            "stats": dict(stats),
            "recent_attempts": [RecentAttemptItem(**r) for r in att_rows],
            "recent_essays": [RecentEssayItem(**r) for r in ess_rows],
        }

    async def get_admin_bundle(self) -> dict[str, Any]:
        """Fetch cohort KPIs, PG `width_bucket` histogram, difficulty matrix, and recent feed."""
        summary = (await self.session.execute(ADMIN_SUMMARY_SQL)).mappings().one()
        diff_rows = (await self.session.execute(ADMIN_DIFFICULTY_SQL)).mappings().all()
        feed_rows = (await self.session.execute(ADMIN_RECENT_FEED_SQL)).mappings().all()
        matrix = [
            DifficultyMatrixRow(
                subject=r["subject"],
                easy_avg=r["easy_avg"],
                easy_count=r["easy_cnt"],
                medium_avg=r["med_avg"],
                medium_count=r["med_cnt"],
                hard_avg=r["hard_avg"],
                hard_count=r["hard_cnt"],
            )
            for r in diff_rows
        ]
        return {
            "summary": dict(summary),
            "difficulty_matrix": matrix,
            "recent_feed": [CohortActivityItem(**r) for r in feed_rows],
        }
