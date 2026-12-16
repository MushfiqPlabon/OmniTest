"""PostgreSQL 19 analytical SQL queries (CTEs, window functions, single-pass aggregates)."""

from sqlalchemy import text

_STUDENT_PCT_CTE = """
WITH stu AS MATERIALIZED (
    SELECT u.id, u.email, u.full_name, u.is_active, u.created_at
    FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'student'
),
q AS (
    SELECT qa.user_id, COUNT(*)::int AS q_cnt,
           SUM(CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score) ELSE 0 END)::numeric AS q_sum,
           MAX(qa.completed_at) AS q_last
    FROM quiz_attempts qa JOIN stu s ON s.id = qa.user_id GROUP BY qa.user_id
),
e AS (
    SELECT es.user_id, COUNT(*)::int AS e_cnt,
           SUM(CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score) ELSE 0 END)::numeric AS e_sum,
           MAX(es.created_at) AS e_last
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
           END AS z_score
    FROM joined
)
"""

STUDENT_ROSTER_SQL = text(_STUDENT_PCT_CTE + """
SELECT id, email, full_name, is_active, created_at, quiz_count, quiz_avg, essay_count, essay_avg,
       overall_avg, z_score, (overall_avg IS NOT NULL AND (overall_avg < 60 OR z_score <= -1.0)) AS at_risk, last_activity
FROM win ORDER BY overall_avg DESC NULLS LAST, id DESC
""")

ADMIN_ROSTER_ROLLUP_SQL = text(_STUDENT_PCT_CTE + """
SELECT COUNT(*)::int AS total_students,
       COUNT(*) FILTER (WHERE is_active)::int AS active_students,
       COUNT(*) FILTER (WHERE overall_avg IS NOT NULL AND (overall_avg < 60 OR z_score <= -1.0))::int AS at_risk_count,
       COUNT(*) FILTER (WHERE overall_avg < 60)::int AS needs_focus,
       COUNT(*) FILTER (WHERE overall_avg >= 60 AND overall_avg < 75)::int AS developing,
       COUNT(*) FILTER (WHERE overall_avg >= 75 AND overall_avg < 90)::int AS ready,
       COUNT(*) FILTER (WHERE overall_avg >= 90)::int AS honors,
       ROUND(CORR(quiz_avg, essay_avg)::numeric, 2)::float8 AS quiz_essay_correlation,
       COALESCE(JSON_AGG(JSON_BUILD_OBJECT('x', quiz_avg, 'y', essay_avg)) FILTER (WHERE quiz_avg IS NOT NULL AND essay_avg IS NOT NULL), '[]'::json) AS scatter
FROM win
""")

ADMIN_SUMMARY_SQL = text("""
WITH all_scores AS (
    SELECT CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score)::int ELSE 0 END AS pct, 'quiz'::text AS kind
    FROM quiz_attempts qa JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
    UNION ALL
    SELECT CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score)::int ELSE 0 END AS pct, 'essay'::text AS kind
    FROM essays es JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
),
agg AS (
    SELECT COUNT(*) FILTER (WHERE kind = 'quiz')::int AS total_attempts,
           ROUND(AVG(pct) FILTER (WHERE kind = 'quiz'))::int AS avg_quiz_pct,
           COUNT(*) FILTER (WHERE kind = 'essay')::int AS total_essays,
           ROUND(AVG(pct) FILTER (WHERE kind = 'essay'))::int AS avg_essay_pct,
           ROUND(AVG(CASE WHEN pct >= 70 THEN 100.0 ELSE 0.0 END))::int AS pass_rate_pct,
           PERCENTILE_CONT(ARRAY[0.25, 0.5, 0.75]) WITHIN GROUP (ORDER BY pct) AS qtiles,
           ROUND(STDDEV_POP(pct)::numeric, 1)::float8 AS std_dev_pct,
           ARRAY[
               COUNT(*) FILTER (WHERE pct < 50)::int,
               COUNT(*) FILTER (WHERE pct >= 50 AND pct < 60)::int,
               COUNT(*) FILTER (WHERE pct >= 60 AND pct < 70)::int,
               COUNT(*) FILTER (WHERE pct >= 70 AND pct < 80)::int,
               COUNT(*) FILTER (WHERE pct >= 80 AND pct < 90)::int,
               COUNT(*) FILTER (WHERE pct >= 90)::int
           ] AS histogram
    FROM all_scores
)
SELECT (SELECT COUNT(*)::int FROM study_materials) AS mat_total,
       (SELECT COUNT(*)::int FROM quizzes) AS quiz_total,
       (SELECT COUNT(*)::int FROM essay_prompts) AS prompt_total,
       a.total_attempts, a.avg_quiz_pct, a.total_essays, a.avg_essay_pct, a.pass_rate_pct,
       ROUND(a.qtiles[2])::int AS median_pct,
       (ROUND(a.qtiles[3]) - ROUND(a.qtiles[1]))::int AS iqr_pct,
       a.std_dev_pct, a.histogram
FROM agg a
""")

ADMIN_DIFFICULTY_SQL = text("""
SELECT q.subject,
       ROUND(AVG(CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END) FILTER (WHERE q.difficulty='easy'))::int AS easy_avg,
       COUNT(*) FILTER (WHERE q.difficulty='easy')::int AS easy_count,
       ROUND(AVG(CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END) FILTER (WHERE q.difficulty='medium'))::int AS medium_avg,
       COUNT(*) FILTER (WHERE q.difficulty='medium')::int AS medium_count,
       ROUND(AVG(CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END) FILTER (WHERE q.difficulty='hard'))::int AS hard_avg,
       COUNT(*) FILTER (WHERE q.difficulty='hard')::int AS hard_count
FROM quiz_attempts qa
JOIN quizzes q ON q.id = qa.quiz_id
JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
GROUP BY q.subject ORDER BY q.subject ASC
""")

ADMIN_RECENT_FEED_SQL = text("""
(SELECT 'q-' || qa.id AS id, qa.user_id, u.full_name AS student_name, 'quiz'::text AS kind,
        COALESCE(q.title, 'Quiz #' || qa.quiz_id) AS title, COALESCE(q.subject, 'general') AS subject,
        CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score)::int ELSE 0 END AS pct,
        qa.completed_at AS date
 FROM quiz_attempts qa JOIN quizzes q ON q.id = qa.quiz_id
 JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
 ORDER BY qa.completed_at DESC LIMIT 10)
UNION ALL
(SELECT 'e-' || es.id AS id, es.user_id, u.full_name AS student_name, 'essay'::text AS kind,
        'Essay Prompt #' || es.prompt_id AS title, COALESCE(ep.subject, 'writing') AS subject,
        CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score)::int ELSE 0 END AS pct,
        es.created_at AS date
 FROM essays es JOIN essay_prompts ep ON ep.id = es.prompt_id
 JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
 ORDER BY es.created_at DESC LIMIT 10)
ORDER BY date DESC LIMIT 10
""")
