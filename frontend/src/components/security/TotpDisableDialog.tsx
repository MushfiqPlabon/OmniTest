import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";
import { ErrorBanner } from "@/components/States";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export function TotpDisableDialog(props: { open: boolean; onClose: () => void; onDisabled: () => void }) {
  const toast = useToast();
  const [password, setPassword] = createSignal("");
  const [code, setCode] = createSignal("");
  const { busy, error, setError, run } = useAsyncAction("Failed to disable 2FA.", { inlineError: true });

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await unwrap(api.POST("/api/v1/auth/2fa/disable", { body: { password: password(), code: code().trim() } }));
      toast.push(res.message, "info");
      setPassword("");
      setCode("");
      props.onDisabled();
      props.onClose();
    });
  };

  return (
    <GlassDialog open={props.open} title="Disable Two-Factor Authentication" onClose={() => { setError(null); props.onClose(); }}>
      <form onSubmit={handleSubmit} class="space-y-4">
        <p class="text-xs text-muted">Confirm your account password and an active 6-digit code (or backup code) to turn off 2FA.</p>
        <Show when={error()}>{(msg) => <ErrorBanner error={msg()} />}</Show>
        <label class="block space-y-1 text-sm">
          <span class="font-medium text-ink">Current Password</span>
          <input type="password" required value={password()} onInput={(e) => setPassword(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <label class="block space-y-1 text-sm">
          <span class="font-medium text-ink">Authenticator or Backup Code</span>
          <input type="text" required minlength={6} value={code()} onInput={(e) => setCode(e.currentTarget.value)} placeholder="123456 or ABCD-EFGH" class={INPUT_CLS} />
        </label>
        <div class="flex justify-end gap-2">
          <button type="button" class="glass-btn rounded-xl border border-edge px-3.5 py-2 text-xs font-medium text-ink" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy()} class="glass-btn rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {busy() ? "Disabling..." : "Disable 2FA"}
          </button>
        </div>
      </form>
    </GlassDialog>
  );
}
