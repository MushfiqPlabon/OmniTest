import { Eye } from "@lucide/solid";
import { For } from "solid-js";
import type { StudentSummary } from "@/components/admin/adminStats";

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Never";

export function AdminStudentsTable(props: {
  items: StudentSummary[];
  toggling: boolean;
  onToggleActive: (userId: number, nextActive: boolean) => void;
  onInspect: (userId: number) => void;
}) {
  return (
    <section tabindex="0" aria-label="Student directory" class="reading-surface table-scroll rounded-2xl">
      <table class="w-full text-left text-sm">
        <thead class="border-b border-edge text-xs uppercase tracking-wider text-muted">
          <tr>
            <th scope="col" class="px-4 py-3 font-semibold">
              Student
            </th>
            <th scope="col" class="px-4 py-3 font-semibold">
              Quizzes
            </th>
            <th scope="col" class="px-4 py-3 font-semibold">
              Essays
            </th>
            <th scope="col" class="px-4 py-3 font-semibold">
              Readiness
            </th>
            <th scope="col" class="px-4 py-3 font-semibold">
              Last Active
            </th>
            <th scope="col" class="px-4 py-3 text-right font-semibold">
              Access / Work
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-edge">
          <For
            each={props.items}
            fallback={
              <tr>
                <td colspan="6" class="px-4 py-6 text-center text-xs text-muted">
                  No matching students found.
                </td>
              </tr>
            }
          >
            {(s) => (
              <tr class="hover:bg-canvas/50">
                <th scope="row" class="px-4 py-3 font-medium text-ink">
                  <div>{s.user.full_name}</div>
                  <div class="text-xs font-normal text-muted">{s.user.email}</div>
                </th>
                <td class="px-4 py-3 font-mono text-xs tabular-nums">
                  {s.attempts.length} ({s.quizAvg ?? "—"}%)
                </td>
                <td class="px-4 py-3 font-mono text-xs tabular-nums">
                  {s.essays.length} ({s.essayAvg ?? "—"}%)
                </td>
                <td class="px-4 py-3 text-xs">
                  <span
                    class={[
                      "rounded-full px-2 py-0.5 font-mono font-semibold tabular-nums",
                      s.atRisk
                        ? "bg-danger/15 text-danger"
                        : s.overallAvg !== null
                          ? "bg-ok/15 text-ok"
                          : "bg-surface text-muted",
                    ]}
                  >
                    {s.overallAvg !== null ? `${s.overallAvg}%` : "No data"}
                  </span>
                </td>
                <td class="px-4 py-3 text-xs text-muted">{fmtDate(s.lastActivity)}</td>
                <td class="px-4 py-3">
                  <div class="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-label={`Toggle active status for ${s.user.full_name}`}
                      aria-checked={s.user.is_active ? "true" : "false"}
                      disabled={props.toggling}
                      class={[
                        "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                        s.user.is_active ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger",
                      ]}
                      onClick={() => props.onToggleActive(s.user.id, !s.user.is_active)}
                    >
                      {s.user.is_active ? "Active" : "Disabled"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Inspect ${s.user.full_name}`}
                      class="glass-btn inline-flex items-center gap-1 rounded-lg border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink"
                      onClick={() => props.onInspect(s.user.id)}
                    >
                      <Eye class="h-3.5 w-3.5" /> Inspect
                    </button>
                  </div>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </section>
  );
}
