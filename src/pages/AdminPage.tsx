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
import { fetchAdminCohort } from "@/components/admin/adminCohort";
import { updateStudentStatus } from "@/components/admin/adminStats";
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
    const [health, cohort, materials, quizzes, prompts] = await Promise.all([
      unwrap(api.GET("/api/v1/health")),
      fetchAdminCohort(),
      unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 1 } } })),
      unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 100 } } })),
      unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 1 } } })),
    ]);
    return {
      health,
      quizList: quizzes.items,
      catalog: { m: materials.total, q: quizzes.total, p: prompts.total },
      ...cohort,
    };
  });

  const selectedStudent = createMemo(() => {
    const id = selectedId();
    return id === null ? null : (overview().studentRows.find((s) => s.user.id === id) ?? null);
  });

  const toggleStatus = async (userId: number, nextActive: boolean) => {
    setToggling(true);
    try {
      await updateStudentStatus(userId, nextActive);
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
              <span class="text-muted">
                {overview().truncated
                  ? "Capped at latest 100 students / 100 attempts / 100 essays"
                  : "Showing full institutional cohort"}
              </span>
            </div>
            <AdminRecentActivity items={overview().recentFeed} onSelectStudent={(uid) => setSelectedId(uid)} />
            <StudentDetailDialog
              student={selectedStudent()}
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
