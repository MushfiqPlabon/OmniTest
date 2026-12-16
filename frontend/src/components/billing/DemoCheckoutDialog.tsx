import { CreditCard, Smartphone } from "@lucide/solid";
import { createSignal, For } from "solid-js";
import { GlassDialog } from "@/components/GlassDialog";

const METHODS = [
  { id: "card", label: "Test Visa / Mastercard", hint: "Simulates Stripe card authorization" },
  { id: "bkash", label: "SSLCommerz bKash Sandbox", hint: "Simulates mobile wallet IPN + Order Validation" },
  { id: "nagad", label: "SSLCommerz Nagad Sandbox", hint: "Simulates local BDT gateway verification" },
] as const;

export function DemoCheckoutDialog(props: {
  session: { paymentId: number; planName: string; priceLabel: string; providerRef: string } | null;
  busy: boolean;
  onClose: () => void;
  onComplete: (paymentId: number) => void;
}) {
  const [method, setMethod] = createSignal<(typeof METHODS)[number]["id"]>("card");

  return (
    <GlassDialog open={props.session !== null} title="Simulated Checkout (Portfolio Demo Mode)" onClose={props.onClose}>
      {props.session && (
        <div class="space-y-4">
          <div class="rounded-2xl border border-edge bg-canvas p-4">
            <div class="flex items-center justify-between">
              <span class="text-sm font-semibold text-ink">OmniTest {props.session.planName}</span>
              <span class="font-display text-lg font-bold text-brand">{props.session.priceLabel}/mo</span>
            </div>
            <p class="mt-1 font-mono text-[11px] text-muted">Ref: {props.session.providerRef}</p>
          </div>
          <div class="space-y-2">
            <p class="text-xs font-semibold uppercase tracking-wide text-muted">Simulated Payment Instrument</p>
            <For each={METHODS}>
              {(item) => (
                <button
                  type="button"
                  onClick={() => setMethod(item.id)}
                  class={[
                    "flex w-full items-center gap-3 rounded-2xl border p-3 text-left text-xs transition-colors",
                    method() === item.id ? "border-brand bg-brand/10 text-ink" : "border-edge bg-surface/60 text-muted hover:text-ink",
                  ]}
                >
                  {item.id === "card" ? <CreditCard class="h-4 w-4 text-brand" /> : <Smartphone class="h-4 w-4 text-accent" />}
                  <div>
                    <p class="font-semibold text-ink">{item.label}</p>
                    <p>{item.hint}</p>
                  </div>
                </button>
              )}
            </For>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="glass-btn rounded-xl border border-edge px-3.5 py-2 text-xs font-medium text-ink" onClick={props.onClose}>
              Cancel
            </button>
            <button
              type="button"
              disabled={props.busy}
              onClick={() => props.onComplete(props.session!.paymentId)}
              class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50"
            >
              {props.busy ? "Activating..." : "Complete Simulated Payment"}
            </button>
          </div>
        </div>
      )}
    </GlassDialog>
  );
}
