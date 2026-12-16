import { api, type Schemas, unwrap } from "@/api/client";
import type { SortDir, StudentSortKey } from "@/components/admin/AdminStudentsTable";
import { textCollator } from "@/lib/format";

export type FilterMode = "all" | "active" | "disabled" | "at_risk";
export type StudentRosterItem = Schemas["StudentRosterItem"];

export function nextSortDir<K extends string>(
  curKey: K,
  curDir: SortDir,
  nextKey: K,
): SortDir {
  if (curKey === nextKey) return curDir === "ascending" ? "descending" : "ascending";
  return nextKey === "name" ? "ascending" : "descending";
}

const COMPARATORS: Record<StudentSortKey, (a: StudentRosterItem, b: StudentRosterItem) => number> = {
  name: (a, b) => textCollator.compare(a.full_name, b.full_name),
  quizzes: (a, b) => a.quiz_count - b.quiz_count,
  essays: (a, b) => a.essay_count - b.essay_count,
  readiness: (a, b) => (a.overall_avg ?? -1) - (b.overall_avg ?? -1),
  lastActive: (a, b) => {
    const ta = a.last_activity ?? "";
    const tb = b.last_activity ?? "";
    return ta === tb ? 0 : ta < tb ? -1 : 1;
  },
};

export async function setStudentActive(userId: number, isActive: boolean): Promise<Schemas["UserResponse"]> {
  return unwrap(
    api.PATCH("/api/v1/auth/users/{user_id}", {
      params: { path: { user_id: userId } },
      body: { is_active: isActive },
    }),
  );
}

export function sortStudents(
  rows: StudentRosterItem[],
  mode: FilterMode,
  sortKey: StudentSortKey,
  sortDir: SortDir,
): StudentRosterItem[] {
  const list =
    mode === "all"
      ? [...rows]
      : rows.filter((s) => (mode === "active" ? s.is_active : mode === "disabled" ? !s.is_active : s.at_risk));
  const factor = sortDir === "ascending" ? 1 : -1;
  const cmp = COMPARATORS[sortKey];
  return list.sort((a, b) => factor * cmp(a, b));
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
