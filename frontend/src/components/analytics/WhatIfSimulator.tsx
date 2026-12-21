import { SlidersHorizontal } from "@lucide/solid";
import { createMemo, createSignal } from "solid-js";
import { estimateExamBands } from "@/lib/format";

function lowerBound(sorted: number[], target: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid] ?? 0) < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function projectedMedian(sorted: number[], k: number, val: number): number {
  const n = sorted.length;
  const total = n + k;
  const idx = lowerBound(sorted, val);
  const at = (pos: number): number => (pos < idx ? (sorted[pos] ?? 0) : pos < idx + k ? val : (sorted[pos - k] ?? 0));
  const mid = Math.floor(total / 2);
  return total % 2 === 1 ? at(mid) : Math.round((at(mid - 1) + at(mid)) / 2);
}

export function WhatIfSimulator(props: { sortedScores: number[] }) {
  const [extraCount, setExtraCount] = createSignal(3);
  const [targetPct, setTargetPct] = createSignal(85);

  const projected = createMemo(() => {
    const median = projectedMedian(props.sortedScores, extraCount(), targetPct());
    return { median, bands: estimateExamBands(median) };
  });

  return (
    <section class="reading-surface space-y-4 rounded-2xl p-5" aria-label="What-If Readiness Simulator">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <SlidersHorizontal class="h-4 w-4 text-brand" /> What-If Readiness Simulator
        </h3>
        <span class="rounded-full bg-brand/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand tabular-nums">
          Projected: {projected().median}% ({projected().bands.tier}) · GED ~{projected().bands.ged} · SAT ~
          {projected().bands.sat}
        </span>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1.5 text-xs">
          <div class="flex justify-between font-medium text-ink">
            <span>Upcoming drills</span>
            <span class="font-mono text-brand tabular-nums">{extraCount()} quiz(zes)</span>
          </div>
          <input
            type="range"
            min="1"
            max="6"
            step="1"
            value={extraCount()}
            aria-valuetext={`${extraCount()} upcoming quizzes`}
            onInput={(e) => setExtraCount(Number(e.currentTarget.value))}
            class="w-full cursor-pointer"
          />
        </label>

        <label class="space-y-1.5 text-xs">
          <div class="flex justify-between font-medium text-ink">
            <span>Target average score</span>
            <span class="font-mono text-brand tabular-nums">{targetPct()}%</span>
          </div>
          <input
            type="range"
            min="50"
            max="100"
            step="5"
            value={targetPct()}
            aria-valuetext={`${targetPct()} percent target score`}
            onInput={(e) => setTargetPct(Number(e.currentTarget.value))}
            class="w-full cursor-pointer"
          />
        </label>
      </div>
    </section>
  );
}
