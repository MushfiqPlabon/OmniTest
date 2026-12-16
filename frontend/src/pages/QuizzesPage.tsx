import { Plus } from "@lucide/solid";
import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, refresh, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { PageHeader } from "@/components/PageHeader";
import { QuizAdminDialog } from "@/components/quizzes/QuizAdminDialog";
import { QuizListPanel } from "@/components/quizzes/QuizListPanel";
import { QuizRunner } from "@/components/quizzes/QuizRunner";
import { AsyncBoundary, EmptyState } from "@/components/States";
import { useAuth } from "@/state/auth";
import { syncQuizPalette, usePaletteSync } from "@/state/commandRegistry";
import { parsePositiveIntParam, usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

function NewQuizBtn(props: { show: boolean; onOpen: () => void }) {
  return (
    <Show when={props.show}>
      <button type="button" class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink" onClick={() => props.onOpen()}>
        <Plus class="h-4 w-4" /> New Quiz
      </button>
    </Show>
  );
}

export function QuizzesPage() {
  const auth = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [createOpen, setCreateOpen] = createSignal(false);

  const listPage = createMemo(async () => unwrap(api.GET("/api/v1/quizzes", { params: { query: apiQuery(8) } })));

  usePaletteSync(() => listPage().items, syncQuizPalette);

  const deepLinkQuizId = () => parsePositiveIntParam(searchParams.quizId);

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
      <PageHeader
        title="Practice Quizzes"
        subtitle="Instant server-graded drills with step-by-step explanations."
        actions={<NewQuizBtn show={auth.isAdmin()} onOpen={() => setCreateOpen(true)} />}
      />
      <FilterBar value={filters()} onChange={updateFilters} onClear={clearFilters} />
      <AsyncBoundary label="Loading quizzes…" onRetry={reloadQuizzes}>
        <Show
          when={listPage().items.length > 0 || deepLinkQuizId() !== null}
          fallback={
            <EmptyState title="No quizzes match" message="Try clearing filters or ask AI Tutor to generate one." />
          }
        >
          <div class="grid gap-5 lg:grid-cols-[20rem_1fr]">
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
