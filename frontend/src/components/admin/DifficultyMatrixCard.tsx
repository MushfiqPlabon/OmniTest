import { Grid3X3 } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";

function DifficultyCell(props: { avg: number | null; count: number; alert: boolean }) {
  return (
    <td class="py-2 px-3 font-mono tabular-nums">
      <Show when={props.avg !== null} fallback={<span class="text-muted">—</span>}>
        <span
          class={["rounded-md px-2 py-0.5 font-semibold", props.alert ? "bg-danger/15 text-danger" : "bg-surface text-ink"]}
        >
          {props.avg}% ({props.count})
        </span>
      </Show>
    </td>
  );
}

export function DifficultyMatrixCard(props: { rows: Schemas["DifficultyMatrixRow"][] }) {
  return (
    <Show when={props.rows.length > 0}>
      <div class="reading-surface overflow-x-auto rounded-2xl p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 class="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Grid3X3 class="h-4 w-4 text-accent" /> Subject × Difficulty Calibration Matrix
          </h3>
          <span class="text-xs text-muted">Flags Easy &lt;60% or Hard &gt;90% for difficulty review</span>
        </div>
        <table class="w-full text-left text-xs">
          <thead class="border-b border-edge uppercase text-muted">
            <tr>
              <th class="py-2 pr-3 font-semibold">Subject</th>
              <th class="py-2 px-3 font-semibold">Easy</th>
              <th class="py-2 px-3 font-semibold">Medium</th>
              <th class="py-2 pl-3 font-semibold">Hard</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-edge/70">
            <For each={props.rows}>
              {(r) => (
                <tr>
                  <td class="py-2 pr-3 font-semibold capitalize text-ink">{r.subject}</td>
                  <DifficultyCell avg={r.easy_avg} count={r.easy_count} alert={r.easy_avg !== null && r.easy_avg < 60} />
                  <DifficultyCell avg={r.medium_avg} count={r.medium_count} alert={false} />
                  <DifficultyCell avg={r.hard_avg} count={r.hard_count} alert={r.hard_avg !== null && r.hard_avg > 90} />
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </Show>
  );
}
