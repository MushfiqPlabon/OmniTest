import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { GlassDialog } from "@/components/GlassDialog";
import { ErrorBanner } from "@/components/States";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export function RegenerateCodesDialog(props: {
  open: boolean;
  onClose: () => void;
  onRegenerated: (codes: string[]) => void;
}) {
  const toast = useToast();
  const [password, setPassword] = createSignal("");
  const [code, setCode] = createSignal("");
  const { busy, error, setError, run } = useAsyncAction("Failed to regenerate backup codes.", { inlineError: true });

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await unwrap(api.POST("/api/v1/auth/2fa/backup-codes", { body: { password: password(), code: code().trim() } }));
      toast.push("Generated 8 new backup codes. Old codes invalidated.", "success");
      setPassword("");
      setCode("");
      props.onRegenerated(res.backup_codes);
      props.onClose();
    });
  };

  return (
    <GlassDialog open={props.open} title="Regenerate Recovery Codes" onClose={() => { setError(null); props.onClose(); }}>
      <form onSubmit={handleSubmit} class="space-y-4">
        <p class="text-xs text-muted">Confirm your password and a live 6-digit authenticator code. Any unused old codes will stop working.</p>
        <Show when={error()}>{(msg) => <ErrorBanner error={msg()} />}</Show>
        <label class="block space-y-1 text-sm">
          <span class="font-medium text-ink">Current Password</span>
          <input type="password" required value={password()} onInput={(e) => setPassword(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <label class="block space-y-1 text-sm">
          <span class="font-medium text-ink">6-Digit Authenticator Code</span>
          <input type="text" required minlength={6} maxlength={12} value={code()} onInput={(e) => setCode(e.currentTarget.value)} placeholder="123456" class={INPUT_CLS} />
        </label>
        <div class="flex justify-end gap-2">
          <button type="button" class="glass-btn rounded-xl border border-edge px-3.5 py-2 text-xs font-medium text-ink" onClick={props.onClose}>Cancel</button>
          <button type="submit" disabled={busy()} class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50">{busy() ? "Generating..." : "Regenerate 8 Codes"}</button>
        </div>
      </form>
    </GlassDialog>
  );
}
