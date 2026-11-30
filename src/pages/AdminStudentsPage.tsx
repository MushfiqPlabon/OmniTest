import { Search, Users } from "@lucide/solid";
import { createMemo, createSignal, Errored, Loading, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { AdminStudentsTable } from "@/components/admin/AdminStudentsTable";
import { buildAdminAnalytics, updateStudentStatus } from "@/components/admin/adminStats";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { useAuth } from "@/state/auth";
import { useToast } from "@/state/toast";

type FilterMode = "all" | "active" | "disabled" | "at_risk";

export function AdminStudentsPage() {
  const auth = useAuth();
  const toast = useToast();
  const [query, setQuery] = createSignal("");
  const [mode, setMode] = createSignal<FilterMode>("all");
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [toggling, setToggling] = createSignal(false);

  const roster = createMemo(async () => {
    const [users, attempts, essays] = await Promise.all([
      unwrap(api.GET("/api/v1/auth/users", { params: { query: { role: "student", limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/essays", { params: { query: { limit: 100, offset: 0 } } })),
    ]);
    return buildAdminAnalytics(users, attempts, essays);
  });

  const filtered = () => {
    const q = query().trim().toLowerCase();
    return roster().studentRows.filter((s) => {
      if (q && !s.user.full_name.toLowerCase().includes(q) && !s.user.email.toLowerCase().includes(q)) return false;
      if (mode() === "active") return s.user.is_active;
      if (mode() === "disabled") return !s.user.is_active;
      if (mode() === "at_risk") return s.atRisk;
      return true;
    });
  };

  const selectedStudent = () => roster().studentRows.find((s) => s.user.id === selectedId()) ?? null;

  const toggleStatus = async (userId: number, nextActive: boolean) => {
    setToggling(true);
    try {
      await updateStudentStatus(userId, nextActive);
      toast.push(nextActive ? "Student enabled" : "Student disabled", "info");
      void refresh(roster);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to update account", "error");
    } finally {
      setToggling(false);
    }
  };

  return (
    <Show
      when={auth.isAdmin()}
      fallback={<EmptyState title="Admin access required" message="Sign in as an administrator to view students." />}
    >
      <div class="space-y-6">
        <div class="reading-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border-l-4 border-l-accent p-5">
          <div>
            <span class="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
              <Users class="h-3.5 w-3.5" /> Student Oversight
            </span>
            <h1
              id="page-heading"
              tabindex="-1"
              class="mt-1.5 text-2xl font-bold tracking-tight text-ink focus:outline-none"
            >
              Enrolled Students & Performance
            </h1>
            <p class="text-sm text-muted">
              Inspect individual student progress, quiz/essay grades, and account access.
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="relative min-w-[16rem] flex-1 sm:max-w-xs">
            <Search class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query()}
              aria-label="Search students by name or email"
              placeholder="Search student name or email..."
              onInput={(e) => setQuery(e.currentTarget.value)}
              class="w-full rounded-xl border border-edge bg-surface py-2 pr-3 pl-9 text-sm text-ink placeholder:text-muted"
            />
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ["all", "All"],
                ["active", "Active"],
                ["disabled", "Disabled"],
                ["at_risk", "At-Risk (<60%)"],
              ] as const
            ).map(([key, label]) => (
              <button
                type="button"
                class={[
                  "rounded-xl border px-3 py-1.5 font-medium transition-colors",
                  mode() === key
                    ? "border-accent bg-accent text-brand-ink"
                    : "border-edge bg-surface text-muted hover:text-ink",
                ]}
                onClick={() => setMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <Errored
          fallback={(err, reset) => (
            <ErrorBanner
              error={err}
              onRetry={() => {
                reset();
                void refresh(roster);
              }}
            />
          )}
        >
          <Loading fallback={<LoadingSkeleton label="Loading student directory..." rows={4} />}>
            <AdminStudentsTable
              items={filtered()}
              toggling={toggling()}
              onToggleActive={(uid, next) => void toggleStatus(uid, next)}
              onInspect={(uid) => setSelectedId(uid)}
            />
            <StudentDetailDialog
              student={selectedStudent()}
              toggling={toggling()}
              onClose={() => setSelectedId(null)}
              onToggleActive={(uid, next) => void toggleStatus(uid, next)}
            />
          </Loading>
        </Errored>
      </div>
    </Show>
  );
}
