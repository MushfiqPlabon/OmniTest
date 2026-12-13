import { GitCompareArrows } from "@lucide/solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { EssayDiffDialog } from "@/components/essays/EssayDiffDialog";
import { EssayFeedback } from "@/components/essays/EssayFeedback";
import { AsyncBoundary, EmptyState } from "@/components/States";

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
    const top2 = new Map<number, [Schemas["EssayResponse"], Schemas["EssayResponse"] | null]>();
    for (const item of props.items()) {
      const slot = top2.get(item.prompt_id);
      if (!slot) {
        top2.set(item.prompt_id, [item, null]);
        continue;
      }
      const [first, second] = slot;
      if (!second) {
        slot[0] = item.created_at < first.created_at ? item : first;
        slot[1] = item.created_at < first.created_at ? first : item;
      } else if (item.created_at > second.created_at) {
        slot[0] = second;
        slot[1] = item;
      } else if (item.created_at > first.created_at) {
        slot[0] = item;
      }
    }
    const pairs: { promptId: number; prev: Schemas["EssayResponse"]; curr: Schemas["EssayResponse"] }[] = [];
    for (const [promptId, [prev, curr]] of top2) {
      if (curr) pairs.push({ promptId, prev, curr });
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
