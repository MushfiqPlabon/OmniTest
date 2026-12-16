import { MailCheck, ShieldCheck } from "@lucide/solid";
import { Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { TotpSetupCard } from "@/components/security/TotpSetupCard";
import { useAuth } from "@/state/auth";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export function SettingsPage() {
  const auth = useAuth();
  const toast = useToast();
  const { busy, run } = useAsyncAction("Could not send verification email.");

  const sendVerify = () =>
    void run(async () => {
      const res = await unwrap(api.POST("/api/v1/auth/resend-verification"));
      toast.push(res.message, "success");
    });

  return (
    <div class="space-y-6">
      <header class="space-y-1">
        <div class="flex items-center gap-2 text-brand">
          <ShieldCheck class="h-5 w-5" />
          <span class="text-xs font-semibold uppercase tracking-wider">Account & Security</span>
        </div>
        <h1 id="page-heading" tabindex={-1} class="font-display text-2xl font-bold text-ink focus:outline-none">
          Security Settings
        </h1>
        <p class="text-sm text-muted">Manage email verification, two-factor authentication, and recovery codes.</p>
      </header>

      <Show when={auth.user()}>
        {(u) => (
          <>
            <section class="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
              <div class="flex items-center gap-3">
                <MailCheck class="h-5 w-5 text-brand" />
                <div>
                  <h2 class="font-display text-base font-bold text-ink">{u().full_name}</h2>
                  <p class="text-xs text-muted">{u().email} · {u().role.toUpperCase()}</p>
                </div>
              </div>
              <Show
                when={u().email_verified}
                fallback={
                  <button type="button" disabled={busy()} onClick={sendVerify} class="glass-btn rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50">
                    {busy() ? "Sending..." : "Send Verification Email"}
                  </button>
                }
              >
                <span class="rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand">Email Verified</span>
              </Show>
            </section>
            <TotpSetupCard emailVerified={u().email_verified} totpEnabled={u().totp_enabled} onUpdated={() => auth.refreshUser()} />
          </>
        )}
      </Show>
    </div>
  );
}
