import { createMemo, createSignal, Errored, isPending, Loading, refresh, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { MaterialAdminActions } from "@/components/materials/MaterialAdminActions";
import { MaterialAdminDialog } from "@/components/materials/MaterialAdminDialog";
import { MaterialListGrid, MaterialsHeader } from "@/components/materials/MaterialListGrid";
import { MaterialReader } from "@/components/materials/MaterialReader";
import { deleteMaterialById, reingestMaterialById } from "@/components/materials/materialSave";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/States";
import { fetchMaterialsPage } from "@/lib/offlineGuides";
import { useAuth } from "@/state/auth";
import { invalidateCache } from "@/state/cache";
import { usePagedFilters } from "@/state/filters";
import { useToast } from "@/state/toast";

export function MaterialsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const { filters, updateFilters, clearFilters, setPage, apiQuery } = usePagedFilters();
  const [selected, setSelected] = createSignal<Schemas["MaterialResponse"] | null>(null);
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [editing, setEditing] = createSignal<Schemas["MaterialResponse"] | null>(null);
  const [ingestingId, setIngestingId] = createSignal<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = createSignal<number | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const materials = createMemo(async () => fetchMaterialsPage(apiQuery(9)));
  const refreshList = () => {
    invalidateCache("materials:");
    void refresh(materials);
  };

  const reingest = async (id: number) => {
    setIngestingId(id);
    try {
      toast.push(`Re-ingested (${await reingestMaterialById(id)} chunks indexed)`, "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Re-ingest failed", "error");
    } finally {
      setIngestingId(null);
    }
  };

  const confirmDelete = async () => {
    const id = confirmDeleteId();
    if (id === null) return;
    setDeleting(true);
    try {
      await deleteMaterialById(id);
      if (selected()?.id === id) setSelected(null);
      setConfirmDeleteId(null);
      refreshList();
      toast.push("Study material deleted", "info");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setDeleting(false);
    }
  };

  const actionsFor = (item: Schemas["MaterialResponse"]) => (
    <Show when={isAdmin()}>
      <MaterialAdminActions
        busy={ingestingId() === item.id}
        onEdit={() => {
          setEditing(item);
          setDialogOpen(true);
        }}
        onReingest={() => void reingest(item.id)}
        onDelete={() => setConfirmDeleteId(item.id)}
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
        when={selected()}
        keyed
        fallback={
          <>
            <FilterBar value={filters()} onChange={updateFilters} onClear={clearFilters} />
            <Errored
              fallback={(err, reset) => (
                <ErrorBanner
                  error={err}
                  onRetry={() => {
                    reset();
                    refreshList();
                  }}
                />
              )}
            >
              <Loading fallback={<LoadingSkeleton label="Loading study guides…" rows={6} />}>
                <Show
                  when={materials().items.length > 0}
                  fallback={
                    <EmptyState
                      title="No study guides found"
                      message="Try clearing filters or ask an admin to upload materials."
                    />
                  }
                >
                  <MaterialListGrid
                    items={materials().items}
                    page={materials().page}
                    pages={materials().pages}
                    total={materials().total}
                    pending={isPending(() => materials())}
                    offline={materials().offline}
                    onRead={setSelected}
                    actionsFor={actionsFor}
                    onPageChange={setPage}
                  />
                </Show>
              </Loading>
            </Errored>
          </>
        }
      >
        {(m) => <MaterialReader material={m} onBack={() => setSelected(null)} actions={actionsFor(m)} />}
      </Show>
      <MaterialAdminDialog
        open={dialogOpen()}
        editing={editing()}
        onClose={() => setDialogOpen(false)}
        onSaved={() => {
          setSelected(null);
          refreshList();
        }}
      />
      <ConfirmDialog
        open={confirmDeleteId() !== null}
        title="Delete Study Material?"
        message="This permanently removes the study guide and all of its pgvector RAG chunks."
        busy={deleting()}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
