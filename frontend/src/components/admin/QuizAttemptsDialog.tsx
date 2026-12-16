import { Download } from "@lucide/solid";
import { createMemo, For, refresh, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";
import { AsyncBoundary } from "@/components/States";
import { downloadCsv } from "@/lib/exportCsv";
import { formatShortDate, toPercent } from "@/lib/format";

function AttemptsBody(props: { quiz: Schemas["QuizResponse"] }) {
  const attempts = createMemo(async () => {
    const page = await unwrap(
      api.GET("/api/v1/quizzes/{quiz_id}/attempts", {
        params: { path: { quiz_id: props.quiz.id }, query: { limit: 100 } },
      }),
    );
    return page.items;
  });

  const exportCsv = () => {
    const rows = attempts().map((a) => ({
      attempt_id: a.id,
      student_name: a.student_name ?? `User #${a.user_id}`,
      student_email: a.student_email ?? "",
      score: a.score,
      max_score: a.max_score,
      percentage: toPercent(a.score, a.max_score),
      completed_at: a.completed_at,
    }));
    downloadCsv(`quiz-${props.quiz.id}-attempts.csv`, rows);
  };

  return (
    <AsyncBoundary
      fallback={<p class="text-xs text-muted">Loading student attempts...</p>}
      onRetry={() => void refresh(attempts)}
    >
      <Show
        when={attempts().length > 0}
        fallback={<p class="text-xs text-muted">No student attempts recorded for this quiz yet.</p>}
      >
        <div class="mb-2 flex justify-end">
          <button
            type="button"
            onClick={exportCsv}
            class="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas"
          >
            <Download class="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-edge uppercase tracking-wider text-muted">
              <tr>
                <th class="py-2 pr-3 font-semibold">Attempt</th>
                <th class="py-2 pr-3 font-semibold">Student</th>
                <th class="py-2 pr-3 font-semibold">Score</th>
                <th class="py-2 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-edge">
              <For each={attempts()}>
                {(a) => (
                  <tr>
                    <td class="py-2 pr-3 font-mono text-ink tabular-nums">#{a.id}</td>
                    <td class="py-2 pr-3">
                      <div class="font-medium text-ink">{a.student_name ?? `User #${a.user_id}`}</div>
                      <Show when={a.student_email}>
                        <div class="text-[11px] text-muted">{a.student_email}</div>
                      </Show>
                    </td>
                    <td class="py-2 pr-3 font-mono font-semibold text-brand tabular-nums">
                      {a.score}/{a.max_score} ({toPercent(a.score, a.max_score)}%)
                    </td>
                    <td class="py-2 text-muted">{formatShortDate(a.completed_at)}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
      </Show>
    </AsyncBoundary>
  );
}

export function QuizAttemptsDialog(props: { quiz: Schemas["QuizResponse"] | null; onClose: () => void }) {
  return (
    <GlassDialog
      open={Boolean(props.quiz)}
      title={`Attempts · ${props.quiz?.title ?? ""}`}
      onClose={() => props.onClose()}
    >
      <Show when={props.quiz} keyed>
        {(q) => <AttemptsBody quiz={q} />}
      </Show>
    </GlassDialog>
  );
}
