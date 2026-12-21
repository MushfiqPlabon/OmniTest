import { Copy, KeyRound, RefreshCw, ShieldCheck, ShieldOff } from "@lucide/solid";
import encodeQR from "qr";
import { createSignal, For, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { RegenerateCodesDialog } from "@/components/security/RegenerateCodesDialog";
import { TotpDisableDialog } from "@/components/security/TotpDisableDialog";
import { ErrorBanner } from "@/components/States";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

function QrEnrollPanel(props: {
  secret: string;
  otpauthUri: string;
  code: string;
  busy: boolean;
  onCode: (v: string) => void;
  onCopy: (text: string, label: string) => void;
  onConfirm: (e: SubmitEvent) => void;
}) {
  const qrSrc = () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(encodeQR(props.otpauthUri, "svg"))}`;
  return (
    <div class="grid gap-6 md:grid-cols-[200px_1fr] md:items-center">
      <div class="rounded-2xl border border-edge bg-white p-3">
        <img src={qrSrc()} alt="Authenticator QR code" class="mx-auto h-40 w-40" />
      </div>
      <div class="space-y-4">
        <div class="space-y-1">
          <p class="text-xs font-semibold uppercase tracking-wide text-muted">Manual Setup Secret</p>
          <div class="flex items-center gap-2">
            <code class="rounded-xl border border-edge bg-canvas px-3 py-1.5 font-mono text-xs text-ink">{props.secret}</code>
            <button type="button" class="glass-btn rounded-xl border border-edge p-2 text-muted hover:text-ink" onClick={() => props.onCopy(props.secret, "Secret key")}>
              <Copy class="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <form onSubmit={(e) => props.onConfirm(e)} class="flex flex-wrap items-end gap-3">
          <label class="flex-1 space-y-1 text-sm">
            <span class="font-medium text-ink">Enter 6-digit code from app</span>
            <input type="text" required minlength={6} maxlength={12} value={props.code} onInput={(e) => props.onCode(e.currentTarget.value)} placeholder="123456" class={INPUT_CLS} />
          </label>
          <button type="submit" disabled={props.busy} class="glass-btn rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">
            {props.busy ? "Activating..." : "Confirm & Enable"}
          </button>
        </form>
      </div>
    </div>
  );
}

function BackupCodesBox(props: { codes: string[]; onCopy: (text: string, label: string) => void }) {
  return (
    <div class="space-y-3 rounded-2xl border border-brand/35 bg-brand/10 p-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-sm font-semibold text-ink"><KeyRound class="h-4 w-4 text-brand" /> Save your 8 one-time recovery codes</div>
        <button type="button" class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge bg-surface px-3 py-1 text-xs font-medium text-ink" onClick={() => props.onCopy(props.codes.join("\n"), "Backup codes")}>
          <Copy class="h-3 w-3" /> Copy All
        </button>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <For each={props.codes}>{(c) => <code class="rounded-lg bg-surface px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-ink">{c}</code>}</For>
      </div>
    </div>
  );
}

export function TotpSetupCard(props: { emailVerified: boolean; totpEnabled: boolean; backupCodesRemaining: number; onUpdated: () => void }) {
  const toast = useToast();
  const [setupData, setSetupData] = createSignal<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = createSignal("");
  const [backupCodes, setBackupCodes] = createSignal<string[] | null>(null);
  const [disableOpen, setDisableOpen] = createSignal(false);
  const [regenOpen, setRegenOpen] = createSignal(false);
  const { busy, error, run } = useAsyncAction("2FA action failed.", { inlineError: true });

  const startSetup = () => void run(async () => { setSetupData(await unwrap(api.POST("/api/v1/auth/2fa/setup"))); setBackupCodes(null); });
  const confirmSetup = (e: SubmitEvent) => {
    e.preventDefault();
    void run(async () => {
      const data = await unwrap(api.POST("/api/v1/auth/2fa/confirm", { body: { code: code().trim() } }));
      setBackupCodes(data.backup_codes);
      setSetupData(null);
      setCode("");
      toast.push("Two-factor authentication enabled!", "success");
      props.onUpdated();
    });
  };
  const copyText = (text: string, label: string) => { void navigator.clipboard.writeText(text); toast.push(`${label} copied.`, "info"); };

  return (
    <section class="glass-surface space-y-4 rounded-3xl p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <ShieldCheck class="h-5 w-5 text-brand" />
          <div><h2 class="font-display text-lg font-bold text-ink">Authenticator App (TOTP 2FA)</h2><p class="text-xs text-muted">Google Authenticator, 1Password, or Bitwarden + 8 single-use backup codes.</p></div>
        </div>
        <span class={["rounded-full px-3 py-1 text-xs font-semibold", props.totpEnabled ? "bg-brand/15 text-brand" : "bg-surface text-muted"]}>
          {props.totpEnabled ? `2FA Active · ${props.backupCodesRemaining}/8 codes` : "Not Enabled"}
        </span>
      </div>
      <Show when={error()}>{(msg) => <ErrorBanner error={msg()} />}</Show>
      <Show when={!props.totpEnabled && !setupData() && !backupCodes()}>
        <button type="button" disabled={!props.emailVerified || busy()} onClick={startSetup} class="glass-btn rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50">
          {props.emailVerified ? (busy() ? "Starting..." : "Set up Authenticator 2FA") : "Verify Email First to Enable 2FA"}
        </button>
      </Show>
      <Show when={setupData()}>{(s) => <QrEnrollPanel secret={s().secret} otpauthUri={s().otpauth_uri} code={code()} busy={busy()} onCode={setCode} onCopy={copyText} onConfirm={confirmSetup} />}</Show>
      <Show when={backupCodes()}>{(codes) => <BackupCodesBox codes={codes()} onCopy={copyText} />}</Show>
      <Show when={props.totpEnabled}>
        <div class="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRegenOpen(true)} class="glass-btn inline-flex items-center gap-2 rounded-xl border border-edge bg-surface px-4 py-2 text-xs font-semibold text-ink"><RefreshCw class="h-3.5 w-3.5" /> Regenerate Backup Codes</button>
          <button type="button" onClick={() => setDisableOpen(true)} class="glass-btn inline-flex items-center gap-2 rounded-xl border border-danger/35 bg-danger/10 px-4 py-2 text-xs font-semibold text-danger"><ShieldOff class="h-4 w-4" /> Disable 2FA</button>
        </div>
      </Show>
      <TotpDisableDialog open={disableOpen()} onClose={() => setDisableOpen(false)} onDisabled={() => { setBackupCodes(null); props.onUpdated(); }} />
      <RegenerateCodesDialog open={regenOpen()} onClose={() => setRegenOpen(false)} onRegenerated={(codes) => { setBackupCodes(codes); props.onUpdated(); }} />
    </section>
  );
}
