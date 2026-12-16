"""Shared PostgreSQL 19 CTE fragments and single-RTT student analytics query."""

from sqlalchemy import TextClause, text


def sql_pct(score_col: str, max_col: str) -> str:
    """Canonical integer percentage SQL expression (`0..100`) shared by all analytics queries."""
    return f"CASE WHEN {max_col} > 0 THEN ROUND({score_col} * 100.0 / {max_col})::int ELSE 0 END"


def roster_win_cte() -> str:
    """Shared student roster CTE (`stu`, `q`, `e`, `joined`, `win`) computing z-scores and `at_risk` once."""
    return f"""
stu AS MATERIALIZED (
    SELECT u.id, u.email, u.full_name, u.is_active, u.created_at
    FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'student'
),
q AS (
    SELECT qa.user_id, COUNT(*)::int AS q_cnt,
           SUM({sql_pct("qa.score", "qa.max_score")})::numeric AS q_sum, MAX(qa.completed_at) AS q_last
    FROM quiz_attempts qa JOIN stu s ON s.id = qa.user_id GROUP BY qa.user_id
),
e AS (
    SELECT es.user_id, COUNT(*)::int AS e_cnt,
           SUM({sql_pct("es.score", "es.max_score")})::numeric AS e_sum, MAX(es.created_at) AS e_last
    FROM essays es JOIN stu s ON s.id = es.user_id GROUP BY es.user_id
),
joined AS (
    SELECT s.id, s.email, s.full_name, s.is_active, s.created_at,
           COALESCE(q.q_cnt, 0) AS quiz_count, ROUND(q.q_sum / q.q_cnt)::int AS quiz_avg,
           COALESCE(e.e_cnt, 0) AS essay_count, ROUND(e.e_sum / e.e_cnt)::int AS essay_avg,
           CASE WHEN COALESCE(q.q_cnt, 0) + COALESCE(e.e_cnt, 0) > 0
                THEN ROUND((COALESCE(q.q_sum, 0) + COALESCE(e.e_sum, 0)) / (COALESCE(q.q_cnt, 0) + COALESCE(e.e_cnt, 0)))::int
           END AS overall_avg,
           NULLIF(GREATEST(COALESCE(q.q_last, '-infinity'::timestamptz), COALESCE(e.e_last, '-infinity'::timestamptz)), '-infinity'::timestamptz) AS last_activity
    FROM stu s LEFT JOIN q ON q.user_id = s.id LEFT JOIN e ON e.user_id = s.id
),
win AS (
    SELECT *,
           CASE WHEN COUNT(overall_avg) OVER () >= 3 AND STDDEV_POP(overall_avg) OVER () > 0 AND overall_avg IS NOT NULL
                THEN ROUND(((overall_avg - AVG(overall_avg) OVER ()) / STDDEV_POP(overall_avg) OVER ())::numeric, 2)::float8
                ELSE 0.0
           END AS z_score,
           (overall_avg IS NOT NULL AND (
                overall_avg < 60
                OR (COUNT(overall_avg) OVER () >= 3 AND STDDEV_POP(overall_avg) OVER () > 0
                    AND ((overall_avg - AVG(overall_avg) OVER ()) / STDDEV_POP(overall_avg) OVER ()) <= -1.0)
           )) AS at_risk
    FROM joined
)"""


def series_ctes() -> str:
    """Shared `subjects`, `trend`, and `heatmap` CTEs operating on already-materialized `qa` and `es`."""
    return """
sub_rows AS (
    SELECT subject,
           ROUND(AVG(pct) FILTER (WHERE kind = 'q'))::int AS quiz_avg,
           ROUND(AVG(pct) FILTER (WHERE kind = 'e'))::int AS essay_avg,
           ROUND(AVG(pct))::int AS combined_avg
    FROM (SELECT subject, pct, 'q'::text AS kind FROM qa UNION ALL SELECT subject, pct, 'e'::text AS kind FROM es) c
    GROUP BY subject ORDER BY subject ASC
),
latest_q AS (
    SELECT completed_at, id, pct FROM qa ORDER BY completed_at DESC, id DESC LIMIT 12
),
ordered_q AS (
    SELECT pct, (ROW_NUMBER() OVER (ORDER BY completed_at ASC, id ASC) - 1)::float8 AS x FROM latest_q
),
q_trend AS (
    SELECT COALESCE(ARRAY_AGG(pct ORDER BY x ASC), ARRAY[]::int[]) AS quiz_scores,
           ROUND(REGR_SLOPE(pct, x)::numeric, 1)::float8 AS slope,
           REGR_INTERCEPT(pct, x)::float8 AS intercept
    FROM ordered_q
),
e_trend AS (
    SELECT COALESCE(ARRAY_AGG(pct ORDER BY created_at ASC, id ASC), ARRAY[]::int[]) AS essay_scores
    FROM (SELECT created_at, id, pct FROM es ORDER BY created_at DESC, id DESC LIMIT 12) t
),
heat_rows AS (
    SELECT TO_CHAR(d, 'YYYY-MM-DD') AS date, COUNT(*)::int AS count
    FROM (
        SELECT d FROM qa WHERE d >= ((NOW() AT TIME ZONE 'UTC')::date - 83)
        UNION ALL
        SELECT d FROM es WHERE d >= ((NOW() AT TIME ZONE 'UTC')::date - 83)
    ) h
    GROUP BY d ORDER BY d ASC
)"""


