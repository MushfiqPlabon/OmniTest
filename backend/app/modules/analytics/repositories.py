"""Async PostgreSQL analytics repository executing single-RTT native SQL aggregations."""

from sqlalchemy import ColumnElement, Float, case, cast, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, Mapped
from sqlalchemy.sql.selectable import Subquery

from app.core.schemas import JsonDict
from app.modules.analytics.admin_schemas import AdminAnalyticsResponse, StudentRosterItem
from app.modules.analytics.queries import ADMIN_ANALYTICS_SQL, STUDENT_ROSTER_SQL
from app.modules.analytics.queries_shared import STUDENT_ANALYTICS_SQL
from app.modules.analytics.schemas import PaceForecast, StudentAnalyticsResponse
from app.modules.essays.models import Essay, EssayPrompt
from app.modules.quizzes.models import Quiz, QuizAttempt

_MAX_PCT = 100
_MIN_FORECAST_POINTS = 2


def _score_stats_subquery(
    model: type[QuizAttempt] | type[Essay],
    user_id: int,
    parent: tuple[InstrumentedAttribute[object], Mapped[str]],
    subject: str | None,
    prefix: str,
) -> Subquery:
    parent_rel, parent_subject_col = parent
    pct_expr: ColumnElement[float] = case(
        (model.max_score > 0, (cast(model.score, Float) / model.max_score) * _MAX_PCT), else_=0.0
    )
    stmt = select(func.count(model.id).label(f"{prefix}_count"), func.avg(pct_expr).label(f"{prefix}_avg")).where(
        model.user_id == user_id
    )
    if subject is not None:
        stmt = stmt.join(parent_rel).where(parent_subject_col == subject)
    return stmt.subquery()


async def fetch_student_progress_stats(
    session: AsyncSession, user_id: int, subject: str | None
) -> tuple[int, float | None, int, float | None]:
    """Fetch quiz and essay count/average for one student in a single SQL query."""
    q_sq = _score_stats_subquery(QuizAttempt, user_id, (QuizAttempt.quiz, Quiz.subject), subject, "q")
    e_sq = _score_stats_subquery(Essay, user_id, (Essay.prompt, EssayPrompt.subject), subject, "e")
    row = (await session.execute(select(q_sq.c.q_count, q_sq.c.q_avg, e_sq.c.e_count, e_sq.c.e_avg))).one()
    return (
        int(row[0] or 0),
        float(row[1]) if row[1] is not None else None,
        int(row[2] or 0),
        float(row[3]) if row[3] is not None else None,
    )


def _clamp_pct(val: float) -> int:
    return max(0, min(_MAX_PCT, round(val)))


def _attach_forecast(raw: object) -> JsonDict:
    data = dict(raw) if isinstance(raw, dict) else {}
    q_scores = list(data.get("trend_quiz_scores") or [])
    slope = data.pop("slope", None)
    intercept = data.pop("intercept", None)
    n = len(q_scores)
    forecast: JsonDict | None = None
    if n >= _MIN_FORECAST_POINTS and isinstance(slope, int | float) and isinstance(intercept, int | float):
        line = [_clamp_pct(float(slope) * i + float(intercept)) for i in range(n + 2)]
        forecast = PaceForecast(slope=float(slope), projected_next=line[n], forecast_line=line).model_dump()
    data["forecast"] = forecast
    return data


class AnalyticsRepository:
    """Executes single-RTT PostgreSQL 19 analytical queries directly into Pydantic contracts."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_roster(self) -> list[StudentRosterItem]:
        """Compute per-student scores, z-scores, at-risk flag, and activity in one SQL pass."""
        rows = (await self.session.execute(STUDENT_ROSTER_SQL)).mappings().all()
        return [StudentRosterItem(**row) for row in rows]

    async def get_student_analytics(self, user_id: int) -> StudentAnalyticsResponse:
        """Build complete student analytics in 1 SQL round-trip."""
        raw = (await self.session.execute(STUDENT_ANALYTICS_SQL, {"uid": user_id})).scalar_one()
        return StudentAnalyticsResponse.model_validate(_attach_forecast(raw))

    async def get_admin_analytics(self) -> AdminAnalyticsResponse:
        """Build cohort analytics in 1 SQL round-trip without downloading student PII rows."""
        raw = (await self.session.execute(ADMIN_ANALYTICS_SQL)).scalar_one()
        return AdminAnalyticsResponse.model_validate(_attach_forecast(raw))

    async def get_progress_export_rows(self, user_id: int) -> list[tuple[str, str, str, int, int, str]]:
        """Fetch unified graded quiz + essay rows for CSV export in 1 SQL query."""
        q_stmt = (
            select(
                literal("quiz").label("kind"),
                Quiz.subject,
                Quiz.title,
                QuizAttempt.score,
                QuizAttempt.max_score,
                QuizAttempt.completed_at.label("recorded_at"),
            )
            .join(QuizAttempt.quiz)
            .where(QuizAttempt.user_id == user_id)
        )
        e_stmt = (
            select(
                literal("essay").label("kind"),
                EssayPrompt.subject,
                EssayPrompt.topic.label("title"),
                Essay.score,
                Essay.max_score,
                Essay.created_at.label("recorded_at"),
            )
            .join(Essay.prompt)
            .where(Essay.user_id == user_id)
        )
        combined = union_all(q_stmt, e_stmt).subquery()
        stmt = select(
            combined.c.kind, combined.c.subject, combined.c.title,
            combined.c.score, combined.c.max_score, combined.c.recorded_at,
        ).order_by(combined.c.recorded_at.desc())
        rows = (await self.session.execute(stmt)).all()
        return [(str(r[0]), str(r[1]), str(r[2]), int(r[3]), int(r[4]), r[5].isoformat()) for r in rows]
