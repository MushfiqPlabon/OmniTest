import { CheckCircle2, PenTool, TrendingUp, Users } from "@lucide/solid";
import type { CohortKpis } from "@/components/admin/adminStats";

const pctLabel = (v: number | null) => (v === null ? "—" : `${v}%`);

export function CohortKpiStrip(props: { kpis: CohortKpis; catalog: { m: number; q: number; p: number } }) {
  const cards = () => [
    {
      label: "Students (Active / Total)",
      val: `${props.kpis.activeStudents} / ${props.kpis.totalStudents}`,
      sub: `${props.kpis.atRiskCount} at-risk (<60% or z≤-1)`,
      icon: <Users class="h-4 w-4 text-brand" />,
    },
    {
      label: "Cohort Median / IQR",
      val: `${pctLabel(props.kpis.medianPct)} · IQR ${pctLabel(props.kpis.iqrPct)}`,
      sub: `StdDev ±${props.kpis.stdDevPct ?? "—"}%`,
      icon: <TrendingUp class="h-4 w-4 text-ok" />,
    },
    {
      label: "Quiz / Essay Totals",
      val: `${props.kpis.totalAttempts} quizzes · ${props.kpis.totalEssays} essays`,
      sub: `Avg ${pctLabel(props.kpis.avgQuizPct)} / ${pctLabel(props.kpis.avgEssayPct)}`,
      icon: <CheckCircle2 class="h-4 w-4 text-brand" />,
    },
    {
      label: "Pass Rate (≥70%)",
      val: pctLabel(props.kpis.passRatePct),
      sub: `${props.catalog.m} guides · ${props.catalog.q} quizzes · ${props.catalog.p} prompts`,
      icon: <PenTool class="h-4 w-4 text-accent" />,
    },
  ];

  return (
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards().map((c) => (
        <div class="reading-surface rounded-2xl p-4">
          <div class="flex items-center justify-between text-xs font-medium text-muted">
            <span>{c.label}</span>
            {c.icon}
          </div>
          <p class="mt-2 text-xl font-bold text-ink tabular-nums">{c.val}</p>
          <p class="mt-0.5 text-xs text-muted tabular-nums">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}
