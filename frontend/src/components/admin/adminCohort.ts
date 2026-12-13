import { api, unwrap } from "@/api/client";
import { buildAdminAnalytics, type UserRow } from "@/components/admin/adminStats";
import { registerEntityGroup } from "@/state/commandRegistry";

export async function fetchAdminCohort() {
  const [users, attempts, essays] = await Promise.all([
    unwrap(api.GET("/api/v1/auth/users", { params: { query: { role: "student", limit: 100, offset: 0 } } })),
    unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { limit: 100, offset: 0 } } })),
    unwrap(api.GET("/api/v1/essays", { params: { query: { limit: 100, offset: 0 } } })),
  ]);
  const analytics = buildAdminAnalytics(users, attempts, essays);
  return {
    users,
    attempts: analytics.studentAttempts,
    essays: analytics.studentEssays,
    truncated: users.length === 100 || attempts.length === 100 || essays.length === 100,
    ...analytics,
  };
}

export function syncStudentPalette(users: UserRow[]) {
  registerEntityGroup(
    "stu",
    users.map((u) => ({
      id: `stu:${u.id}`,
      group: "Jump to Item",
      label: u.full_name,
      hint: `Student · ${u.email}`,
      adminOnly: true,
      path: `/admin/students?search=${encodeURIComponent(u.email)}`,
    })),
  );
}
