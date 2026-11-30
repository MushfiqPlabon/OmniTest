import type { ChartConfiguration } from "chart.js/auto";
import type { CohortKpis, StudentSummary } from "@/components/admin/adminStats";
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
    data: {
      datasets: [
        {
          label: "Student (Quiz % vs Essay %)",
          data: pts,
          backgroundColor: c.quiz,
          pointRadius: 6,
        },
      ],
    },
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
