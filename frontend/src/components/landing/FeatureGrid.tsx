import { BarChart3, BookOpen, CreditCard, Layers, PenTool, ShieldCheck } from "@lucide/solid";
import { For } from "solid-js";

const FEATURES = [
  { icon: BookOpen, title: "Cited Hybrid RAG Tutor", desc: "Combines pgvector cosine similarity with PostgreSQL full-text search so every explanation cites real study guides." },
  { icon: PenTool, title: "Rubric Essay Studio", desc: "Evaluate long-form responses against GED/SAT criteria with itemized criterion scores and revision diffs." },
  { icon: Layers, title: "FSRS Spaced Repetition", desc: "Missed quiz questions convert automatically into an adaptive review deck scheduled by FSRS intervals." },
  { icon: BarChart3, title: "Readiness Analytics & Forecast", desc: "Inspect score trends, subject mastery radars, What-If simulators, and Unlimited CSV progress exports." },
  { icon: ShieldCheck, title: "Authenticator 2FA & Email Security", desc: "Verified signup activation, password reset tokens, TOTP QR enrollment, and 8 single-use backup codes." },
  { icon: CreditCard, title: "USD & BDT Multi-Gateway Billing", desc: "Real quota enforcement paired with Stripe (USD), SSLCommerz bKash/Nagad (BDT), and Sandbox checkout." },
] as const;

export function FeatureGrid() {
  return (
    <section id="features" class="space-y-5 scroll-mt-24">
      <div class="space-y-1">
        <p class="text-xs font-semibold uppercase tracking-wider text-brand">Platform Capabilities</p>
        <h2 class="font-display text-2xl font-bold text-ink">Everything needed for exam mastery</h2>
      </div>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <For each={FEATURES}>
          {(item) => {
            const Icon = item.icon;
            return (
              <article class="glass-surface space-y-2 rounded-3xl p-5">
                <Icon class="h-5 w-5 text-brand" />
                <h3 class="font-display text-base font-bold text-ink">{item.title}</h3>
                <p class="text-xs leading-relaxed text-muted">{item.desc}</p>
              </article>
            );
          }}
        </For>
      </div>
    </section>
  );
}
