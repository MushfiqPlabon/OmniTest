import { ArrowRight, CheckCircle2, GraduationCap, Shield, Sparkles } from "@lucide/solid";
import { For, Show } from "solid-js";

const SHOW_DEMO = (import.meta.env.VITE_SHOW_DEMO_LOGIN ?? "true") !== "false";

const HIGHLIGHTS = [
  "Hybrid pgvector semantic + full-text RAG citations",
  "12-point rubric-calibrated AI essay grading",
  "FSRS spaced repetition deck for missed questions",
  "TOTP authenticator 2FA, Stripe (USD) & SSLCommerz (BDT)",
];

export function LandingHero(props: { pending: boolean; onDemo: (role: "student" | "admin") => void }) {
  return (
    <section class="grid gap-8 py-4 lg:grid-cols-[1.2fr_0.9fr] lg:items-center">
      <div class="space-y-5">
        <span class="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-1 text-xs font-medium text-brand">
          <Sparkles class="h-3.5 w-3.5" />
          GED & Digital SAT Mastery Platform
        </span>
        <h1 id="page-heading" tabindex={-1} class="font-display text-3xl font-bold tracking-tight text-ink sm:text-5xl focus:outline-none">
          Prep smarter with cited RAG tutoring & rubric feedback.
        </h1>
        <p class="max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          Study verified guides, generate adaptive quizzes on demand, receive structured 12-point essay scoring,
          and forecast exam readiness from one distraction-free workspace.
        </p>
        <div class="flex flex-wrap items-center gap-3">
          <a href="/register" class="glass-btn inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink">
            Start Free <ArrowRight class="h-4 w-4" />
          </a>
          <a href="#pricing" class="glass-btn rounded-xl border border-edge bg-surface px-5 py-2.5 text-sm font-semibold text-ink">
            View Pricing
          </a>
        </div>
        <Show when={SHOW_DEMO}>
          <div class="reading-surface max-w-md rounded-2xl p-4">
            <p class="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Recruiter Instant Demo Access</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" disabled={props.pending} onClick={() => props.onDemo("student")} class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-surface px-3.5 py-2 text-xs font-semibold text-ink border border-edge disabled:opacity-50">
                <GraduationCap class="h-3.5 w-3.5 text-brand" /> Demo Student
              </button>
              <button type="button" disabled={props.pending} onClick={() => props.onDemo("admin")} class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-surface px-3.5 py-2 text-xs font-semibold text-ink border border-edge disabled:opacity-50">
                <Shield class="h-3.5 w-3.5 text-accent" /> Demo Admin
              </button>
            </div>
          </div>
        </Show>
      </div>
      <div class="glass-surface space-y-4 rounded-3xl p-6">
        <p class="text-xs font-semibold uppercase tracking-wider text-brand">What’s Inside OmniTest</p>
        <h2 class="font-display text-xl font-bold text-ink">Built for serious score gains</h2>
        <ul class="space-y-3 text-sm text-ink">
          <For each={HIGHLIGHTS}>
            {(item) => (
              <li class="flex items-start gap-2.5">
                <CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                <span>{item}</span>
              </li>
            )}
          </For>
        </ul>
      </div>
    </section>
  );
}
