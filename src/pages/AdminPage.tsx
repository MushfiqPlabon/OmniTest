import { Activity } from "@lucide/solid";
import { createMemo, createSignal, Errored, isPending, Loading, refresh, Show } from "solid-js";
import { AdminOverviewBanner } from "@/components/admin/AdminBanner";
import { AdminRecentActivity } from "@/components/admin/AdminRecentActivity";
import {
  buildQuizEssayScatterConfig,
  buildScoreHistogramConfig,
  buildTierDoughnutConfig,
} from "@/components/admin/adminCharts";
import { updateStudentStatus } from "@/components/admin/adminStats";
import { CohortKpiStrip } from "@/components/admin/CohortKpiStrip";
import { DifficultyMatrixCard } from "@/components/admin/DifficultyMatrixCard";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { ActivityHeatmap } from "@/components/analytics/ActivityHeatmap";
import { buildSubjectConfig, buildTrendConfig } from "@/components/analytics/chartConfigs";
import { ScoreChart } from "@/components/ScoreChart";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { useAuth } from "@/state/auth";
import { invalidateCache } from "@/state/cache";
import { fetchAdminOverview } from "@/state/prefetch";
import { useToast } from "@/state/toast";

export function AdminPage() {
  const auth = useAuth();
  const toast = useToast();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [toggling, setToggling] = createSignal(false);

  const overview = createMemo(() => fetchAdminOverview());

  const selectedStudent = () => overview().studentRows.find((s) => s.user.id === selectedId()) ?? null;

  const toggleStatus = async (userId: number, nextActive: boolean) => {
    setToggling(true);
    try {
      await updateStudentStatus(userId, nextActive);
      toast.push(nextActive ? "Student account enabled" : "Student account disabled", "info");
      invalidateCache("admin:");
      void refresh(overview);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to update account status", "error");
    } finally {
      setToggling(false);
    }
  };

  return (
    <Show
      when={auth.isAdmin()}
      fallback={
        <EmptyState
          title="Admin access required"
          message="Sign in as an administrator to view institutional analytics."
        />
      }
    >
      <div class="space-y-6">
        <AdminOverviewBanner />
        <Errored
          fallback={(err, reset) => (
            <ErrorBanner
              error={err}
              onRetry={() => {
                invalidateCache("admin:");
                void refresh(overview);
                reset();
              }}
            />
          )}
        >
          <Loading fallback={<LoadingSkeleton label="Loading institutional cohort data…" rows={4} />}>
            <div class={["space-y-6", isPending(() => overview()) ? "opacity-70 transition-opacity" : ""]}>
              <CohortKpiStrip kpis={overview().cohortKpis} catalog={overview().catalog} />
              <div class="grid gap-5 lg:grid-cols-2">
                <ScoreChart
                  title="Cohort Score Trend & Forecast (%)"
                  buildConfig={(isDark) => buildTrendConfig(overview().attempts, overview().essays, isDark)}
                />
                <ScoreChart
                  title="Cohort Average by Subject (%)"
                  buildConfig={(isDark) => buildSubjectConfig(overview().attempts, overview().essays, isDark)}
                />
                <ScoreChart
                  title="Readiness Tier Distribution"
                  buildConfig={(isDark) => buildTierDoughnutConfig(overview().cohortKpis.tierCounts, isDark)}
                />
                <ScoreChart
                  title={`Quiz vs. Essay Correlation (${overview().cohortKpis.quizEssayCorrelation !== null ? `r = ${overview().cohortKpis.quizEssayCorrelation}` : "n/a"})`}
                  buildConfig={(isDark) => buildQuizEssayScatterConfig(overview().studentRows, isDark)}
                />
                <ScoreChart
                  title="Score Distribution Histogram"
                  buildConfig={(isDark) => buildScoreHistogramConfig(overview().attempts, overview().essays, isDark)}
                />
                <ActivityHeatmap
                  title="Cohort 12-Week Activity"
                  dates={[
                    ...overview().attempts.map((a) => a.completed_at),
                    ...overview().essays.map((e) => e.created_at),
                  ]}
                />
              </div>
              <DifficultyMatrixCard quizzes={overview().quizList} attempts={overview().attempts} />
              <div class="reading-surface flex items-center justify-between rounded-2xl px-4 py-3 text-xs">
                <span class="inline-flex items-center gap-1.5 font-medium text-ink">
                  <Activity class="h-4 w-4 text-ok" /> API Status:{" "}
                  <strong class="text-ok">{overview().health.status}</strong> (v{overview().health.version})
                </span>
                <span class="text-muted">Showing latest 100 quiz attempts & 100 essays</span>
              </div>
              <AdminRecentActivity items={overview().recentFeed} onSelectStudent={(uid) => setSelectedId(uid)} />
              <StudentDetailDialog
                student={selectedStudent()}
                toggling={toggling()}
                onClose={() => setSelectedId(null)}
                onToggleActive={(uid, next) => void toggleStatus(uid, next)}
              />
            </div>
          </Loading>
        </Errored>
      </div>
    </Show>
  );
}
