import autoAnimate from "@formkit/auto-animate";
import { Plus } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { MaterialCard } from "@/components/materials/MaterialCard";
import { Pagination } from "@/components/Pagination";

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
  items: Schemas["MaterialResponse"][];
  page: number;
  pages: number;
  total: number;
  pending: boolean;
  offline?: boolean;
  onRead: (m: Schemas["MaterialResponse"]) => void;
  actionsFor: (m: Schemas["MaterialResponse"]) => JSX.Element;
  onPageChange: (page: number) => void;
}) {
  return (
    <>
      <Show when={props.offline}>
        <p class="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-medium text-ink">
          Offline copy — showing {props.items.length} previously opened study guide(s).
        </p>
      </Show>
      <div
        ref={(el) => autoAnimate(el)}
        class={["grid gap-4 sm:grid-cols-2 lg:grid-cols-3", props.pending ? "opacity-65 transition-opacity" : ""]}
      >
        <For each={props.items}>
          {(m) => <MaterialCard material={m} onRead={props.onRead} actions={props.actionsFor(m)} />}
        </For>
      </div>
      <Pagination page={props.page} pages={props.pages} total={props.total} onPageChange={props.onPageChange} />
    </>
  );
}
