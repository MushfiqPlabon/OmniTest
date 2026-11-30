import { api, type Schemas, unwrap } from "@/api/client";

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
  zScore: number;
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
  medianPct: number | null;
  iqrPct: number | null;
  stdDevPct: number | null;
  quizEssayCorrelation: number | null;
  tierCounts: { needsFocus: number; developing: number; ready: number; honors: number };
}

export const essayPercent = (e: EssayRow) => (e.max_score > 0 ? Math.round((e.score / e.max_score) * 100) : 0);

export async function updateStudentStatus(userId: number, isActive: boolean) {
  return unwrap(
    api.PATCH("/api/v1/auth/users/{user_id}", { params: { path: { user_id: userId } }, body: { is_active: isActive } }),
  );
}
