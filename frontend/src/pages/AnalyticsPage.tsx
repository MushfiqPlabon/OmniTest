import { Award, CheckCircle2, PenTool, TrendingUp } from "@lucide/solid";
import { createMemo, isPending, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ActivityHeatmap } from "@/components/analytics/ActivityHeatmap";
import { buildSubjectConfig, buildSubjectRadarConfig, buildTrendConfig } from "@/components/analytics/chartConfigs";
import { ReadinessInsights } from "@/components/analytics/ReadinessInsights";
import { RecentActivity } from "@/components/analytics/RecentActivity";
import { WhatIfSimulator } from "@/components/analytics/WhatIfSimulator";
import { KpiCard } from "@/components/KpiCard";
import { ScoreChart } from "@/components/ScoreChart";
import { AsyncBoundary, EmptyState } from "@/components/States";

const pctLabel = (v: number | null) => (v !== null ? `${v}%` : "—");

export function AnalyticsPage() {
  const analytics = createMemo(async () => unwrap(api.GET("/api/v1/analytics/me")));

  return (
    <div class="space-y-6">
      <div>
        <h1 id="page-heading" tabindex="-1" class="text-2xl font-bold tracking-tight text-ink focus:outline-none">
          Readiness Analytics
        </h1>
        <p class="text-sm text-muted">
          Track quiz accuracy, essay rubric progress, and simulate your score trajectory.
        </p>
      </div>

      <AsyncBoundary label="Loading performance analytics…" rows={4} onRetry={() => void refresh(analytics)}>
        <Show
          when={analytics().quiz_count > 0 || analytics().essay_count > 0}
          fallback={
            <EmptyState
              title="No graded activity yet"
              message="Complete a practice quiz or submit an essay to see score trends and subject averages."
            />
          }
        >
          <div class={["space-y-6", isPending(() => analytics()) ? "opacity-70 transition-opacity" : ""]}>
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Quizzes Taken"
                value={analytics().quiz_count}
                icon={<CheckCircle2 class="h-4 w-4 text-brand" />}
              />
              <KpiCard
                label="Avg Quiz Score"
                value={pctLabel(analytics().avg_quiz_pct)}
                icon={<TrendingUp class="h-4 w-4 text-brand" />}
              />
              <KpiCard
                label="Essays Graded"
                value={analytics().essay_count}
                icon={<PenTool class="h-4 w-4 text-brand" />}
              />
              <KpiCard
                label="Avg Essay Score"
                value={pctLabel(analytics().avg_essay_pct)}
                icon={<Award class="h-4 w-4 text-brand" />}
              />
            </div>
            <ReadinessInsights data={analytics()} />
            <WhatIfSimulator sortedScores={analytics().sorted_scores} />
            <div class="grid gap-5 lg:grid-cols-3">
              <ScoreChart
                title="Score Trend & Forecast (%)"
                buildConfig={(isDark) =>
                  buildTrendConfig(
                    analytics().trend_quiz_scores,
                    analytics().trend_essay_scores,
                    analytics().forecast,
                    isDark,
                  )
                }
              />
              <ScoreChart
                title="Average by Subject (%)"
                buildConfig={(isDark) => buildSubjectConfig(analytics().subjects, isDark)}
              />
              <ScoreChart
                title="Subject Mastery Radar"
                buildConfig={(isDark) => buildSubjectRadarConfig(analytics().subjects, isDark)}
              />
            </div>
            <ActivityHeatmap days={analytics().heatmap} />
            <RecentActivity attempts={analytics().recent_attempts} essays={analytics().recent_essays} />
          </div>
        </Show>
      </AsyncBoundary>
    </div>
  );
}
