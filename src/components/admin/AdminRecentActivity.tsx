import { CheckCircle2, PenTool } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { ActivityItem } from "@/components/admin/adminStats";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function AdminRecentActivity(props: { items: ActivityItem[]; onSelectStudent: (userId: number) => void }) {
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
                      onClick={() => props.onSelectStudent(item.userId)}
                    >
                      {item.studentName}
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
                  <span class="text-xs text-muted">{shortDate(item.date)}</span>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
