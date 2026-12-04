import { api, unwrap } from "@/api/client";
import { cachedFetch } from "@/state/cache";

export function prefetchRoute(path: string, isAdmin: boolean): void {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const run = (key: string, fn: () => Promise<unknown>) => void cachedFetch(key, fn).catch(() => {});

  if (path === "/chat") run("chat:sessions", () => unwrap(api.GET("/api/v1/chat/sessions")));
  else if (path === "/quizzes")
    run("quizzes:p=1", () => unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 8 } } })));
  else if (path === "/materials")
    run("materials:p=1", () => unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 9 } } })));
  else if (path === "/essays")
    run("essays:prompts:1", () =>
      unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 8 } } })),
    );
  else if (path === "/analytics") {
    run("analytics:my", () =>
      Promise.all([
        unwrap(api.GET("/api/v1/quizzes/attempts/my", { params: { query: { limit: 50, offset: 0 } } })),
        unwrap(api.GET("/api/v1/essays/my", { params: { query: { limit: 50, offset: 0 } } })),
      ]),
    );
  } else if (path === "/admin" && isAdmin) {
    run("admin:overview", () =>
      Promise.all([
        unwrap(api.GET("/api/v1/health")),
        unwrap(api.GET("/api/v1/auth/users", { params: { query: { role: "student", limit: 100, offset: 0 } } })),
        unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { limit: 100, offset: 0 } } })),
        unwrap(api.GET("/api/v1/essays", { params: { query: { limit: 100, offset: 0 } } })),
        unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 1 } } })),
        unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 100 } } })),
        unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 1 } } })),
      ]),
    );
  }
}
