import Fuse from "fuse.js";
import type { SortDir, StudentSortKey } from "@/components/admin/AdminStudentsTable";
import type { StudentSummary } from "@/components/admin/adminStats";

export type FilterMode = "all" | "active" | "disabled" | "at_risk";
const collator = new Intl.Collator(undefined, { sensitivity: "base" });

export function filterAndSortStudents(
  rows: StudentSummary[],
  optimisticActive: Record<number, boolean>,
  query: string,
  mode: FilterMode,
  sortKey: StudentSortKey,
  sortDir: SortDir,
): StudentSummary[] {
  const effective = rows.map((s) =>
    s.user.id in optimisticActive ? { ...s, user: { ...s.user, is_active: optimisticActive[s.user.id] } } : s,
  );
  const q = query.trim();
  const searched = q
    ? new Fuse(effective, { keys: ["user.full_name", "user.email"], threshold: 0.35 }).search(q).map((r) => r.item)
    : effective;
  const filtered = searched.filter((s) => {
    if (mode === "active") return s.user.is_active;
    if (mode === "disabled") return !s.user.is_active;
    if (mode === "at_risk") return s.atRisk;
    return true;
  });
  const factor = sortDir === "ascending" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    if (sortKey === "name") return factor * collator.compare(a.user.full_name, b.user.full_name);
    if (sortKey === "quizzes") return factor * (a.attempts.length - b.attempts.length);
    if (sortKey === "essays") return factor * (a.essays.length - b.essays.length);
    if (sortKey === "readiness") return factor * ((a.overallAvg ?? -1) - (b.overallAvg ?? -1));
    const ta = a.lastActivity ? new Date(a.lastActivity).getTime() : 0;
    const tb = b.lastActivity ? new Date(b.lastActivity).getTime() : 0;
    return factor * (ta - tb);
  });
}

export function buildStudentCsvRows(rows: StudentSummary[]) {
  return rows.map((s) => ({
    name: s.user.full_name,
    email: s.user.email,
    status: s.user.is_active ? "Active" : "Disabled",
    quizzes: s.attempts.length,
    quiz_avg_pct: s.quizAvg ?? "",
    essays: s.essays.length,
    essay_avg_pct: s.essayAvg ?? "",
    overall_pct: s.overallAvg ?? "",
    z_score: s.zScore,
    at_risk: s.atRisk,
    last_activity: s.lastActivity ?? "",
  }));
}
