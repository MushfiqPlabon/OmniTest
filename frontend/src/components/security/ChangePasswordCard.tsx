import { KeyRound } from "@lucide/solid";
import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ErrorBanner } from "@/components/States";
import { INPUT_CLS } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export function ChangePasswordCard() {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = createSignal("");
  const [newPassword, setNewPassword] = createSignal("");
  const [confirmPassword, setConfirmPassword] = createSignal("");
  const { busy, error, setError, run } = useAsyncAction("Could not update password.", { inlineError: true });

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    if (newPassword() !== confirmPassword()) {
      setError("New passwords do not match.");
      return;
    }
    void run(async () => {
      const res = await unwrap(
        api.POST("/api/v1/auth/change-password", {
          body: { current_password: currentPassword(), new_password: newPassword() },
        }),
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.push(res.message, "success");
    });
  };

  return (
    <section class="glass-surface space-y-4 rounded-3xl p-6">
      <div class="flex items-center gap-2.5">
        <KeyRound class="h-5 w-5 text-brand" />
        <div>
          <h2 class="font-display text-lg font-bold text-ink">Change Password</h2>
          <p class="text-xs text-muted">Verify your existing password to rotate your account credentials.</p>
        </div>
      </div>
      <Show when={error()}>{(msg) => <ErrorBanner error={msg()} />}</Show>
      <form onSubmit={handleSubmit} class="grid gap-4 sm:grid-cols-3">
        <label class="space-y-1 text-sm">
          <span class="font-medium text-ink">Current Password</span>
          <input type="password" required value={currentPassword()} onInput={(e) => setCurrentPassword(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <label class="space-y-1 text-sm">
          <span class="font-medium text-ink">New Password</span>
          <input type="password" required minlength={6} value={newPassword()} onInput={(e) => setNewPassword(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <label class="space-y-1 text-sm">
          <span class="font-medium text-ink">Confirm New Password</span>
          <input type="password" required minlength={6} value={confirmPassword()} onInput={(e) => setConfirmPassword(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <div class="sm:col-span-3">
          <button type="submit" disabled={busy()} class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50">
            {busy() ? "Updating..." : "Update Password"}
          </button>
        </div>
      </form>
    </section>
  );
}
