import { Award, CheckCircle2, PenTool, TrendingUp } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { createMemo, isPending, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ActivityHeatmap } from "@/components/analytics/ActivityHeatmap";
import { buildSubjectConfig, buildSubjectRadarConfig, buildTrendConfig } from "@/components/analytics/chartConfigs";
import { ReadinessInsights } from "@/components/analytics/ReadinessInsights";
import { RecentActivity } from "@/components/analytics/RecentActivity";
import { WhatIfSimulator } from "@/components/analytics/WhatIfSimulator";
import { ScoreChart } from "@/components/ScoreChart";
import { AsyncBoundary, EmptyState } from "@/components/States";
import { essayPercent } from "@/lib/stats";

const avgOf = (vals: number[]) => (vals.length ? `${Math.round(vals.reduce((s, n) => s + n, 0) / vals.length)}%` : "—");

function KpiCard(props: { label: string; value: string | number; icon: JSX.Element }) {
  return (
    <div class="reading-surface rounded-2xl p-4">
      <div class="flex items-center justify-between text-xs font-medium text-muted">
        <span>{props.label}</span>
        {props.icon}
      </div>
      <p class="mt-2 text-2xl font-bold tracking-tight text-ink tabular-nums">{props.value}</p>
    </div>
  );
}

export function AnalyticsPage() {
  const summary = createMemo(async () => {
    const [attempts, essays] = await Promise.all([
      unwrap(api.GET("/api/v1/quizzes/attempts/my", { params: { query: { limit: 50, offset: 0 } } })),
      unwrap(api.GET("/api/v1/essays/my", { params: { query: { limit: 50, offset: 0 } } })),
    ]);
    return { attempts, essays };
  });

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

      <AsyncBoundary label="Loading performance analytics…" rows={4} onRetry={() => void refresh(summary)}>
        <Show
          when={summary().attempts.length > 0 || summary().essays.length > 0}
          fallback={
            <EmptyState
              title="No graded activity yet"
              message="Complete a practice quiz or submit an essay to see score trends and subject averages."
            />
          }
        >
          <div class={["space-y-6", isPending(() => summary()) ? "opacity-70 transition-opacity" : ""]}>
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                label="Quizzes Taken"
                value={summary().attempts.length}
                icon={<CheckCircle2 class="h-4 w-4 text-brand" />}
              />
              <KpiCard
                label="Avg Quiz Score"
                value={avgOf(summary().attempts.map((a) => a.percentage))}
                icon={<TrendingUp class="h-4 w-4 text-brand" />}
              />
              <KpiCard
                label="Essays Graded"
                value={summary().essays.length}
                icon={<PenTool class="h-4 w-4 text-brand" />}
              />
              <KpiCard
                label="Avg Essay Score"
                value={avgOf(summary().essays.map(essayPercent))}
                icon={<Award class="h-4 w-4 text-brand" />}
              />
            </div>
            <ReadinessInsights attempts={summary().attempts} essays={summary().essays} />
            <WhatIfSimulator
              scores={[
                ...summary().attempts.map((a) => Math.round(a.percentage)),
                ...summary().essays.map(essayPercent),
              ]}
            />
            <div class="grid gap-5 lg:grid-cols-3">
              <ScoreChart
                title="Score Trend & Forecast (%)"
                buildConfig={(isDark) => buildTrendConfig(summary().attempts, summary().essays, isDark)}
              />
              <ScoreChart
                title="Average by Subject (%)"
                buildConfig={(isDark) => buildSubjectConfig(summary().attempts, summary().essays, isDark)}
              />
              <ScoreChart
                title="Subject Mastery Radar"
                buildConfig={(isDark) => buildSubjectRadarConfig(summary().attempts, summary().essays, isDark)}
              />
            </div>
            <ActivityHeatmap
              dates={[...summary().attempts.map((a) => a.completed_at), ...summary().essays.map((e) => e.created_at)]}
            />
            <RecentActivity attempts={summary().attempts} essays={summary().essays} />
          </div>
        </Show>
      </AsyncBoundary>
    </div>
  );
}
