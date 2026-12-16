import { Award, CheckCircle2, Download, Lock, PenTool, Sparkles, TrendingUp } from "@lucide/solid";
import { createMemo, refresh, Show } from "solid-js";
import { api, apiOrigin, getAuthToken, unwrap } from "@/api/client";
import { ActivityHeatmap } from "@/components/analytics/ActivityHeatmap";
import { buildSubjectConfig, buildSubjectRadarConfig, buildTrendConfig } from "@/components/analytics/chartConfigs";
import { ReadinessInsights } from "@/components/analytics/ReadinessInsights";
import { RecentActivity } from "@/components/analytics/RecentActivity";
import { WhatIfSimulator } from "@/components/analytics/WhatIfSimulator";
import { KpiCard } from "@/components/KpiCard";
import { PageHeader } from "@/components/PageHeader";
import { ScoreChart } from "@/components/ScoreChart";
import { AsyncBoundary, EmptyState } from "@/components/States";
import { downloadUrl, pctLabel } from "@/lib/format";
import { useAuth } from "@/state/auth";
import { useAsyncAction } from "@/state/useAsyncAction";

function AnalyticsExportAction(props: { canExport: boolean; busy: boolean; onDownload: () => void }) {
  return (
    <Show
      when={props.canExport}
      fallback={
        <a href="/billing?plan=unlimited" class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3.5 py-2 text-xs font-semibold text-muted hover:text-ink">
          <Lock class="h-3.5 w-3.5 text-brand" /> CSV Export · Unlimited
        </a>
      }
    >
      <button type="button" disabled={props.busy} onClick={() => props.onDownload()} class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50">
        <Download class="h-3.5 w-3.5" /> {props.busy ? "Exporting..." : "Export CSV"}
      </button>
    </Show>
  );
}

export function AnalyticsPage() {
  const auth = useAuth();
  const analytics = createMemo(async () => unwrap(api.GET("/api/v1/analytics/me")));
  const plan = () => auth.user()?.plan ?? "free";
  const canForecast = () => auth.isAdmin() || plan() === "pro" || plan() === "unlimited";
  const canExport = () => auth.isAdmin() || plan() === "unlimited";
  const { busy: exporting, run: runExport } = useAsyncAction("Failed to export progress CSV.");

  const handleExport = () =>
    void runExport(async () => {
      const token = getAuthToken();
      const resp = await fetch(`${apiOrigin()}/api/v1/analytics/me/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error(`Export failed (${resp.status})`);
      const url = URL.createObjectURL(await resp.blob());
      try { downloadUrl(url, "omnitest-progress.csv"); } finally { URL.revokeObjectURL(url); }
    });

  return (
    <div class="space-y-6">
      <PageHeader
        title="Readiness Analytics"
        subtitle="Track quiz accuracy, essay rubric progress, and simulate your score trajectory."
        actions={<AnalyticsExportAction canExport={canExport()} busy={exporting()} onDownload={handleExport} />}
      />
      <AsyncBoundary label="Loading performance analytics…" rows={4} onRetry={() => void refresh(analytics)}>
        <Show when={analytics().quiz_count > 0 || analytics().essay_count > 0} fallback={<EmptyState title="No graded activity yet" message="Complete a practice quiz or submit an essay to see score trends and subject averages." />}>
          <div class="space-y-6">
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label="Quizzes Taken" value={analytics().quiz_count} icon={<CheckCircle2 class="h-4 w-4 text-brand" />} />
              <KpiCard label="Avg Quiz Score" value={pctLabel(analytics().avg_quiz_pct)} icon={<TrendingUp class="h-4 w-4 text-brand" />} />
              <KpiCard label="Essays Graded" value={analytics().essay_count} icon={<PenTool class="h-4 w-4 text-brand" />} />
              <KpiCard label="Avg Essay Score" value={pctLabel(analytics().avg_essay_pct)} icon={<Award class="h-4 w-4 text-brand" />} />
            </div>
            <ReadinessInsights data={analytics()} />
            <Show
              when={canForecast()}
              fallback={
                <section class="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-brand/30 p-5">
                  <div class="flex items-center gap-3">
                    <Sparkles class="h-5 w-5 text-brand" />
                    <div><h2 class="font-display text-sm font-bold text-ink">Readiness Forecast & What-If Simulator</h2><p class="text-xs text-muted">Upgrade to Student Pro to unlock score trajectory regression & target simulation.</p></div>
                  </div>
                  <a href="/billing?plan=pro" class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink">Unlock with Pro</a>
                </section>
              }
            >
              <WhatIfSimulator sortedScores={analytics().sorted_scores} />
            </Show>
            <div class="grid gap-5 lg:grid-cols-3">
              <ScoreChart title="Score Trend & Forecast (%)" buildConfig={(isDark) => buildTrendConfig(analytics().trend_quiz_scores, analytics().trend_essay_scores, analytics().forecast, isDark)} />
              <ScoreChart title="Average by Subject (%)" buildConfig={(isDark) => buildSubjectConfig(analytics().subjects, isDark)} />
              <ScoreChart title="Subject Mastery Radar" buildConfig={(isDark) => buildSubjectRadarConfig(analytics().subjects, isDark)} />
            </div>
            <ActivityHeatmap days={analytics().heatmap} />
            <RecentActivity attempts={analytics().recent_attempts} essays={analytics().recent_essays} />
          </div>
        </Show>
      </AsyncBoundary>
    </div>
  );
}
