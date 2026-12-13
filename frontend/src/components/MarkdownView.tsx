import { Marked } from "marked";
import markedKatex from "marked-katex-extension";
import { createEffect, createSignal, lazyModule } from "solid-js";

export interface TocHeading {
  id: string;
  text: string;
  depth: 2 | 3;
}

export interface RenderedOutline {
  headings: TocHeading[];
  wordCount: number;
}

const renderer = new Marked();
renderer.use(markedKatex({ throwOnError: false, nonStandard: true, output: "mathml" }));
const loadDOMPurify = lazyModule(() => import("dompurify"));

const slugifyHeading = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "section";

function countWords(text: string): number {
  let words = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    const ws = ch === 32 || ch === 10 || ch === 13 || ch === 9;
    if (ws) inWord = false;
    else if (!inWord) {
      inWord = true;
      words += 1;
    }
  }
  return words;
}

async function renderSafeHtml(el: HTMLElement, rawHtml: string): Promise<void> {
  if (
    "setHTML" in Element.prototype &&
    typeof (el as HTMLElement & { setHTML?: (s: string) => void }).setHTML === "function"
  ) {
    (el as HTMLElement & { setHTML: (s: string) => void }).setHTML(rawHtml);
    return;
  }
  const mod = await loadDOMPurify();
  const DOMPurify = mod.default ?? mod;
  el.innerHTML = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true, mathMl: true },
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false,
  });
}

function attachHeadingIds(el: HTMLElement): TocHeading[] {
  const seen = new Map<string, number>();
  const headings: TocHeading[] = [];
  for (const h of el.querySelectorAll("h2, h3")) {
    const text = (h.textContent ?? "").trim();
    const base = slugifyHeading(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    h.id = id;
    h.setAttribute("tabindex", "-1");
    headings.push({ id, text, depth: h.tagName === "H2" ? 2 : 3 });
  }
  return headings;
}

export function MarkdownView(props: {
  content: string;
  class?: string;
  onRendered?: (outline: RenderedOutline) => void;
}) {
  const [host, setHost] = createSignal<HTMLDivElement>();

  createEffect(
    () => ({ el: host(), text: props.content }),
    ({ el, text }) => {
      if (!el) return;
      let cancelled = false;
      const html = String(renderer.parse(text ?? ""));
      renderSafeHtml(el, html)
        .then(() => {
          if (cancelled) return;
          const headings = attachHeadingIds(el);
          props.onRendered?.({ headings, wordCount: countWords(text ?? "") });
        })
        .catch(() => {
          if (!cancelled) el.textContent = text;
        });
      return () => {
        cancelled = true;
      };
    },
  );

  return (
    <div
      ref={setHost}
      class={[
        "max-w-[74ch] text-sm leading-relaxed text-ink [&_a]:text-brand [&_a]:underline [&_code]:rounded [&_code]:bg-canvas [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:mt-4 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-semibold [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-edge [&_pre]:bg-canvas [&_pre]:p-3 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5",
        props.class,
      ]}
    />
  );
}
