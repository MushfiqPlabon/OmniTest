import { GitCompareArrows } from "@lucide/solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { EssayDiffDialog } from "@/components/essays/EssayDiffDialog";
import { EssayFeedback } from "@/components/essays/EssayFeedback";
import { AsyncBoundary, EmptyState } from "@/components/States";
import { groupBy } from "@/lib/format";

export function EssayHistoryList(props: {
  items: () => Schemas["EssayResponse"][];
  hasMore?: () => boolean;
  onLoadMore?: () => void;
  onRetry: () => void;
}) {
  const [diffPair, setDiffPair] = createSignal<{
    prev: Schemas["EssayResponse"];
    curr: Schemas["EssayResponse"];
  } | null>(null);

  const revisionPairs = createMemo(() => {
    const byPrompt = groupBy(props.items(), (item) => item.prompt_id);
    const pairs: { promptId: number; prev: Schemas["EssayResponse"]; curr: Schemas["EssayResponse"] }[] = [];
    for (const [promptId, list] of byPrompt) {
      if (list.length < 2) continue;
      const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
      pairs.push({ promptId, prev: sorted[sorted.length - 2], curr: sorted[sorted.length - 1] });
    }
    return pairs;
  });

  return (
    <AsyncBoundary label="Loading submissions…" rows={3} onRetry={props.onRetry}>
      <Show
        when={props.items().length > 0}
        fallback={<EmptyState title="No submissions yet" message="Pick a prompt to write your first graded essay." />}
      >
        <Show when={revisionPairs().length > 0}>
          <div class="mb-3 flex flex-wrap items-center gap-2">
            <For each={revisionPairs()}>
              {(p) => (
                <button
                  type="button"
                  onClick={() => setDiffPair({ prev: p.prev, curr: p.curr })}
                  class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
                >
                  <GitCompareArrows class="h-3.5 w-3.5 text-brand" />
                  Compare Revisions (Prompt #{p.promptId})
                </button>
              )}
            </For>
          </div>
        </Show>
        <div class="space-y-4">
          <For each={props.items()}>{(item) => <EssayFeedback essay={item} />}</For>
        </div>
        <Show when={props.hasMore?.()}>
          <div class="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => props.onLoadMore?.()}
              class="glass-btn rounded-xl border border-edge bg-surface px-4 py-2 text-xs font-semibold text-ink"
            >
              Load older submissions
            </button>
          </div>
        </Show>
        <EssayDiffDialog pair={diffPair()} onClose={() => setDiffPair(null)} />
      </Show>
    </AsyncBoundary>
  );
}
