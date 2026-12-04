import type { Change } from "diff";
import { createEffect, createSignal, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";

export function EssayDiffDialog(props: {
  pair: { prev: Schemas["EssayResponse"]; curr: Schemas["EssayResponse"] } | null;
  onClose: () => void;
}) {
  const [chunks, setChunks] = createSignal<Change[]>([]);

  createEffect(
    () => props.pair,
    (pair) => {
      if (!pair) {
        setChunks([]);
        return;
      }
      let cancelled = false;
      void import("diff").then(({ diffWords }) => {
        if (!cancelled) setChunks(diffWords(pair.prev.response_text, pair.curr.response_text));
      });
      return () => {
        cancelled = true;
      };
    },
  );

  const deltas = () => {
    const p = props.pair;
    if (!p) return [];
    const curScores = p.curr.criteria_scores ?? {};
    const prevScores = p.prev.criteria_scores ?? {};
    return Object.keys(curScores).map((name) => {
      const diff = Math.round(((curScores[name] ?? 0) - (prevScores[name] ?? 0)) * 10) / 10;
      return { name, curr: curScores[name] ?? 0, diff };
    });
  };

  return (
    <GlassDialog
      open={Boolean(props.pair)}
      title={`Revision Diff · Prompt #${props.pair?.curr.prompt_id ?? ""}`}
      onClose={() => props.onClose()}
    >
      <Show when={props.pair} keyed>
        {(p) => (
          <div class="space-y-4 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge bg-canvas p-3">
              <span>
                Score change:{" "}
                <strong class="font-mono text-ink tabular-nums">
                  {p.prev.score} → {p.curr.score}/{p.curr.max_score}
                </strong>
              </span>
              <span class="text-muted">Green = added · Red strikethrough = removed</span>
            </div>
            <Show when={deltas().length > 0}>
              <div class="flex flex-wrap gap-2">
                <For each={deltas()}>
                  {(d) => (
                    <span class="rounded-full border border-edge bg-surface px-2.5 py-1 font-mono text-[11px] tabular-nums">
                      {d.name}: {d.curr}{" "}
                      <strong class={d.diff >= 0 ? "text-ok" : "text-danger"}>
                        ({d.diff >= 0 ? `+${d.diff}` : d.diff})
                      </strong>
                    </span>
                  )}
                </For>
              </div>
            </Show>
            <div class="reading-surface max-h-72 overflow-y-auto rounded-xl p-4 text-sm leading-relaxed text-ink">
              <For each={chunks()}>
                {(part) => (
                  <span
                    class={
                      part.added
                        ? "rounded bg-ok/20 px-0.5 text-ok"
                        : part.removed
                          ? "rounded bg-danger/20 px-0.5 text-danger line-through"
                          : ""
                    }
                  >
                    {part.value}
                  </span>
                )}
              </For>
            </div>
          </div>
        )}
      </Show>
    </GlassDialog>
  );
}
