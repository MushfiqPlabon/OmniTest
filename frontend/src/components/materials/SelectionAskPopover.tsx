import { MessageSquare } from "@lucide/solid";
import { createSignal, onSettled, Show } from "solid-js";
import { chatPromptUrl } from "@/lib/format";

const MULTI_WS_RE = /\s+/g;

const readSelectedQuote = (root?: HTMLElement): { text: string; left: number; top: number } | null => {
  const sel = window.getSelection();
  if (!root || !sel || sel.isCollapsed || !sel.anchorNode || !root.contains(sel.anchorNode)) return null;
  const text = sel.toString().replace(MULTI_WS_RE, " ").trim();
  if (text.length < 8 || text.length > 300) return null;
  const rect = sel.getRangeAt(0).getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return {
    text,
    left: Math.max(16, Math.min(window.innerWidth - 200, rect.left + rect.width / 2 - 80)),
    top: Math.max(64, rect.top - 42),
  };
};

export function SelectionAskPopover(props: { container: () => HTMLElement | undefined; materialTitle: string }) {
  const [quote, setQuote] = createSignal("");
  const [pos, setPos] = createSignal<{ left: number; top: number } | null>(null);
  let btnEl: HTMLAnchorElement | undefined;

  onSettled(() => {
    const inspectSelection = (ev?: Event) => {
      if (ev?.target instanceof Node && btnEl?.contains(ev.target)) return;
      const next = readSelectedQuote(props.container());
      if (!next) {
        setPos(null);
        return;
      }
      setQuote(next.text);
      setPos({ left: next.left, top: next.top });
    };

    const hide = () => setPos(null);
    document.addEventListener("mouseup", inspectSelection);
    document.addEventListener("keyup", inspectSelection);
    window.addEventListener("scroll", hide, { passive: true });
    return () => {
      document.removeEventListener("mouseup", inspectSelection);
      document.removeEventListener("keyup", inspectSelection);
      window.removeEventListener("scroll", hide);
    };
  });

  return (
    <Show when={pos()} keyed>
      {(p) => (
        <a
          ref={(el) => {
            btnEl = el;
          }}
          href={chatPromptUrl(`Explain this concept from "${props.materialTitle}": "${quote()}"`)}
          style={{ left: `${p.left}px`, top: `${p.top}px` }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setPos(null)}
          class="no-print glass-surface fixed z-40 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-brand shadow-lg"
        >
          <MessageSquare class="h-3.5 w-3.5" /> Ask Tutor about this
        </a>
      )}
    </Show>
  );
}
