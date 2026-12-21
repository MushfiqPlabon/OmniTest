import { Show } from "solid-js";
import type { Schemas } from "@/api/client";

function MeterRow(props: { label: string; bucket: Schemas["QuotaBucket"] }) {
  const pct = () => {
    if (!props.bucket.limit) return 0;
    return Math.min(100, Math.round((props.bucket.used / props.bucket.limit) * 100));
  };

  return (
    <div class="space-y-1.5">
      <div class="flex items-center justify-between text-xs">
        <span class="font-medium text-ink">{props.label}</span>
        <Show when={props.bucket.limit !== null} fallback={<span class="font-semibold text-brand">{props.bucket.used} / Unlimited</span>}>
          <span class="font-mono text-muted tabular-nums">{props.bucket.used} / {props.bucket.limit} today</span>
        </Show>
      </div>
      <Show when={props.bucket.limit !== null}>
        <div class="h-2 overflow-hidden rounded-full bg-surface">
          <div class={["h-full rounded-full transition-all", pct() >= 90 ? "bg-danger" : "bg-brand"]} style={{ width: `${pct()}%` }} />
        </div>
      </Show>
    </div>
  );
}

export function UsageMeters(props: { usage: Schemas["UsageSummary"] }) {
  return (
    <section class="glass-surface grid gap-4 rounded-3xl p-6 sm:grid-cols-3">
      <MeterRow label="AI Tutor Messages" bucket={props.usage.chat} />
      <MeterRow label="Essay Gradings" bucket={props.usage.essay} />
      <MeterRow label="Practice Quiz Generations" bucket={props.usage.quiz_gen} />
    </section>
  );
}
