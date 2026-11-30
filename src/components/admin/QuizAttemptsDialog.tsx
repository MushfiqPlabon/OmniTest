import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function QuizAttemptsDialog(props: {
  quiz: Schemas["QuizResponse"] | null;
  attempts: Schemas["AttemptSummaryResponse"][];
  userMap?: Map<number, Schemas["UserResponse"]>;
  loading: boolean;
  onClose: () => void;
}) {
  return (
    <GlassDialog
      open={Boolean(props.quiz)}
      title={`Attempts · ${props.quiz?.title ?? ""}`}
      onClose={() => props.onClose()}
    >
      <Show when={!props.loading} fallback={<p class="text-xs text-muted">Loading student attempts...</p>}>
        <Show
          when={props.attempts.length > 0}
          fallback={<p class="text-xs text-muted">No student attempts recorded for this quiz yet.</p>}
        >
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
                <For each={props.attempts}>
                  {(a) => {
                    const pct = a.max_score > 0 ? Math.round((a.score / a.max_score) * 100) : 0;
                    const student = () => props.userMap?.get(a.user_id);
                    return (
                      <tr>
                        <td class="py-2 pr-3 font-mono text-ink tabular-nums">#{a.id}</td>
                        <td class="py-2 pr-3">
                          <div class="font-medium text-ink">{student()?.full_name ?? `User #${a.user_id}`}</div>
                          <Show when={student()?.email}>
                            <div class="text-[11px] text-muted">{student()?.email}</div>
                          </Show>
                        </td>
                        <td class="py-2 pr-3 font-mono font-semibold text-brand tabular-nums">
                          {a.score}/{a.max_score} ({pct}%)
                        </td>
                        <td class="py-2 text-muted">{shortDate(a.completed_at)}</td>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>
    </GlassDialog>
  );
}
