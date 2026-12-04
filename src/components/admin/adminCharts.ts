import type { ChartConfiguration } from "chart.js/auto";
import {
  type AttemptRow,
  type CohortKpis,
  type EssayRow,
  essayPercent,
  type StudentSummary,
} from "@/components/admin/adminStats";
import { chartPalette } from "@/components/analytics/chartConfigs";

export function buildTierDoughnutConfig(tiers: CohortKpis["tierCounts"], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  return {
    type: "doughnut",
    data: {
      labels: ["Needs Focus (<60%)", "Developing (60-74%)", "Exam Ready (75-89%)", "Honors (90%+)"],
      datasets: [
        {
          data: [tiers.needsFocus, tiers.developing, tiers.ready, tiers.honors],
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

export function buildQuizEssayScatterConfig(students: StudentSummary[], isDark: boolean): ChartConfiguration {
  const c = chartPalette(isDark);
  const pts = students
    .filter((s) => s.quizAvg !== null && s.essayAvg !== null)
    .map((s) => ({ x: s.quizAvg as number, y: s.essayAvg as number }));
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

export function buildScoreHistogramConfig(
  attempts: AttemptRow[],
  essays: EssayRow[],
  isDark: boolean,
): ChartConfiguration {
  const c = chartPalette(isDark);
  const bins = [0, 0, 0, 0, 0, 0];
  for (const pct of [...attempts.map((a) => Math.round(a.percentage)), ...essays.map(essayPercent)]) {
    if (pct < 50) bins[0] += 1;
    else if (pct < 60) bins[1] += 1;
    else if (pct < 70) bins[2] += 1;
    else if (pct < 80) bins[3] += 1;
    else if (pct < 90) bins[4] += 1;
    else bins[5] += 1;
  }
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
