import { Check, Copy } from "@lucide/solid";
import { createSignal, onCleanup, Show } from "solid-js";

export function CopyButton(props: { text: string; label?: string }) {
  const [status, setStatus] = createSignal<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = createSignal("");
  let lastStatusMsg = "";
  let timer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => clearTimeout(timer));

  const handleCopy = async () => {
    clearTimeout(timer);
    let ok = false;
    try {
      await navigator.clipboard.writeText(props.text);
      ok = true;
    } catch {
      ok = false;
    }
    setStatus(ok ? "copied" : "failed");
    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastStatusMsg) msg += "\u00A0";
    lastStatusMsg = msg;
    setAnnouncement(msg);
    timer = setTimeout(() => {
      setStatus("idle");
      setAnnouncement("");
    }, 1800);
  };

  return (
    <span class="inline-flex items-center gap-1">
      <button
        type="button"
        aria-label={props.label ?? "Copy response"}
        class="inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg p-1 text-muted transition-colors hover:bg-canvas hover:text-ink"
        onClick={() => void handleCopy()}
      >
        <Show when={status() === "copied"} fallback={<Copy class="h-3.5 w-3.5" aria-hidden="true" />}>
          <Check class="h-3.5 w-3.5 text-ok" aria-hidden="true" />
        </Show>
      </button>
      <span role="status" class="text-[11px] font-medium text-muted">
        {announcement()}
      </span>
    </span>
  );
}
