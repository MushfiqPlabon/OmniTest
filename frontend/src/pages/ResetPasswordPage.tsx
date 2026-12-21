import { CheckCircle2, KeyRound } from "@lucide/solid";
import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ErrorBanner } from "@/components/States";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useAsyncAction } from "@/state/useAsyncAction";

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
  const [pw, setPw] = createSignal("");
  const [confirmPw, setConfirmPw] = createSignal("");
  const [done, setDone] = createSignal(false);
  const { busy, error, setError, run } = useAsyncAction("Unable to reset password.", { inlineError: true });

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    if (!token) {
      setError("Missing password reset token in URL.");
      return;
    }
    if (pw() !== confirmPw()) {
      setError("Passwords do not match.");
      return;
    }
    void run(async () => {
      await unwrap(api.POST("/api/v1/auth/reset-password", { body: { token, new_password: pw() } }), true);
      setDone(true);
    });
  };

  return (
    <section class="glass-surface mx-auto max-w-md space-y-4 rounded-3xl p-7">
      <div class="flex items-center gap-2 text-ink">
        <Show when={done()} fallback={<KeyRound class="h-5 w-5 text-brand" />}>
          <CheckCircle2 class="h-5 w-5 text-brand" />
        </Show>
        <h1 class="font-display text-xl font-bold">{done() ? "Password Updated" : "Choose a New Password"}</h1>
      </div>
      <Show when={error()}>{(msg) => <ErrorBanner error={msg()} />}</Show>
      <Show
        when={!done()}
        fallback={
          <div class="space-y-4">
            <p class="text-sm text-muted">Your password has been changed. Sign in with your new credentials.</p>
            <a href="/" class="glass-btn block w-full rounded-xl bg-brand py-2.5 text-center text-sm font-semibold text-brand-ink">
              Continue to Sign In
            </a>
          </div>
        }
      >
        <form onSubmit={handleSubmit} class="space-y-4">
          <label class="block space-y-1 text-sm">
            <span class="font-medium text-ink">New Password</span>
            <input type="password" required minlength={6} value={pw()} onInput={(e) => setPw(e.currentTarget.value)} class={INPUT_CLS} />
          </label>
          <label class="block space-y-1 text-sm">
            <span class="font-medium text-ink">Confirm Password</span>
            <input type="password" required minlength={6} value={confirmPw()} onInput={(e) => setConfirmPw(e.currentTarget.value)} class={INPUT_CLS} />
          </label>
          <button type="submit" disabled={busy()} class="glass-btn w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">
            {busy() ? "Saving..." : "Reset Password"}
          </button>
        </form>
      </Show>
    </section>
  );
}
