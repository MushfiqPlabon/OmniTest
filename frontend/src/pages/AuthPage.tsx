import { ArrowLeft } from "@lucide/solid";
import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { AuthHero } from "@/components/auth/AuthHero";
import { ForgotPasswordPanel, TwoFactorPrompt } from "@/components/auth/AuthRecoveryPanel";
import { ErrorBanner } from "@/components/States";
import { TabList } from "@/components/TabList";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useAuth } from "@/state/auth";
import { useAsyncAction } from "@/state/useAsyncAction";

const AUTH_TABS = [
  { value: "login" as const, label: "Sign In" },
  { value: "register" as const, label: "Create Account" },
];

export function AuthPage() {
  const auth = useAuth();
  const initialMode = window.location.pathname === "/register" ? "register" : "login";
  const selectedPlan = new URLSearchParams(window.location.search).get("plan");
  const [mode, setMode] = createSignal<"login" | "register">(initialMode);
  const [view, setView] = createSignal<"creds" | "2fa" | "forgot">("creds");
  const [challengeToken, setChallengeToken] = createSignal<string | null>(null);
  const [totpCode, setTotpCode] = createSignal("");
  const [forgotDone, setForgotDone] = createSignal(false);
  const [email, setEmail] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [fullName, setFullName] = createSignal("");
  const { busy: pending, error: errorMsg, setError: setErrorMsg, run: runAuth } = useAsyncAction("Authentication failed.", { inlineError: true });

  const submitCreds = (e: SubmitEvent) => {
    e.preventDefault();
    void runAuth(async () => {
      if (mode() === "login") {
        const res = await auth.login(email().trim(), password());
        if (res.requires2fa && res.challengeToken) { setChallengeToken(res.challengeToken); setTotpCode(""); setView("2fa"); }
        return;
      }
      await auth.register(email().trim(), password(), fullName().trim());
    });
  };

  const submit2fa = (e: SubmitEvent) => {
    e.preventDefault();
    const token = challengeToken();
    if (token) void runAuth(() => auth.complete2fa(token, totpCode().trim()), "Invalid 2FA or backup code.");
  };

  const submitForgot = (e: SubmitEvent) => {
    e.preventDefault();
    void runAuth(async () => { await unwrap(api.POST("/api/v1/auth/forgot-password", { body: { email: email().trim() } }), true); setForgotDone(true); }, "Unable to request password reset.");
  };

  return (
    <div class="mx-auto max-w-4xl space-y-4 py-4">
      <a href="/" class="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"><ArrowLeft class="h-3.5 w-3.5" /> Back to Home & Pricing</a>
      <div class="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <AuthHero pending={pending()} onDemo={(role) => void runAuth(async () => { const res = await auth.loginDemo(role); if (res.requires2fa && res.challengeToken) { setChallengeToken(res.challengeToken); setView("2fa"); } }, "Demo login failed.")} />
        <section class="glass-surface rounded-3xl p-6 sm:p-7">
          <Show when={selectedPlan === "pro" || selectedPlan === "unlimited"}>
            <p class="mb-4 rounded-xl border border-brand/30 bg-brand/10 px-3 py-2 text-xs font-medium text-ink">Sign in or register to continue to <strong class="uppercase text-brand">{selectedPlan}</strong> checkout.</p>
          </Show>
          <Show when={view() === "creds"}>
            <TabList options={AUTH_TABS} value={mode()} onChange={(tab) => { setMode(tab); setErrorMsg(null); }} variant="grid" activeTone="surface" ariaLabel="Authentication mode" />
            <Show when={errorMsg()}>{(msg) => <div class="mb-4"><ErrorBanner error={msg()} /></div>}</Show>
            <form onSubmit={submitCreds} class="space-y-4">
              <Show when={mode() === "register"}>
                <label class="block space-y-1 text-sm"><span class="font-medium text-ink">Full name</span><input type="text" required minlength={2} value={fullName()} onInput={(e) => setFullName(e.currentTarget.value)} placeholder="Rahim Ahmed" class={INPUT_CLS} /></label>
              </Show>
              <label class="block space-y-1 text-sm"><span class="font-medium text-ink">Email</span><input type="email" required autocomplete="email" value={email()} onInput={(e) => setEmail(e.currentTarget.value)} placeholder="student@omnitest.com" class={INPUT_CLS} /></label>
              <label class="block space-y-1 text-sm"><span class="font-medium text-ink">Password</span><input type="password" required minlength={6} autocomplete={mode() === "login" ? "current-password" : "new-password"} value={password()} onInput={(e) => setPassword(e.currentTarget.value)} placeholder="At least 6 characters" class={INPUT_CLS} /></label>
              <Show when={mode() === "login"}>
                <div class="flex justify-end"><button type="button" class="text-xs font-medium text-brand hover:underline" onClick={() => { setErrorMsg(null); setForgotDone(false); setView("forgot"); }}>Forgot password?</button></div>
              </Show>
              <button type="submit" disabled={pending()} class="glass-btn w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">{pending() ? "Please wait..." : mode() === "login" ? "Sign in" : "Create account"}</button>
            </form>
          </Show>
          <Show when={view() === "2fa"}><TwoFactorPrompt code={totpCode()} busy={pending()} error={errorMsg()} onCode={setTotpCode} onSubmit={submit2fa} onBack={() => { setChallengeToken(null); setErrorMsg(null); setView("creds"); }} /></Show>
          <Show when={view() === "forgot"}><ForgotPasswordPanel email={email()} busy={pending()} sent={forgotDone()} error={errorMsg()} onEmail={setEmail} onSubmit={submitForgot} onBack={() => { setErrorMsg(null); setView("creds"); }} /></Show>
        </section>
      </div>
    </div>
  );
}
