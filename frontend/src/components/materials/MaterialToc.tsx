import { Clock, ListTree } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { RenderedOutline } from "@/components/MarkdownView";

export function MaterialToc(props: { outline: RenderedOutline }) {
  const readMinutes = () => Math.max(1, Math.ceil(props.outline.wordCount / 220));

  return (
    <aside class="no-print reading-surface h-fit space-y-3 rounded-2xl p-4 lg:sticky lg:top-20">
      <div class="flex items-center justify-between text-xs text-muted">
        <span class="inline-flex items-center gap-1.5 font-semibold text-ink">
          <ListTree class="h-3.5 w-3.5 text-brand" /> Contents
        </span>
        <span class="inline-flex items-center gap-1 tabular-nums">
          <Clock class="h-3 w-3" /> {readMinutes()} min read
        </span>
      </div>
      <Show when={props.outline.headings.length > 0} fallback={<p class="text-xs text-muted">Single-section guide.</p>}>
        <nav aria-label="Guide outline" class="toc-nav flex flex-col gap-1 text-xs">
          <For each={props.outline.headings}>
            {(h) => (
              <a
                href={`#${h.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  const el = document.getElementById(h.id);
                  el?.scrollIntoView({ behavior: "smooth", block: "start" });
                  el?.focus({ preventScroll: true });
                }}
                class={[
                  "border-l-2 border-transparent py-1 text-muted transition-colors hover:text-ink",
                  h.depth === 3 ? "pl-4" : "pl-2.5",
                ]}
              >
                {h.text}
              </a>
            )}
          </For>
        </nav>
      </Show>
    </aside>
  );
}
