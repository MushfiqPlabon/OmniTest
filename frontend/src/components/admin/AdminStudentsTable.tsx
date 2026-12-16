import autoAnimate from "@formkit/auto-animate";
import { ArrowUpDown } from "@lucide/solid";
import { createSignal, For } from "solid-js";
import type { Schemas } from "@/api/client";
import { AdminStudentRow } from "@/components/admin/AdminStudentRow";
import { nextSortDir } from "@/components/admin/studentRoster";

export type StudentSortKey = "name" | "quizzes" | "essays" | "readiness" | "lastActive";
export type SortDir = "ascending" | "descending";

const SORT_COLS: readonly [StudentSortKey, string][] = [
  ["name", "Student"],
  ["quizzes", "Quizzes"],
  ["essays", "Essays"],
  ["readiness", "Readiness"],
  ["lastActive", "Last Active"],
];

export function AdminStudentsTable(props: {
  items: Schemas["StudentRosterItem"][];
  sortKey: StudentSortKey;
  sortDir: SortDir;
  toggling: boolean;
  onSort: (key: StudentSortKey, nextDir: SortDir) => void;
  onToggleActive: (userId: number, nextActive: boolean) => void;
  onInspect: (userId: number) => void;
}) {
  const [sortStatus, setSortStatus] = createSignal("");

  const triggerSort = (key: StudentSortKey, label: string) => {
    const nextDir = nextSortDir(props.sortKey, props.sortDir, key);
    props.onSort(key, nextDir);
    setSortStatus(`Sorted by ${label}, ${nextDir}`);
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
              {([key, label]) => (
                <th scope="col" class="px-4 py-3" aria-sort={props.sortKey === key ? props.sortDir : undefined}>
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => triggerSort(key, label)}
                    class="inline-flex items-center gap-1 uppercase hover:text-ink"
                  >
                    {label}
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
            keyed={(s) => s.id}
            fallback={
              <tr>
                <td colspan={6} class="px-4 py-8 text-center text-muted">
                  No students match the current filter.
                </td>
              </tr>
            }
          >
            {(s) => (
              <AdminStudentRow
                student={s()}
                toggling={props.toggling}
                onToggleActive={(id, next) => props.onToggleActive(id, next)}
                onInspect={(id) => props.onInspect(id)}
              />
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
