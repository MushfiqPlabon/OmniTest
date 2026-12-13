import { Activity } from "@lucide/solid";
import { createMemo, createSignal, isPending, refresh } from "solid-js";
import { api, unwrap } from "@/api/client";
import { AdminOverviewBanner } from "@/components/admin/AdminBanner";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminRecentActivity } from "@/components/admin/AdminRecentActivity";
import {
  buildQuizEssayScatterConfig,
  buildScoreHistogramConfig,
  buildTierDoughnutConfig,
} from "@/components/admin/adminCharts";
import { CohortKpiStrip } from "@/components/admin/CohortKpiStrip";
import { DifficultyMatrixCard } from "@/components/admin/DifficultyMatrixCard";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { ActivityHeatmap } from "@/components/analytics/ActivityHeatmap";
import { buildSubjectConfig, buildTrendConfig } from "@/components/analytics/chartConfigs";
import { ScoreChart } from "@/components/ScoreChart";
import { AsyncBoundary } from "@/components/States";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";

export function AdminPage() {
  const toast = useToast();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [toggling, setToggling] = createSignal(false);

  const overview = createMemo(async () => {
    const [health, analytics] = await Promise.all([
      unwrap(api.GET("/api/v1/health")),
      unwrap(api.GET("/api/v1/analytics/admin")),
    ]);
    return { health, analytics };
  });

  const toggleStatus = async (userId: number, nextActive: boolean) => {
    setToggling(true);
    try {
      await unwrap(
        api.PATCH("/api/v1/auth/users/{user_id}", {
          params: { path: { user_id: userId } },
          body: { is_active: nextActive },
        }),
      );
      toast.push(nextActive ? "Student account enabled" : "Student account disabled", "info");
      void refresh(overview);
    } catch (err) {
      toast.push(errorMessage(err, "Failed to update account status"), "error");
    } finally {
      setToggling(false);
    }
  };

  return (
    <AdminGuard>
      <div class="space-y-6">
        <AdminOverviewBanner />
        <AsyncBoundary label="Loading institutional cohort data…" rows={4} onRetry={() => void refresh(overview)}>
          <div class={["space-y-6", isPending(() => overview()) ? "opacity-70 transition-opacity" : ""]}>
            <CohortKpiStrip kpis={overview().analytics.kpis} catalog={overview().analytics.catalog} />
            <div class="grid gap-5 lg:grid-cols-2">
              <ScoreChart
                title="Cohort Score Trend & Forecast (%)"
                buildConfig={(isDark) =>
                  buildTrendConfig(
                    overview().analytics.trend_quiz_scores,
                    overview().analytics.trend_essay_scores,
                    overview().analytics.forecast,
                    isDark,
                  )
                }
              />
              <ScoreChart
                title="Cohort Average by Subject (%)"
                buildConfig={(isDark) => buildSubjectConfig(overview().analytics.subjects, isDark)}
              />
              <ScoreChart
                title="Readiness Tier Distribution"
                buildConfig={(isDark) => buildTierDoughnutConfig(overview().analytics.kpis.tier_counts, isDark)}
              />
              <ScoreChart
                title={`Quiz vs. Essay Correlation (${overview().analytics.kpis.quiz_essay_correlation !== null ? `r = ${overview().analytics.kpis.quiz_essay_correlation}` : "n/a"})`}
                buildConfig={(isDark) => buildQuizEssayScatterConfig(overview().analytics.scatter, isDark)}
              />
              <ScoreChart
                title="Score Distribution Histogram"
                buildConfig={(isDark) => buildScoreHistogramConfig(overview().analytics.histogram, isDark)}
              />
              <ActivityHeatmap title="Cohort 12-Week Activity" days={overview().analytics.heatmap} />
            </div>
            <DifficultyMatrixCard rows={overview().analytics.difficulty_matrix} />
            <div class="reading-surface flex items-center justify-between rounded-2xl px-4 py-3 text-xs">
              <span class="inline-flex items-center gap-1.5 font-medium text-ink">
                <Activity class="h-4 w-4 text-ok" /> API Status:{" "}
                <strong class="text-ok">{overview().health.status}</strong> (v{overview().health.version})
              </span>
              <span class="text-muted">Computed live in PostgreSQL · Full cohort dataset</span>
            </div>
            <AdminRecentActivity
              items={overview().analytics.recent_feed}
              onSelectStudent={(uid) => setSelectedId(uid)}
            />
            <StudentDetailDialog
              userId={selectedId()}
              toggling={toggling()}
              onClose={() => setSelectedId(null)}
              onToggleActive={(uid, next) => void toggleStatus(uid, next)}
            />
          </div>
        </AsyncBoundary>
      </div>
    </AdminGuard>
  );
}
