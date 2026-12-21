export function DialogFormFooter(props: {
  saving: boolean;
  submitLabel: string;
  onCancel: () => void;
}) {
  return (
    <div class="flex justify-end gap-2 pt-1">
      <button
        type="button"
        class="rounded-xl border border-edge px-4 py-2 text-xs font-medium text-muted"
        onClick={() => props.onCancel()}
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={props.saving}
        class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50"
      >
        {props.saving ? "Saving..." : props.submitLabel}
      </button>
    </div>
  );
}
