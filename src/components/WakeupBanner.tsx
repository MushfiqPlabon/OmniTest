import { CloudOff, LoaderCircle } from "@lucide/solid";
import { Show } from "solid-js";
import { isOnline, slowWakeupSeconds } from "@/state/network";

export function WakeupBanner() {
  return (
    <Show when={!isOnline() || slowWakeupSeconds() > 0}>
      <div
        role="status"
        aria-live="polite"
        class="no-print glass-surface fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs shadow-lg"
      >
        <Show
          when={isOnline()}
          fallback={
            <>
              <CloudOff class="h-4 w-4 shrink-0 text-accent" />
              <span class="text-ink">Offline mode — previously opened study guides remain available.</span>
            </>
          }
        >
          <LoaderCircle class="h-4 w-4 shrink-0 animate-spin text-brand" />
          <span class="text-ink">
            Waking up backend server… <strong class="font-mono tabular-nums text-brand">{slowWakeupSeconds()}s</strong>{" "}
            elapsed
          </span>
        </Show>
      </div>
    </Show>
  );
}
