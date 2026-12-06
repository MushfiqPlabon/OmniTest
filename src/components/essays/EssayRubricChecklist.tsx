import { CheckSquare, Pause, Play, Timer } from "@lucide/solid";
import { createSignal, For, onCleanup } from "solid-js";
import type { Schemas } from "@/api/client";
import { formatClock } from "@/lib/format";

const TARGET_WORDS = 250;
const GED_RLA_SECONDS = 45 * 60;

export function EssayRubricChecklist(props: { rubric: Schemas["EssayRubric"]; wordCount: number }) {
  const [remaining, setRemaining] = createSignal(GED_RLA_SECONDS);
  const [running, setRunning] = createSignal(false);
  let timer: ReturnType<typeof setInterval> | undefined;

  const toggleTimer = () => {
    const next = !running();
    setRunning(next);
    clearInterval(timer);
    if (next) {
      timer = setInterval(() => {
        setRemaining((r) => {
          if (r <= 1) {
            clearInterval(timer);
            setRunning(false);
            return 0;
          }
          return r - 1;
        });
      }, 1000);
    }
  };
  onCleanup(() => clearInterval(timer));

  return (
    <aside class="reading-surface h-fit space-y-4 rounded-2xl p-4 text-xs">
      <div class="flex items-center justify-between border-b border-edge pb-2.5">
        <span class="font-semibold text-ink">Exam Pacing Timer</span>
        <button
          type="button"
          class="glass-btn inline-flex items-center gap-1 rounded-lg border border-edge bg-canvas px-2.5 py-1 font-mono text-ink tabular-nums"
          onClick={toggleTimer}
        >
          <Timer class="h-3.5 w-3.5 text-brand" />
          {formatClock(remaining())}
          {running() ? <Pause class="h-3 w-3" /> : <Play class="h-3 w-3" />}
        </button>
      </div>

      <div>
        <div class="mb-1 flex items-center justify-between text-muted">
          <span>Target Length</span>
          <span class="font-mono font-semibold text-ink tabular-nums">
            {props.wordCount} / {TARGET_WORDS}+ words
          </span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-canvas">
          <div
            class="h-full rounded-full bg-brand transition-all duration-200"
            style={{ width: `${Math.min(100, Math.round((props.wordCount / TARGET_WORDS) * 100))}%` }}
          />
        </div>
      </div>

      <div class="space-y-2">
        <p class="flex items-center gap-1.5 font-semibold text-ink">
          <CheckSquare class="h-3.5 w-3.5 text-brand" /> Grading Rubric ({props.rubric.max_score} pts)
        </p>
        <For each={props.rubric.criteria ?? []}>
          {(c) => (
            <div class="rounded-xl border border-edge bg-canvas p-2.5">
              <div class="flex justify-between font-medium text-ink">
                <span>{c.name}</span>
                <span class="font-mono text-brand tabular-nums">/{c.max}</span>
              </div>
              {c.desc && <p class="mt-0.5 text-[11px] text-muted">{c.desc}</p>}
            </div>
          )}
        </For>
      </div>
    </aside>
  );
}
