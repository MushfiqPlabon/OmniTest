import { useSearchParams } from "@solidjs/router";
import { action, createMemo, createOptimistic, createSignal, isPending, onSettled, refresh } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminStudentsHeader } from "@/components/admin/AdminStudentsHeader";
import { AdminStudentsTable, type SortDir, type StudentSortKey } from "@/components/admin/AdminStudentsTable";
import { StudentDetailDialog } from "@/components/admin/StudentDetailDialog";
import { buildStudentCsvRows, type FilterMode, sortStudents } from "@/components/admin/studentRoster";
import { AsyncBoundary } from "@/components/States";
import { downloadCsv } from "@/lib/exportCsv";
import { errorMessage, nextSortDir } from "@/lib/format";
import { useFuzzyFilter } from "@/lib/useFuzzyFilter";
import { registerPaletteAction, syncStudentPalette, unregisterPaletteAction, usePaletteSync } from "@/state/commandRegistry";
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

  const roster = createMemo(async () => unwrap(api.GET("/api/v1/analytics/students")));
  usePaletteSync(() => roster(), syncStudentPalette);

  const toggleStatus = action(function* (userId: number, nextActive: boolean) {
    setBusy(true);
    setOptimisticActive((prev) => ({ ...prev, [userId]: nextActive }));
    try {
      yield unwrap(
        api.PATCH("/api/v1/auth/users/{user_id}", {
          params: { path: { user_id: userId } },
          body: { is_active: nextActive },
        }),
      );
      toast.push(nextActive ? "Student enabled" : "Student disabled", "info");
      yield refresh(roster);
    } catch (err) {
      toast.push(errorMessage(err, "Failed to update account"), "error");
    }
  });

  const effectiveRoster = createMemo<Schemas["StudentRosterItem"][]>(() => {
    const opt = optimisticActive();
    return roster().map((s) => {
      const next = opt[s.id];
      return next !== undefined ? { ...s, is_active: next } : s;
    });
  });
  const searched = useFuzzyFilter(effectiveRoster, ["full_name", "email"], query);
  const visibleRows = createMemo(() => sortStudents(searched(), mode(), sortKey(), sortDir()));
  const studentById = createMemo(() => new Map(effectiveRoster().map((s) => [s.id, s])));

  const selectedStudent = createMemo(() => {
    const id = selectedId();
    return id === null ? null : (studentById().get(id) ?? null);
  });

  const handleSort = (key: StudentSortKey) => {
    setSortDir(nextSortDir(sortKey(), sortDir(), key));
    setSortKey(key);
  };

  const handleQueryChange = (q: string) => {
    setQuery(q);
    if (!q && searchParams.search) setSearchParams({ search: undefined });
  };

  const exportCsv = () => {
    const csvRows = buildStudentCsvRows(visibleRows());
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
            <AdminStudentsTable
              items={visibleRows()}
              sortKey={sortKey()}
              sortDir={sortDir()}
              onSort={handleSort}
              toggling={busy()}
              onToggleActive={(uid, next) => void toggleStatus(uid, next)}
              onInspect={(uid) => setSelectedId(uid)}
            />
          </div>
          <StudentDetailDialog
            userId={selectedId()}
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
