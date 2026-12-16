import { X } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, createUniqueId, Show } from "solid-js";

export function GlassDialog(props: { open: boolean; title: string; onClose: () => void; children: JSX.Element }) {
  const [dialogEl, setDialogEl] = createSignal<HTMLDialogElement>();
  const titleId = `glass-dialog-title-${createUniqueId()}`;

  createEffect(
    () => ({ el: dialogEl(), open: props.open }),
    ({ el, open }) => {
      if (!el) return;
      if (open && !el.open) {
        el.showModal();
      } else if (!open && el.open) {
        el.close();
      }
    },
  );

  return (
    <dialog
      ref={setDialogEl}
      closedby="any"
      aria-labelledby={titleId}
      class="glass-surface glass-dialog"
      onClose={() => props.onClose()}
    >
      <div class="flex items-center justify-between border-b border-edge px-6 py-4">
        <h2 id={titleId} class="text-lg font-semibold text-ink">
          {props.title}
        </h2>
        <button
          type="button"
          aria-label="Close dialog"
          class="glass-btn rounded-full p-1.5 text-muted hover:bg-surface hover:text-ink"
          onClick={() => dialogEl()?.close()}
        >
          <X class="h-4 w-4" />
        </button>
      </div>
      <div class="p-6">
        <Show when={props.open}>{props.children}</Show>
      </div>
    </dialog>
  );
}
