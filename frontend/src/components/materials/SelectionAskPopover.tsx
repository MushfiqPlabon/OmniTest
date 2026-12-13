import { MessageSquare } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { createSignal, onSettled, Show } from "solid-js";
import { chatPromptUrl } from "@/lib/format";

export function SelectionAskPopover(props: { container: () => HTMLElement | undefined; materialTitle: string }) {
  const navigate = useNavigate();
  const [quote, setQuote] = createSignal("");
  const [pos, setPos] = createSignal<{ left: number; top: number } | null>(null);

  let btnEl: HTMLButtonElement | undefined;

  onSettled(() => {
    const inspectSelection = (ev?: Event) => {
      if (ev?.target instanceof Node && btnEl?.contains(ev.target)) return;
      const root = props.container();
      const sel = window.getSelection();
      if (!root || !sel || sel.isCollapsed) {
        setPos(null);
        return;
      }
      const text = sel.toString().replace(/\s+/g, " ").trim();
      if (text.length < 8 || text.length > 300 || !sel.anchorNode || !root.contains(sel.anchorNode)) {
        setPos(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setPos(null);
        return;
      }
      const left = Math.max(16, Math.min(window.innerWidth - 200, rect.left + rect.width / 2 - 80));
      const top = Math.max(64, rect.top - 42);
      setQuote(text);
      setPos({ left, top });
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
        <button
          ref={btnEl}
          type="button"
          style={{ left: `${p.left}px`, top: `${p.top}px` }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const prompt = `Explain this concept from "${props.materialTitle}": "${quote()}"`;
            setPos(null);
            navigate(chatPromptUrl(prompt));
          }}
          class="no-print glass-surface fixed z-40 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-brand shadow-lg"
        >
          <MessageSquare class="h-3.5 w-3.5" /> Ask Tutor about this
        </button>
      )}
    </Show>
  );
}
