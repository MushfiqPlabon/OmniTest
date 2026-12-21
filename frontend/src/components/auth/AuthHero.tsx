import { Sparkles } from "@lucide/solid";

export function AuthHero() {
  return (
    <section class="space-y-4">
      <span class="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-1 text-xs font-medium text-brand">
        <Sparkles class="h-3.5 w-3.5" />
        GED & Digital SAT Prep
      </span>
      <h1 id="page-heading" tabindex="-1" class="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
        Practice with calm, rubric-grounded feedback.
      </h1>
      <p class="max-w-lg text-sm leading-relaxed text-muted">
        Ask questions grounded in verified study guides, generate custom practice quizzes, get 12-point essay
        evaluations, and track your readiness over time.
      </p>
    </section>
  );
}
