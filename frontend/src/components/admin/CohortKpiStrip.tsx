import { CheckCircle2, PenTool, TrendingUp, Users } from "@lucide/solid";
import type { Schemas } from "@/api/client";
import { KpiCard } from "@/components/KpiCard";

const pctLabel = (v: number | null) => (v === null ? "—" : `${v}%`);

export function CohortKpiStrip(props: { kpis: Schemas["CohortKpis"]; catalog: Schemas["CatalogCounts"] }) {
  return (
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        label="Students (Active / Total)"
        value={`${props.kpis.active_students} / ${props.kpis.total_students}`}
        sub={`${props.kpis.at_risk_count} at-risk (<60% or z≤-1)`}
        icon={<Users class="h-4 w-4 text-brand" />}
      />
      <KpiCard
        label="Cohort Median / IQR"
        value={`${pctLabel(props.kpis.median_pct)} · IQR ${pctLabel(props.kpis.iqr_pct)}`}
        sub={`StdDev ±${props.kpis.std_dev_pct ?? "—"}%`}
        icon={<TrendingUp class="h-4 w-4 text-ok" />}
      />
      <KpiCard
        label="Quiz / Essay Totals"
        value={`${props.kpis.total_attempts} quizzes · ${props.kpis.total_essays} essays`}
        sub={`Avg ${pctLabel(props.kpis.avg_quiz_pct)} / ${pctLabel(props.kpis.avg_essay_pct)}`}
        icon={<CheckCircle2 class="h-4 w-4 text-brand" />}
      />
      <KpiCard
        label="Pass Rate (≥70%)"
        value={pctLabel(props.kpis.pass_rate_pct)}
        sub={`${props.catalog.materials} guides · ${props.catalog.quizzes} quizzes · ${props.catalog.prompts} prompts`}
        icon={<PenTool class="h-4 w-4 text-accent" />}
      />
    </div>
  );
}
