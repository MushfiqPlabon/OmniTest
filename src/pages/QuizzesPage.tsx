import { Plus } from "@lucide/solid";
import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, Errored, isPending, Loading, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { QuizAdminDialog } from "@/components/quizzes/QuizAdminDialog";
import { QuizListPanel } from "@/components/quizzes/QuizListPanel";
import { QuizRunner } from "@/components/quizzes/QuizRunner";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { fetchQuizzesPage } from "@/lib/quizDraft";
import { useAuth } from "@/state/auth";
import { invalidateCache } from "@/state/cache";
import { usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";

export function QuizzesPage() {
  const auth = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [createOpen, setCreateOpen] = createSignal(false);
  const [confirmDeleteId, setConfirmDeleteId] = createSignal<number | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const listPage = createMemo(async () => fetchQuizzesPage(apiQuery(8)));

  const deepLinkQuizId = () => {
    const raw = typeof searchParams.quizId === "string" ? Number(searchParams.quizId) : 0;
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  };

  const effectiveId = createMemo(() => {
    const cur = selectedId() ?? deepLinkQuizId();
    const items = listPage().items;
    return cur && (items.some((q) => q.id === cur) || deepLinkQuizId() === cur) ? cur : (items[0]?.id ?? null);
  });

  const activeQuiz = createMemo(async () => {
    const id = effectiveId();
    return id ? unwrap(api.GET("/api/v1/quizzes/{quiz_id}", { params: { path: { quiz_id: id } } })) : null;
  });

  const reloadQuizzes = () => {
    invalidateCache("quizzes:");
    void refresh(listPage);
  };
  const retry = (fn: () => void, reset: () => void) => () => {
    fn();
    reset();
  };

  const confirmDelete = async () => {
    const id = confirmDeleteId();
    if (id === null) return;
    setDeleting(true);
    try {
      await unwrap(api.DELETE("/api/v1/quizzes/{quiz_id}", { params: { path: { quiz_id: id } } }));
      if (selectedId() === id) setSelectedId(null);
      setConfirmDeleteId(null);
      toast.push("Quiz deleted.", "info");
      reloadQuizzes();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setDeleting(false);
    }
  };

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
      <Errored fallback={(err, reset) => <ErrorBanner error={err} onRetry={retry(reloadQuizzes, reset)} />}>
        <Loading fallback={<LoadingSkeleton label="Loading quizzes…" />}>
          <Show
            when={listPage().items.length > 0}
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
                onDelete={(id) => setConfirmDeleteId(id)}
                onPageChange={setPage}
              />
              <Errored
                fallback={(err, reset) => (
                  <ErrorBanner error={err} onRetry={retry(() => void refresh(activeQuiz), reset)} />
                )}
              >
                <Loading fallback={<LoadingSkeleton label="Loading quiz questions…" rows={2} />}>
                  <Show when={activeQuiz()} keyed>
                    {(quiz) => <QuizRunner quiz={quiz} />}
                  </Show>
                </Loading>
              </Errored>
            </div>
          </Show>
        </Loading>
      </Errored>
      <QuizAdminDialog open={createOpen()} onClose={() => setCreateOpen(false)} onCreated={reloadQuizzes} />
      <ConfirmDialog
        open={confirmDeleteId() !== null}
        title="Delete Quiz?"
        message="This permanently removes the quiz, all its questions, and recorded attempts."
        busy={deleting()}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
