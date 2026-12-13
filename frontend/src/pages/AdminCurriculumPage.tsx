import { createMemo, createSignal, isPending, refresh, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { AdminHeader, AdminKpiStrip } from "@/components/admin/AdminBanner";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { CurriculumCoverageCard } from "@/components/admin/CurriculumCoverageCard";
import { EssayAdminDialog } from "@/components/essays/EssayAdminDialog";
import { MaterialAdminDialog } from "@/components/materials/MaterialAdminDialog";
import { QuizAdminDialog } from "@/components/quizzes/QuizAdminDialog";
import { AsyncBoundary } from "@/components/States";

export function AdminCurriculumPage() {
  const [matOpen, setMatOpen] = createSignal(false);
  const [quizOpen, setQuizOpen] = createSignal(false);
  const [promptOpen, setPromptOpen] = createSignal(false);

  const catalog = createMemo(async () => {
    const [health, materials, quizzes, prompts, users] = await Promise.all([
      unwrap(api.GET("/api/v1/health")),
      unwrap(api.GET("/api/v1/materials", { params: { query: { page: 1, size: 100 } } })),
      unwrap(api.GET("/api/v1/quizzes", { params: { query: { page: 1, size: 100 } } })),
      unwrap(api.GET("/api/v1/essays/prompts", { params: { query: { page: 1, size: 100 } } })),
      unwrap(api.GET("/api/v1/auth/users", { params: { query: { limit: 100, offset: 0 } } })),
    ]);
    const userMap = new Map<number, Schemas["UserResponse"]>();
    for (const u of users) userMap.set(u.id, u);
    return { health, materials, quizzes, prompts, userMap };
  });

  const reloadCatalog = () => void refresh(catalog);

  return (
    <AdminGuard>
      <div class="space-y-6">
        <AdminHeader
          onNewMaterial={() => setMatOpen(true)}
          onNewQuiz={() => setQuizOpen(true)}
          onNewPrompt={() => setPromptOpen(true)}
        />

        <AsyncBoundary label="Loading curriculum catalog..." rows={4} onRetry={reloadCatalog}>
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
            <Show
              when={
                catalog().materials.items.length < catalog().materials.total ||
                catalog().quizzes.items.length < catalog().quizzes.total ||
                catalog().prompts.items.length < catalog().prompts.total
              }
            >
              <p class="text-xs text-muted">Showing up to 100 items per section in this overview.</p>
            </Show>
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
        </AsyncBoundary>

        <MaterialAdminDialog
          open={matOpen()}
          editing={null}
          onClose={() => setMatOpen(false)}
          onSaved={reloadCatalog}
        />
        <QuizAdminDialog open={quizOpen()} onClose={() => setQuizOpen(false)} onCreated={reloadCatalog} />
        <EssayAdminDialog open={promptOpen()} onClose={() => setPromptOpen(false)} onCreated={reloadCatalog} />
      </div>
    </AdminGuard>
  );
}
