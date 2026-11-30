import { api, type Schemas, unwrap } from "@/api/client";

export async function updateStudentStatus(userId: number, isActive: boolean) {
  return unwrap(
    api.PATCH("/api/v1/auth/users/{user_id}", { params: { path: { user_id: userId } }, body: { is_active: isActive } }),
  );
}

export type UserRow = Schemas["UserResponse"];
export type AttemptRow = Schemas["UserAttemptSummaryResponse"];
export type EssayRow = Schemas["EssayResponse"];

export interface StudentSummary {
  user: UserRow;
  attempts: AttemptRow[];
  essays: EssayRow[];
  quizAvg: number | null;
  essayAvg: number | null;
  overallAvg: number | null;
  lastActivity: string | null;
  atRisk: boolean;
}

export interface ActivityItem {
  id: string;
  userId: number;
  studentName: string;
  studentEmail: string;
  kind: "quiz" | "essay";
  title: string;
  subject: string;
  pct: number;
  date: string;
}

export interface CohortKpis {
  totalStudents: number;
  activeStudents: number;
  totalAttempts: number;
  avgQuizPct: number | null;
  totalEssays: number;
  avgEssayPct: number | null;
  passRatePct: number | null;
  atRiskCount: number;
}

export const essayPercent = (e: EssayRow) => (e.max_score > 0 ? Math.round((e.score / e.max_score) * 100) : 0);

const meanOrNull = (vals: number[]): number | null =>
  vals.length ? Math.round(vals.reduce((s, n) => s + n, 0) / vals.length) : null;

export function buildAdminAnalytics(users: UserRow[], attempts: AttemptRow[], essays: EssayRow[]) {
  const userMap = new Map<number, UserRow>();
  for (const u of users) userMap.set(u.id, u);

  const attemptsByUser = new Map<number, AttemptRow[]>();
  for (const a of attempts) {
    const list = attemptsByUser.get(a.user_id) ?? [];
    list.push(a);
    attemptsByUser.set(a.user_id, list);
  }

  const essaysByUser = new Map<number, EssayRow[]>();
  for (const e of essays) {
    const list = essaysByUser.get(e.user_id) ?? [];
    list.push(e);
    essaysByUser.set(e.user_id, list);
  }

  const studentRows: StudentSummary[] = users.map((user) => {
    const uAttempts = attemptsByUser.get(user.id) ?? [];
    const uEssays = essaysByUser.get(user.id) ?? [];
    const qScores = uAttempts.map((a) => Math.round(a.percentage));
    const eScores = uEssays.map(essayPercent);
    const quizAvg = meanOrNull(qScores);
    const essayAvg = meanOrNull(eScores);
    const overallAvg = meanOrNull([...qScores, ...eScores]);
    const dates = [...uAttempts.map((a) => a.completed_at), ...uEssays.map((e) => e.created_at)].sort();
    const lastActivity = dates.length ? dates[dates.length - 1] : null;
    const atRisk = overallAvg !== null && overallAvg < 60;
    return { user, attempts: uAttempts, essays: uEssays, quizAvg, essayAvg, overallAvg, lastActivity, atRisk };
  });

  const allScores = [...attempts.map((a) => Math.round(a.percentage)), ...essays.map(essayPercent)];
  const passCount = allScores.filter((s) => s >= 70).length;
  const cohortKpis: CohortKpis = {
    totalStudents: users.length,
    activeStudents: users.filter((u) => u.is_active).length,
    totalAttempts: attempts.length,
    avgQuizPct: meanOrNull(attempts.map((a) => Math.round(a.percentage))),
    totalEssays: essays.length,
    avgEssayPct: meanOrNull(essays.map(essayPercent)),
    passRatePct: allScores.length ? Math.round((passCount / allScores.length) * 100) : null,
    atRiskCount: studentRows.filter((s) => s.atRisk).length,
  };

  const recentFeed: ActivityItem[] = [
    ...attempts.map((a) => {
      const u = userMap.get(a.user_id);
      return {
        id: `q-${a.id}`,
        userId: a.user_id,
        studentName: u?.full_name ?? `Student #${a.user_id}`,
        studentEmail: u?.email ?? "",
        kind: "quiz" as const,
        title: a.quiz_title ?? `Quiz #${a.quiz_id}`,
        subject: a.quiz_subject ?? "general",
        pct: Math.round(a.percentage),
        date: a.completed_at,
      };
    }),
    ...essays.map((e) => {
      const u = userMap.get(e.user_id);
      return {
        id: `e-${e.id}`,
        userId: e.user_id,
        studentName: u?.full_name ?? `Student #${e.user_id}`,
        studentEmail: u?.email ?? "",
        kind: "essay" as const,
        title: `Essay Prompt #${e.prompt_id}`,
        subject: e.subject ?? "writing",
        pct: essayPercent(e),
        date: e.created_at,
      };
    }),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);

  return { userMap, studentRows, cohortKpis, recentFeed };
}
