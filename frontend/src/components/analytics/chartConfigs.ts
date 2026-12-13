import type { ChartConfiguration } from "chart.js";
import type { Schemas } from "@/api/client";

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

export function buildTrendConfig(
  quizScores: number[],
  essayScores: number[],
  forecast: Schemas["PaceForecast"] | null,
  isDark: boolean,
): ChartConfiguration {
  const c = chartPalette(isDark);
  const forecastHorizon = forecast ? forecast.forecast_line.length : 0;
  const labelCount = Math.max(quizScores.length, essayScores.length, forecastHorizon, 1);
  const labels = Array.from({ length: labelCount }, (_, i) =>
    forecast && i >= quizScores.length && essayScores.length <= quizScores.length
      ? `Proj +${i - quizScores.length + 1}`
      : `#${i + 1}`,
  );
  const datasets: ChartConfiguration["data"]["datasets"] = [
    { label: "Quiz %", data: quizScores, borderColor: c.quiz, backgroundColor: c.quiz, tension: 0.3, spanGaps: true },
    { label: "Essay %", data: essayScores, borderColor: c.essay, backgroundColor: c.essay, tension: 0.3, spanGaps: true },
  ];
  if (forecast) {
    datasets.push({
      label: `Pace Forecast (${forecast.slope >= 0 ? "+" : ""}${forecast.slope}%/turn)`,
      data: forecast.forecast_line,
      borderColor: c.trend,
      borderDash: [5, 5],
      pointRadius: 2,
      tension: 0,
    });
  }
  return { type: "line", data: { labels, datasets }, options: cartesianOptions(c, true) };
}

export function buildSubjectConfig(subjects: Schemas["SubjectMasteryRow"][], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  return {
    type: "bar",
    data: {
      labels: subjects.map((s) => s.subject),
      datasets: [
        { label: "Quiz Avg %", data: subjects.map((s) => s.quiz_avg), backgroundColor: c.quiz, borderRadius: 6 },
        { label: "Essay Avg %", data: subjects.map((s) => s.essay_avg), backgroundColor: c.essay, borderRadius: 6 },
      ],
    },
    options: cartesianOptions(c, false),
  };
}

export function buildSubjectRadarConfig(subjects: Schemas["SubjectMasteryRow"][], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  const active = subjects.length ? subjects : [{ subject: "general", quiz_avg: null, essay_avg: null, combined_avg: 0 }];
  return {
    type: "radar",
    data: {
      labels: active.map((s) => s.subject),
      datasets: [
        {
          label: "Combined Subject Mastery %",
          data: active.map((s) => s.combined_avg),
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
