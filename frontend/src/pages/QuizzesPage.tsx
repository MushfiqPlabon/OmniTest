import { Plus } from "@lucide/solid";
import { useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, createSignal, isPending, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { QuizAdminDialog } from "@/components/quizzes/QuizAdminDialog";
import { QuizListPanel } from "@/components/quizzes/QuizListPanel";
import { QuizRunner } from "@/components/quizzes/QuizRunner";
import { AsyncBoundary, EmptyState } from "@/components/States";
import { fetchQuizzesPage, syncQuizPalette } from "@/lib/quizDraft";
import { useAuth } from "@/state/auth";
import { usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

export function QuizzesPage() {
  const auth = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [createOpen, setCreateOpen] = createSignal(false);

  const listPage = createMemo(async () => fetchQuizzesPage(apiQuery(8)));

  createEffect(
    () => {
      if (isPending(() => listPage())) return null;
      try {
        return listPage().items;
      } catch {
        return null;
      }
    },
    (items) => {
      if (items) syncQuizPalette(items);
    },
  );

  const deepLinkQuizId = () => {
    const raw = typeof searchParams.quizId === "string" ? Number(searchParams.quizId) : 0;
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  };

  const effectiveId = createMemo(() => {
    const dl = deepLinkQuizId();
    if (dl) return dl;
    const cur = selectedId();
    const items = listPage().items;
    return cur && items.some((q) => q.id === cur) ? cur : (items[0]?.id ?? null);
  });

  const activeQuiz = createMemo(async () => {
    const id = effectiveId();
    return id ? unwrap(api.GET("/api/v1/quizzes/{quiz_id}", { params: { path: { quiz_id: id } } })) : null;
  });

  const reloadQuizzes = () => void refresh(listPage);

  const del = useConfirmDelete(async (id) => {
    await unwrap(api.DELETE("/api/v1/quizzes/{quiz_id}", { params: { path: { quiz_id: id } } }));
    if (selectedId() === id) setSelectedId(null);
    if (deepLinkQuizId() === id) setSearchParams({ quizId: undefined });
    toast.push("Quiz deleted.", "info");
    reloadQuizzes();
  });

  return (
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="page-heading" tabindex="-1" class="text-2xl font-bold text-ink">
            Practice Quizzes
          </h1>
          <p class="text-sm text-muted">Instant server-graded drills with step-by-step explanations.</p>
        </div>
        <Show when={auth.isAdmin()}>
          <button
            type="button"
            class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
            onClick={() => setCreateOpen(true)}
          >
            <Plus class="h-4 w-4" /> New Quiz
          </button>
        </Show>
      </div>
      <FilterBar value={filters()} onChange={updateFilters} onClear={clearFilters} />
      <AsyncBoundary label="Loading quizzes…" onRetry={reloadQuizzes}>
        <Show
          when={listPage().items.length > 0 || deepLinkQuizId() !== null}
          fallback={
            <EmptyState title="No quizzes match" message="Try clearing filters or ask AI Tutor to generate one." />
          }
        >
          <div
            class={[
              "grid gap-5 lg:grid-cols-[20rem_1fr]",
              isPending(() => listPage()) ? "opacity-65 transition-opacity" : "",
            ]}
          >
            <Show
              when={listPage().items.length > 0}
              fallback={
                <EmptyState title="No filtered matches" message="Showing your deep-linked quiz on the right." />
              }
            >
              <QuizListPanel
                items={listPage().items}
                page={listPage().page}
                pages={listPage().pages}
                total={listPage().total}
                activeId={effectiveId()}
                isAdmin={auth.isAdmin()}
                onSelect={(id) => {
                  setSelectedId(id);
                  setSearchParams({ quizId: undefined });
                }}
                onDelete={(id) => del.setTargetId(id)}
                onPageChange={setPage}
              />
            </Show>
            <AsyncBoundary label="Loading quiz questions…" rows={2} onRetry={() => void refresh(activeQuiz)}>
              <Show when={activeQuiz()} keyed>
                {(quiz) => <QuizRunner quiz={quiz} />}
              </Show>
            </AsyncBoundary>
          </div>
        </Show>
      </AsyncBoundary>
      <QuizAdminDialog open={createOpen()} onClose={() => setCreateOpen(false)} onCreated={reloadQuizzes} />
      <ConfirmDialog
        open={del.targetId() !== null}
        title="Delete Quiz?"
        message="This permanently removes the quiz, all its questions, and recorded attempts."
        busy={del.deleting()}
        onCancel={() => del.setTargetId(null)}
        onConfirm={() => void del.confirm()}
      />
    </div>
  );
}
