import { Check, CreditCard, Sparkles } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";

export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat(currency === "BDT" ? "en-BD" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}

export function PlanCards(props: {
  catalog: Schemas["PlansCatalogResponse"];
  currentPlan: Schemas["SubscriptionResponse"]["plan"];
  currency: "USD" | "BDT";
  busy: boolean;
  onCheckout: (plan: "pro" | "institutional", provider: "stripe" | "sslcommerz" | "demo") => void;
}) {
  return (
    <section class="grid gap-5 lg:grid-cols-3">
      <For each={props.catalog.plans}>
        {(plan) => {
          const isCurrent = () => props.currentPlan === plan.id;
          const amountMinor = () => (props.currency === "BDT" ? plan.bdt_minor : plan.usd_minor);
          const paidTier = () => (plan.id === "free" ? null : plan.id);
          return (
            <article class={["glass-surface flex flex-col justify-between rounded-3xl p-6", plan.id === "pro" ? "border-brand/40 ring-1 ring-brand/25" : ""]}>
              <div class="space-y-4">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h2 class="font-display text-lg font-bold text-ink">{plan.name}</h2>
                    <p class="text-xs text-muted">{plan.tagline}</p>
                  </div>
                  <Show when={isCurrent()}>
                    <span class="rounded-full bg-brand/15 px-2.5 py-0.5 text-[11px] font-semibold text-brand">Current</span>
                  </Show>
                </div>
                <div class="flex items-baseline gap-1">
                  <span class="font-display text-3xl font-bold text-ink">
                    {amountMinor() === 0 ? formatMoney(0, props.currency) : formatMoney(amountMinor(), props.currency)}
                  </span>
                  <Show when={amountMinor() > 0}><span class="text-xs text-muted">/ month</span></Show>
                </div>
                <ul class="space-y-2 text-xs text-ink">
                  <For each={plan.features}>
                    {(feat) => <li class="flex items-start gap-2"><Check class="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /><span>{feat}</span></li>}
                  </For>
                </ul>
              </div>
              <div class="mt-6 space-y-2">
                <Show when={paidTier()}>
                  {(tier) => (
                    <>
                      <Show when={props.currency === "USD"}>
                        <button
                          type="button"
                          disabled={!props.catalog.stripe_enabled || props.busy || isCurrent()}
                          onClick={() => props.onCheckout(tier(), "stripe")}
                          title={props.catalog.stripe_enabled ? "Pay with Stripe Test Card" : "Set STRIPE_SECRET_KEY to enable Stripe sandbox"}
                          class="glass-btn flex w-full items-center justify-center gap-2 rounded-xl border border-edge bg-surface px-3 py-2 text-xs font-semibold text-ink disabled:opacity-45"
                        >
                          <CreditCard class="h-3.5 w-3.5" /> Pay with Stripe (USD)
                        </button>
                      </Show>
                      <Show when={props.currency === "BDT"}>
                        <button
                          type="button"
                          disabled={!props.catalog.sslcommerz_enabled || props.busy || isCurrent()}
                          onClick={() => props.onCheckout(tier(), "sslcommerz")}
                          title={props.catalog.sslcommerz_enabled ? "Pay with SSLCommerz" : "Set SSLCOMMERZ_STORE_ID & PASS to enable sandbox"}
                          class="glass-btn flex w-full items-center justify-center gap-2 rounded-xl border border-edge bg-surface px-3 py-2 text-xs font-semibold text-ink disabled:opacity-45"
                        >
                          <CreditCard class="h-3.5 w-3.5" /> SSLCommerz · bKash / Nagad / Card
                        </button>
                      </Show>
                      <Show when={props.catalog.demo_enabled}>
                        <button
                          type="button"
                          disabled={props.busy || isCurrent()}
                          onClick={() => props.onCheckout(tier(), "demo")}
                          class="glass-btn flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-brand-ink disabled:opacity-45"
                        >
                          <Sparkles class="h-3.5 w-3.5" /> {isCurrent() ? "Active Plan" : "Instant Demo Upgrade"}
                        </button>
                      </Show>
                    </>
                  )}
                </Show>
              </div>
            </article>
          );
        }}
      </For>
    </section>
  );
}
