import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";

export function PageHeader(props: {
  title: string;
  subtitle: string;
  icon?: JSX.Element;
  actions?: JSX.Element;
}) {
  return (
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1
          id="page-heading"
          tabindex="-1"
          class="flex items-center gap-2 text-2xl font-bold tracking-tight text-ink focus:outline-none"
        >
          <Show when={props.icon}>{props.icon}</Show>
          {props.title}
        </h1>
        <p class="text-sm text-muted">{props.subtitle}</p>
      </div>
      <Show when={props.actions}>{props.actions}</Show>
    </div>
  );
}
