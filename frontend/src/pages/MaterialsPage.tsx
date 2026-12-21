import { Plus } from "@lucide/solid";
import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, refresh, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { MaterialAdminActions } from "@/components/materials/MaterialAdminActions";
import { MaterialAdminDialog } from "@/components/materials/MaterialForm";
import { MaterialListGrid } from "@/components/materials/MaterialListGrid";
import { MaterialReader } from "@/components/materials/MaterialReader";
import { deleteMaterialById, useMaterialReingest } from "@/components/materials/materialSave";
import { PageHeader } from "@/components/PageHeader";
import { AsyncBoundary } from "@/components/States";
import { createSelectionMap } from "@/lib/format";
import { fetchMaterialById, fetchMaterialsPage } from "@/lib/offlineGuides";
import { useAuth } from "@/state/auth";
import { syncMaterialPalette, usePaletteSync } from "@/state/commandRegistry";
import { parsePositiveIntParam, usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

function AddMaterialBtn(props: { show: boolean; onAdd: () => void }) {
  return (
    <Show when={props.show}>
      <button
        type="button"
        class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
        onClick={() => props.onAdd()}
      >
        <Plus class="h-4 w-4" /> Add Material
      </button>
    </Show>
  );
}

export function MaterialsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selectedId, setSelectedId] = createSignal<number | null>(null);
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [editingId, setEditingId] = createSignal<number | null>(null);
  const { ingestingId, reingest } = useMaterialReingest();
  const isIngesting = createSelectionMap(ingestingId);

  const activeId = createMemo(() => parsePositiveIntParam(searchParams.materialId) ?? selectedId());
  const activeMaterial = createMemo(async () => {
    const id = activeId();
    return id ? fetchMaterialById(id) : null;
  });
  const materials = createMemo(async () => fetchMaterialsPage(apiQuery(9)));
  const refreshList = () => void refresh(materials);
  usePaletteSync(() => materials().items, syncMaterialPalette);

  const closeReader = () => {
    setSelectedId(null);
    if (searchParams.materialId) setSearchParams({ materialId: undefined });
  };
  const del = useConfirmDelete(async (id) => {
    await deleteMaterialById(id);
    if (activeId() === id) closeReader();
    refreshList();
    toast.push("Study material deleted", "info");
  });

  const actionsFor = (item: Schemas["MaterialSummaryResponse"]) => (
    <Show when={isAdmin()}>
      <MaterialAdminActions
        busy={Boolean(isIngesting[String(item.id)])}
        onEdit={() => {
          setEditingId(item.id);
          setDialogOpen(true);
        }}
        onReingest={() => void reingest(item.id)}
        onDelete={() => del.setTargetId(item.id)}
      />
    </Show>
  );

  return (
    <div class="space-y-5">
      <PageHeader
        title="Study Library"
        subtitle="Browse curated reference guides with Markdown and LaTeX notation."
        actions={<AddMaterialBtn show={isAdmin()} onAdd={() => { setEditingId(null); setDialogOpen(true); }} />}
      />
      <Show
        when={activeId() !== null}
        fallback={
          <>
            <FilterBar value={filters()} onChange={updateFilters} onClear={clearFilters} />
            <AsyncBoundary label="Loading study guides…" rows={6} onRetry={refreshList}>
              <MaterialListGrid
                data={materials()}
                onRead={(m) => setSelectedId(m.id)}
                actionsFor={actionsFor}
                onPageChange={setPage}
              />
            </AsyncBoundary>
          </>
        }
      >
        <AsyncBoundary label="Loading study guide…" rows={4} onRetry={() => void refresh(activeMaterial)}>
          <Show when={activeMaterial()} keyed>
            {(m) => <MaterialReader material={m} onBack={closeReader} actions={actionsFor(m)} />}
          </Show>
        </AsyncBoundary>
      </Show>
      <MaterialAdminDialog
        open={dialogOpen()}
        editingId={editingId()}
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
