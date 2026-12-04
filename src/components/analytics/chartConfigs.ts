import type { ChartConfiguration } from "chart.js/auto";
import type { Schemas } from "@/api/client";
import { computeRegressionForecast } from "@/lib/stats";

type Attempt = Schemas["UserAttemptSummaryResponse"];
type Essay = Schemas["EssayResponse"];

const essayPct = (e: Essay) => (e.max_score > 0 ? Math.round((e.score / e.max_score) * 100) : 0);

export function chartPalette(isDark: boolean) {
  return {
    quiz: isDark ? "#5eead4" : "#0f766e",
    essay: isDark ? "#fbbf24" : "#d97706",
    trend: isDark ? "#94a3b8" : "#64748b",
    grid: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.08)",
    tick: isDark ? "#b8c7ce" : "#475569",
  };
}

function cartesianOptions(c: ReturnType<typeof chartPalette>, showXGrid: boolean) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: { ticks: { color: c.tick }, grid: showXGrid ? { color: c.grid } : { display: false } },
      y: { min: 0, max: 100, ticks: { color: c.tick }, grid: { color: c.grid } },
    },
    plugins: { legend: { labels: { color: c.tick } } },
  };
}

function subjectBuckets(attempts: Attempt[], essays: Essay[]) {
  const buckets = new Map<string, { q: number[]; e: number[] }>();
  const ensure = (raw?: string | null) => {
    const key = (raw ?? "general").trim() || "general";
    const bucket = buckets.get(key) ?? { q: [], e: [] };
    buckets.set(key, bucket);
    return bucket;
  };
  for (const a of attempts) ensure(a.quiz_subject).q.push(a.percentage);
  for (const e of essays) ensure(e.subject).e.push(essayPct(e));
  return buckets;
}

export function buildTrendConfig(attempts: Attempt[], essays: Essay[], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  const qSorted = [...attempts].sort((a, b) => a.completed_at.localeCompare(b.completed_at)).slice(-12);
  const eSorted = [...essays].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-12);
  const qScores = qSorted.map((a) => Math.round(a.percentage));
  const reg = computeRegressionForecast(qScores, 2);
  const baseLen = Math.max(qScores.length, eSorted.length, 1);
  const labelCount = Math.max(baseLen, reg ? qScores.length + 2 : 0);
  const labels = Array.from({ length: labelCount }, (_, i) =>
    i >= baseLen ? `Proj +${i - baseLen + 1}` : `#${i + 1}`,
  );
  const datasets: ChartConfiguration["data"]["datasets"] = [
    { label: "Quiz %", data: qScores, borderColor: c.quiz, backgroundColor: c.quiz, tension: 0.3, spanGaps: true },
    {
      label: "Essay %",
      data: eSorted.map(essayPct),
      borderColor: c.essay,
      backgroundColor: c.essay,
      tension: 0.3,
      spanGaps: true,
    },
  ];
  if (reg) {
    datasets.push({
      label: `Pace Forecast (${reg.slope >= 0 ? "+" : ""}${reg.slope}%/turn)`,
      data: reg.forecastLine,
      borderColor: c.trend,
      borderDash: [5, 5],
      pointRadius: 2,
      tension: 0,
    });
  }
  return { type: "line", data: { labels, datasets }, options: cartesianOptions(c, true) };
}

export function buildSubjectConfig(attempts: Attempt[], essays: Essay[], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  const buckets = subjectBuckets(attempts, essays);
  const labels = [...buckets.keys()];
  const avg = (vals: number[]) => (vals.length ? Math.round(vals.reduce((s, n) => s + n, 0) / vals.length) : 0);
  return {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Quiz Avg %",
          data: labels.map((l) => avg(buckets.get(l)?.q ?? [])),
          backgroundColor: c.quiz,
          borderRadius: 6,
        },
        {
          label: "Essay Avg %",
          data: labels.map((l) => avg(buckets.get(l)?.e ?? [])),
          backgroundColor: c.essay,
          borderRadius: 6,
        },
      ],
    },
    options: cartesianOptions(c, false),
  };
}

export function buildSubjectRadarConfig(attempts: Attempt[], essays: Essay[], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  const buckets = subjectBuckets(attempts, essays);
  const labels = [...buckets.keys()];
  const active = labels.length ? labels : ["general"];
  const avgAll = (k: string) => {
    const b = buckets.get(k);
    const all = [...(b?.q ?? []), ...(b?.e ?? [])];
    return all.length ? Math.round(all.reduce((s, n) => s + n, 0) / all.length) : 0;
  };
  return {
    type: "radar",
    data: {
      labels: active,
      datasets: [
        {
          label: "Combined Subject Mastery %",
          data: active.map(avgAll),
          borderColor: c.quiz,
          backgroundColor: isDark ? "rgba(94, 234, 212, 0.2)" : "rgba(15, 118, 110, 0.18)",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: { color: c.tick, backdropColor: "transparent" },
          grid: { color: c.grid },
          pointLabels: { color: c.tick },
        },
      },
      plugins: { legend: { labels: { color: c.tick } } },
    },
  };
}
