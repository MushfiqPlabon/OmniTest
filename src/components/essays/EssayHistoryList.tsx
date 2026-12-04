import { GitCompareArrows } from "@lucide/solid";
import { createSignal, Errored, For, Loading, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { EssayDiffDialog } from "@/components/essays/EssayDiffDialog";
import { EssayFeedback } from "@/components/essays/EssayFeedback";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";

export function EssayHistoryList(props: { items: () => Schemas["EssayResponse"][]; onRetry: () => void }) {
  const [diffPair, setDiffPair] = createSignal<{
    prev: Schemas["EssayResponse"];
    curr: Schemas["EssayResponse"];
  } | null>(null);

  const revisionPairs = () => {
    const byPrompt = new Map<number, Schemas["EssayResponse"][]>();
    for (const item of props.items()) {
      byPrompt.set(item.prompt_id, [...(byPrompt.get(item.prompt_id) ?? []), item]);
    }
    const pairs: { promptId: number; prev: Schemas["EssayResponse"]; curr: Schemas["EssayResponse"] }[] = [];
    for (const [promptId, list] of byPrompt) {
      if (list.length < 2) continue;
      const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
      pairs.push({ promptId, prev: sorted[sorted.length - 2], curr: sorted[sorted.length - 1] });
    }
    return pairs;
  };

  return (
    <Errored
      fallback={(err, reset) => (
        <ErrorBanner
          error={err}
          onRetry={() => {
            reset();
            props.onRetry();
          }}
        />
      )}
    >
      <Loading fallback={<LoadingSkeleton label="Loading submissions…" rows={3} />}>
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
          <EssayDiffDialog pair={diffPair()} onClose={() => setDiffPair(null)} />
        </Show>
      </Loading>
    </Errored>
  );
}
