import { AlertCircle, ArrowUpRight, RefreshCw } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { Errored, Loading, Repeat, Show } from "solid-js";
import { ApiError } from "@/api/client";
import { errorMessage } from "@/lib/format";
import { slowWakeupSeconds } from "@/state/network";

export function LoadingSkeleton(props: { label?: string; rows?: number }) {
  return (
    <div class="space-y-4" role="status" aria-live="polite">
      <div class="flex items-center justify-between text-sm text-muted">
        <span>{props.label ?? "Loading..."}</span>
        <Show when={slowWakeupSeconds() > 0}>
          <span class="text-xs text-brand">Waking up backend server (cold start can take ~30s)...</span>
        </Show>
      </div>
      <div class="grid gap-3">
        <Repeat count={props.rows ?? 3}>{() => <div class="reading-surface h-20 animate-pulse rounded-2xl p-4" />}</Repeat>
      </div>
    </div>
  );
}

export function EmptyState(props: { title: string; message: string }) {
  return (
    <div class="reading-surface flex flex-col items-center justify-center gap-2 rounded-2xl p-8 text-center">
      <h3 class="text-base font-semibold text-ink">{props.title}</h3>
      <p class="max-w-md text-sm text-muted">{props.message}</p>
    </div>
  );
}

export function ErrorBanner(props: { error: unknown; onRetry?: () => void }) {
  const message = () => errorMessage(props.error, "Something went wrong. Please try again.");
  const isQuotaError = () =>
    (props.error instanceof ApiError && (props.error.status === 402 || props.error.code === "quota_exceeded")) ||
    message().toLowerCase().includes("upgrade");

  return (
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/35 bg-danger/10 p-4 text-sm"
      role="alert"
    >
      <div class="flex items-center gap-2.5 text-ink">
        <AlertCircle class="h-4 w-4 shrink-0 text-danger" />
        <span>{message()}</span>
      </div>
      <div class="flex items-center gap-2">
        <Show when={isQuotaError()}>
          <a
            href="/billing"
            class="glass-btn inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-brand-ink"
          >
            Upgrade Plan <ArrowUpRight class="h-3.5 w-3.5" />
          </a>
        </Show>
        <Show when={props.onRetry}>
          <button
            type="button"
            class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
            onClick={() => props.onRetry?.()}
          >
            <RefreshCw class="h-3.5 w-3.5" />
            Retry
          </button>
        </Show>
      </div>
    </div>
  );
}

export function AsyncBoundary(props: {
  label?: string;
  rows?: number;
  fallback?: JSX.Element;
  onRetry?: () => void;
  children: JSX.Element;
}) {
  return (
    <Errored
      fallback={(err, reset) => (
        <ErrorBanner
          error={err()}
          onRetry={() => {
            props.onRetry?.();
            reset();
          }}
        />
      )}
    >
      <Loading fallback={props.fallback ?? <LoadingSkeleton label={props.label} rows={props.rows} />}>
        {props.children}
      </Loading>
    </Errored>
  );
}
