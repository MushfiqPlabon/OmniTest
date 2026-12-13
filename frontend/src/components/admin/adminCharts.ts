import type { ChartConfiguration } from "chart.js";
import type { Schemas } from "@/api/client";
import { chartPalette } from "@/components/analytics/chartConfigs";

export function buildTierDoughnutConfig(tiers: Schemas["TierCounts"], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  return {
    type: "doughnut",
    data: {
      labels: ["Needs Focus (<60%)", "Developing (60-74%)", "Exam Ready (75-89%)", "Honors (90%+)"],
      datasets: [
        {
          data: [tiers.needs_focus, tiers.developing, tiers.ready, tiers.honors],
          backgroundColor: ["#ef4444", c.essay, c.quiz, "#10b981"],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { color: c.tick, boxWidth: 12 } } },
    },
  };
}

export function buildQuizEssayScatterConfig(pts: Schemas["ScatterPoint"][], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  return {
    type: "scatter",
    data: { datasets: [{ label: "Student (Quiz % vs Essay %)", data: pts, backgroundColor: c.quiz, pointRadius: 6 }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          min: 0,
          max: 100,
          title: { display: true, text: "Quiz Avg %", color: c.tick },
          ticks: { color: c.tick },
          grid: { color: c.grid },
        },
        y: {
          min: 0,
          max: 100,
          title: { display: true, text: "Essay Avg %", color: c.tick },
          ticks: { color: c.tick },
          grid: { color: c.grid },
        },
      },
      plugins: { legend: { labels: { color: c.tick } } },
    },
  };
}

export function buildScoreHistogramConfig(bins: number[], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  return {
    type: "bar",
    data: {
      labels: ["<50%", "50–59%", "60–69%", "70–79%", "80–89%", "90–100%"],
      datasets: [{ label: "Submissions", data: bins, backgroundColor: c.essay, borderRadius: 6 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { ticks: { color: c.tick }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { stepSize: 1, color: c.tick }, grid: { color: c.grid } },
      },
      plugins: { legend: { labels: { color: c.tick } } },
    },
  };
}
