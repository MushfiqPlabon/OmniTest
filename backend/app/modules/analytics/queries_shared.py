"""Shared parameterized PostgreSQL analytical queries (student & cohort)."""

from sqlalchemy import Integer, bindparam, text

STUDENT_STATS_AND_STREAK_SQL = text("""
WITH all_scores AS (
    SELECT CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score)::int ELSE 0 END AS pct, 'quiz'::text AS kind
    FROM quiz_attempts WHERE user_id = :uid
    UNION ALL
    SELECT CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score)::int ELSE 0 END AS pct, 'essay'::text AS kind
    FROM essays WHERE user_id = :uid
),
days AS (
    SELECT DISTINCT (completed_at AT TIME ZONE 'UTC')::date AS d FROM quiz_attempts WHERE user_id = :uid
    UNION
    SELECT DISTINCT (created_at AT TIME ZONE 'UTC')::date AS d FROM essays WHERE user_id = :uid
),
numbered AS (
    SELECT d, d - (ROW_NUMBER() OVER (ORDER BY d ASC))::int AS grp FROM days
),
anchor AS (
    SELECT grp FROM numbered WHERE d >= ((NOW() AT TIME ZONE 'UTC')::date - 1) ORDER BY d DESC LIMIT 1
)
SELECT
    COALESCE((SELECT SUM(CASE WHEN kind='quiz' THEN 1 ELSE 0 END)::int FROM all_scores), 0) AS quiz_count,
    (SELECT ROUND(AVG(pct))::int FROM all_scores WHERE kind='quiz') AS avg_quiz_pct,
    COALESCE((SELECT SUM(CASE WHEN kind='essay' THEN 1 ELSE 0 END)::int FROM all_scores), 0) AS essay_count,
    (SELECT ROUND(AVG(pct))::int FROM all_scores WHERE kind='essay') AS avg_essay_pct,
    (SELECT ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY pct))::int FROM all_scores) AS median_pct,
    (SELECT CASE WHEN COUNT(*) >= 2 THEN ROUND(STDDEV_POP(pct)::numeric, 1)::float8 ELSE 0.0 END FROM all_scores) AS std_dev_pct,
    (SELECT COUNT(*)::int FROM days) AS active_days,
    COALESCE((SELECT COUNT(*)::int FROM numbered WHERE grp = (SELECT grp FROM anchor)), 0) AS current_streak,
    COALESCE((SELECT ARRAY_AGG(pct ORDER BY pct ASC) FROM all_scores), ARRAY[]::int[]) AS sorted_scores
""")

SUBJECTS_SQL = text("""
WITH q_sub AS (
    SELECT LOWER(COALESCE(NULLIF(TRIM(q.subject), ''), 'general')) AS subject,
           CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END AS pct
    FROM quiz_attempts qa JOIN quizzes q ON q.id = qa.quiz_id
    JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id
    WHERE (CAST(:uid AS integer) IS NULL AND r.name = 'student') OR qa.user_id = :uid
),
e_sub AS (
    SELECT LOWER(COALESCE(NULLIF(TRIM(ep.subject), ''), 'writing')) AS subject,
           CASE WHEN es.max_score > 0 THEN es.score * 100.0 / es.max_score ELSE 0 END AS pct
    FROM essays es JOIN essay_prompts ep ON ep.id = es.prompt_id
    JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id
    WHERE (CAST(:uid AS integer) IS NULL AND r.name = 'student') OR es.user_id = :uid
),
combined AS (
    SELECT subject, pct, 'q'::text AS kind FROM q_sub
    UNION ALL
    SELECT subject, pct, 'e'::text AS kind FROM e_sub
)
SELECT subject,
       ROUND(AVG(pct) FILTER (WHERE kind = 'q'))::int AS quiz_avg,
       ROUND(AVG(pct) FILTER (WHERE kind = 'e'))::int AS essay_avg,
       ROUND(AVG(pct))::int AS combined_avg
FROM combined GROUP BY subject ORDER BY subject ASC
""").bindparams(bindparam("uid", type_=Integer()))

TREND_AND_FORECAST_SQL = text("""
WITH latest_q AS (
    SELECT qa.completed_at, qa.id,
           CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score)::int ELSE 0 END AS pct
    FROM quiz_attempts qa
    JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id
    WHERE (CAST(:uid AS integer) IS NULL AND r.name = 'student') OR qa.user_id = :uid
    ORDER BY qa.completed_at DESC, qa.id DESC LIMIT 12
),
ordered_q AS (
    SELECT pct, (ROW_NUMBER() OVER (ORDER BY completed_at ASC, id ASC) - 1)::float8 AS x FROM latest_q
),
latest_e AS (
    SELECT es.created_at, es.id,
           CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score)::int ELSE 0 END AS pct
    FROM essays es
    JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id
    WHERE (CAST(:uid AS integer) IS NULL AND r.name = 'student') OR es.user_id = :uid
    ORDER BY es.created_at DESC, es.id DESC LIMIT 12
)
SELECT
    COALESCE((SELECT ARRAY_AGG(pct ORDER BY x ASC) FROM ordered_q), ARRAY[]::int[]) AS quiz_scores,
    COALESCE((SELECT ARRAY_AGG(pct ORDER BY created_at ASC, id ASC) FROM latest_e), ARRAY[]::int[]) AS essay_scores,
    (SELECT ROUND(REGR_SLOPE(pct, x)::numeric, 1)::float8 FROM ordered_q) AS slope,
    (SELECT REGR_INTERCEPT(pct, x)::float8 FROM ordered_q) AS intercept
""").bindparams(bindparam("uid", type_=Integer()))

HEATMAP_SQL = text("""
WITH acts AS (
    SELECT (qa.completed_at AT TIME ZONE 'UTC')::date AS d
    FROM quiz_attempts qa JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id
    WHERE (qa.completed_at AT TIME ZONE 'UTC')::date >= ((NOW() AT TIME ZONE 'UTC')::date - 83)
      AND ((CAST(:uid AS integer) IS NULL AND r.name = 'student') OR qa.user_id = :uid)
    UNION ALL
    SELECT (es.created_at AT TIME ZONE 'UTC')::date AS d
    FROM essays es JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id
    WHERE (es.created_at AT TIME ZONE 'UTC')::date >= ((NOW() AT TIME ZONE 'UTC')::date - 83)
      AND ((CAST(:uid AS integer) IS NULL AND r.name = 'student') OR es.user_id = :uid)
)
SELECT TO_CHAR(d, 'YYYY-MM-DD') AS date, COUNT(*)::int AS count
FROM acts GROUP BY d ORDER BY d ASC
""").bindparams(bindparam("uid", type_=Integer()))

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
""").bindparams(bindparam("uid", type_=Integer()))
