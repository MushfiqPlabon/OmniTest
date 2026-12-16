import { createSignal, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { TabList } from "@/components/TabList";
import { formatShortDate, toPercent } from "@/lib/format";

export function StudentSubmissionTabs(props: {
  attempts: Schemas["UserAttemptSummaryResponse"][];
  essays: Schemas["EssayResponse"][];
}) {
  const [tab, setTab] = createSignal<"quizzes" | "essays">("quizzes");
  return (
    <>
      <TabList
        options={[
          { value: "quizzes" as const, label: `Quiz Attempts (${props.attempts.length})` },
          { value: "essays" as const, label: `Essay Submissions (${props.essays.length})` },
        ]}
        value={tab()}
        onChange={setTab}
        variant="underline"
        ariaLabel="Student work tabs"
      />
      <Show when={tab() === "quizzes"}>
        <Show when={props.attempts.length > 0} fallback={<p class="text-xs text-muted">No quiz attempts submitted yet.</p>}>
          <div class="divide-y divide-edge text-xs">
            <For each={props.attempts}>
              {(a) => (
                <div class="flex items-center justify-between py-2">
                  <div>
                    <p class="font-medium text-ink">{a.quiz_title ?? `Quiz #${a.quiz_id}`}</p>
                    <p class="text-[11px] text-muted">{a.quiz_subject ?? "general"} · {formatShortDate(a.completed_at)}</p>
                  </div>
                  <span class="font-mono font-semibold text-brand tabular-nums">
                    {a.score}/{a.max_score} ({Math.round(a.percentage)}%)
                  </span>
                </div>
              )}
            </For>
          </div>
        </Show>
      </Show>
      <Show when={tab() === "essays"}>
        <Show when={props.essays.length > 0} fallback={<p class="text-xs text-muted">No essays submitted yet.</p>}>
          <div class="space-y-2.5 text-xs">
            <For each={props.essays}>
              {(e) => (
                <div class="rounded-xl border border-edge bg-canvas p-3">
                  <div class="mb-1 flex items-center justify-between">
                    <span class="font-semibold text-ink">Prompt #{e.prompt_id} ({e.subject ?? "writing"})</span>
                    <span class="font-mono font-semibold text-brand tabular-nums">
                      {e.score}/{e.max_score} ({toPercent(e.score, e.max_score)}%)
                    </span>
                  </div>
                  <p class="line-clamp-2 text-[11px] text-ink">{e.response_text}</p>
                  <p class="mt-1.5 text-[11px] text-muted">AI Feedback: {e.feedback}</p>
                </div>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </>
  );
}
