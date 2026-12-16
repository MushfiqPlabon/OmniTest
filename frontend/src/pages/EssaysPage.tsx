import { History, Plus } from "@lucide/solid";
import { createMemo, createSignal, refresh, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EssayAdminDialog } from "@/components/essays/EssayAdminDialog";
import { EssayHistoryList } from "@/components/essays/EssayHistoryList";
import { EssayPromptsView } from "@/components/essays/EssayPromptsView";
import { EssayWorkspace } from "@/components/essays/EssayWorkspace";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/state/auth";
import { usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";
import { useConfirmDelete } from "@/state/useConfirmDelete";

function EssayStudioActions(props: {
  viewHistory: boolean;
  isAdmin: boolean;
  onToggleHistory: () => void;
  onNewPrompt: () => void;
}) {
  return (
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3 py-2 text-xs font-medium text-ink" aria-pressed={props.viewHistory ? "true" : "false"} onClick={() => props.onToggleHistory()}>
        <History class="h-4 w-4" />{props.viewHistory ? "Browse Prompts" : "My Submissions"}
      </button>
      <Show when={props.isAdmin}>
        <button type="button" class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink" onClick={() => props.onNewPrompt()}>
          <Plus class="h-4 w-4" /> New Prompt
        </button>
      </Show>
    </div>
  );
}

function useEssayHistory(enabled: () => boolean) {
  const [older, setOlder] = createSignal<{ items: Schemas["EssayResponse"][]; cursor?: number | null }>({ items: [] });
  const history = createMemo(async () =>
    enabled() ? unwrap(api.GET("/api/v1/essays/my", { params: { query: { limit: 15 } } })) : { items: [], next_before_id: null as number | null },
  );
  const nextCursor = () => (older().cursor !== undefined ? older().cursor : (history().next_before_id ?? null));
  const merged = createMemo(() => (older().items.length ? [...history().items, ...older().items] : history().items));
  const reset = () => { setOlder({ items: [] }); void refresh(history); };
  const loadMoreAction = useAsyncAction("Failed to load older submissions");
  const loadMore = async () => {
    const before_id = nextCursor();
    if (!before_id) return;
    await loadMoreAction.run(async () => {
      const p = await unwrap(api.GET("/api/v1/essays/my", { params: { query: { limit: 15, before_id } } }));
      setOlder((prev) => ({ items: [...prev.items, ...p.items], cursor: p.next_before_id ?? null }));
    });
  };
  return { merged, hasMore: () => nextCursor() !== null, reset, loadMore };
}

export function EssaysPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selected, setSelected] = createSignal<Schemas["PromptResponse"] | null>(null);
  const [viewHistory, setViewHistory] = createSignal(false);
  const [adminOpen, setAdminOpen] = createSignal(false);
  const prompts = createMemo(async () => unwrap(api.GET("/api/v1/essays/prompts", { params: { query: apiQuery(8) } })));
  const history = useEssayHistory(viewHistory);

  const del = useConfirmDelete(async (id) => {
    await unwrap(api.DELETE("/api/v1/essays/prompts/{prompt_id}", { params: { path: { prompt_id: id } } }));
    if (selected()?.id === id) setSelected(null);
    void refresh(prompts);
    toast.push("Prompt deleted", "info");
  });

  return (
    <div class="space-y-5">
      <PageHeader
        title="Essay Studio"
        subtitle="Draft long-form responses against rubric criteria for detailed evaluation."
        actions={
          <EssayStudioActions
            viewHistory={viewHistory()}
            isAdmin={isAdmin()}
            onToggleHistory={() => { setSelected(null); setViewHistory((v) => !v); }}
            onNewPrompt={() => setAdminOpen(true)}
          />
        }
      />
      <Show
        when={selected()}
        keyed
        fallback={
          <Show
            when={!viewHistory()}
            fallback={<EssayHistoryList items={history.merged} hasMore={history.hasMore} onLoadMore={() => void history.loadMore()} onRetry={history.reset} />}
          >
            <EssayPromptsView
              filters={filters()}
              prompts={prompts}
              isAdmin={isAdmin()}
              onFilterChange={updateFilters}
              onClearFilters={clearFilters}
              onPageChange={setPage}
              onRetry={() => void refresh(prompts)}
              onWrite={(item) => { setViewHistory(false); setSelected(item); }}
              onDelete={(id) => del.setTargetId(id)}
            />
          </Show>
        }
      >
        {(p) => <EssayWorkspace prompt={p} onBack={() => setSelected(null)} onGraded={history.reset} />}
      </Show>
      <EssayAdminDialog open={adminOpen()} onClose={() => setAdminOpen(false)} onCreated={() => void refresh(prompts)} />
      <ConfirmDialog open={del.targetId() !== null} title="Delete Essay Prompt?" message="This permanently removes the prompt and all student essay submissions for it." busy={del.deleting()} onCancel={() => del.setTargetId(null)} onConfirm={() => void del.confirm()} />
    </div>
  );
}
