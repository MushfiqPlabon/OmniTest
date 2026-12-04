import { createMemo, createSignal, Errored, isPending, Loading, refresh, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { AdminHeader, AdminKpiStrip } from "@/components/admin/AdminBanner";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { CurriculumCoverageCard } from "@/components/admin/CurriculumCoverageCard";
import { EssayAdminDialog } from "@/components/essays/EssayAdminDialog";
import { MaterialAdminDialog } from "@/components/materials/MaterialAdminDialog";
import { QuizAdminDialog } from "@/components/quizzes/QuizAdminDialog";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { useAuth } from "@/state/auth";
import { cachedFetch, invalidateCache } from "@/state/cache";

export function AdminCurriculumPage() {
  const auth = useAuth();
  const [matOpen, setMatOpen] = createSignal(false);
  const [quizOpen, setQuizOpen] = createSignal(false);
  const [promptOpen, setPromptOpen] = createSignal(false);

  const catalog = createMemo(async () =>
    cachedFetch("admin:catalog", async () => {
      const [health, materials, quizzes, prompts, users] = await Promise.all([
        unwrap(api.GET("/api/v1/health")),
        unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 50 } } })),
        unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 50 } } })),
        unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 50 } } })),
        unwrap(api.GET("/api/v1/auth/users", { params: { query: { limit: 100, offset: 0 } } })),
      ]);
      const userMap = new Map<number, Schemas["UserResponse"]>();
      for (const u of users) userMap.set(u.id, u);
      return { health, materials, quizzes, prompts, userMap };
    }),
  );

  const reloadCatalog = () => {
    invalidateCache("admin:");
    invalidateCache("materials:");
    invalidateCache("quizzes:");
    void refresh(catalog);
  };

  return (
    <Show
      when={auth.isAdmin()}
      fallback={
        <EmptyState
          title="Admin access required"
          message="Sign in as an administrator to access curriculum management."
        />
      }
    >
      <div class="space-y-6">
        <AdminHeader
          onNewMaterial={() => setMatOpen(true)}
          onNewQuiz={() => setQuizOpen(true)}
          onNewPrompt={() => setPromptOpen(true)}
        />

        <Errored
          fallback={(err, reset) => (
            <ErrorBanner
              error={err}
              onRetry={() => {
                reset();
                reloadCatalog();
              }}
            />
          )}
        >
          <Loading fallback={<LoadingSkeleton label="Loading curriculum catalog..." rows={4} />}>
            <div
              class={
                isPending(() => catalog()) ? "space-y-6 opacity-60 transition-opacity" : "space-y-6 transition-opacity"
              }
            >
              <AdminKpiStrip
                materials={catalog().materials.total}
                quizzes={catalog().quizzes.total}
                prompts={catalog().prompts.total}
                healthText={`${catalog().health.status} · v${catalog().health.version}`}
              />
              <CurriculumCoverageCard
                materials={catalog().materials.items}
                quizzes={catalog().quizzes.items}
                prompts={catalog().prompts.items}
              />
              <AdminTabs
                materials={catalog().materials.items}
                quizzes={catalog().quizzes.items}
                prompts={catalog().prompts.items}
                userMap={catalog().userMap}
                onRefresh={reloadCatalog}
              />
            </div>
          </Loading>
        </Errored>

        <MaterialAdminDialog
          open={matOpen()}
          editing={null}
          onClose={() => setMatOpen(false)}
          onSaved={reloadCatalog}
        />
        <QuizAdminDialog open={quizOpen()} onClose={() => setQuizOpen(false)} onCreated={reloadCatalog} />
        <EssayAdminDialog open={promptOpen()} onClose={() => setPromptOpen(false)} onCreated={reloadCatalog} />
      </div>
    </Show>
  );
}
