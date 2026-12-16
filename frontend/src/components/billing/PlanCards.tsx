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

function PlanActions(props: {
  tier: "pro" | "unlimited";
  catalog: Schemas["PlansCatalogResponse"];
  currency: "USD" | "BDT";
  busy: boolean;
  isCurrent: boolean;
  onCheckout: (plan: "pro" | "unlimited", provider: "stripe" | "sslcommerz" | "demo") => void;
}) {
  const showLive = () =>
    (props.currency === "USD" && props.catalog.stripe_enabled) ||
    (props.currency === "BDT" && props.catalog.sslcommerz_enabled);
  const disabled = () => props.busy || props.isCurrent;

  return (
    <div class="mt-6 space-y-2">
      <Show when={props.currency === "USD" && props.catalog.stripe_enabled}>
        <button type="button" disabled={disabled()} onClick={() => props.onCheckout(props.tier, "stripe")} class="glass-btn flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-brand-ink disabled:opacity-45">
          <CreditCard class="h-3.5 w-3.5" /> {props.isCurrent ? "Active Plan" : "Pay with Stripe (USD)"}
        </button>
      </Show>
      <Show when={props.currency === "BDT" && props.catalog.sslcommerz_enabled}>
        <button type="button" disabled={disabled()} onClick={() => props.onCheckout(props.tier, "sslcommerz")} class="glass-btn flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-brand-ink disabled:opacity-45">
          <CreditCard class="h-3.5 w-3.5" /> {props.isCurrent ? "Active Plan" : "SSLCommerz · bKash / Nagad / Card"}
        </button>
      </Show>
      <Show when={props.catalog.demo_enabled}>
        <button type="button" disabled={disabled()} onClick={() => props.onCheckout(props.tier, "demo")} class={["glass-btn flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-45", showLive() ? "border border-edge bg-surface text-ink" : "bg-brand text-brand-ink"]}>
          <Sparkles class="h-3.5 w-3.5" /> {props.isCurrent ? "Active Plan" : "Upgrade via Interactive Sandbox"}
        </button>
      </Show>
    </div>
  );
}

export function PlanCards(props: {
  catalog: Schemas["PlansCatalogResponse"];
  currentPlan: Schemas["SubscriptionResponse"]["plan"];
  highlightPlan?: string | null;
  currency: "USD" | "BDT";
  busy: boolean;
  onCheckout: (plan: "pro" | "unlimited", provider: "stripe" | "sslcommerz" | "demo") => void;
}) {
  return (
    <section class="grid gap-5 lg:grid-cols-3">
      <For each={props.catalog.plans}>
        {(plan) => {
          const isCurrent = () => props.currentPlan === plan.id;
          const amountMinor = () => (props.currency === "BDT" ? plan.bdt_minor : plan.usd_minor);
          const paidTier = () => (plan.id === "free" ? null : plan.id);
          const emphasized = () => props.highlightPlan === plan.id || (!props.highlightPlan && plan.id === "pro");
          return (
            <article class={["glass-surface flex flex-col justify-between rounded-3xl p-6", emphasized() ? "border-brand/40 ring-1 ring-brand/25" : ""]}>
              <div class="space-y-4">
                <div class="flex items-start justify-between gap-2">
                  <div><h2 class="font-display text-lg font-bold text-ink">{plan.name}</h2><p class="text-xs text-muted">{plan.tagline}</p></div>
                  <Show when={isCurrent()}><span class="rounded-full bg-brand/15 px-2.5 py-0.5 text-[11px] font-semibold text-brand">Current</span></Show>
                </div>
                <div class="flex items-baseline gap-1">
                  <span class="font-display text-3xl font-bold text-ink">{formatMoney(amountMinor(), props.currency)}</span>
                  <Show when={amountMinor() > 0}><span class="text-xs text-muted">/ month</span></Show>
                </div>
                <ul class="space-y-2 text-xs text-ink">
                  <For each={plan.features}>
                    {(feat) => <li class="flex items-start gap-2"><Check class="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /><span>{feat}</span></li>}
                  </For>
                </ul>
              </div>
              <Show when={paidTier()}>{(tier) => <PlanActions tier={tier()} catalog={props.catalog} currency={props.currency} busy={props.busy} isCurrent={isCurrent()} onCheckout={props.onCheckout} />}</Show>
            </article>
          );
        }}
      </For>
    </section>
  );
}
