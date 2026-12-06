import { useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, createSignal, isPending, refresh, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { MaterialAdminActions } from "@/components/materials/MaterialAdminActions";
import { MaterialAdminDialog } from "@/components/materials/MaterialAdminDialog";
import { MaterialListGrid, MaterialsHeader } from "@/components/materials/MaterialListGrid";
import { MaterialReader } from "@/components/materials/MaterialReader";
import { deleteMaterialById, reingestMaterialById } from "@/components/materials/materialSave";
import { AsyncBoundary } from "@/components/States";
import { errorMessage } from "@/lib/format";
import { fetchMaterialById, fetchMaterialsPage, syncMaterialPalette } from "@/lib/offlineGuides";
import { useAuth } from "@/state/auth";
import { usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

export function MaterialsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selected, setSelected] = createSignal<Schemas["MaterialResponse"] | null>(null);
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [editing, setEditing] = createSignal<Schemas["MaterialResponse"] | null>(null);
  const [ingestingId, setIngestingId] = createSignal<number | null>(null);

  const deepLinkId = () => {
    const raw = typeof searchParams.materialId === "string" ? Number(searchParams.materialId) : 0;
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  };
  const deepLinkedMaterial = createMemo(async () => {
    const id = deepLinkId();
    return id ? fetchMaterialById(id) : null;
  });
  const materials = createMemo(async () => fetchMaterialsPage(apiQuery(9)));
  const refreshList = () => void refresh(materials);

  createEffect(
    () => {
      if (isPending(() => materials())) return null;
      try {
        return materials().items;
      } catch {
        return null;
      }
    },
    (items) => {
      if (items) syncMaterialPalette(items);
    },
  );

  const closeReader = () => {
    setSelected(null);
    if (searchParams.materialId) setSearchParams({ materialId: undefined });
  };
  const reingest = async (id: number) => {
    setIngestingId(id);
    try {
      toast.push(`Re-ingested (${await reingestMaterialById(id)} chunks indexed)`, "success");
    } catch (err) {
      toast.push(errorMessage(err, "Re-ingest failed"), "error");
    } finally {
      setIngestingId(null);
    }
  };
  const del = useConfirmDelete(async (id) => {
    await deleteMaterialById(id);
    if (selected()?.id === id || deepLinkId() === id) closeReader();
    refreshList();
    toast.push("Study material deleted", "info");
  });

  const actionsFor = (item: Schemas["MaterialResponse"]) => (
    <Show when={isAdmin()}>
      <MaterialAdminActions
        busy={ingestingId() === item.id}
        onEdit={() => {
          setEditing(item);
          setDialogOpen(true);
        }}
        onReingest={() => void reingest(item.id)}
        onDelete={() => del.setTargetId(item.id)}
      />
    </Show>
  );

  return (
    <div class="space-y-5">
      <MaterialsHeader
        isAdmin={isAdmin()}
        onAdd={() => {
          setEditing(null);
          setDialogOpen(true);
        }}
      />
      <Show
        when={deepLinkId()}
        fallback={
          <Show
            when={selected()}
            keyed
            fallback={
              <>
                <FilterBar value={filters()} onChange={updateFilters} onClear={clearFilters} />
                <AsyncBoundary label="Loading study guides…" rows={6} onRetry={refreshList}>
                  <MaterialListGrid
                    data={materials()}
                    pending={isPending(() => materials())}
                    onRead={setSelected}
                    actionsFor={actionsFor}
                    onPageChange={setPage}
                  />
                </AsyncBoundary>
              </>
            }
          >
            {(m) => <MaterialReader material={m} onBack={closeReader} actions={actionsFor(m)} />}
          </Show>
        }
      >
        <AsyncBoundary label="Loading study guide…" rows={4} onRetry={() => void refresh(deepLinkedMaterial)}>
          <Show when={deepLinkedMaterial()} keyed>
            {(m) => <MaterialReader material={m} onBack={closeReader} actions={actionsFor(m)} />}
          </Show>
        </AsyncBoundary>
      </Show>
      <MaterialAdminDialog
        open={dialogOpen()}
        editing={editing()}
        onClose={() => setDialogOpen(false)}
        onSaved={() => {
          closeReader();
          refreshList();
        }}
      />
      <ConfirmDialog
        open={del.targetId() !== null}
        title="Delete Study Material?"
        message="This permanently removes the study guide and all of its pgvector RAG chunks."
        busy={del.deleting()}
        onCancel={() => del.setTargetId(null)}
        onConfirm={() => void del.confirm()}
      />
    </div>
  );
}
