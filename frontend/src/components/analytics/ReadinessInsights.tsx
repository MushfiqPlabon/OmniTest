import { ArrowRight, Compass, Flame, GraduationCap, Sparkles } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { createMemo, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { meanOrNull } from "@/lib/format";
import { dueCount } from "@/lib/srsDeck";
import {
  computeRegressionForecast,
  computeScoreStats,
  computeStudyStreak,
  essayPercent,
  estimateExamBands,
} from "@/lib/stats";

function findWeakestSubject(attempts: Schemas["UserAttemptSummaryResponse"][], essays: Schemas["EssayResponse"][]) {
  const map = new Map<string, number[]>();
  const pushScore = (key: string, val: number) => {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(val);
  };
  for (const a of attempts) pushScore((a.quiz_subject ?? "general").trim().toLowerCase() || "general", a.percentage);
  for (const e of essays) pushScore((e.subject ?? "writing").trim().toLowerCase() || "writing", essayPercent(e));

  let weakest: { subject: string; avg: number } | null = null;
  for (const [subject, vals] of map) {
    const avg = meanOrNull(vals);
    if (avg !== null && (!weakest || avg < weakest.avg)) weakest = { subject, avg };
  }
  return weakest;
}

export function ReadinessInsights(props: {
  attempts: Schemas["UserAttemptSummaryResponse"][];
  essays: Schemas["EssayResponse"][];
}) {
  const navigate = useNavigate();
  const qSorted = createMemo(() =>
    [...props.attempts]
      .sort((a, b) => a.completed_at.localeCompare(b.completed_at))
      .map((a) => Math.round(a.percentage)),
  );
  const stats = createMemo(() => computeScoreStats([...qSorted(), ...props.essays.map(essayPercent)]));
  const reg = createMemo(() => computeRegressionForecast(qSorted(), 1));
  const band = createMemo(() => estimateExamBands(stats().median));
  const streak = createMemo(() =>
    computeStudyStreak([...props.attempts.map((a) => a.completed_at), ...props.essays.map((e) => e.created_at)]),
  );
  const weakest = createMemo(() => findWeakestSubject(props.attempts, props.essays));

  return (
    <div class="grid gap-4 lg:grid-cols-3">
      <div class="reading-surface rounded-2xl p-4">
        <div class="flex items-center justify-between text-xs font-medium text-muted">
          <span>Projected Exam Band</span>
          <GraduationCap class="h-4 w-4 text-brand" />
        </div>
        <p class="mt-2 text-lg font-bold text-ink tabular-nums">
          GED ~{band().ged ?? "—"} · SAT ~{band().sat ?? "—"}
        </p>
        <p class="mt-0.5 text-xs text-muted">
          Tier: <strong class="text-brand">{band().tier}</strong> · StdDev ±{stats().stdDev ?? "—"}%
        </p>
      </div>

      <div class="reading-surface rounded-2xl p-4">
        <div class="flex items-center justify-between text-xs font-medium text-muted">
          <span>Study Consistency & Pace</span>
          <Flame class="h-4 w-4 text-accent" />
        </div>
        <p class="mt-2 text-lg font-bold text-ink tabular-nums">
          {streak().currentStreak} day streak ({streak().activeDays} active days)
        </p>
        <p class="mt-0.5 text-xs text-muted tabular-nums">
          <Show when={reg()} fallback={<span>Take 2+ quizzes to unlock regression forecast</span>}>
            {(r) => (
              <span>
                Next quiz projection: {r().projectedNext}% ({r().slope >= 0 ? "+" : ""}
                {r().slope}%/quiz)
              </span>
            )}
          </Show>
        </p>
      </div>

      <div class="reading-surface flex flex-col justify-between rounded-2xl p-4">
        <div class="flex items-center justify-between text-xs font-medium text-muted">
          <span>Recommended Next Step</span>
          <Compass class="h-4 w-4 text-brand" />
        </div>
        <Show
          when={dueCount() === 0}
          fallback={
            <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div class="text-xs text-ink">
                <Sparkles class="mr-1 inline h-3.5 w-3.5 text-accent" />
                <strong>{dueCount()}</strong> flashcard(s) due in Mistake Notebook
              </div>
              <button
                type="button"
                class="glass-btn inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-brand-ink"
                onClick={() => navigate("/review")}
              >
                Review Now <ArrowRight class="h-3 w-3" />
              </button>
            </div>
          }
        >
          <Show
            when={weakest()}
            fallback={<p class="mt-2 text-xs text-muted">Complete a drill to get targeted tips.</p>}
          >
            {(w) => (
              <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs text-ink">
                  <Sparkles class="mr-1 inline h-3.5 w-3.5 text-accent" />
                  Review <strong class="capitalize">{w().subject}</strong> (avg {w().avg}%)
                </div>
                <button
                  type="button"
                  class="glass-btn inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-brand-ink"
                  onClick={() => navigate(`/materials?subject=${encodeURIComponent(w().subject)}`)}
                >
                  Open Guides <ArrowRight class="h-3 w-3" />
                </button>
              </div>
            )}
          </Show>
        </Show>
      </div>
    </div>
  );
}
