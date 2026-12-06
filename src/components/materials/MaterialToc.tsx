import { Clock, ListTree } from "@lucide/solid";
import { Marked } from "marked";
import { createEffect, createMemo, For, Show } from "solid-js";
import { slugifyHeading } from "@/components/MarkdownView";

const lexer = new Marked();

interface TocHeading {
  id: string;
  text: string;
  depth: 2 | 3;
}

function stripInlineMd(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~$]/g, "")
    .trim();
}

function extractOutline(content: string): { headings: TocHeading[]; readMinutes: number } {
  const words = content.trim() ? content.trim().split(/\s+/).length : 0;
  const readMinutes = Math.max(1, Math.ceil(words / 220));
  const tokens = lexer.lexer(content ?? "");
  const seen = new Map<string, number>();
  const headings: TocHeading[] = [];
  for (const t of tokens) {
    if (t.type === "heading" && (t.depth === 2 || t.depth === 3)) {
      const label = stripInlineMd(t.text);
      const base = slugifyHeading(label);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      headings.push({ id: count === 0 ? base : `${base}-${count}`, text: label, depth: t.depth });
    }
  }
  return { headings, readMinutes };
}

export function MaterialToc(props: { content: string; renderTick: number }) {
  let navEl: HTMLElement | undefined;
  const outline = createMemo(() => extractOutline(props.content));

  createEffect(
    () => [props.content, props.renderTick] as const,
    () => {
      if (!navEl || typeof window === "undefined") return;
      const links = [...navEl.querySelectorAll("a")];
      if (links.length === 0) return;

      if (CSS.supports("scroll-target-group", "auto")) {
        const sync = () => {
          const cur = navEl?.querySelector("a:target-current");
          for (const a of links) a.setAttribute("aria-current", a === cur ? "true" : "false");
        };
        sync();
        document.addEventListener("scrollend", sync);
        return () => document.removeEventListener("scrollend", sync);
      }

      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const id = entry.target.getAttribute("id");
            for (const a of links) {
              const active = a.getAttribute("href") === `#${id}`;
              a.classList.toggle("target-current", active);
              a.setAttribute("aria-current", active ? "true" : "false");
            }
          }
        },
        { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
      );
      for (const h of outline().headings) {
        const target = document.getElementById(h.id);
        if (target) io.observe(target);
      }
      return () => io.disconnect();
    },
  );

  return (
    <aside class="no-print reading-surface h-fit space-y-3 rounded-2xl p-4 lg:sticky lg:top-20">
      <div class="flex items-center justify-between text-xs text-muted">
        <span class="inline-flex items-center gap-1.5 font-semibold text-ink">
          <ListTree class="h-3.5 w-3.5 text-brand" /> Contents
        </span>
        <span class="inline-flex items-center gap-1 tabular-nums">
          <Clock class="h-3 w-3" /> {outline().readMinutes} min read
        </span>
      </div>
      <Show when={outline().headings.length > 0} fallback={<p class="text-xs text-muted">Single-section guide.</p>}>
        <nav ref={navEl} aria-label="Guide outline" class="toc-nav flex flex-col gap-1 text-xs">
          <For each={outline().headings}>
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
