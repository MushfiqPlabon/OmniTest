"""Async PostgreSQL analytics repository executing native SQL aggregations."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.admin_schemas import (
    AdminAnalyticsResponse, CatalogCounts, CohortActivityItem, CohortKpis,
    DifficultyMatrixRow, ScatterPoint, StudentRosterItem, TierCounts,
)
from app.modules.analytics.queries import (
    ADMIN_DIFFICULTY_SQL, ADMIN_RECENT_FEED_SQL, ADMIN_ROSTER_ROLLUP_SQL, ADMIN_SUMMARY_SQL, STUDENT_ROSTER_SQL,
)
from app.modules.analytics.queries_shared import (
    ADMIN_HEATMAP_SQL, ADMIN_SUBJECTS_SQL, ADMIN_TREND_SQL,
    STUDENT_HEATMAP_SQL, STUDENT_RECENT_ATTEMPTS_SQL, STUDENT_RECENT_ESSAYS_SQL,
    STUDENT_STATS_AND_STREAK_SQL, STUDENT_SUBJECTS_SQL, STUDENT_TREND_SQL,
)
from app.modules.analytics.schemas import (
    HeatmapDay, PaceForecast, RecentAttemptItem, RecentEssayItem,
    StreakStats, StudentAnalyticsResponse, SubjectMasteryRow, SubjectWeakness,
)


def _clamp(val: float) -> int:
    return max(0, min(100, round(val)))


def _build_forecast(quiz_scores: list[int], slope: float | None, intercept: float | None) -> PaceForecast | None:
    """Turn SQL `REGR_SLOPE` and `REGR_INTERCEPT` into a clamped forecast horizon of +2."""
    n = len(quiz_scores)
    if n < 2 or slope is None or intercept is None:
        return None
    line = [_clamp(slope * i + intercept) for i in range(n + 2)]
    return PaceForecast(slope=float(slope), projected_next=line[n], forecast_line=line)


class AnalyticsRepository:
    """Executes read-only PostgreSQL 19 analytical queries directly into Pydantic contracts."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_roster(self) -> list[StudentRosterItem]:
        """Compute per-student scores, z-scores, at-risk flag, and activity in one SQL pass."""
        rows = (await self.session.execute(STUDENT_ROSTER_SQL)).mappings().all()
        return [StudentRosterItem(**row) for row in rows]

    async def _fetch_series(
        self, uid: int | None
    ) -> tuple[list[SubjectMasteryRow], list[int], list[int], PaceForecast | None, list[HeatmapDay]]:
        params: dict[str, int] | None = {"uid": uid} if uid is not None else None
        sub_sql, tr_sql, heat_sql = (
            (STUDENT_SUBJECTS_SQL, STUDENT_TREND_SQL, STUDENT_HEATMAP_SQL)
            if uid is not None
            else (ADMIN_SUBJECTS_SQL, ADMIN_TREND_SQL, ADMIN_HEATMAP_SQL)
        )
        sub_rows = (await self.session.execute(sub_sql, params)).mappings().all()
        trend_row = (await self.session.execute(tr_sql, params)).mappings().one()
        heat_rows = (await self.session.execute(heat_sql, params)).mappings().all()
        q_scores = list(trend_row["quiz_scores"] or [])
        forecast = _build_forecast(q_scores, trend_row["slope"], trend_row["intercept"])
        return (
            [SubjectMasteryRow(**r) for r in sub_rows],
            q_scores,
            list(trend_row["essay_scores"] or []),
            forecast,
            [HeatmapDay(**r) for r in heat_rows],
        )

    async def get_student_analytics(self, user_id: int) -> StudentAnalyticsResponse:
        """Build complete student analytics directly from SQL aggregations."""
        s = (await self.session.execute(STUDENT_STATS_AND_STREAK_SQL, {"uid": user_id})).mappings().one()
        att_rows = (await self.session.execute(STUDENT_RECENT_ATTEMPTS_SQL, {"uid": user_id})).mappings().all()
        ess_rows = (await self.session.execute(STUDENT_RECENT_ESSAYS_SQL, {"uid": user_id})).mappings().all()
        subjects, q_scores, e_scores, forecast, heatmap = await self._fetch_series(user_id)
        sorted_scores = list(s["sorted_scores"] or [])
        m = len(sorted_scores)
        median_pct = (sorted_scores[(m - 1) // 2] + sorted_scores[m // 2] + 1) // 2 if m else None
        weakest = min(subjects, key=lambda r: r.combined_avg) if subjects else None
        return StudentAnalyticsResponse(
            quiz_count=s["quiz_count"],
            avg_quiz_pct=s["avg_quiz_pct"],
            essay_count=s["essay_count"],
            avg_essay_pct=s["avg_essay_pct"],
            median_pct=median_pct,
            std_dev_pct=s["std_dev_pct"] if m > 0 else None,
            streak=StreakStats(current_streak=s["current_streak"], active_days=s["active_days"]),
            forecast=forecast,
            weakest_subject=SubjectWeakness(subject=weakest.subject, avg=weakest.combined_avg) if weakest else None,
            subjects=subjects,
            trend_quiz_scores=q_scores,
            trend_essay_scores=e_scores,
            heatmap=heatmap,
            recent_attempts=[RecentAttemptItem(**r) for r in att_rows],
            recent_essays=[RecentEssayItem(**r) for r in ess_rows],
            sorted_scores=sorted_scores,
        )

    async def get_admin_analytics(self) -> AdminAnalyticsResponse:
        """Build cohort analytics in SQL without downloading student PII rows."""
        sm = (await self.session.execute(ADMIN_SUMMARY_SQL)).mappings().one()
        rl = (await self.session.execute(ADMIN_ROSTER_ROLLUP_SQL)).mappings().one()
        diff_rows = (await self.session.execute(ADMIN_DIFFICULTY_SQL)).mappings().all()
        feed_rows = (await self.session.execute(ADMIN_RECENT_FEED_SQL)).mappings().all()
        subjects, q_scores, e_scores, forecast, heatmap = await self._fetch_series(None)
        return AdminAnalyticsResponse(
            catalog=CatalogCounts(materials=sm["mat_total"], quizzes=sm["quiz_total"], prompts=sm["prompt_total"]),
            kpis=CohortKpis(
                total_students=rl["total_students"],
                active_students=rl["active_students"],
                total_attempts=sm["total_attempts"],
                avg_quiz_pct=sm["avg_quiz_pct"],
                total_essays=sm["total_essays"],
                avg_essay_pct=sm["avg_essay_pct"],
                pass_rate_pct=sm["pass_rate_pct"],
                at_risk_count=rl["at_risk_count"],
                median_pct=sm["median_pct"],
                iqr_pct=sm["iqr_pct"],
                std_dev_pct=sm["std_dev_pct"],
                quiz_essay_correlation=rl["quiz_essay_correlation"],
                tier_counts=TierCounts(
                    needs_focus=rl["needs_focus"],
                    developing=rl["developing"],
                    ready=rl["ready"],
                    honors=rl["honors"],
                ),
            ),
            forecast=forecast,
            histogram=list(sm["histogram"] or [0, 0, 0, 0, 0, 0]),
            scatter=[ScatterPoint(**pt) for pt in rl["scatter"]],
            subjects=subjects,
            trend_quiz_scores=q_scores,
            trend_essay_scores=e_scores,
            heatmap=heatmap,
            difficulty_matrix=[DifficultyMatrixRow(**r) for r in diff_rows],
            recent_feed=[CohortActivityItem(**r) for r in feed_rows],
        )
