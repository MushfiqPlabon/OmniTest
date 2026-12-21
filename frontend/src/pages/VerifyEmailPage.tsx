import { CheckCircle2, MailWarning } from "@lucide/solid";
import { createSignal, onSettled, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { errorMessage } from "@/lib/format";
import { useAuth } from "@/state/auth";

export function VerifyEmailPage() {
  const auth = useAuth();
  const [status, setStatus] = createSignal<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = createSignal("Verifying your email link...");

  onSettled(() => {
    const token = new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token in URL.");
      return;
    }
    void (async () => {
      try {
        const res = await unwrap(api.POST("/api/v1/auth/verify-email", { body: { token } }), true);
        setMessage(res.message);
        setStatus("ok");
        auth.refreshUser();
      } catch (err) {
        setStatus("error");
        setMessage(errorMessage(err, "Verification link is invalid or has expired."));
      }
    })();
  });

  const goHome = () => {
    window.history.replaceState(null, "", "/");
    window.location.reload();
  };

  return (
    <section class="glass-surface mx-auto max-w-md space-y-4 rounded-3xl p-7 text-center">
      <Show when={status() === "ok"} fallback={<MailWarning class="mx-auto h-10 w-10 text-accent" />}>
        <CheckCircle2 class="mx-auto h-10 w-10 text-brand" />
      </Show>
      <h1 class="font-display text-xl font-bold text-ink">
        {status() === "ok" ? "Email Verified" : status() === "loading" ? "Checking Link..." : "Verification Failed"}
      </h1>
      <p class="text-sm text-muted">{message()}</p>
      <button
        type="button"
        class="glass-btn w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-brand-ink"
        onClick={goHome}
      >
        {auth.user() ? "Return to Workspace" : "Go to Sign In"}
      </button>
    </section>
  );
}
