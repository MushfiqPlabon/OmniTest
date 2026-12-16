import { ChevronLeft, ChevronRight, Flag } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { QuizQuestionCard } from "@/components/quizzes/QuizQuestionCard";
import { createSelectionMap } from "@/lib/format";
import type { QuizDraftState } from "@/lib/quizDraft";

const EMPTY_ELIMINATED: string[] = [];

export function QuizQuestionList(props: {
  quizId: number;
  indexById: Map<number, number>;
  visible: Schemas["QuestionResponse"][];
  draft: QuizDraftState;
  submitting: boolean;
  onSubmit: (e: SubmitEvent) => void;
  onAnswer: (qid: number, val: string) => void;
  onToggleFlag: (qid: number) => void;
  onToggleEliminate: (qid: number, opt: string) => void;
}) {
  return (
    <form onSubmit={(e) => props.onSubmit(e)} class="space-y-5">
      <For each={props.visible}>
        {(q) => (
          <QuizQuestionCard
            quizId={props.quizId}
            question={q}
            index={props.indexById.get(q.id) ?? 0}
            value={props.draft.answers[String(q.id)] ?? ""}
            flagged={Boolean(props.draft.flagged[String(q.id)])}
            eliminated={props.draft.eliminated[String(q.id)] ?? EMPTY_ELIMINATED}
            onChange={(val) => props.onAnswer(q.id, val)}
            onToggleFlag={() => props.onToggleFlag(q.id)}
            onToggleEliminate={(opt) => props.onToggleEliminate(q.id, opt)}
          />
        )}
      </For>
      <button
        type="submit"
        disabled={props.submitting}
        class="glass-btn rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50"
      >
        {props.submitting ? "Grading…" : "Submit Quiz"}
      </button>
    </form>
  );
}

export function QuizNavigator(props: {
  questions: Schemas["QuestionResponse"][];
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  currentIdx: number;
  focusMode: boolean;
  onSelect: (idx: number) => void;
}) {
  const activeIdx = createSelectionMap(() => (props.focusMode ? props.currentIdx : null));

  return (
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge bg-canvas/70 p-2.5 text-xs">
      <div class="flex flex-wrap gap-1.5">
        <For each={props.questions}>
          {(q, idx) => {
            const isCurr = () => Boolean(activeIdx[String(idx())]);
            const isAns = () => Boolean((props.answers[String(q.id)] ?? "").trim());
            const isFlag = () => Boolean(props.flagged[String(q.id)]);
            return (
              <button
                type="button"
                aria-label={`Jump to question ${idx() + 1}`}
                aria-current={isCurr() ? "step" : undefined}
                onClick={() => props.onSelect(idx())}
                class={[
                  "inline-flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-lg border px-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors",
                  isCurr()
                    ? "border-brand bg-brand text-brand-ink"
                    : isFlag()
                      ? "border-accent bg-accent/15 text-accent"
                      : isAns()
                        ? "border-ok/40 bg-ok/15 text-ok"
                        : "border-edge bg-surface text-muted hover:text-ink",
                ]}
              >
                {idx() + 1}
                <Show when={isFlag()}>
                  <Flag class="h-2.5 w-2.5" />
                </Show>
              </button>
            );
          }}
        </For>
      </div>

      <Show when={props.focusMode && props.questions.length > 1}>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            disabled={props.currentIdx <= 0}
            aria-label="Previous question"
            onClick={() => props.onSelect(Math.max(0, props.currentIdx - 1))}
            class="inline-flex items-center gap-0.5 rounded-lg border border-edge bg-surface px-2 py-1 text-ink disabled:opacity-40"
          >
            <ChevronLeft class="h-3.5 w-3.5" /> Prev
          </button>
          <button
            type="button"
            disabled={props.currentIdx >= props.questions.length - 1}
            aria-label="Next question"
            onClick={() => props.onSelect(Math.min(props.questions.length - 1, props.currentIdx + 1))}
            class="inline-flex items-center gap-0.5 rounded-lg border border-edge bg-surface px-2 py-1 text-ink disabled:opacity-40"
          >
            Next <ChevronRight class="h-3.5 w-3.5" />
          </button>
        </div>
      </Show>
    </div>
  );
}
