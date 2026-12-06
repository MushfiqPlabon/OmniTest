import { useSearchParams } from "@solidjs/router";
import {
  action,
  createEffect,
  createMemo,
  createOptimistic,
  createSignal,
  isPending,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminStudentsHeader } from "@/components/admin/AdminStudentsHeader";
import { AdminStudentsTable, type SortDir, type StudentSortKey } from "@/components/admin/AdminStudentsTable";
import { fetchAdminCohort, syncStudentPalette } from "@/components/admin/adminCohort";
import { updateStudentStatus } from "@/components/admin/adminStats";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { buildStudentCsvRows, type FilterMode, filterAndSortStudents } from "@/components/admin/studentRoster";
import { AsyncBoundary } from "@/components/States";
import { downloadCsv } from "@/lib/exportCsv";
import { errorMessage } from "@/lib/format";
import { registerPaletteAction, unregisterPaletteAction } from "@/state/commandRegistry";
import { useToast } from "@/state/toast";

export function AdminStudentsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = createSignal(() => (typeof searchParams.search === "string" ? searchParams.search : ""));
  const [mode, setMode] = createSignal<FilterMode>("all");
  const [sortKey, setSortKey] = createSignal<StudentSortKey>("readiness");
  const [sortDir, setSortDir] = createSignal<SortDir>("descending");
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [optimisticActive, setOptimisticActive] = createOptimistic<Record<number, boolean>>({});
  const [busy, setBusy] = createOptimistic(false);

  const roster = createMemo(async () => fetchAdminCohort());

  createEffect(
    () => {
      if (isPending(() => roster())) return null;
      try {
        return roster().users;
      } catch {
        return null;
      }
    },
    (users) => {
      if (users) syncStudentPalette(users);
    },
  );

  const toggleStatus = action(function* (userId: number, nextActive: boolean) {
    setBusy(true);
    setOptimisticActive((prev) => ({ ...prev, [userId]: nextActive }));
    try {
      yield updateStudentStatus(userId, nextActive);
      toast.push(nextActive ? "Student enabled" : "Student disabled", "info");
      yield refresh(roster);
    } catch (err) {
      toast.push(errorMessage(err, "Failed to update account"), "error");
    }
  });

  const effectiveRows = createMemo(() =>
    filterAndSortStudents(roster().studentRows, optimisticActive(), query(), mode(), sortKey(), sortDir()),
  );

  const selectedStudent = createMemo(() => {
    const id = selectedId();
    return id === null ? null : (effectiveRows().find((s) => s.user.id === id) ?? null);
  });

  const handleSort = (key: StudentSortKey) => {
    if (sortKey() === key) setSortDir((d) => (d === "ascending" ? "descending" : "ascending"));
    else {
      setSortKey(key);
      setSortDir(key === "name" ? "ascending" : "descending");
    }
  };

  const handleQueryChange = (q: string) => {
    setQuery(q);
    if (!q && searchParams.search) setSearchParams({ search: undefined });
  };

  const exportCsv = () => {
    const csvRows = buildStudentCsvRows(effectiveRows());
    downloadCsv("omnitest-students.csv", csvRows);
    toast.push(`Exported ${csvRows.length} student row(s)`, "success");
  };

  onSettled(() => {
    registerPaletteAction({
      id: "act-export-students",
      group: "Actions",
      label: "Export Students CSV",
      hint: "Download student readiness & z-scores spreadsheet",
      adminOnly: true,
      run: exportCsv,
    });
    return () => unregisterPaletteAction("act-export-students");
  });

  return (
    <AdminGuard>
      <div class="space-y-6">
        <AdminStudentsHeader
          query={query()}
          mode={mode()}
          onQueryChange={handleQueryChange}
          onModeChange={setMode}
          onExportCsv={exportCsv}
        />

        <AsyncBoundary label="Loading student directory..." rows={4} onRetry={() => void refresh(roster)}>
          <div class={isPending(() => roster()) ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <Show when={roster().truncated}>
              <p class="mb-2 text-xs text-muted">Capped at latest 100 students / 100 attempts / 100 essays.</p>
            </Show>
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
        </AsyncBoundary>
      </div>
    </AdminGuard>
  );
}
