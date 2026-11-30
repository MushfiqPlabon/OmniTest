import { AlertTriangle } from "@lucide/solid";
import { GlassDialog } from "@/components/GlassDialog";

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <GlassDialog open={props.open} title={props.title} onClose={() => props.onCancel()}>
      <div class="space-y-4">
        <div class="flex items-start gap-3 text-sm text-ink">
          <AlertTriangle class="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <p class="leading-relaxed text-muted">{props.message}</p>
        </div>
        <div class="flex justify-end gap-2">
          <button
            type="button"
            disabled={props.busy}
            class="glass-btn rounded-xl border border-edge bg-surface px-4 py-2 text-xs font-medium text-ink"
            onClick={() => props.onCancel()}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={props.busy}
            class="glass-btn rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            onClick={() => props.onConfirm()}
          >
            {props.busy ? "Deleting..." : (props.confirmLabel ?? "Delete")}
          </button>
        </div>
      </div>
    </GlassDialog>
  );
}