def _build_student_analytics_sql() -> TextClause:
    return text(f"""
WITH qa AS MATERIALIZED (
    SELECT qa.id, qa.quiz_id, q.title AS quiz_title, q.subject AS raw_subject,
           LOWER(COALESCE(NULLIF(TRIM(q.subject), ''), 'general')) AS subject,
           qa.score, qa.max_score, {sql_pct("qa.score", "qa.max_score")} AS pct,
           qa.completed_at, (qa.completed_at AT TIME ZONE 'UTC')::date AS d
    FROM quiz_attempts qa LEFT JOIN quizzes q ON q.id = qa.quiz_id WHERE qa.user_id = :uid
),
es AS MATERIALIZED (
    SELECT es.id, es.prompt_id, ep.subject AS raw_subject,
           LOWER(COALESCE(NULLIF(TRIM(ep.subject), ''), 'writing')) AS subject,
           es.score, es.max_score, {sql_pct("es.score", "es.max_score")} AS pct,
           es.created_at, (es.created_at AT TIME ZONE 'UTC')::date AS d
    FROM essays es LEFT JOIN essay_prompts ep ON ep.id = es.prompt_id WHERE es.user_id = :uid
),
all_scores AS (SELECT pct, 'quiz'::text AS kind, d FROM qa UNION ALL SELECT pct, 'essay'::text AS kind, d FROM es),
agg AS (
    SELECT COUNT(*) FILTER (WHERE kind = 'quiz')::int AS quiz_count,
           ROUND(AVG(pct) FILTER (WHERE kind = 'quiz'))::int AS avg_quiz_pct,
           COUNT(*) FILTER (WHERE kind = 'essay')::int AS essay_count,
           ROUND(AVG(pct) FILTER (WHERE kind = 'essay'))::int AS avg_essay_pct,
           ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY pct))::int AS median_pct,
           CASE WHEN COUNT(*) >= 2 THEN ROUND(STDDEV_POP(pct)::numeric, 1)::float8
                WHEN COUNT(*) = 1 THEN 0.0 END AS std_dev_pct,
           COALESCE(ARRAY_AGG(pct ORDER BY pct ASC), ARRAY[]::int[]) AS sorted_scores
    FROM all_scores
),
days AS (SELECT DISTINCT d FROM all_scores),
numbered AS (SELECT d, d - (ROW_NUMBER() OVER (ORDER BY d ASC))::int AS grp FROM days),
anchor AS (SELECT grp FROM numbered WHERE d >= ((NOW() AT TIME ZONE 'UTC')::date - 1) ORDER BY d DESC LIMIT 1),
{series_ctes()}
SELECT JSON_BUILD_OBJECT(
    'quiz_count', a.quiz_count, 'avg_quiz_pct', a.avg_quiz_pct,
    'essay_count', a.essay_count, 'avg_essay_pct', a.avg_essay_pct,
    'median_pct', a.median_pct, 'std_dev_pct', a.std_dev_pct, 'sorted_scores', a.sorted_scores,
    'streak', JSON_BUILD_OBJECT(
        'current_streak', COALESCE((SELECT COUNT(*)::int FROM numbered WHERE grp = (SELECT grp FROM anchor)), 0),
        'active_days', (SELECT COUNT(*)::int FROM days)
    ),
    'weakest_subject', (SELECT JSON_BUILD_OBJECT('subject', subject, 'avg', combined_avg) FROM sub_rows ORDER BY combined_avg ASC, subject ASC LIMIT 1),
    'subjects', COALESCE((SELECT JSON_AGG(ROW_TO_JSON(sub_rows)) FROM sub_rows), '[]'::json),
    'trend_quiz_scores', qt.quiz_scores, 'trend_essay_scores', et.essay_scores,
    'slope', qt.slope, 'intercept', qt.intercept,
    'heatmap', COALESCE((SELECT JSON_AGG(ROW_TO_JSON(heat_rows)) FROM heat_rows), '[]'::json),
    'recent_attempts', COALESCE((SELECT JSON_AGG(JSON_BUILD_OBJECT(
        'id', id, 'quiz_id', quiz_id, 'quiz_title', quiz_title, 'quiz_subject', raw_subject,
        'score', score, 'max_score', max_score, 'percentage', pct, 'completed_at', completed_at
    )) FROM (SELECT * FROM qa ORDER BY completed_at DESC, id DESC LIMIT 5) ra), '[]'::json),
    'recent_essays', COALESCE((SELECT JSON_AGG(JSON_BUILD_OBJECT(
        'id', id, 'prompt_id', prompt_id, 'subject', raw_subject,
        'score', score, 'max_score', max_score, 'percentage', pct, 'created_at', created_at
    )) FROM (SELECT * FROM es ORDER BY created_at DESC, id DESC LIMIT 5) re), '[]'::json)
) AS payload
FROM agg a CROSS JOIN q_trend qt CROSS JOIN e_trend et
""")


STUDENT_ANALYTICS_SQL = _build_student_analytics_sql()
