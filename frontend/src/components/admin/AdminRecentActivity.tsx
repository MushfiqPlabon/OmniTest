import { CheckCircle2, PenTool } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { formatShortDate } from "@/lib/format";

export function AdminRecentActivity(props: {
  items: Schemas["CohortActivityItem"][];
  onSelectStudent: (userId: number) => void;
}) {
  return (
    <div class="reading-surface rounded-2xl p-5">
      <div class="mb-3 flex items-center justify-between">
        <h3 class="text-sm font-semibold text-ink">Recent Student Activity</h3>
        <span class="text-xs text-muted">Click a student to inspect work</span>
      </div>
      <Show
        when={props.items.length > 0}
        fallback={<p class="text-xs text-muted">No student quiz or essay submissions recorded yet.</p>}
      >
        <div class="divide-y divide-edge">
          <For each={props.items}>
            {(item) => (
              <div class="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <div class="flex min-w-0 items-center gap-2.5">
                  {item.kind === "quiz" ? (
                    <CheckCircle2 class="h-4 w-4 shrink-0 text-brand" />
                  ) : (
                    <PenTool class="h-4 w-4 shrink-0 text-accent" />
                  )}
                  <div class="min-w-0">
                    <button
                      type="button"
                      class="truncate text-left font-semibold text-ink hover:text-brand hover:underline"
                      onClick={() => props.onSelectStudent(item.user_id)}
                    >
                      {item.student_name}
                    </button>
                    <p class="truncate text-xs text-muted">
                      {item.title} · {item.subject}
                    </p>
                  </div>
                </div>
                <div class="flex items-center gap-3">
                  <span
                    class={[
                      "rounded-full px-2 py-0.5 font-mono text-xs font-semibold tabular-nums",
                      item.pct >= 70 ? "bg-ok/15 text-ok" : "bg-accent/15 text-accent",
                    ]}
                  >
                    {item.pct}%
                  </span>
                  <span class="text-xs text-muted">{formatShortDate(item.date)}</span>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
