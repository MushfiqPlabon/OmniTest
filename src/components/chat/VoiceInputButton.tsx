import { Mic, MicOff } from "@lucide/solid";
import { createSignal, onCleanup, Show } from "solid-js";

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return ((w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechRecLike) | undefined) ?? null;
}

export function VoiceInputButton(props: { disabled: boolean; onTranscript: (text: string) => void }) {
  const Ctor = getSpeechCtor();
  const [listening, setListening] = createSignal(false);
  let active: SpeechRecLike | null = null;

  const stop = () => {
    active?.stop();
    active = null;
    setListening(false);
  };

  onCleanup(stop);

  const toggle = () => {
    if (!Ctor) return;
    if (listening()) {
      stop();
      return;
    }
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1]?.[0]?.transcript?.trim();
      if (last) props.onTranscript(last);
    };
    rec.onerror = stop;
    rec.onend = stop;
    active = rec;
    setListening(true);
    rec.start();
  };

  return (
    <Show when={Boolean(Ctor)}>
      <button
        type="button"
        disabled={props.disabled}
        aria-pressed={listening() ? "true" : "false"}
        aria-label={listening() ? "Stop voice input" : "Voice input"}
        onClick={toggle}
        class={[
          "glass-btn inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors",
          listening() ? "border-danger bg-danger/15 text-danger" : "border-edge bg-surface text-muted hover:text-ink",
        ]}
      >
        {listening() ? <MicOff class="h-4 w-4" /> : <Mic class="h-4 w-4" />}
      </button>
    </Show>
  );
}
