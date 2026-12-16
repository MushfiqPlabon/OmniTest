import { onSettled, Show } from "solid-js";
import { FeatureGrid } from "@/components/landing/FeatureGrid";
import { LandingHero } from "@/components/landing/LandingHero";
import { PublicPricingSection } from "@/components/landing/PublicPricingSection";
import { ErrorBanner } from "@/components/States";
import { useAuth } from "@/state/auth";
import { useAsyncAction } from "@/state/useAsyncAction";

export function LandingPage() {
  const auth = useAuth();
  const { busy, error, run } = useAsyncAction("Demo login failed.", { inlineError: true });

  onSettled(() => {
    if (window.location.pathname === "/pricing") {
      setTimeout(() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  });

  return (
    <div class="space-y-14 pb-8">
      <Show when={error()}>{(msg) => <ErrorBanner error={msg()} />}</Show>
      <LandingHero pending={busy()} onDemo={(role) => void run(() => auth.loginDemo(role))} />
      <FeatureGrid />
      <PublicPricingSection />
      <footer class="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 text-xs text-muted">
        <span>OmniTest — GED & Digital SAT Preparation Platform</span>
        <div class="flex gap-4">
          <a href="/pricing" class="hover:text-ink">Pricing</a>
          <a href="/login" class="hover:text-ink">Sign In</a>
          <a href="/register" class="hover:text-ink">Create Account</a>
        </div>
      </footer>
    </div>
  );
}
