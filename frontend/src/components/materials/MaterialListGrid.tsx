import autoAnimate from "@formkit/auto-animate";
import { BookOpen, Plus } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { Pagination } from "@/components/Pagination";
import { EmptyState } from "@/components/States";

export function MaterialsHeader(props: { isAdmin: boolean; onAdd: () => void }) {
  return (
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 id="page-heading" tabindex="-1" class="text-2xl font-bold tracking-tight text-ink focus:outline-none">
          Study Library
        </h1>
        <p class="text-sm text-muted">Browse curated reference guides with Markdown and LaTeX notation.</p>
      </div>
      <Show when={props.isAdmin}>
        <button
          type="button"
          class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
          onClick={() => props.onAdd()}
        >
          <Plus class="h-4 w-4" /> Add Material
        </button>
      </Show>
    </div>
  );
}

export function MaterialListGrid(props: {
  data: { items: Schemas["MaterialSummaryResponse"][]; page: number; pages: number; total: number; offline?: boolean };
  pending: boolean;
  onRead: (m: Schemas["MaterialSummaryResponse"]) => void;
  actionsFor: (m: Schemas["MaterialSummaryResponse"]) => JSX.Element;
  onPageChange: (page: number) => void;
}) {
  return (
    <Show
      when={props.data.items.length > 0}
      fallback={<EmptyState title="No study guides found" message="Try clearing filters or upload materials." />}
    >
      <Show when={props.data.offline}>
        <p class="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-medium text-ink">
          Offline copy — showing {props.data.items.length} previously opened study guide(s).
        </p>
      </Show>
      <div
        ref={(el) => autoAnimate(el)}
        class={["grid gap-4 sm:grid-cols-2 lg:grid-cols-3", props.pending ? "opacity-65 transition-opacity" : ""]}
      >
        <For each={props.data.items}>
          {(m) => (
            <article class="card-hover reading-surface flex flex-col justify-between gap-4 rounded-2xl p-5">
              <div class="space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-medium text-brand">
                    {m.subject}
                  </span>
                  <span class="text-xs capitalize text-muted">{m.difficulty}</span>
                </div>
                <h2 class="text-base font-semibold leading-snug text-ink">{m.title}</h2>
                <p class="text-xs text-muted">{m.topic}</p>
              </div>
              <div class="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-ink"
                  onClick={() => props.onRead(m)}
                >
                  <BookOpen class="h-3.5 w-3.5" /> Read guide
                </button>
                {props.actionsFor(m)}
              </div>
            </article>
          )}
        </For>
      </div>
      <Pagination
        page={props.data.page}
        pages={props.data.pages}
        total={props.data.total}
        onPageChange={props.onPageChange}
      />
    </Show>
  );
}
