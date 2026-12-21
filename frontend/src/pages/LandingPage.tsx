import { onSettled } from "solid-js";
import { FeatureGrid } from "@/components/landing/FeatureGrid";
import { LandingHero } from "@/components/landing/LandingHero";
import { PublicPricingSection } from "@/components/landing/PublicPricingSection";

export function LandingPage() {
  onSettled(() => {
    if (window.location.pathname === "/pricing") {
      setTimeout(() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  });

  return (
    <div class="space-y-14 pb-8">
      <LandingHero />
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
