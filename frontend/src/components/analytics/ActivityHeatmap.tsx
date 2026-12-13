import { Calendar } from "@lucide/solid";
import { createMemo, For, Repeat } from "solid-js";
import type { Schemas } from "@/api/client";

const DAY_MS = 86_400_000;

export function ActivityHeatmap(props: { days: Schemas["HeatmapDay"][]; title?: string }) {
  const cells = createMemo(() => {
    const counts = new Map(props.days.map((d) => [d.date, d.count]));
    const todayUtc = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    const out: { date: string; count: number; level: number }[] = [];
    for (let i = 83; i >= 0; i -= 1) {
      const key = new Date(todayUtc - i * DAY_MS).toISOString().slice(0, 10);
      const count = counts.get(key) ?? 0;
      const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4;
      out.push({ date: key, count, level });
    }
    return out;
  });

  return (
    <section class="reading-surface rounded-2xl p-5" aria-label={props.title ?? "12-Week Study Activity Heatmap"}>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 class="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Calendar class="h-4 w-4 text-brand" /> {props.title ?? "12-Week Study Activity Heatmap"}
        </h3>
        <div class="flex items-center gap-1 text-[11px] text-muted">
          <span>Less</span>
          <Repeat count={5}>{(lvl) => <span class="heatmap-cell h-2.5 w-2.5 rounded-xs" data-level={lvl} />}</Repeat>
          <span>More</span>
        </div>
      </div>
      <div class="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">
        <For each={cells()}>
          {(c) => (
            <div
              role="img"
              class="heatmap-cell h-3 w-3 shrink-0 rounded-xs"
              data-level={c.level}
              title={`${c.date}: ${c.count} submission(s)`}
              aria-label={`${c.date}: ${c.count} submission(s)`}
            />
          )}
        </For>
      </div>
    </section>
  );
}
