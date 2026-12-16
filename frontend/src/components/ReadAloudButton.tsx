import { Square, Volume2 } from "@lucide/solid";
import { createSignal, onCleanup, Show } from "solid-js";

const STRIP_MD_RE = /[$#*`_>]/g;
const WS_RE = /\s+/g;

export function ReadAloudButton(props: { text: string; label?: string }) {
  const supported =
    typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  const [speaking, setSpeaking] = createSignal(false);

  const stop = () => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  onCleanup(() => {
    if (speaking()) stop();
  });

  const toggle = () => {
    if (!supported) return;
    if (speaking()) {
      stop();
      return;
    }
    const clean = props.text.replace(STRIP_MD_RE, " ").replace(WS_RE, " ").trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  return (
    <Show when={supported}>
      <button
        type="button"
        aria-pressed={speaking() ? "true" : "false"}
        onClick={toggle}
        class={[
          "glass-btn no-print inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium",
          speaking() ? "border-accent bg-accent/15 text-accent" : "border-edge bg-surface text-ink",
        ]}
      >
        {speaking() ? <Square class="h-3.5 w-3.5" /> : <Volume2 class="h-3.5 w-3.5" />}
        {speaking() ? "Stop Audio" : (props.label ?? "Read Aloud")}
      </button>
    </Show>
  );
}
