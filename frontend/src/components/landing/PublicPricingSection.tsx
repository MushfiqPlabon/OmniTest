import { Check } from "@lucide/solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { formatMoney } from "@/components/billing/PlanCards";
import { AsyncBoundary } from "@/components/States";
import { TabList } from "@/components/TabList";

const CURRENCY_TABS = [
  { value: "USD" as const, label: "USD · Stripe" },
  { value: "BDT" as const, label: "BDT · SSLCommerz" },
];

export function PublicPricingSection() {
  const [currency, setCurrency] = createSignal<"USD" | "BDT">("USD");
  const catalog = createMemo(async () => unwrap(api.GET("/api/v1/billing/plans")));

  return (
    <section id="pricing" class="space-y-6 scroll-mt-24">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="space-y-1">
          <p class="text-xs font-semibold uppercase tracking-wider text-brand">Transparent Plans</p>
          <h2 class="font-display text-2xl font-bold text-ink">Start free, scale when ready</h2>
        </div>
        <TabList options={CURRENCY_TABS} value={currency()} onChange={setCurrency} ariaLabel="Public pricing currency" />
      </div>
      <AsyncBoundary label="Loading plans..." rows={3}>
        <div class="grid gap-5 lg:grid-cols-3">
          <For each={catalog().plans}>
            {(plan) => {
              const amountMinor = () => (currency() === "BDT" ? plan.bdt_minor : plan.usd_minor);
              const ctaHref = plan.id === "free" ? "/register" : `/register?plan=${plan.id}`;
              return (
                <article class={["glass-surface flex flex-col justify-between rounded-3xl p-6", plan.id === "pro" ? "border-brand/40 ring-1 ring-brand/25" : ""]}>
                  <div class="space-y-4">
                    <div>
                      <h3 class="font-display text-lg font-bold text-ink">{plan.name}</h3>
                      <p class="text-xs text-muted">{plan.tagline}</p>
                    </div>
                    <div class="flex items-baseline gap-1">
                      <span class="font-display text-3xl font-bold text-ink">{formatMoney(amountMinor(), currency())}</span>
                      <Show when={amountMinor() > 0}><span class="text-xs text-muted">/ month</span></Show>
                    </div>
                    <ul class="space-y-2 text-xs text-ink">
                      <For each={plan.features}>
                        {(feat) => <li class="flex items-start gap-2"><Check class="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /><span>{feat}</span></li>}
                      </For>
                    </ul>
                  </div>
                  <a
                    href={ctaHref}
                    class={[
                      "glass-btn mt-6 block rounded-xl py-2.5 text-center text-xs font-semibold",
                      plan.id === "free" ? "border border-edge bg-surface text-ink" : "bg-brand text-brand-ink",
                    ]}
                  >
                    {plan.id === "free" ? "Start Starter Free" : `Choose ${plan.name}`}
                  </a>
                </article>
              );
            }}
          </For>
        </div>
      </AsyncBoundary>
    </section>
  );
}
