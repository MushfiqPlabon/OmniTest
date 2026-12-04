import { api, unwrap } from "@/api/client";
import { buildAdminAnalytics } from "@/components/admin/adminStats";
import { fetchMaterialsPage } from "@/lib/offlineGuides";
import { fetchQuizzesPage } from "@/lib/quizDraft";
import { cachedFetch } from "@/state/cache";

export function fetchMyAnalytics() {
  return cachedFetch("analytics:my", async () => {
    const [attempts, essays] = await Promise.all([
      unwrap(api.GET("/api/v1/quizzes/attempts/my", { params: { query: { limit: 50, offset: 0 } } })),
      unwrap(api.GET("/api/v1/essays/my", { params: { query: { limit: 50, offset: 0 } } })),
    ]);
    return { attempts, essays };
  });
}

export function fetchAdminOverview() {
  return cachedFetch("admin:overview", async () => {
    const [health, users, attempts, essays, materials, quizzes, prompts] = await Promise.all([
      unwrap(api.GET("/api/v1/health")),
      unwrap(api.GET("/api/v1/auth/users", { params: { query: { role: "student", limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/essays", { params: { query: { limit: 100, offset: 0 } } })),
      unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 1 } } })),
      unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 100 } } })),
      unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 1 } } })),
    ]);
    return {
      health,
      users,
      attempts,
      essays,
      quizList: quizzes.items,
      catalog: { m: materials.total, q: quizzes.total, p: prompts.total },
      ...buildAdminAnalytics(users, attempts, essays),
    };
  });
}

export function prefetchRoute(path: string, isAdmin: boolean): void {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (path === "/quizzes") void fetchQuizzesPage({ page: 1, size: 8 }).catch(() => {});
  else if (path === "/materials") void fetchMaterialsPage({ page: 1, size: 9 }).catch(() => {});
  else if (path === "/analytics") void fetchMyAnalytics().catch(() => {});
  else if (path === "/admin" && isAdmin) void fetchAdminOverview().catch(() => {});
}
