import { CreditCard, ExternalLink } from "@lucide/solid";
import { createMemo, createSignal, onSettled, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { DemoCheckoutDialog } from "@/components/billing/DemoCheckoutDialog";
import { PaymentHistory } from "@/components/billing/PaymentHistory";
import { formatMoney, PlanCards } from "@/components/billing/PlanCards";
import { UsageMeters } from "@/components/billing/UsageMeters";
import { AsyncBoundary } from "@/components/States";
import { TabList } from "@/components/TabList";
import { useAuth } from "@/state/auth";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

const CURRENCY_TABS = [
  { value: "USD" as const, label: "USD · Stripe / Sandbox" },
  { value: "BDT" as const, label: "BDT · SSLCommerz (bKash / Nagad)" },
];

export function BillingPage() {
  const auth = useAuth();
  const toast = useToast();
  const [currency, setCurrency] = createSignal<"USD" | "BDT">("USD");
  const [reloadTick, setReloadTick] = createSignal(0);
  const [demoSession, setDemoSession] = createSignal<{ paymentId: number; planName: string; priceLabel: string; providerRef: string } | null>(null);
  const { busy, run } = useAsyncAction("Billing action failed.");
  const highlightPlan = new URLSearchParams(window.location.search).get("plan");

  onSettled(() => {
    const qs = new URLSearchParams(window.location.search);
    const status = qs.get("status");
    const sessionId = qs.get("session_id");
    if (status === "success" && sessionId) {
      void run(async () => {
        await unwrap(api.POST("/api/v1/billing/stripe/verify/{session_id}", { params: { path: { session_id: sessionId } } }));
        setReloadTick((n) => n + 1);
        auth.refreshUser();
        toast.push("Stripe payment verified! Subscription active.", "success");
      });
    } else if (status === "success") {
      toast.push("Payment verified! Subscription updated.", "success");
    } else if (status === "fail" || status === "cancel") {
      toast.push(`Checkout ${status}. No charge completed.`, "info");
    }
  });

  const billingData = createMemo(async () => {
    reloadTick();
    const [catalog, me] = await Promise.all([unwrap(api.GET("/api/v1/billing/plans")), unwrap(api.GET("/api/v1/billing/me"))]);
    return { catalog, me };
  });

  const startCheckout = (plan: "pro" | "unlimited", provider: "stripe" | "sslcommerz" | "demo") =>
    void run(async () => {
      const res = await unwrap(api.POST("/api/v1/billing/checkout", { body: { plan, provider, currency: currency() } }));
      if (provider === "demo") {
        const spec = billingData().catalog.plans.find((p) => p.id === plan);
        const minor = currency() === "BDT" ? (spec?.bdt_minor ?? 0) : (spec?.usd_minor ?? 0);
        setDemoSession({ paymentId: res.payment_id, planName: spec?.name ?? plan, priceLabel: formatMoney(minor, currency()), providerRef: res.provider_ref });
        return;
      }
      window.location.assign(res.checkout_url);
    });

  const completeDemo = (paymentId: number) =>
    void run(async () => {
      await unwrap(api.POST("/api/v1/billing/demo/complete/{payment_id}", { params: { path: { payment_id: paymentId } } }));
      setDemoSession(null);
      setReloadTick((n) => n + 1);
      auth.refreshUser();
      toast.push("Sandbox subscription activated!", "success");
    });

  const cancelPlan = () =>
    void run(async () => {
      await unwrap(api.POST("/api/v1/billing/cancel"));
      setReloadTick((n) => n + 1);
      auth.refreshUser();
      toast.push("Subscription canceled back to Starter Free.", "info");
    });

  const openPortal = () => void run(async () => { window.location.assign((await unwrap(api.POST("/api/v1/billing/portal"))).portal_url); });

  return (
    <div class="space-y-6">
      <header class="flex flex-wrap items-end justify-between gap-4">
        <div class="space-y-1">
          <div class="flex items-center gap-2 text-brand"><CreditCard class="h-5 w-5" /><span class="text-xs font-semibold uppercase tracking-wider">Plans & Usage Quotas</span></div>
          <h1 id="page-heading" tabindex={-1} class="font-display text-2xl font-bold text-ink focus:outline-none">Subscription & Billing</h1>
          <p class="text-sm text-muted">Multi-gateway billing supporting Stripe (USD), SSLCommerz bKash/Nagad (BDT), and Sandbox verification.</p>
        </div>
        <TabList options={CURRENCY_TABS} value={currency()} onChange={setCurrency} ariaLabel="Billing currency" />
      </header>
      <AsyncBoundary label="Loading billing details..." rows={3} onRetry={() => setReloadTick((n) => n + 1)}>
        <UsageMeters usage={billingData().me.usage} />
        <PlanCards catalog={billingData().catalog} currentPlan={billingData().me.subscription.plan} highlightPlan={highlightPlan} currency={currency()} busy={busy()} onCheckout={startCheckout} />
        <Show when={billingData().me.subscription.plan !== "free"}>
          <section class="glass-surface flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
            <div class="text-xs text-ink">Active Plan: <strong class="uppercase text-brand">{billingData().me.subscription.plan}</strong> via <span class="uppercase">{billingData().me.subscription.provider}</span></div>
            <div class="flex gap-2">
              <Show when={billingData().me.subscription.provider === "stripe"}><button type="button" onClick={openPortal} class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3.5 py-2 text-xs font-semibold text-ink"><ExternalLink class="h-3.5 w-3.5" /> Manage in Stripe</button></Show>
              <button type="button" disabled={busy()} onClick={cancelPlan} class="glass-btn rounded-xl border border-danger/35 bg-danger/10 px-3.5 py-2 text-xs font-semibold text-danger disabled:opacity-50">Cancel Subscription</button>
            </div>
          </section>
        </Show>
        <PaymentHistory payments={billingData().me.recent_payments} />
      </AsyncBoundary>
      <DemoCheckoutDialog session={demoSession()} busy={busy()} onClose={() => setDemoSession(null)} onComplete={completeDemo} />
    </div>
  );
}
