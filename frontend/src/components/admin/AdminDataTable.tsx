import type { JSX } from "@solidjs/web";
import { For } from "solid-js";

export function AdminDataTable<T>(props: {
  headers: readonly { label: string; right?: boolean }[];
  items: T[];
  emptyText: string;
  renderRow: (item: T) => JSX.Element;
}) {
  return (
    <div class="reading-surface overflow-x-auto rounded-2xl">
      <table class="w-full text-left text-sm">
        <thead class="border-b border-edge text-xs uppercase tracking-wider text-muted">
          <tr>
            <For each={props.headers}>
              {(h) => <th class={["px-4 py-3 font-semibold", h.right ? "text-right" : ""]}>{h.label}</th>}
            </For>
          </tr>
        </thead>
        <tbody class="divide-y divide-edge">
          <For
            each={props.items}
            fallback={
              <tr>
                <td colspan={props.headers.length} class="px-4 py-6 text-center text-xs text-muted">
                  {props.emptyText}
                </td>
              </tr>
            }
          >
            {(item) => props.renderRow(item)}
          </For>
        </tbody>
      </table>
    </div>
  );
}
