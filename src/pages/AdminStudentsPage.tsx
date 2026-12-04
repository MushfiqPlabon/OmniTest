import {
  action,
  createMemo,
  createOptimistic,
  createSignal,
  Errored,
  isPending,
  Loading,
  refresh,
  Show,
} from "solid-js";
import { api, unwrap } from "@/api/client";
import { AdminStudentsHeader } from "@/components/admin/AdminStudentsHeader";
import { AdminStudentsTable, type SortDir, type StudentSortKey } from "@/components/admin/AdminStudentsTable";
import { buildAdminAnalytics, updateStudentStatus } from "@/components/admin/adminStats";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { buildStudentCsvRows, type FilterMode, filterAndSortStudents } from "@/components/admin/studentRoster";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { downloadCsv } from "@/lib/exportCsv";
import { useAuth } from "@/state/auth";
import { cachedFetch, invalidateCache } from "@/state/cache";
import { registerEntityGroup, registerPaletteAction } from "@/state/commandRegistry";
import { useToast } from "@/state/toast";

export function AdminStudentsPage() {
  const auth = useAuth();
  const toast = useToast();
  const [query, setQuery] = createSignal("");
  const [mode, setMode] = createSignal<FilterMode>("all");
  const [sortKey, setSortKey] = createSignal<StudentSortKey>("readiness");
  const [sortDir, setSortDir] = createSignal<SortDir>("descending");
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [optimisticActive, setOptimisticActive] = createOptimistic<Record<number, boolean>>({});
  const [busy, setBusy] = createOptimistic(false);

  const roster = createMemo(async () =>
    cachedFetch("admin:roster", async () => {
      const [users, attempts, essays] = await Promise.all([
        unwrap(api.GET("/api/v1/auth/users", { params: { query: { role: "student", limit: 100, offset: 0 } } })),
        unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { limit: 100, offset: 0 } } })),
        unwrap(api.GET("/api/v1/essays", { params: { query: { limit: 100, offset: 0 } } })),
      ]);
      registerEntityGroup(
        "stu",
        users.map((u) => ({
          id: `stu:${u.id}`,
          group: "Jump to Item",
          label: u.full_name,
          hint: `Student · ${u.email}`,
          adminOnly: true,
          path: "/admin/students",
        })),
      );
      registerPaletteAction({
        id: "act-export-students",
        group: "Actions",
        label: "Export Students CSV",
        hint: "Download student readiness & z-scores spreadsheet",
        adminOnly: true,
        run: exportCsv,
      });
      return buildAdminAnalytics(users, attempts, essays);
    }),
  );

  const toggleStatus = action(function* (userId: number, nextActive: boolean) {
    setBusy(true);
    setOptimisticActive((prev) => ({ ...prev, [userId]: nextActive }));
    try {
      yield updateStudentStatus(userId, nextActive);
      toast.push(nextActive ? "Student enabled" : "Student disabled", "info");
      invalidateCache("admin:");
      yield refresh(roster);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to update account", "error");
    }
  });

  const effectiveRows = () =>
    filterAndSortStudents(roster().studentRows, optimisticActive(), query(), mode(), sortKey(), sortDir());

  const selectedStudent = () => effectiveRows().find((s) => s.user.id === selectedId()) ?? null;

  const handleSort = (key: StudentSortKey) => {
    if (sortKey() === key) setSortDir((d) => (d === "ascending" ? "descending" : "ascending"));
    else {
      setSortKey(key);
      setSortDir(key === "name" ? "ascending" : "descending");
    }
  };

  const exportCsv = () => {
    const csvRows = buildStudentCsvRows(effectiveRows());
    downloadCsv("omnitest-students.csv", csvRows);
    toast.push(`Exported ${csvRows.length} student row(s)`, "success");
  };

  return (
    <Show
      when={auth.isAdmin()}
      fallback={<EmptyState title="Admin access required" message="Sign in as an administrator to view students." />}
    >
      <div class="space-y-6">
        <AdminStudentsHeader
          query={query()}
          mode={mode()}
          onQueryChange={setQuery}
          onModeChange={setMode}
          onExportCsv={exportCsv}
        />

        <Errored
          fallback={(err, reset) => (
            <ErrorBanner
              error={err}
              onRetry={() => {
                invalidateCache("admin:");
                void refresh(roster);
                reset();
              }}
            />
          )}
        >
          <Loading fallback={<LoadingSkeleton label="Loading student directory..." rows={4} />}>
            <div class={isPending(() => roster()) ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <AdminStudentsTable
                items={effectiveRows()}
                sortKey={sortKey()}
                sortDir={sortDir()}
                onSort={handleSort}
                toggling={busy()}
                onToggleActive={(uid, next) => void toggleStatus(uid, next)}
                onInspect={(uid) => setSelectedId(uid)}
              />
            </div>
            <StudentDetailDialog
              student={selectedStudent()}
              toggling={busy()}
              onClose={() => setSelectedId(null)}
              onToggleActive={(uid, next) => void toggleStatus(uid, next)}
            />
          </Loading>
        </Errored>
      </div>
    </Show>
  );
}
