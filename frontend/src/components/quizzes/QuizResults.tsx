import { CheckCircle2, MessageSquare, XCircle } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { chatPromptUrl } from "@/lib/format";

export function QuizResults(props: { result: Schemas["AttemptResponse"] }) {
  const navigate = useNavigate();

  const askWhy = (item: Schemas["AttemptDetailItem"]) => {
    const q = `Why is the answer "${item.correct_answer}" instead of "${item.student_answer || "blank"}" for: ${item.prompt}`;
    navigate(chatPromptUrl(q));
  };

  return (
    <div class="glass-surface space-y-4 rounded-2xl p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 class="text-base font-bold text-ink">Quiz Results</h3>
          <p class="text-xs text-muted">{props.result.feedback}</p>
        </div>
        <div class="flex items-center gap-3 font-mono text-sm font-semibold tabular-nums">
          <span class="rounded-xl bg-surface px-3 py-1.5 text-ink">
            {props.result.score} / {props.result.max_score}
          </span>
          <span class="rounded-xl bg-brand px-3 py-1.5 text-brand-ink">{props.result.percentage}%</span>
        </div>
      </div>

      <div class="space-y-2.5">
        <For each={props.result.details}>
          {(item, idx) => (
            <div class="reading-surface rounded-xl p-3.5 text-sm">
              <div class="flex items-start justify-between gap-2">
                <p class="font-medium text-ink">
                  Q{idx() + 1}. {item.prompt}
                </p>
                {item.is_correct ? (
                  <CheckCircle2 class="h-4 w-4 shrink-0 text-ok" />
                ) : (
                  <XCircle class="h-4 w-4 shrink-0 text-danger" />
                )}
              </div>
              <p class="mt-1 text-xs text-muted">
                Your answer: <span class="font-mono text-ink">{item.student_answer || "—"}</span> · Correct:{" "}
                <span class="font-mono text-ok">{item.correct_answer}</span>
              </p>
              <Show when={item.explanation}>
                <p class="mt-1 text-xs text-muted">{item.explanation}</p>
              </Show>
              <Show when={!item.is_correct}>
                <button
                  type="button"
                  class="mt-2 inline-flex items-center gap-1 rounded-lg bg-brand/15 px-2.5 py-1 text-xs font-medium text-brand hover:underline"
                  onClick={() => askWhy(item)}
                >
                  <MessageSquare class="h-3 w-3" /> Ask Tutor Why
                </button>
              </Show>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}
