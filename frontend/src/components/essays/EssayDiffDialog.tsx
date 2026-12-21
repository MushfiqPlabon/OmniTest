import { createMemo, For, lazyModule, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";
import { AsyncBoundary } from "@/components/States";

const loadDiff = lazyModule(() => import("diff"));

function EssayDiffBody(props: { prev: Schemas["EssayResponse"]; curr: Schemas["EssayResponse"] }) {
  const chunks = createMemo(async () => {
    const { diffWords } = await loadDiff();
    return diffWords(props.prev.response_text, props.curr.response_text);
  });

  const deltas = createMemo(() => {
    const curScores = props.curr.criteria_scores ?? {};
    const prevScores = props.prev.criteria_scores ?? {};
    return Object.keys(curScores).map((name) => {
      const diff = Math.round(((curScores[name] ?? 0) - (prevScores[name] ?? 0)) * 10) / 10;
      return { name, curr: curScores[name] ?? 0, diff };
    });
  });

  return (
    <div class="space-y-4 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge bg-canvas p-3">
        <span>
          Score change:{" "}
          <strong class="font-mono text-ink tabular-nums">
            {props.prev.score} → {props.curr.score}/{props.curr.max_score}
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
                <strong class={d.diff >= 0 ? "text-ok" : "text-danger"}>({d.diff >= 0 ? `+${d.diff}` : d.diff})</strong>
              </span>
            )}
          </For>
        </div>
      </Show>
      <AsyncBoundary label="Computing diff..." rows={2}>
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
      </AsyncBoundary>
    </div>
  );
}

export function EssayDiffDialog(props: {
  pair: { prev: Schemas["EssayResponse"]; curr: Schemas["EssayResponse"] } | null;
  onClose: () => void;
}) {
  return (
    <GlassDialog
      open={Boolean(props.pair)}
      title={`Revision Diff · Prompt #${props.pair?.curr.prompt_id ?? ""}`}
      onClose={() => props.onClose()}
    >
      <Show when={props.pair} keyed>
        {(p) => <EssayDiffBody prev={p.prev} curr={p.curr} />}
      </Show>
    </GlassDialog>
  );
}
