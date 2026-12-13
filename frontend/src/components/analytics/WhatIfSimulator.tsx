import { SlidersHorizontal } from "@lucide/solid";
import { createMemo, createSignal } from "solid-js";
import { computeScoreStats, estimateExamBands } from "@/lib/stats";

export function WhatIfSimulator(props: { scores: number[] }) {
  const [extraCount, setExtraCount] = createSignal(3);
  const [targetPct, setTargetPct] = createSignal(85);

  const projected = createMemo(() => {
    const combined = [...props.scores, ...Array.from({ length: extraCount() }, () => targetPct())];
    const stats = computeScoreStats(combined);
    const bands = estimateExamBands(stats.median);
    return { median: stats.median, bands };
  });

  return (
    <section class="reading-surface space-y-4 rounded-2xl p-5" aria-label="What-If Readiness Simulator">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <SlidersHorizontal class="h-4 w-4 text-brand" /> What-If Readiness Simulator
        </h3>
        <span class="rounded-full bg-brand/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand tabular-nums">
          Projected: {projected().median ?? "—"}% ({projected().bands.tier}) · GED ~{projected().bands.ged ?? "—"} · SAT
          ~{projected().bands.sat ?? "—"}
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
