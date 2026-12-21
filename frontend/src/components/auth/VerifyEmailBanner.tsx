import { MailCheck } from "@lucide/solid";
import { Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/state/auth";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export function VerifyEmailBanner() {
  const auth = useAuth();
  const toast = useToast();
  const { busy, run } = useAsyncAction("Could not resend verification email.");

  const resend = () =>
    void run(async () => {
      const res = await unwrap(api.POST("/api/v1/auth/resend-verification"));
      toast.push(res.message, "success");
    });

  return (
    <Show when={auth.user() && !auth.user()!.email_verified}>
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/35 bg-accent/10 px-4 py-2.5 text-xs text-ink">
        <div class="flex items-center gap-2">
          <MailCheck class="h-4 w-4 text-accent" />
          <span>Verify your email address to unlock Two-Factor Authentication (2FA) and password recovery.</span>
        </div>
        <button
          type="button"
          disabled={busy()}
          onClick={resend}
          class="glass-btn rounded-xl border border-accent/40 bg-surface px-3 py-1 font-semibold text-accent hover:bg-accent/10 disabled:opacity-50"
        >
          {busy() ? "Sending..." : "Resend Verification"}
        </button>
      </div>
    </Show>
  );
}
