import autoAnimate from "@formkit/auto-animate";
import { Trash2 } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { Pagination } from "@/components/Pagination";
import { createSelectionMap } from "@/lib/format";

export function QuizListPanel(props: {
  items: Schemas["QuizResponse"][];
  page: number;
  pages: number;
  total: number;
  activeId: number | null;
  isAdmin: boolean;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
  onPageChange: (page: number) => void;
}) {
  const active = createSelectionMap(() => props.activeId);

  return (
    <div ref={(el) => autoAnimate(el)} class="space-y-3">
      <For each={props.items}>
        {(q) => (
          <div
            class={[
              "card-hover reading-surface flex items-start justify-between gap-2 rounded-2xl p-4",
              active[String(q.id)] ? "border-brand ring-1 ring-brand" : "",
            ]}
          >
            <button type="button" class="flex-1 text-left" onClick={() => props.onSelect(q.id)}>
              <p class="text-sm font-semibold text-ink">{q.title}</p>
              <p class="mt-0.5 text-xs text-muted">
                {q.subject} · {q.difficulty}
              </p>
            </button>
            <Show when={props.isAdmin}>
              <button
                type="button"
                aria-label={`Delete ${q.title}`}
                class="rounded-lg p-1.5 text-muted hover:text-danger"
                onClick={() => props.onDelete(q.id)}
              >
                <Trash2 class="h-4 w-4" />
              </button>
            </Show>
          </div>
        )}
      </For>
      <Pagination page={props.page} pages={props.pages} total={props.total} onPageChange={props.onPageChange} />
    </div>
  );
}
