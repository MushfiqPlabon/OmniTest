"""PostgreSQL 19 analytical SQL queries (CTEs, window functions, stats aggregates)."""

from sqlalchemy import text

STUDENT_ROSTER_SQL = text("""
WITH stu AS (
    SELECT u.id, u.email, u.full_name, u.is_active, u.created_at
    FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'student'
),
q AS (
    SELECT user_id, COUNT(*)::int AS q_cnt,
           SUM(CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score) ELSE 0 END)::numeric AS q_sum,
           ROUND(AVG(CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score) ELSE 0 END))::int AS q_avg,
           MAX(completed_at) AS q_last
    FROM quiz_attempts GROUP BY user_id
),
e AS (
    SELECT user_id, COUNT(*)::int AS e_cnt,
           SUM(CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score) ELSE 0 END)::numeric AS e_sum,
           ROUND(AVG(CASE WHEN max_score > 0 THEN ROUND(score * 100.0 / max_score) ELSE 0 END))::int AS e_avg,
           MAX(created_at) AS e_last
    FROM essays GROUP BY user_id
),
joined AS (
    SELECT s.id, s.email, s.full_name, s.is_active, s.created_at,
           COALESCE(q.q_cnt, 0) AS quiz_count, q.q_avg AS quiz_avg,
           COALESCE(e.e_cnt, 0) AS essay_count, e.e_avg AS essay_avg,
           CASE WHEN COALESCE(q.q_cnt, 0) + COALESCE(e.e_cnt, 0) > 0
                THEN ROUND((COALESCE(q.q_sum, 0) + COALESCE(e.e_sum, 0)) / (COALESCE(q.q_cnt, 0) + COALESCE(e.e_cnt, 0)))::int
           END AS overall_avg,
           NULLIF(GREATEST(COALESCE(q.q_last, '-infinity'::timestamptz), COALESCE(e.e_last, '-infinity'::timestamptz)), '-infinity'::timestamptz) AS last_activity
    FROM stu s
    LEFT JOIN q ON q.user_id = s.id
    LEFT JOIN e ON e.user_id = s.id
),
win AS (
    SELECT *, COUNT(overall_avg) OVER () AS scored_cnt,
           AVG(overall_avg) OVER () AS mean_avg,
           STDDEV_POP(overall_avg) OVER () AS sd_avg
    FROM joined
)
SELECT id, email, full_name, is_active, created_at, quiz_count, quiz_avg, essay_count, essay_avg, overall_avg,
       CASE WHEN scored_cnt >= 3 AND sd_avg > 0 AND overall_avg IS NOT NULL
            THEN ROUND(((overall_avg - mean_avg) / sd_avg)::numeric, 2)::float8
            ELSE 0.0
       END AS z_score,
       last_activity
FROM win
ORDER BY overall_avg DESC NULLS LAST, id DESC
""")

ADMIN_SUMMARY_SQL = text("""
WITH all_scores AS (
    SELECT CASE WHEN qa.max_score > 0 THEN ROUND(qa.score * 100.0 / qa.max_score)::int ELSE 0 END AS pct,
           'quiz'::text AS kind
    FROM quiz_attempts qa
    JOIN users u ON u.id = qa.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
    UNION ALL
    SELECT CASE WHEN es.max_score > 0 THEN ROUND(es.score * 100.0 / es.max_score)::int ELSE 0 END AS pct,
           'essay'::text AS kind
    FROM essays es
    JOIN users u ON u.id = es.user_id JOIN roles r ON r.id = u.role_id AND r.name = 'student'
),
hist AS (
    SELECT width_bucket(pct, ARRAY[50, 60, 70, 80, 90]) AS b, COUNT(*)::int AS cnt
    FROM all_scores GROUP BY b
)
SELECT
    (SELECT COUNT(*)::int FROM study_materials) AS mat_total,
    (SELECT COUNT(*)::int FROM quizzes) AS quiz_total,
    (SELECT COUNT(*)::int FROM essay_prompts) AS prompt_total,
    COALESCE((SELECT SUM(CASE WHEN kind='quiz' THEN 1 ELSE 0 END)::int FROM all_scores), 0) AS total_attempts,
    (SELECT ROUND(AVG(pct))::int FROM all_scores WHERE kind='quiz') AS avg_quiz_pct,
    COALESCE((SELECT SUM(CASE WHEN kind='essay' THEN 1 ELSE 0 END)::int FROM all_scores), 0) AS total_essays,
    (SELECT ROUND(AVG(pct))::int FROM all_scores WHERE kind='essay') AS avg_essay_pct,
    (SELECT ROUND(SUM(CASE WHEN pct >= 70 THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0))::int FROM all_scores) AS pass_rate_pct,
    (SELECT ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY pct))::int FROM all_scores) AS median_pct,
    (SELECT ROUND(PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY pct))::int
          - ROUND(PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY pct))::int FROM all_scores) AS iqr_pct,
    (SELECT ROUND(STDDEV_POP(pct)::numeric, 1)::float8 FROM all_scores) AS std_dev_pct,
    ARRAY[
        COALESCE((SELECT cnt FROM hist WHERE b = 0), 0),
        COALESCE((SELECT cnt FROM hist WHERE b = 1), 0),
        COALESCE((SELECT cnt FROM hist WHERE b = 2), 0),
        COALESCE((SELECT cnt FROM hist WHERE b = 3), 0),
        COALESCE((SELECT cnt FROM hist WHERE b = 4), 0),
        COALESCE((SELECT cnt FROM hist WHERE b = 5), 0)
    ] AS histogram
""")

ADMIN_DIFFICULTY_SQL = text("""
SELECT q.subject,
       ROUND(AVG(CASE WHEN q.difficulty='easy' THEN CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END END))::int AS easy_avg,
       COUNT(*) FILTER (WHERE q.difficulty='easy')::int AS easy_cnt,
       ROUND(AVG(CASE WHEN q.difficulty='medium' THEN CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END END))::int AS med_avg,
       COUNT(*) FILTER (WHERE q.difficulty='medium')::int AS med_cnt,
       ROUND(AVG(CASE WHEN q.difficulty='hard' THEN CASE WHEN qa.max_score > 0 THEN qa.score * 100.0 / qa.max_score ELSE 0 END END))::int AS hard_avg,
       COUNT(*) FILTER (WHERE q.difficulty='hard')::int AS hard_cnt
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
