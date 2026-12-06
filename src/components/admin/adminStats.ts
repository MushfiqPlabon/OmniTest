import { groupBy, meanOrNull } from "@/lib/format";
import { classifyReadinessTier, computeQuizEssayCorrelation, computeScoreStats, computeZScores } from "@/lib/stats";
import {
  type ActivityItem,
  type AttemptRow,
  type CohortKpis,
  type EssayRow,
  essayPercent,
  type StudentSummary,
  type UserRow,
} from "./adminTypes";

export * from "./adminTypes";

export function buildAdminAnalytics(users: UserRow[], rawAttempts: AttemptRow[], rawEssays: EssayRow[]) {
  const userMap = new Map<number, UserRow>(users.map((u) => [u.id, u]));
  const studentAttempts = rawAttempts.filter((a) => userMap.has(a.user_id));
  const studentEssays = rawEssays.filter((e) => userMap.has(e.user_id));
  const attemptsByUser = groupBy(studentAttempts, (a) => a.user_id);
  const essaysByUser = groupBy(studentEssays, (e) => e.user_id);

  const rawRows = users.map((user) => {
    const uAttempts = attemptsByUser.get(user.id) ?? [];
    const uEssays = essaysByUser.get(user.id) ?? [];
    const qScores = uAttempts.map((a) => Math.round(a.percentage));
    const eScores = uEssays.map(essayPercent);
    const dates = [...uAttempts.map((a) => a.completed_at), ...uEssays.map((e) => e.created_at)].sort();
    return {
      user,
      attempts: uAttempts,
      essays: uEssays,
      quizAvg: meanOrNull(qScores),
      essayAvg: meanOrNull(eScores),
      overallAvg: meanOrNull([...qScores, ...eScores]),
      lastActivity: dates.length ? dates[dates.length - 1] : null,
    };
  });

  const scoredIdx = rawRows.map((r, i) => (r.overallAvg !== null ? i : -1)).filter((i) => i >= 0);
  const zVals = computeZScores(scoredIdx.map((i) => rawRows[i].overallAvg as number));
  const zByIdx = new Map<number, number>(scoredIdx.map((idx, pos) => [idx, zVals[pos]]));
  const studentRows: StudentSummary[] = rawRows.map((r, idx) => {
    const z = zByIdx.get(idx) ?? 0;
    return { ...r, zScore: z, atRisk: r.overallAvg !== null && (r.overallAvg < 60 || z <= -1.0) };
  });

  const allScores = [...studentAttempts.map((a) => Math.round(a.percentage)), ...studentEssays.map(essayPercent)];
  const stats = computeScoreStats(allScores);
  const pairs: [number, number][] = studentRows
    .filter((s) => s.quizAvg !== null && s.essayAvg !== null)
    .map((s) => [s.quizAvg as number, s.essayAvg as number]);
  const tierCounts = { needsFocus: 0, developing: 0, ready: 0, honors: 0 };
  for (const s of studentRows) {
    if (s.overallAvg !== null) tierCounts[classifyReadinessTier(s.overallAvg).key] += 1;
  }

  const cohortKpis: CohortKpis = {
    totalStudents: users.length,
    activeStudents: users.filter((u) => u.is_active).length,
    totalAttempts: studentAttempts.length,
    avgQuizPct: meanOrNull(studentAttempts.map((a) => Math.round(a.percentage))),
    totalEssays: studentEssays.length,
    avgEssayPct: meanOrNull(studentEssays.map(essayPercent)),
    passRatePct: allScores.length
      ? Math.round((allScores.filter((s) => s >= 70).length / allScores.length) * 100)
      : null,
    atRiskCount: studentRows.filter((s) => s.atRisk).length,
    medianPct: stats.median,
    iqrPct: stats.iqr,
    stdDevPct: stats.stdDev,
    quizEssayCorrelation: computeQuizEssayCorrelation(pairs),
    tierCounts,
  };

  const toItem = (
    id: string,
    uid: number,
    kind: "quiz" | "essay",
    title: string,
    subject: string,
    pct: number,
    date: string,
  ): ActivityItem => {
    const u = userMap.get(uid);
    return {
      id,
      userId: uid,
      studentName: u?.full_name ?? `Student #${uid}`,
      studentEmail: u?.email ?? "",
      kind,
      title,
      subject,
      pct,
      date,
    };
  };
  const recentFeed: ActivityItem[] = [
    ...studentAttempts.map((a) =>
      toItem(
        `q-${a.id}`,
        a.user_id,
        "quiz",
        a.quiz_title ?? `Quiz #${a.quiz_id}`,
        a.quiz_subject ?? "general",
        Math.round(a.percentage),
        a.completed_at,
      ),
    ),
    ...studentEssays.map((e) =>
      toItem(
        `e-${e.id}`,
        e.user_id,
        "essay",
        `Essay Prompt #${e.prompt_id}`,
        e.subject ?? "writing",
        essayPercent(e),
        e.created_at,
      ),
    ),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);

  return { userMap, studentAttempts, studentEssays, studentRows, cohortKpis, recentFeed };
}
