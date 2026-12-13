"""Pydantic schemas for SQL-computed student analytics and shared series models."""

from datetime import datetime

from pydantic import BaseModel


class HeatmapDay(BaseModel):
    """Single UTC calendar day submission count inside an 84-day window."""

    date: str
    count: int


class SubjectMasteryRow(BaseModel):
    """Per-subject average quiz, essay, and combined percentage."""

    subject: str
    quiz_avg: int | None
    essay_avg: int | None
    combined_avg: int


class PaceForecast(BaseModel):
    """Linear regression pace slope and projected upcoming quiz percentages."""

    slope: float
    projected_next: int
    forecast_line: list[int]


class StreakStats(BaseModel):
    """Consecutive UTC study-day streak and total active study days."""

    current_streak: int
    active_days: int


class SubjectWeakness(BaseModel):
    """Lowest-performing subject needing review."""

    subject: str
    avg: int


class RecentAttemptItem(BaseModel):
    """Compact recent quiz attempt row for analytics cards."""

    id: int
    quiz_id: int
    quiz_title: str | None
    quiz_subject: str | None
    score: int
    max_score: int
    percentage: int
    completed_at: datetime


class RecentEssayItem(BaseModel):
    """Compact recent graded essay row omitting large text blobs."""

    id: int
    prompt_id: int
    subject: str | None
    score: int
    max_score: int
    percentage: int
    created_at: datetime


class StudentAnalyticsResponse(BaseModel):
    """Full SQL-computed student dashboard analytics payload."""

    quiz_count: int
    avg_quiz_pct: int | None
    essay_count: int
    avg_essay_pct: int | None
    median_pct: int | None
    std_dev_pct: float | None
    streak: StreakStats
    forecast: PaceForecast | None
    weakest_subject: SubjectWeakness | None
    subjects: list[SubjectMasteryRow]
    trend_quiz_scores: list[int]
    trend_essay_scores: list[int]
    heatmap: list[HeatmapDay]
    recent_attempts: list[RecentAttemptItem]
    recent_essays: list[RecentEssayItem]
    sorted_scores: list[int]
