import type { Schemas } from "@/api/client";
import type { SortDir, StudentSortKey } from "@/components/admin/AdminStudentsTable";
import { textCollator } from "@/lib/format";

export type FilterMode = "all" | "active" | "disabled" | "at_risk";
export type StudentRosterItem = Schemas["StudentRosterItem"];

export function sortStudents(
  rows: StudentRosterItem[],
  mode: FilterMode,
  sortKey: StudentSortKey,
  sortDir: SortDir,
): StudentRosterItem[] {
  const filtered =
    mode === "all"
      ? rows
      : rows.filter((s) => (mode === "active" ? s.is_active : mode === "disabled" ? !s.is_active : s.at_risk));
  const factor = sortDir === "ascending" ? 1 : -1;
  return filtered.toSorted((a, b) => {
    if (sortKey === "name") return factor * textCollator.compare(a.full_name, b.full_name);
    if (sortKey === "quizzes") return factor * (a.quiz_count - b.quiz_count);
    if (sortKey === "essays") return factor * (a.essay_count - b.essay_count);
    if (sortKey === "readiness") return factor * ((a.overall_avg ?? -1) - (b.overall_avg ?? -1));
    const ta = a.last_activity ?? "";
    const tb = b.last_activity ?? "";
    return ta === tb ? 0 : ta < tb ? -factor : factor;
  });
}

export function buildStudentCsvRows(rows: StudentRosterItem[]) {
  return rows.map((s) => ({
    name: s.full_name,
    email: s.email,
    status: s.is_active ? "Active" : "Disabled",
    quizzes: s.quiz_count,
    quiz_avg_pct: s.quiz_avg ?? "",
    essays: s.essay_count,
    essay_avg_pct: s.essay_avg ?? "",
    overall_pct: s.overall_avg ?? "",
    z_score: s.z_score,
    at_risk: s.at_risk,
    last_activity: s.last_activity ?? "",
  }));
}
