import { ArrowLeft, KeyRound, ShieldCheck } from "@lucide/solid";
import { Show } from "solid-js";
import { ErrorBanner } from "@/components/States";
import { INPUT_CLS } from "@/lib/uiConstants";

export function TwoFactorPrompt(props: {
  code: string;
  busy: boolean;
  error: string | null;
  onCode: (v: string) => void;
  onSubmit: (e: SubmitEvent) => void;
  onBack: () => void;
}) {
  return (
    <>
      <div class="mb-4 flex items-center gap-2 text-ink">
        <ShieldCheck class="h-5 w-5 text-brand" />
        <h2 class="font-display text-lg font-bold">Two-Factor Authentication</h2>
      </div>
      <p class="mb-4 text-xs text-muted">Enter the 6-digit code from your authenticator app or an 8-character backup code.</p>
      <Show when={props.error}>{(msg) => <div class="mb-4"><ErrorBanner error={msg()} /></div>}</Show>
      <form onSubmit={(e) => props.onSubmit(e)} class="space-y-4">
        <label class="block space-y-1 text-sm">
          <span class="font-medium text-ink">Verification or Backup Code</span>
          <input type="text" required minlength={6} autocomplete="one-time-code" value={props.code} onInput={(e) => props.onCode(e.currentTarget.value)} placeholder="123456 or ABCD-EFGH" class={INPUT_CLS} />
        </label>
        <button type="submit" disabled={props.busy} class="glass-btn w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">
          {props.busy ? "Verifying..." : "Verify & Sign in"}
        </button>
        <button type="button" class="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink" onClick={() => props.onBack()}>
          <ArrowLeft class="h-3.5 w-3.5" /> Back to sign in
        </button>
      </form>
    </>
  );
}

export function ForgotPasswordPanel(props: {
  email: string;
  busy: boolean;
  sent: boolean;
  error: string | null;
  onEmail: (v: string) => void;
  onSubmit: (e: SubmitEvent) => void;
  onBack: () => void;
}) {
  return (
    <>
      <div class="mb-4 flex items-center gap-2 text-ink">
        <KeyRound class="h-5 w-5 text-brand" />
        <h2 class="font-display text-lg font-bold">Reset Password</h2>
      </div>
      <Show when={props.error}>{(msg) => <div class="mb-4"><ErrorBanner error={msg()} /></div>}</Show>
      <Show
        when={!props.sent}
        fallback={<p class="rounded-2xl border border-brand/30 bg-brand/10 p-4 text-sm text-ink">If an account with that email exists, a reset link has been sent (check Mailpit on local Docker or your inbox).</p>}
      >
        <form onSubmit={(e) => props.onSubmit(e)} class="space-y-4">
          <label class="block space-y-1 text-sm">
            <span class="font-medium text-ink">Account Email</span>
            <input type="email" required value={props.email} onInput={(e) => props.onEmail(e.currentTarget.value)} placeholder="you@example.com" class={INPUT_CLS} />
          </label>
          <button type="submit" disabled={props.busy} class="glass-btn w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">
            {props.busy ? "Sending..." : "Send Reset Link"}
          </button>
        </form>
      </Show>
      <button type="button" class="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink" onClick={() => props.onBack()}>
        <ArrowLeft class="h-3.5 w-3.5" /> Back to sign in
      </button>
    </>
  );
}
