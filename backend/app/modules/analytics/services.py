"""Service assembling student & institutional analytics from PostgreSQL 19 aggregates."""

from statistics import StatisticsError, correlation

from app.modules.analytics.admin_schemas import (
    AdminAnalyticsResponse,
    CatalogCounts,
    CohortKpis,
    ScatterPoint,
    StudentRosterItem,
    TierCounts,
)
from app.modules.analytics.repositories import AnalyticsRepository
from app.modules.analytics.schemas import (
    StreakStats,
    StudentAnalyticsResponse,
    SubjectWeakness,
)


def _sample_pearson(pairs: list[tuple[int, int]]) -> float | None:
    """Compute Pearson correlation `r` via stdlib `statistics.correlation`."""
    if len(pairs) < 2:
        return None
    try:
        r = correlation([x for x, _ in pairs], [y for _, y in pairs])
        return round(r, 2)
    except StatisticsError:
        return None


class AnalyticsService:
    """Orchestrates SQL analytics responses without downloading raw attempt/essay tables."""

    def __init__(self, repo: AnalyticsRepository):
        self.repo = repo

    async def get_student_analytics(self, user_id: int) -> StudentAnalyticsResponse:
        """Return precomputed analytics for one student."""
        bundle = await self.repo.get_student_bundle(user_id)
        subjects, q_scores, e_scores, forecast, heatmap = await self.repo.get_shared_series(user_id)
        s = bundle["stats"]
        weakest = (
            min(subjects, key=lambda r: r.combined_avg)
            if subjects
            else None
        )
        return StudentAnalyticsResponse(
            quiz_count=s["quiz_count"],
            avg_quiz_pct=s["avg_quiz_pct"],
            essay_count=s["essay_count"],
            avg_essay_pct=s["avg_essay_pct"],
            median_pct=s["median_pct"],
            std_dev_pct=s["std_dev_pct"] if s["quiz_count"] + s["essay_count"] > 0 else None,
            streak=StreakStats(current_streak=s["current_streak"], active_days=s["active_days"]),
            forecast=forecast,
            weakest_subject=SubjectWeakness(subject=weakest.subject, avg=weakest.combined_avg) if weakest else None,
            subjects=subjects,
            trend_quiz_scores=q_scores,
            trend_essay_scores=e_scores,
            heatmap=heatmap,
            recent_attempts=bundle["recent_attempts"],
            recent_essays=bundle["recent_essays"],
            sorted_scores=list(s["sorted_scores"] or []),
        )

    async def get_student_roster(self) -> list[StudentRosterItem]:
        """Return full student directory with SQL window z-scores."""
        return await self.repo.get_roster()

    async def get_admin_analytics(self) -> AdminAnalyticsResponse:
        """Return uncapped institutional cohort overview computed in PostgreSQL."""
        roster = await self.repo.get_roster()
        bundle = await self.repo.get_admin_bundle()
        subjects, q_scores, e_scores, forecast, heatmap = await self.repo.get_shared_series(None)

        tiers = TierCounts(needs_focus=0, developing=0, ready=0, honors=0)
        scatter: list[ScatterPoint] = []
        pairs: list[tuple[int, int]] = []
        active_students = 0
        at_risk_count = 0

        for stu in roster:
            if stu.is_active:
                active_students += 1
            if stu.at_risk:
                at_risk_count += 1
            if stu.overall_avg is not None:
                if stu.overall_avg >= 90:
                    tiers.honors += 1
                elif stu.overall_avg >= 75:
                    tiers.ready += 1
                elif stu.overall_avg >= 60:
                    tiers.developing += 1
                else:
                    tiers.needs_focus += 1
            if stu.quiz_avg is not None and stu.essay_avg is not None:
                scatter.append(ScatterPoint(x=stu.quiz_avg, y=stu.essay_avg))
                pairs.append((stu.quiz_avg, stu.essay_avg))

        sm = bundle["summary"]
        return AdminAnalyticsResponse(
            catalog=CatalogCounts(materials=sm["mat_total"], quizzes=sm["quiz_total"], prompts=sm["prompt_total"]),
            kpis=CohortKpis(
                total_students=len(roster),
                active_students=active_students,
                total_attempts=sm["total_attempts"],
                avg_quiz_pct=sm["avg_quiz_pct"],
                total_essays=sm["total_essays"],
                avg_essay_pct=sm["avg_essay_pct"],
                pass_rate_pct=sm["pass_rate_pct"],
                at_risk_count=at_risk_count,
                median_pct=sm["median_pct"],
                iqr_pct=sm["iqr_pct"],
                std_dev_pct=sm["std_dev_pct"],
                quiz_essay_correlation=_sample_pearson(pairs),
                tier_counts=tiers,
            ),
            forecast=forecast,
            histogram=list(sm["histogram"] or [0, 0, 0, 0, 0, 0]),
            scatter=scatter,
            subjects=subjects,
            trend_quiz_scores=q_scores,
            trend_essay_scores=e_scores,
            heatmap=heatmap,
            difficulty_matrix=bundle["difficulty_matrix"],
            recent_feed=bundle["recent_feed"],
        )
