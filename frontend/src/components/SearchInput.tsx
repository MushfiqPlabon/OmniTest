import { Search } from "@lucide/solid";

interface SearchInputProps {
  value: string;
  onInput: (val: string) => void;
  placeholder: string;
  ariaLabel: string;
  class?: string;
  inputClass?: string;
  inputRef?: (el: HTMLInputElement) => void;
  role?: "combobox";
  ariaExpanded?: "true" | "false";
  ariaControls?: string;
  ariaActivedescendant?: string;
  onKeyDown?: (e: KeyboardEvent) => void;
}

export function SearchInput(p: SearchInputProps) {
  return (
    <div class={["relative", p.class]}>
      <Search class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
      <input
        ref={p.inputRef}
        type="search"
        role={p.role}
        aria-expanded={p.ariaExpanded}
        aria-controls={p.ariaControls}
        aria-activedescendant={p.ariaActivedescendant}
        aria-label={p.ariaLabel}
        placeholder={p.placeholder}
        value={p.value}
        onInput={(e) => p.onInput(e.currentTarget.value)}
        onKeyDown={p.onKeyDown}
        class={[
          "w-full rounded-xl border border-edge bg-surface py-2 pr-3 pl-9 text-sm text-ink placeholder:text-muted",
          p.inputClass,
        ]}
      />
    </div>
  );
}
