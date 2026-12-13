import { createMemo, Show } from "solid-js";
import { GlassDialog } from "@/components/GlassDialog";
import { MaterialForm } from "@/components/materials/MaterialForm";
import { AsyncBoundary } from "@/components/States";
import { fetchMaterialById } from "@/lib/offlineGuides";

interface MaterialAdminDialogProps {
  open: boolean;
  editingId: number | null;
  onClose: () => void;
  onSaved: () => void;
}

export function MaterialAdminDialog(props: MaterialAdminDialogProps) {
  const fullMaterial = createMemo(async () => {
    const id = props.open ? props.editingId : null;
    return id ? fetchMaterialById(id) : null;
  });

  return (
    <GlassDialog
      open={props.open}
      title={props.editingId !== null ? "Edit study material" : "New study material"}
      onClose={() => props.onClose()}
    >
      <Show when={props.open}>
        <AsyncBoundary label="Loading study material…" rows={3}>
          <MaterialForm editing={fullMaterial()} onClose={() => props.onClose()} onSaved={() => props.onSaved()} />
        </AsyncBoundary>
      </Show>
    </GlassDialog>
  );
}
