"""Shared parameterized PostgreSQL analytical queries (sargable student & cohort variants)."""

from sqlalchemy import TextClause, text

STUDENT_STATS_AND_STREAK_SQL = text("""
WITH all_scores AS (
    SELECT CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score)::int ELSE 0 END AS pct,
           'quiz'::text AS kind, (completed_at AT TIME ZONE 'UTC')::date AS d
    FROM quiz_attempts WHERE user_id = :uid
    UNION ALL
    SELECT CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score)::int ELSE 0 END AS pct,
           'essay'::text AS kind, (created_at AT TIME ZONE 'UTC')::date AS d
    FROM essays WHERE user_id = :uid
),
agg AS (
    SELECT COUNT(*) FILTER (WHERE kind = 'quiz')::int AS quiz_count,
           ROUND(AVG(pct) FILTER (WHERE kind = 'quiz'))::int AS avg_quiz_pct,
           COUNT(*) FILTER (WHERE kind = 'essay')::int AS essay_count,
           ROUND(AVG(pct) FILTER (WHERE kind = 'essay'))::int AS avg_essay_pct,
           CASE WHEN COUNT(*) >= 2 THEN ROUND(STDDEV_POP(pct)::numeric, 1)::float8 ELSE 0.0 END AS std_dev_pct,
           COALESCE(ARRAY_AGG(pct ORDER BY pct ASC), ARRAY[]::int[]) AS sorted_scores
    FROM all_scores
),
days AS (SELECT DISTINCT d FROM all_scores),
numbered AS (SELECT d, d - (ROW_NUMBER() OVER (ORDER BY d ASC))::int AS grp FROM days),
anchor AS (SELECT grp FROM numbered WHERE d >= ((NOW() AT TIME ZONE 'UTC')::date - 1) ORDER BY d DESC LIMIT 1)
SELECT a.quiz_count, a.avg_quiz_pct, a.essay_count, a.avg_essay_pct, a.std_dev_pct, a.sorted_scores,
       (SELECT COUNT(*)::int FROM days) AS active_days,
       COALESCE((SELECT COUNT(*)::int FROM numbered WHERE grp = (SELECT grp FROM anchor)), 0) AS current_streak
FROM agg a
""")


def _build_series(student_only: bool) -> tuple[TextClause, TextClause, TextClause]:
    """Generate clean student-indexed or cohort-wide SQL queries without `OR` index blockers."""
    q_join = "" if student_only else "JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'"
    e_join = "" if student_only else "JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'"
    q_where = "WHERE qa.user_id = :uid" if student_only else ""
    e_where = "WHERE es.user_id = :uid" if student_only else ""
    q_heat_and = "AND qa.user_id = :uid" if student_only else ""
    e_heat_and = "AND es.user_id = :uid" if student_only else ""

    subjects_sql = text(f"""
    WITH combined AS (
        SELECT LOWER(COALESCE(NULLIF(TRIM(q.subject), ''), 'general')) AS subject,
               CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END AS pct, 'q'::text AS kind
        FROM quiz_attempts qa JOIN quizzes q ON q.id = qa.quiz_id {q_join} {q_where}
        UNION ALL
        SELECT LOWER(COALESCE(NULLIF(TRIM(ep.subject), ''), 'writing')) AS subject,
               CASE WHEN es.max_score > 0 THEN es.score * 100.0 / es.max_score ELSE 0 END AS pct, 'e'::text AS kind
        FROM essays es JOIN essay_prompts ep ON ep.id = es.prompt_id {e_join} {e_where}
    )
    SELECT subject, ROUND(AVG(pct) FILTER (WHERE kind='q'))::int AS quiz_avg,
           ROUND(AVG(pct) FILTER (WHERE kind='e'))::int AS essay_avg, ROUND(AVG(pct))::int AS combined_avg
    FROM combined GROUP BY subject ORDER BY subject ASC
    """)

    trend_sql = text(f"""
    WITH latest_q AS (
        SELECT qa.completed_at, qa.id, CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score)::int ELSE 0 END AS pct
        FROM quiz_attempts qa {q_join} {q_where} ORDER BY qa.completed_at DESC, qa.id DESC LIMIT 12
    ),
    ordered_q AS (
        SELECT pct, (ROW_NUMBER() OVER (ORDER BY completed_at ASC, id ASC) - 1)::float8 AS x FROM latest_q
    ),
    q_stats AS (
        SELECT COALESCE(ARRAY_AGG(pct ORDER BY x ASC), ARRAY[]::int[]) AS quiz_scores,
               ROUND(REGR_SLOPE(pct, x)::numeric, 1)::float8 AS slope, REGR_INTERCEPT(pct, x)::float8 AS intercept
        FROM ordered_q
    ),
    latest_e AS (
        SELECT es.created_at, es.id, CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score)::int ELSE 0 END AS pct
        FROM essays es {e_join} {e_where} ORDER BY es.created_at DESC, es.id DESC LIMIT 12
    )
    SELECT qs.quiz_scores,
           COALESCE((SELECT ARRAY_AGG(pct ORDER BY created_at ASC, id ASC) FROM latest_e), ARRAY[]::int[]) AS essay_scores,
           qs.slope, qs.intercept
    FROM q_stats qs
    """)

    heatmap_sql = text(f"""
    WITH cutoff AS MATERIALIZED (
        SELECT (date_trunc('day', NOW() AT TIME ZONE 'UTC') - INTERVAL '83 days') AT TIME ZONE 'UTC' AS ts
    ),
    acts AS (
        SELECT (qa.completed_at AT TIME ZONE 'UTC')::date AS d
        FROM quiz_attempts qa CROSS JOIN cutoff c {q_join} WHERE qa.completed_at >= c.ts {q_heat_and}
        UNION ALL
        SELECT (es.created_at AT TIME ZONE 'UTC')::date AS d
        FROM essays es CROSS JOIN cutoff c {e_join} WHERE es.created_at >= c.ts {e_heat_and}
    )
    SELECT TO_CHAR(d, 'YYYY-MM-DD') AS date, COUNT(*)::int AS count FROM acts GROUP BY d ORDER BY d ASC
    """)
    return subjects_sql, trend_sql, heatmap_sql


STUDENT_SUBJECTS_SQL, STUDENT_TREND_SQL, STUDENT_HEATMAP_SQL = _build_series(student_only=True)
ADMIN_SUBJECTS_SQL, ADMIN_TREND_SQL, ADMIN_HEATMAP_SQL = _build_series(student_only=False)

STUDENT_RECENT_ATTEMPTS_SQL = text("""
SELECT qa.id, qa.quiz_id, q.title AS quiz_title, q.subject AS quiz_subject, qa.score, qa.max_score,
       CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score)::int ELSE 0 END AS percentage,
       qa.completed_at
FROM quiz_attempts qa LEFT JOIN quizzes q ON q.id = qa.quiz_id
WHERE qa.user_id = :uid ORDER BY qa.completed_at DESC, qa.id DESC LIMIT 5
""")

STUDENT_RECENT_ESSAYS_SQL = text("""
SELECT es.id, es.prompt_id, ep.subject, es.score, es.max_score,
       CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score)::int ELSE 0 END AS percentage,
       es.created_at
FROM essays es LEFT JOIN essay_prompts ep ON ep.id = es.prompt_id
WHERE es.user_id = :uid ORDER BY es.created_at DESC, es.id DESC LIMIT 5
""")
