import { createSignal, Show } from "solid-js";
import { AuthHero } from "@/components/auth/AuthHero";
import { ErrorBanner } from "@/components/States";
import { TabList } from "@/components/TabList";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useAuth } from "@/state/auth";
import { useAsyncAction } from "@/state/useAsyncAction";

const AUTH_TABS = [
  { value: "login" as const, label: "Sign In" },
  { value: "register" as const, label: "Create Account" },
];

function AuthCredentialsFields(props: {
  mode: "login" | "register";
  fullName: string;
  email: string;
  password: string;
  pending: boolean;
  onFullName: (v: string) => void;
  onEmail: (v: string) => void;
  onPassword: (v: string) => void;
}) {
  return (
    <>
      <Show when={props.mode === "register"}>
        <label class="block space-y-1 text-sm">
          <span class="font-medium text-ink">Full name</span>
          <input type="text" required minlength={2} value={props.fullName} onInput={(e) => props.onFullName(e.currentTarget.value)} placeholder="Rahim Ahmed" class={INPUT_CLS} />
        </label>
      </Show>
      <label class="block space-y-1 text-sm">
        <span class="font-medium text-ink">Email</span>
        <input type="email" required autocomplete="email" value={props.email} onInput={(e) => props.onEmail(e.currentTarget.value)} placeholder="student@omnitest.com" class={INPUT_CLS} />
      </label>
      <label class="block space-y-1 text-sm">
        <span class="font-medium text-ink">Password</span>
        <input type="password" required minlength={6} autocomplete={props.mode === "login" ? "current-password" : "new-password"} value={props.password} onInput={(e) => props.onPassword(e.currentTarget.value)} placeholder="At least 6 characters" class={INPUT_CLS} />
      </label>
      <button type="submit" disabled={props.pending} class="glass-btn w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">
        {props.pending ? "Please wait..." : props.mode === "login" ? "Sign in" : "Create account"}
      </button>
    </>
  );
}

export function AuthPage() {
  const auth = useAuth();
  const [mode, setMode] = createSignal<"login" | "register">("login");
  const [email, setEmail] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [fullName, setFullName] = createSignal("");
  const { busy: pending, error: errorMsg, setError: setErrorMsg, run: runAuth } = useAsyncAction(
    "Authentication failed.",
    { inlineError: true },
  );

  const submitForm = (e: SubmitEvent) => {
    e.preventDefault();
    void runAuth(
      () => mode() === "login" ? auth.login(email().trim(), password()) : auth.register(email().trim(), password(), fullName().trim()),
      "Authentication failed.",
    );
  };

  return (
    <div class="mx-auto grid max-w-4xl gap-8 py-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
      <AuthHero pending={pending()} onDemo={(role) => void runAuth(() => auth.loginDemo(role), "Demo login failed.")} />
      <section class="glass-surface rounded-3xl p-6 sm:p-7">
        <TabList options={AUTH_TABS} value={mode()} onChange={(tab) => { setMode(tab); setErrorMsg(null); }} variant="grid" activeTone="surface" ariaLabel="Authentication mode" />
        <Show when={errorMsg()}>{(msg) => <div class="mb-4"><ErrorBanner error={msg()} /></div>}</Show>
        <form onSubmit={submitForm} class="space-y-4">
          <AuthCredentialsFields mode={mode()} fullName={fullName()} email={email()} password={password()} pending={pending()} onFullName={setFullName} onEmail={setEmail} onPassword={setPassword} />
        </form>
      </section>
    </div>
  );
}
