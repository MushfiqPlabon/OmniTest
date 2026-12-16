import { Printer } from "@lucide/solid";
import { createMemo, createSignal, For, refresh, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";
import { AsyncBoundary } from "@/components/States";
import { TabList } from "@/components/TabList";
import { formatShortDate, toPercent } from "@/lib/format";

function StudentDetailBody(props: {
  userId: number;
  student?: Schemas["StudentRosterItem"] | null;
  toggling: boolean;
  onToggleActive: (userId: number, nextActive: boolean) => void | Promise<void>;
}) {
  const [tab, setTab] = createSignal<"quizzes" | "essays">("quizzes");

  const submissions = createMemo(async () => {
    const [attRes, essRes] = await Promise.all([
      unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { user_id: props.userId, limit: 100 } } })),
      unwrap(api.GET("/api/v1/essays", { params: { query: { user_id: props.userId, limit: 100 } } })),
    ]);
    return { attempts: attRes.items, essays: essRes.items };
  });

  const fallbackStudent = createMemo(async () => {
    if (props.student) return null;
    const roster = await unwrap(api.GET("/api/v1/analytics/students"));
    return roster.find((r) => r.id === props.userId) ?? null;
  });

  const info = () => props.student ?? fallbackStudent();

  const handleToggle = async (s: Schemas["StudentRosterItem"]) => {
    await props.onToggleActive(s.id, !s.is_active);
    if (!props.student) void refresh(fallbackStudent);
  };

  return (
    <AsyncBoundary label="Loading student submissions…" rows={3}>
      <div class="space-y-4">
        <Show when={info()} keyed>
          {(s) => (
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-canvas p-3">
              <div>
                <p class="text-xs font-medium text-ink">{s.email}</p>
                <p class="text-[11px] text-muted">Joined {formatShortDate(s.created_at)}</p>
              </div>
              <div class="no-print flex items-center gap-2">
                <button type="button" onClick={() => window.print()} class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink">
                  <Printer class="h-3 w-3" /> Print Report
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={s.is_active ? "true" : "false"}
                  disabled={props.toggling}
                  class={["glass-btn rounded-full px-3 py-1 text-xs font-semibold", s.is_active ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger"]}
                  onClick={() => void handleToggle(s)}
                >
                  {s.is_active ? "Active Account" : "Disabled"}
                </button>
              </div>
            </div>
          )}
        </Show>

        <TabList
          options={[
            { value: "quizzes" as const, label: `Quiz Attempts (${submissions().attempts.length})` },
            { value: "essays" as const, label: `Essay Submissions (${submissions().essays.length})` },
          ]}
          value={tab()}
          onChange={setTab}
          variant="underline"
          ariaLabel="Student work tabs"
        />

        <Show when={tab() === "quizzes"}>
          <Show when={submissions().attempts.length > 0} fallback={<p class="text-xs text-muted">No quiz attempts submitted yet.</p>}>
            <div class="divide-y divide-edge text-xs">
              <For each={submissions().attempts}>
                {(a) => (
                  <div class="flex items-center justify-between py-2">
                    <div>
                      <p class="font-medium text-ink">{a.quiz_title ?? `Quiz #${a.quiz_id}`}</p>
                      <p class="text-[11px] text-muted">
                        {a.quiz_subject ?? "general"} · {formatShortDate(a.completed_at)}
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
          <Show when={submissions().essays.length > 0} fallback={<p class="text-xs text-muted">No essays submitted yet.</p>}>
            <div class="space-y-2.5 text-xs">
              <For each={submissions().essays}>
                {(e) => (
                  <div class="rounded-xl border border-edge bg-canvas p-3">
                    <div class="mb-1 flex items-center justify-between">
                      <span class="font-semibold text-ink">
                        Prompt #{e.prompt_id} ({e.subject ?? "writing"})
                      </span>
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
      </div>
    </AsyncBoundary>
  );
}

export function StudentDetailDialog(props: {
  userId: number | null;
  student?: Schemas["StudentRosterItem"] | null;
  toggling: boolean;
  onClose: () => void;
  onToggleActive: (userId: number, nextActive: boolean) => void | Promise<void>;
}) {
  return (
    <GlassDialog
      open={props.userId !== null}
      title={props.student?.full_name ?? (props.userId !== null ? `Student #${props.userId}` : "Student Profile")}
      onClose={() => props.onClose()}
    >
      <Show when={props.userId} keyed>
        {(uid) => <StudentDetailBody userId={uid} student={props.student} toggling={props.toggling} onToggleActive={props.onToggleActive} />}
      </Show>
    </GlassDialog>
  );
}
