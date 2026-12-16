import { Activity, BookOpen, CheckCircle2, CheckSquare, FileText, PenTool, Plus, Shield, TrendingUp, Users } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import type { Schemas } from "@/api/client";
import { KpiCard } from "@/components/KpiCard";
import { pctLabel } from "@/lib/format";

export function AdminPageBanner(props: {
  badgeIcon: JSX.Element;
  badge: string;
  title: string;
  subtitle: string;
  actions: JSX.Element;
}) {
  return (
    <div class="reading-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border-l-4 border-l-accent p-5">
      <div>
        <span class="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent">
          {props.badgeIcon} {props.badge}
        </span>
        <h1
          id="page-heading"
          tabindex="-1"
          class="mt-1.5 text-2xl font-bold tracking-tight text-ink focus:outline-none"
        >
          {props.title}
        </h1>
        <p class="text-sm text-muted">{props.subtitle}</p>
      </div>
      <div class="flex flex-wrap gap-2 text-xs">{props.actions}</div>
    </div>
  );
}

export function AdminOverviewBanner() {
  return (
    <AdminPageBanner
      badgeIcon={<Shield class="h-3.5 w-3.5" />}
      badge="Institutional Overview"
      title="Cohort Analytics & Readiness"
      subtitle="Monitor student enrollment, assessment pass rates, and recent graded work."
      actions={
        <>
          <a
            href="/admin/students"
            class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 font-semibold text-brand-ink"
          >
            <Users class="h-3.5 w-3.5" /> Student Roster
          </a>
          <a
            href="/admin/curriculum"
            class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3.5 py-2 font-semibold text-ink"
          >
            <BookOpen class="h-3.5 w-3.5" /> Manage Curriculum
          </a>
        </>
      }
    />
  );
}

export function AdminHeader(props: { onNewMaterial: () => void; onNewQuiz: () => void; onNewPrompt: () => void }) {
  return (
    <AdminPageBanner
      badgeIcon={<Shield class="h-3.5 w-3.5" />}
      badge="Administrator Workspace"
      title="Admin Console"
      subtitle="Manage RAG study materials, practice quizzes, student attempt logs, and essay rubrics."
      actions={
        <>
          <button
            type="button"
            class="glass-btn inline-flex items-center gap-1 rounded-xl bg-brand px-3.5 py-2 font-semibold text-brand-ink"
            onClick={() => props.onNewMaterial()}
          >
            <Plus class="h-3.5 w-3.5" /> Material
          </button>
          <button
            type="button"
            class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge bg-surface px-3.5 py-2 font-semibold text-ink"
            onClick={() => props.onNewQuiz()}
          >
            <Plus class="h-3.5 w-3.5" /> Quiz
          </button>
          <button
            type="button"
            class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge bg-surface px-3.5 py-2 font-semibold text-ink"
            onClick={() => props.onNewPrompt()}
          >
            <Plus class="h-3.5 w-3.5" /> Essay Prompt
          </button>
        </>
      }
    />
  );
}

export function AdminKpiStrip(props: { materials: number; quizzes: number; prompts: number; healthText: string }) {
  return (
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard label="Materials" value={props.materials} icon={<BookOpen class="h-4 w-4 text-brand" />} />
      <KpiCard label="Quizzes" value={props.quizzes} icon={<CheckSquare class="h-4 w-4 text-brand" />} />
      <KpiCard label="Essay Prompts" value={props.prompts} icon={<FileText class="h-4 w-4 text-brand" />} />
      <KpiCard label="API Health" value={props.healthText} icon={<Activity class="h-4 w-4 text-ok" />} />
    </div>
  );
}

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
