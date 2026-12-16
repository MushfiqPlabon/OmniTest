import { X } from "@lucide/solid";
import { createSignal, onCleanup, Show } from "solid-js";
import { SearchInput } from "@/components/SearchInput";
import { DIFFICULTIES, SUBJECT_SUGGESTIONS } from "@/lib/uiConstants";

export interface FilterState {
  search: string;
  subject: string;
  difficulty: string;
}

export function FilterBar(props: {
  value: FilterState;
  onChange: (next: Partial<FilterState>) => void;
  onClear: () => void;
}) {
  const [searchDraft, setSearchDraft] = createSignal(() => props.value.search);
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => clearTimeout(debounceTimer));

  const queueSearch = (val: string) => {
    setSearchDraft(val);
    clearTimeout(debounceTimer);
    if (!val.trim()) {
      props.onChange({ search: val });
      return;
    }
    debounceTimer = setTimeout(() => props.onChange({ search: val }), 280);
  };

  const hasFilters = () => Boolean(searchDraft() || props.value.subject || props.value.difficulty);

  return (
    <div class="reading-surface flex flex-wrap items-center gap-3 rounded-2xl p-3">
      <SearchInput
        value={searchDraft()}
        onInput={queueSearch}
        ariaLabel="Search by keyword"
        placeholder="Search topic, title, or keyword..."
        class="min-w-[14rem] flex-1"
        inputClass="bg-canvas"
      />

      <select
        aria-label="Filter by subject"
        value={props.value.subject}
        onChange={(e) => props.onChange({ subject: e.currentTarget.value })}
        class="rounded-xl border border-edge bg-canvas px-3 py-2 text-sm text-ink"
      >
        <option value="">All subjects</option>
        {SUBJECT_SUGGESTIONS.map((subj) => (
          <option value={subj}>{subj.replace("_", " ")}</option>
        ))}
      </select>

      <select
        aria-label="Filter by difficulty"
        value={props.value.difficulty}
        onChange={(e) => props.onChange({ difficulty: e.currentTarget.value })}
        class="rounded-xl border border-edge bg-canvas px-3 py-2 text-sm text-ink"
      >
        <option value="">All levels</option>
        {DIFFICULTIES.map((diff) => (
          <option value={diff}>{diff}</option>
        ))}
      </select>

      <Show when={hasFilters()}>
        <button
          type="button"
          class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge px-3 py-2 text-xs font-medium text-muted hover:text-ink"
          onClick={() => {
            clearTimeout(debounceTimer);
            setSearchDraft("");
            props.onClear();
          }}
        >
          <X class="h-3.5 w-3.5" />
          Reset
        </button>
      </Show>
    </div>
  );
}
