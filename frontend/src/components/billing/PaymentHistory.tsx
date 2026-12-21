import { Receipt } from "@lucide/solid";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { formatMoney } from "@/components/billing/PlanCards";
import { formatShortDate } from "@/lib/format";

export function PaymentHistory(props: { payments: Schemas["PaymentResponse"][] }) {
  return (
    <section class="glass-surface space-y-3 rounded-3xl p-6">
      <div class="flex items-center gap-2 text-ink">
        <Receipt class="h-4 w-4 text-brand" />
        <h2 class="font-display text-base font-bold">Recent Payments</h2>
      </div>
      <Show when={props.payments.length > 0} fallback={<p class="text-xs text-muted">No transactions recorded yet.</p>}>
        <div class="divide-y divide-edge text-xs">
          <For each={props.payments}>
            {(p) => (
              <div class="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span class="font-semibold uppercase text-ink">{p.plan}</span> ·{" "}
                  <span class="uppercase text-muted">{p.provider}</span>{" "}
                  <span class="ml-1 font-mono text-[11px] text-muted">{p.provider_ref}</span>
                </div>
                <div class="flex items-center gap-3">
                  <span class="font-mono font-semibold text-ink">{formatMoney(p.amount_minor, p.currency)}</span>
                  <span class={["rounded-full px-2 py-0.5 font-semibold uppercase", p.status === "succeeded" ? "bg-brand/15 text-brand" : "bg-surface text-muted"]}>
                    {p.status}
                  </span>
                  <span class="text-muted">{formatShortDate(p.created_at)}</span>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}
