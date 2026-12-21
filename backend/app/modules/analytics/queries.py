"""Single-RTT PostgreSQL 19 cohort analytics and student roster queries."""

from sqlalchemy import TextClause, text

from app.modules.analytics.queries_shared import roster_win_cte, series_ctes, sql_pct

STUDENT_ROSTER_SQL = text(f"""
WITH {roster_win_cte()}
SELECT id, email, full_name, is_active, created_at, quiz_count, quiz_avg, essay_count, essay_avg,
       overall_avg, z_score, at_risk, last_activity
FROM win ORDER BY overall_avg DESC NULLS LAST, id DESC
""")


def _build_admin_analytics_sql() -> TextClause:
    return text(f"""
WITH {roster_win_cte()},
qa AS MATERIALIZED (
    SELECT qa.id, qa.user_id, qa.quiz_id, qa.completed_at, (qa.completed_at AT TIME ZONE 'UTC')::date AS d,
           {sql_pct("qa.score", "qa.max_score")} AS pct,
           LOWER(COALESCE(NULLIF(TRIM(q.subject), ''), 'general')) AS subject,
           COALESCE(q.title, 'Quiz #' || qa.quiz_id) AS title,
           COALESCE(q.subject, 'general') AS raw_subject, q.difficulty, s.full_name AS student_name
    FROM quiz_attempts qa JOIN stu s ON s.id = qa.user_id LEFT JOIN quizzes q ON q.id = qa.quiz_id
),
es AS MATERIALIZED (
    SELECT es.id, es.user_id, es.prompt_id, es.created_at, (es.created_at AT TIME ZONE 'UTC')::date AS d,
           {sql_pct("es.score", "es.max_score")} AS pct,
           LOWER(COALESCE(NULLIF(TRIM(ep.subject), ''), 'writing')) AS subject,
           COALESCE(ep.subject, 'writing') AS raw_subject, s.full_name AS student_name
    FROM essays es JOIN stu s ON s.id = es.user_id LEFT JOIN essay_prompts ep ON ep.id = es.prompt_id
),
all_scores AS (SELECT pct, 'quiz'::text AS kind FROM qa UNION ALL SELECT pct, 'essay'::text AS kind FROM es),
agg AS (
    SELECT COUNT(*) FILTER (WHERE kind = 'quiz')::int AS total_attempts,
           ROUND(AVG(pct) FILTER (WHERE kind = 'quiz'))::int AS avg_quiz_pct,
           COUNT(*) FILTER (WHERE kind = 'essay')::int AS total_essays,
           ROUND(AVG(pct) FILTER (WHERE kind = 'essay'))::int AS avg_essay_pct,
           ROUND(AVG(CASE WHEN pct >= 70 THEN 100.0 ELSE 0.0 END))::int AS pass_rate_pct,
           PERCENTILE_CONT(ARRAY[0.25, 0.5, 0.75]) WITHIN GROUP (ORDER BY pct) AS qtiles,
           ROUND(STDDEV_POP(pct)::numeric, 1)::float8 AS std_dev_pct,
           ARRAY[
               COUNT(*) FILTER (WHERE pct < 50)::int, COUNT(*) FILTER (WHERE pct >= 50 AND pct < 60)::int,
               COUNT(*) FILTER (WHERE pct >= 60 AND pct < 70)::int, COUNT(*) FILTER (WHERE pct >= 70 AND pct < 80)::int,
               COUNT(*) FILTER (WHERE pct >= 80 AND pct < 90)::int, COUNT(*) FILTER (WHERE pct >= 90)::int
           ] AS histogram
    FROM all_scores
),
rollup AS (
    SELECT COUNT(*)::int AS total_students, COUNT(*) FILTER (WHERE is_active)::int AS active_students,
           COUNT(*) FILTER (WHERE at_risk)::int AS at_risk_count,
           COUNT(*) FILTER (WHERE overall_avg < 60)::int AS needs_focus,
           COUNT(*) FILTER (WHERE overall_avg >= 60 AND overall_avg < 75)::int AS developing,
           COUNT(*) FILTER (WHERE overall_avg >= 75 AND overall_avg < 90)::int AS ready,
           COUNT(*) FILTER (WHERE overall_avg >= 90)::int AS honors,
           ROUND(CORR(quiz_avg, essay_avg)::numeric, 2)::float8 AS quiz_essay_correlation,
           COALESCE(JSON_AGG(JSON_BUILD_OBJECT('x', quiz_avg, 'y', essay_avg))
                    FILTER (WHERE quiz_avg IS NOT NULL AND essay_avg IS NOT NULL), '[]'::json) AS scatter
    FROM win
),
diff_rows AS (
    SELECT raw_subject AS subject,
           ROUND(AVG(pct) FILTER (WHERE difficulty = 'easy'))::int AS easy_avg, COUNT(*) FILTER (WHERE difficulty = 'easy')::int AS easy_count,
           ROUND(AVG(pct) FILTER (WHERE difficulty = 'medium'))::int AS medium_avg, COUNT(*) FILTER (WHERE difficulty = 'medium')::int AS medium_count,
           ROUND(AVG(pct) FILTER (WHERE difficulty = 'hard'))::int AS hard_avg, COUNT(*) FILTER (WHERE difficulty = 'hard')::int AS hard_count
    FROM qa GROUP BY raw_subject ORDER BY raw_subject ASC
),
feed_rows AS (
    (SELECT 'q-' || id AS id, user_id, student_name, 'quiz'::text AS kind, title, raw_subject AS subject, pct, completed_at AS date
     FROM qa ORDER BY completed_at DESC LIMIT 10)
    UNION ALL
    (SELECT 'e-' || id AS id, user_id, student_name, 'essay'::text AS kind, 'Essay Prompt #' || prompt_id AS title, raw_subject AS subject, pct, created_at AS date
     FROM es ORDER BY created_at DESC LIMIT 10)
    ORDER BY date DESC LIMIT 10
),
{series_ctes()}
SELECT JSON_BUILD_OBJECT(
    'catalog', JSON_BUILD_OBJECT(
        'materials', (SELECT COUNT(*)::int FROM study_materials),
        'quizzes', (SELECT COUNT(*)::int FROM quizzes),
        'prompts', (SELECT COUNT(*)::int FROM essay_prompts)
    ),
    'kpis', JSON_BUILD_OBJECT(
        'total_students', r.total_students, 'active_students', r.active_students,
        'total_attempts', a.total_attempts, 'avg_quiz_pct', a.avg_quiz_pct,
        'total_essays', a.total_essays, 'avg_essay_pct', a.avg_essay_pct,
        'pass_rate_pct', a.pass_rate_pct, 'at_risk_count', r.at_risk_count,
        'median_pct', ROUND(a.qtiles[2])::int, 'iqr_pct', (ROUND(a.qtiles[3]) - ROUND(a.qtiles[1]))::int,
        'std_dev_pct', a.std_dev_pct, 'quiz_essay_correlation', r.quiz_essay_correlation,
        'tier_counts', JSON_BUILD_OBJECT(
            'needs_focus', r.needs_focus, 'developing', r.developing, 'ready', r.ready, 'honors', r.honors
        )
    ),
    'histogram', a.histogram, 'scatter', r.scatter,
    'subjects', COALESCE((SELECT JSON_AGG(ROW_TO_JSON(sub_rows)) FROM sub_rows), '[]'::json),
    'trend_quiz_scores', qt.quiz_scores, 'trend_essay_scores', et.essay_scores,
    'slope', qt.slope, 'intercept', qt.intercept,
    'heatmap', COALESCE((SELECT JSON_AGG(ROW_TO_JSON(heat_rows)) FROM heat_rows), '[]'::json),
    'difficulty_matrix', COALESCE((SELECT JSON_AGG(ROW_TO_JSON(diff_rows)) FROM diff_rows), '[]'::json),
    'recent_feed', COALESCE((SELECT JSON_AGG(ROW_TO_JSON(feed_rows)) FROM feed_rows), '[]'::json)
) AS payload
FROM agg a CROSS JOIN rollup r CROSS JOIN q_trend qt CROSS JOIN e_trend et
""")


ADMIN_ANALYTICS_SQL = _build_admin_analytics_sql()
