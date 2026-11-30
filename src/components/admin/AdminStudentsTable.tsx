import autoAnimate from "@formkit/auto-animate";
import { ArrowUpDown, Ban, CheckCircle2, Eye } from "@lucide/solid";
import { createSignal, For, Show } from "solid-js";
import type { StudentSummary } from "@/components/admin/adminStats";
import { formatRelativeTime } from "@/lib/stats";

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "—");

export type StudentSortKey = "name" | "quizzes" | "essays" | "readiness" | "lastActive";
export type SortDir = "ascending" | "descending";

const SORT_COLS: { key: StudentSortKey; label: string }[] = [
  { key: "name", label: "Student" },
  { key: "quizzes", label: "Quizzes" },
  { key: "essays", label: "Essays" },
  { key: "readiness", label: "Readiness" },
  { key: "lastActive", label: "Last Active" },
];

interface AdminStudentsTableProps {
  items: StudentSummary[];
  sortKey: StudentSortKey;
  sortDir: SortDir;
  toggling: boolean;
  onSort: (key: StudentSortKey) => void;
  onToggleActive: (userId: number, nextActive: boolean) => void;
  onInspect: (userId: number) => void;
}

export function AdminStudentsTable(props: AdminStudentsTableProps) {
  const [sortStatus, setSortStatus] = createSignal("");

  const triggerSort = (col: { key: StudentSortKey; label: string }) => {
    const nextDir = props.sortKey === col.key && props.sortDir === "ascending" ? "descending" : "ascending";
    props.onSort(col.key);
    setSortStatus(`Sorted by ${col.label}, ${nextDir}`);
  };

  return (
    <div class="reading-surface overflow-x-auto rounded-2xl">
      <span role="status" class="sr-only">
        {sortStatus()}
      </span>
      <table class="w-full text-left text-sm">
        <caption class="sr-only">Enrolled student directory and performance</caption>
        <thead class="border-b border-edge text-xs uppercase text-muted">
          <tr>
            <For each={SORT_COLS}>
              {(col) => (
                <th scope="col" class="px-4 py-3" aria-sort={props.sortKey === col.key ? props.sortDir : undefined}>
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => triggerSort(col)}
                    class="inline-flex items-center gap-1 uppercase hover:text-ink"
                  >
                    {col.label}
                    <ArrowUpDown class="h-3 w-3 opacity-60" />
                  </button>
                </th>
              )}
            </For>
            <th scope="col" class="px-4 py-3 text-right">
              Access / Work
            </th>
          </tr>
        </thead>
        <tbody ref={(el) => autoAnimate(el)} class="divide-y divide-edge/70">
          <For
            each={props.items}
            fallback={
              <tr>
                <td colspan={6} class="px-4 py-8 text-center text-muted">
                  No students match the current filter.
                </td>
              </tr>
            }
          >
            {(s) => (
              <tr class="hover:bg-surface/60">
                <td class="px-4 py-3">
                  <div class="font-medium text-ink">{s.user.full_name}</div>
                  <div class="text-xs text-muted">{s.user.email}</div>
                </td>
                <td class="px-4 py-3 text-ink">
                  {s.attempts.length}
                  <Show when={s.quizAvg !== null}>
                    <span class="ml-1.5 text-xs text-muted">({s.quizAvg}%)</span>
                  </Show>
                </td>
                <td class="px-4 py-3 text-ink">
                  {s.essays.length}
                  <Show when={s.essayAvg !== null}>
                    <span class="ml-1.5 text-xs text-muted">({s.essayAvg}%)</span>
                  </Show>
                </td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-semibold text-ink">{s.overallAvg !== null ? `${s.overallAvg}%` : "—"}</span>
                    <Show when={Math.abs(s.zScore) >= 0.5}>
                      <span class="rounded-full bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted">
                        z={s.zScore.toFixed(1)}
                      </span>
                    </Show>
                    <Show when={s.atRisk}>
                      <span class="rounded-full bg-danger/15 px-2 py-0.5 text-[11px] font-semibold text-danger">
                        At-Risk
                      </span>
                    </Show>
                  </div>
                </td>
                <td class="px-4 py-3 text-xs text-muted" title={fmtDate(s.lastActivity)}>
                  {formatRelativeTime(s.lastActivity)}
                </td>
                <td class="px-4 py-3 text-right">
                  <div class="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={props.toggling}
                      aria-label={`Toggle active status for ${s.user.full_name}`}
                      onClick={() => props.onToggleActive(s.user.id, !s.user.is_active)}
                      class={[
                        "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium",
                        s.user.is_active ? "border-ok/40 text-ok" : "border-danger/40 text-danger",
                      ]}
                    >
                      {s.user.is_active ? <CheckCircle2 class="h-3.5 w-3.5" /> : <Ban class="h-3.5 w-3.5" />}
                      {s.user.is_active ? "Active" : "Disabled"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Inspect ${s.user.full_name}`}
                      onClick={() => props.onInspect(s.user.id)}
                      class="inline-flex items-center gap-1 rounded-lg border border-edge px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
                    >
                      <Eye class="h-3.5 w-3.5" /> Details
                    </button>
                  </div>
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
