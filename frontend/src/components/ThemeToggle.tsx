import { Monitor, Moon, Sun } from "@lucide/solid";
import { createMemo, Match, Switch } from "solid-js";
import { cycleColorScheme, schemePref } from "@/state/theme";

const LABELS = {
  "light dark": "Theme: System (click to switch to Light)",
  light: "Theme: Light (click to switch to Dark)",
  dark: "Theme: Dark (click to follow System)",
} as const;

export function ThemeToggle() {
  const nextLabel = createMemo(() => LABELS[schemePref()]);

  return (
    <button
      type="button"
      title={nextLabel()}
      aria-label={nextLabel()}
      class="glass-btn inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface/80 px-3 py-1.5 text-xs font-medium text-ink"
      onClick={() => cycleColorScheme()}
    >
      <Switch>
        <Match when={schemePref() === "light"}>
          <Sun class="h-3.5 w-3.5 text-accent" />
          <span class="hidden sm:inline">Light</span>
        </Match>
        <Match when={schemePref() === "dark"}>
          <Moon class="h-3.5 w-3.5 text-brand" />
          <span class="hidden sm:inline">Dark</span>
        </Match>
        <Match when={schemePref() === "light dark"}>
          <Monitor class="h-3.5 w-3.5 text-brand" />
          <span class="hidden sm:inline">System</span>
        </Match>
      </Switch>
    </button>
  );
}
