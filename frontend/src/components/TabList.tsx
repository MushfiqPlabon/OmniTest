import type { JSX } from "@solidjs/web";
import { For } from "solid-js";

interface TabOption<T extends string> {
  value: T;
  label: string;
  icon?: JSX.Element;
}

export function TabList<T extends string>(props: {
  options: readonly TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  variant?: "pill" | "underline" | "grid";
  activeTone?: "brand" | "accent" | "surface";
}) {
  const wrapCls = () =>
    props.variant === "underline"
      ? "flex gap-4 border-b border-edge text-xs"
      : props.variant === "grid"
        ? "mb-5 grid grid-cols-2 rounded-xl border border-edge bg-canvas p-1"
        : "inline-flex rounded-xl border border-edge bg-surface p-1 text-xs";

  const activeCls = () =>
    props.activeTone === "accent"
      ? "bg-accent text-brand-ink"
      : props.activeTone === "surface"
        ? "bg-surface text-ink shadow-xs"
        : "bg-brand text-brand-ink";

  return (
    <div class={wrapCls()} role="tablist" aria-label={props.ariaLabel}>
      <For each={props.options} keyed={(o) => o.value}>
        {(opt) => {
          const o = opt();
          const selected = () => props.value === o.value;
          const btnCls = () => {
            if (props.variant === "underline") {
              return "border-b-2 border-transparent pb-2 font-medium text-muted aria-selected:border-accent aria-selected:text-ink";
            }
            const pad = props.variant === "grid" ? "rounded-lg py-2 text-sm font-medium" : "rounded-lg px-3 py-1.5 font-medium";
            return [
              "inline-flex items-center justify-center gap-1.5 transition-colors",
              pad,
              selected() ? activeCls() : "text-muted hover:text-ink",
            ].join(" ");
          };
          return (
            <button
              type="button"
              role="tab"
              aria-selected={selected() ? "true" : "false"}
              class={btnCls()}
              onClick={() => props.onChange(o.value)}
            >
              {o.icon}
              {o.label}
            </button>
          );
        }}
      </For>
    </div>
  );
}
