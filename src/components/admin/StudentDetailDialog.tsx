import { Printer } from "@lucide/solid";
import { createSignal, For, Show } from "solid-js";
import { essayPercent, type StudentSummary } from "@/components/admin/adminStats";
import { GlassDialog } from "@/components/GlassDialog";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function StudentDetailDialog(props: {
  student: StudentSummary | null;
  toggling: boolean;
  onClose: () => void;
  onToggleActive: (userId: number, nextActive: boolean) => void;
}) {
  const [tab, setTab] = createSignal<"quizzes" | "essays">("quizzes");

  return (
    <GlassDialog
      open={Boolean(props.student)}
      title={props.student?.user.full_name ?? "Student Profile"}
      onClose={() => props.onClose()}
    >
      <Show when={props.student} keyed>
        {(s) => (
          <div class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-canvas p-3">
              <div>
                <p class="text-xs font-medium text-ink">{s.user.email}</p>
                <p class="text-[11px] text-muted">Joined {fmtDate(s.user.created_at)}</p>
              </div>
              <div class="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink"
                >
                  <Printer class="h-3 w-3" /> Print Report
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={s.user.is_active ? "true" : "false"}
                  disabled={props.toggling}
                  class={[
                    "glass-btn rounded-full px-3 py-1 text-xs font-semibold",
                    s.user.is_active ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger",
                  ]}
                  onClick={() => props.onToggleActive(s.user.id, !s.user.is_active)}
                >
                  {s.user.is_active ? "Active Account" : "Disabled"}
                </button>
              </div>
            </div>

            <div class="flex gap-4 border-b border-edge text-xs" role="tablist" aria-label="Student work tabs">
              <button
                type="button"
                role="tab"
                aria-selected={tab() === "quizzes" ? "true" : "false"}
                class="border-b-2 border-transparent pb-2 font-medium text-muted aria-selected:border-accent aria-selected:text-ink"
                onClick={() => setTab("quizzes")}
              >
                Quiz Attempts ({s.attempts.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab() === "essays" ? "true" : "false"}
                class="border-b-2 border-transparent pb-2 font-medium text-muted aria-selected:border-accent aria-selected:text-ink"
                onClick={() => setTab("essays")}
              >
                Essay Submissions ({s.essays.length})
              </button>
            </div>

            <Show when={tab() === "quizzes"}>
              <Show
                when={s.attempts.length > 0}
                fallback={<p class="text-xs text-muted">No quiz attempts submitted yet.</p>}
              >
                <div class="divide-y divide-edge text-xs">
                  <For each={s.attempts}>
                    {(a) => (
                      <div class="flex items-center justify-between py-2">
                        <div>
                          <p class="font-medium text-ink">{a.quiz_title ?? `Quiz #${a.quiz_id}`}</p>
                          <p class="text-[11px] text-muted">
                            {a.quiz_subject ?? "general"} · {fmtDate(a.completed_at)}
                          </p>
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
              <Show when={s.essays.length > 0} fallback={<p class="text-xs text-muted">No essays submitted yet.</p>}>
                <div class="space-y-2.5 text-xs">
                  <For each={s.essays}>
                    {(e) => (
                      <div class="rounded-xl border border-edge bg-canvas p-3">
                        <div class="mb-1 flex items-center justify-between">
                          <span class="font-semibold text-ink">
                            Prompt #{e.prompt_id} ({e.subject ?? "writing"})
                          </span>
                          <span class="font-mono font-semibold text-brand tabular-nums">
                            {e.score}/{e.max_score} ({essayPercent(e)}%)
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
          </div>
        )}
      </Show>
    </GlassDialog>
  );
}
