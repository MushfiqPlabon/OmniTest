"""Pydantic schemas for institutional cohort analytics and student roster."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.modules.analytics.schemas import HeatmapDay, PaceForecast, SubjectMasteryRow


class TierCounts(BaseModel):
    """Student readiness tier breakdown."""

    needs_focus: int
    developing: int
    ready: int
    honors: int


class CohortKpis(BaseModel):
    """Institutional cohort headline statistics."""

    total_students: int
    active_students: int
    total_attempts: int
    avg_quiz_pct: int | None
    total_essays: int
    avg_essay_pct: int | None
    pass_rate_pct: int | None
    at_risk_count: int
    median_pct: int | None
    iqr_pct: int | None
    std_dev_pct: float | None
    quiz_essay_correlation: float | None
    tier_counts: TierCounts


class DifficultyMatrixRow(BaseModel):
    """Subject x Difficulty cohort calibration row."""

    subject: str
    easy_avg: int | None
    easy_count: int
    medium_avg: int | None
    medium_count: int
    hard_avg: int | None
    hard_count: int


class CohortActivityItem(BaseModel):
    """Unified quiz/essay recent activity entry for admins."""

    id: str
    user_id: int
    student_name: str
    kind: Literal["quiz", "essay"]
    title: str
    subject: str
    pct: int
    date: datetime


class ScatterPoint(BaseModel):
    """Paired (quiz_avg, essay_avg) point for cohort scatter plot."""

    x: int
    y: int


class CatalogCounts(BaseModel):
    """Exact total counts of curriculum items."""

    materials: int
    quizzes: int
    prompts: int


class AdminAnalyticsResponse(BaseModel):
    """Full SQL-computed institutional cohort analytics payload."""

    catalog: CatalogCounts
    kpis: CohortKpis
    forecast: PaceForecast | None
    histogram: list[int]
    scatter: list[ScatterPoint]
    subjects: list[SubjectMasteryRow]
    trend_quiz_scores: list[int]
    trend_essay_scores: list[int]
    heatmap: list[HeatmapDay]
    difficulty_matrix: list[DifficultyMatrixRow]
    recent_feed: list[CohortActivityItem]


class StudentRosterItem(BaseModel):
    """Single enrolled student row with server-computed averages and z-score."""

    id: int
    email: str
    full_name: str
    is_active: bool
    created_at: datetime
    quiz_count: int
    quiz_avg: int | None
    essay_count: int
    essay_avg: int | None
    overall_avg: int | None
    z_score: float
    at_risk: bool
    last_activity: datetime | None
