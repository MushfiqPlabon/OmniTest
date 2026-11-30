import { Download, Search, Users } from "@lucide/solid";
import type { FilterMode } from "@/components/admin/studentRoster";

const MODES: readonly [FilterMode, string][] = [
  ["all", "All"],
  ["active", "Active"],
  ["disabled", "Disabled"],
  ["at_risk", "At-Risk"],
];

export function AdminStudentsHeader(props: {
  query: string;
  mode: FilterMode;
  onQueryChange: (q: string) => void;
  onModeChange: (m: FilterMode) => void;
  onExportCsv: () => void;
}) {
  return (
    <>
      <div class="reading-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border-l-4 border-l-accent p-5">
        <div>
          <span class="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
            <Users class="h-3.5 w-3.5" /> Student Oversight
          </span>
          <h1
            id="page-heading"
            tabindex="-1"
            class="mt-1.5 text-2xl font-bold tracking-tight text-ink focus:outline-none"
          >
            Enrolled Students & Performance
          </h1>
          <p class="text-sm text-muted">Fuzzy search, cohort z-scores, optimistic account access, and CSV export.</p>
        </div>
        <button
          type="button"
          onClick={() => props.onExportCsv()}
          class="inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-canvas"
        >
          <Download class="h-4 w-4" /> Export CSV
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="relative min-w-[16rem] flex-1 sm:max-w-xs">
          <Search class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={props.query}
            aria-label="Search students by name or email"
            placeholder="Fuzzy search name or email..."
            onInput={(e) => props.onQueryChange(e.currentTarget.value)}
            class="w-full rounded-xl border border-edge bg-surface py-2 pr-3 pl-9 text-sm text-ink placeholder:text-muted"
          />
        </div>
        <div class="flex flex-wrap gap-1.5 text-xs">
          {MODES.map(([key, label]) => (
            <button
              type="button"
              class={[
                "rounded-xl border px-3 py-1.5 font-medium transition-colors",
                props.mode === key
                  ? "border-accent bg-accent text-brand-ink"
                  : "border-edge bg-surface text-muted hover:text-ink",
              ]}
              onClick={() => props.onModeChange(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
