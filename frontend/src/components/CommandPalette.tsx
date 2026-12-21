import { ArrowRight } from "@lucide/solid";
import { createMemo, createSignal, For, onSettled } from "solid-js";
import { GlassDialog } from "@/components/GlassDialog";
import { SearchInput } from "@/components/SearchInput";
import { createSelectionMap } from "@/lib/format";
import { useFuzzyFilter } from "@/lib/useFuzzyFilter";
import { collectPaletteEntries, type PaletteEntry } from "@/state/commandRegistry";

function CommandPaletteBody(props: { isAdmin: boolean; onClose: () => void; onNavigate: (path: string) => void }) {
  const [query, setQuery] = createSignal("");
  const [activeIdx, setActiveIdx] = createSignal(0);
  const selected = createSelectionMap(activeIdx);
  let inputEl: HTMLInputElement | undefined;

  onSettled(() => queueMicrotask(() => inputEl?.focus()));

  const items = createMemo(() => collectPaletteEntries(props.isAdmin));
  const matches = useFuzzyFilter(items, ["label", "hint", "group"], query, { threshold: 0.38, limit: 12 });
  const activeItem = createMemo(() => matches()[activeIdx()]);

  const execute = (entry: PaletteEntry) => {
    props.onClose();
    if (entry.run) entry.run();
    else if (entry.path) props.onNavigate(entry.path);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const list = matches();
    if (e.key === "ArrowDown" && list.length > 0) {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % list.length);
    } else if (e.key === "ArrowUp" && list.length > 0) {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + list.length) % list.length);
    } else if (e.key === "Enter" && activeItem()) {
      e.preventDefault();
      execute(activeItem()!);
    }
  };

  return (
    <div class="space-y-3">
      <SearchInput
        inputRef={(el) => { inputEl = el; }}
        role="combobox"
        ariaExpanded="true"
        ariaControls="cmd-listbox"
        ariaActivedescendant={activeItem() ? `cmd-opt-${activeItem()!.id}` : undefined}
        ariaLabel="Jump to workspace section or action"
        placeholder="Search routes, quizzes, guides, or actions…"
        value={query()}
        onInput={(val) => {
          setQuery(val);
          setActiveIdx(0);
        }}
        onKeyDown={handleKeyDown}
        inputClass="bg-canvas"
      />
      <div id="cmd-listbox" role="listbox" class="max-h-72 divide-y divide-edge overflow-y-auto">
        <For each={matches()} fallback={<p class="py-3 text-center text-xs text-muted">No matching commands.</p>}>
          {(item, idx) => (
            <button
              id={`cmd-opt-${item.id}`}
              type="button"
              role="option"
              aria-selected={selected[String(idx())] ? "true" : "false"}
              class={[
                "flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-left text-sm transition-colors",
                selected[String(idx())] ? "bg-brand/15 text-ink" : "hover:bg-canvas",
              ]}
              onMouseEnter={() => setActiveIdx(idx())}
              onClick={() => execute(item)}
            >
              <div class="min-w-0">
                <p class="truncate font-medium text-ink">
                  <span class="mr-2 rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                    {item.group}
                  </span>
                  {item.label}
                </p>
                <p class="truncate text-xs text-muted">{item.hint}</p>
              </div>
              <ArrowRight class="h-4 w-4 shrink-0 text-muted" />
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

export function CommandPalette(props: {
  open: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onOpenToggle: () => void;
  onNavigate: (path: string) => void;
}) {
  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        props.onOpenToggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <GlassDialog open={props.open} title="Quick Jump" onClose={() => props.onClose()}>
      <CommandPaletteBody isAdmin={props.isAdmin} onClose={props.onClose} onNavigate={props.onNavigate} />
    </GlassDialog>
  );
}
