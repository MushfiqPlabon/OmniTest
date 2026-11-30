import { Activity, BookOpen, Shield, Users } from "@lucide/solid";
import { createMemo, createSignal, Errored, Loading, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { AdminRecentActivity } from "@/components/admin/AdminRecentActivity";
import { buildAdminAnalytics, updateStudentStatus } from "@/components/admin/adminStats";
import { CohortKpiStrip } from "@/components/admin/CohortKpiStrip";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { buildSubjectConfig, buildTrendConfig } from "@/components/analytics/chartConfigs";
import { ScoreChart } from "@/components/ScoreChart";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { useAuth } from "@/state/auth";
import { useToast } from "@/state/toast";

export function AdminPage() {
  const auth = useAuth();
  const toast = useToast();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [toggling, setToggling] = createSignal(false);

  const overview = createMemo(async () => {
    const [health, users, attempts, essays, materials, quizzes, prompts] = await Promise.all([
      unwrap(api.GET("/api/v1/health")),
      unwrap(api.GET("/api/v1/auth/users", { params: { query: { role: "student", limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/essays", { params: { query: { limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 1 } } })),
      unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 1 } } })),
      unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 1 } } })),
    ]);
    return {
      health,
      users,
      attempts,
      essays,
      catalog: { m: materials.total, q: quizzes.total, p: prompts.total },
      ...buildAdminAnalytics(users, attempts, essays),
    };
  });

  const selectedStudent = () => overview().studentRows.find((s) => s.user.id === selectedId()) ?? null;

  const toggleStatus = async (userId: number, nextActive: boolean) => {
    setToggling(true);
    try {
      await updateStudentStatus(userId, nextActive);
      toast.push(nextActive ? "Student account enabled" : "Student account disabled", "info");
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
        <div class="reading-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border-l-4 border-l-accent p-5">
          <div>
            <span class="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
              <Shield class="h-3.5 w-3.5" /> Institutional Overview
            </span>
            <h1
              id="page-heading"
              tabindex="-1"
              class="mt-1.5 text-2xl font-bold tracking-tight text-ink focus:outline-none"
            >
              Cohort Analytics & Readiness
            </h1>
            <p class="text-sm text-muted">Monitor student enrollment, assessment pass rates, and recent graded work.</p>
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <a
              href="/admin/students"
              class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 font-semibold text-brand-ink"
            >
              <Users class="h-3.5 w-3.5" /> Student Roster
            </a>
            <a
              href="/admin/curriculum"
              class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3.5 py-2 font-semibold text-ink"
            >
              <BookOpen class="h-3.5 w-3.5" /> Manage Curriculum
            </a>
          </div>
        </div>

        <Errored
          fallback={(err, reset) => (
            <ErrorBanner
              error={err}
              onRetry={() => {
                reset();
                void refresh(overview);
              }}
            />
          )}
        >
          <Loading fallback={<LoadingSkeleton label="Loading institutional cohort data..." rows={4} />}>
            <div class="space-y-6">
              <CohortKpiStrip kpis={overview().cohortKpis} catalog={overview().catalog} />

              <div class="grid gap-5 lg:grid-cols-2">
                <ScoreChart
                  title="Cohort Score Trend (%)"
                  buildConfig={(isDark) => buildTrendConfig(overview().attempts, overview().essays, isDark)}
                />
                <ScoreChart
                  title="Cohort Average by Subject (%)"
                  buildConfig={(isDark) => buildSubjectConfig(overview().attempts, overview().essays, isDark)}
                />
              </div>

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
