"""Typed repository bundle contracts for SQL analytics results."""

from dataclasses import dataclass
from typing import TypedDict

from app.modules.analytics.admin_schemas import CohortActivityItem, DifficultyMatrixRow
from app.modules.analytics.schemas import RecentAttemptItem, RecentEssayItem


class StudentStatsRow(TypedDict):
    """Typed SQL row returned by `STUDENT_STATS_AND_STREAK_SQL`."""

    quiz_count: int
    avg_quiz_pct: int | None
    essay_count: int
    avg_essay_pct: int | None
    median_pct: int | None
    std_dev_pct: float | None
    active_days: int
    current_streak: int
    sorted_scores: list[int] | None


class AdminSummaryRow(TypedDict):
    """Typed SQL row returned by `ADMIN_SUMMARY_SQL`."""

    mat_total: int
    quiz_total: int
    prompt_total: int
    total_attempts: int
    avg_quiz_pct: int | None
    total_essays: int
    avg_essay_pct: int | None
    pass_rate_pct: int | None
    median_pct: int | None
    iqr_pct: int | None
    std_dev_pct: float | None
    histogram: list[int] | None


@dataclass(frozen=True, slots=True)
class StudentBundle:
    """Typed container for single-student analytics SQL queries."""

    stats: StudentStatsRow
    recent_attempts: list[RecentAttemptItem]
    recent_essays: list[RecentEssayItem]


@dataclass(frozen=True, slots=True)
class AdminBundle:
    """Typed container for cohort-wide admin analytics SQL queries."""

    summary: AdminSummaryRow
    difficulty_matrix: list[DifficultyMatrixRow]
    recent_feed: list[CohortActivityItem]
