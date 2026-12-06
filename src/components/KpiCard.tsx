import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";

export function KpiCard(props: {
  label: string;
  value: string | number;
  sub?: string;
  toneClass?: string;
  icon?: JSX.Element;
}) {
  return (
    <div class="reading-surface rounded-2xl p-4">
      <div class="flex items-center justify-between gap-2 text-xs font-medium text-muted">
        <span>{props.label}</span>
        <Show when={props.icon}>{props.icon}</Show>
      </div>
      <div class={["mt-1 font-mono text-xl font-bold tabular-nums", props.toneClass ?? "text-ink"]}>{props.value}</div>
      <Show when={props.sub}>
        <div class="mt-0.5 text-xs text-muted">{props.sub}</div>
      </Show>
    </div>
  );
}
