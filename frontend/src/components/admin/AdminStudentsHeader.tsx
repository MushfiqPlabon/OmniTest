import { Download, Users } from "@lucide/solid";
import { AdminPageBanner } from "@/components/admin/AdminBanner";
import type { FilterMode } from "@/components/admin/studentRoster";
import { SearchInput } from "@/components/SearchInput";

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
      <AdminPageBanner
        badgeIcon={<Users class="h-3.5 w-3.5" />}
        badge="Student Oversight"
        title="Enrolled Students & Performance"
        subtitle="Fuzzy search, cohort z-scores, optimistic account access, and CSV export."
        actions={
          <button
            type="button"
            onClick={() => props.onExportCsv()}
            class="inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-canvas"
          >
            <Download class="h-4 w-4" /> Export CSV
          </button>
        }
      />

      <div class="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={props.query}
          onInput={(q) => props.onQueryChange(q)}
          ariaLabel="Search students by name or email"
          placeholder="Fuzzy search name or email..."
          class="min-w-[16rem] flex-1 sm:max-w-xs"
        />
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
