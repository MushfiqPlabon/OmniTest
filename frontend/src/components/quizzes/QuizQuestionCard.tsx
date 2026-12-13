import { Flag, Strikethrough } from "@lucide/solid";
import { createMemo, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";

export function QuizQuestionCard(props: {
  quizId: number;
  question: Schemas["QuestionResponse"];
  index: number;
  value: string;
  flagged: boolean;
  eliminated: string[];
  onChange: (val: string) => void;
  onToggleFlag: () => void;
  onToggleEliminate: (opt: string) => void;
}) {
  const eliminatedSet = createMemo(() => new Set(props.eliminated));
  return (
    <fieldset class="space-y-2.5 border-b border-edge pb-4 last:border-b-0">
      <div class="flex items-start justify-between gap-2">
        <legend class="text-sm font-semibold text-ink">
          {props.index + 1}. {props.question.prompt}
        </legend>
        <button
          type="button"
          aria-pressed={props.flagged ? "true" : "false"}
          aria-label={`Flag question ${props.index + 1} for review`}
          class={[
            "inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium",
            props.flagged ? "bg-accent/15 text-accent" : "text-muted hover:text-ink",
          ]}
          onClick={() => props.onToggleFlag()}
        >
          <Flag class="h-3 w-3" /> Flag
        </button>
      </div>
      <Show
        when={props.question.type === "mcq" && props.question.options && props.question.options.length > 0}
        fallback={
          <input
            type="text"
            value={props.value}
            onInput={(e) => props.onChange(e.currentTarget.value)}
            placeholder="Type your answer…"
            class="w-full rounded-xl border border-edge bg-canvas px-3 py-2 text-sm text-ink"
          />
        }
      >
        <div class="grid gap-2">
          <For each={props.question.options ?? []}>
            {(opt) => {
              const crossed = () => eliminatedSet().has(opt);
              return (
                <div class="flex items-center gap-1.5">
                  <label
                    class={[
                      "flex flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-edge bg-canvas px-3.5 py-2 text-sm text-ink hover:border-brand",
                      crossed() ? "opacity-55 line-through" : "",
                    ]}
                  >
                    <input
                      type="radio"
                      name={`quiz-${props.quizId}-q-${props.question.id}`}
                      checked={props.value === opt}
                      onChange={() => props.onChange(opt)}
                    />
                    <span>{opt}</span>
                  </label>
                  <button
                    type="button"
                    aria-pressed={crossed() ? "true" : "false"}
                    aria-label={`Eliminate option ${opt.slice(0, 24)}`}
                    title="Cross out option"
                    onClick={() => props.onToggleEliminate(opt)}
                    class={[
                      "rounded-lg border p-2 text-xs transition-colors",
                      crossed()
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-edge bg-surface text-muted hover:text-ink",
                    ]}
                  >
                    <Strikethrough class="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </fieldset>
  );
}
