import { Search } from "@lucide/solid";
import Fuse from "fuse.js";
import { createSignal, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { AdminMaterialsTable } from "@/components/admin/AdminMaterialsTable";
import { AdminPromptsTable } from "@/components/admin/AdminPromptsTable";
import { AdminQuizzesPanel } from "@/components/admin/AdminQuizzesPanel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EssayAdminDialog } from "@/components/essays/EssayAdminDialog";
import { MaterialAdminDialog } from "@/components/materials/MaterialAdminDialog";
import { useToast } from "@/state/toast";

function filterList<T>(items: T[], query: string, keys: string[]): T[] {
  const q = query.trim();
  if (!q) return items;
  return new Fuse(items, { keys, threshold: 0.35 }).search(q).map((r) => r.item);
}

export function AdminTabs(props: {
  materials: Schemas["MaterialResponse"][];
  quizzes: Schemas["QuizResponse"][];
  prompts: Schemas["PromptResponse"][];
  userMap?: Map<number, Schemas["UserResponse"]>;
  onRefresh: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = createSignal<"materials" | "quizzes" | "prompts">("materials");
  const [query, setQuery] = createSignal("");
  const [matEditing, setMatEditing] = createSignal<Schemas["MaterialResponse"] | null>(null);
  const [promptEditing, setPromptEditing] = createSignal<Schemas["PromptResponse"] | null>(null);
  const [ingestingId, setIngestingId] = createSignal<number | null>(null);
  const [pendingDelete, setPendingDelete] = createSignal<{ kind: "material" | "prompt"; id: number } | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const reingest = async (id: number) => {
    setIngestingId(id);
    try {
      const res = await unwrap(
        api.POST("/api/v1/materials/{material_id}/ingest", { params: { path: { material_id: id } } }),
      );
      toast.push(`Re-ingested (${res.chunks_created} chunks indexed)`, "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Re-ingest failed", "error");
    } finally {
      setIngestingId(null);
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete();
    if (!target) return;
    setDeleting(true);
    try {
      if (target.kind === "material")
        await unwrap(api.DELETE("/api/v1/materials/{material_id}", { params: { path: { material_id: target.id } } }));
      else
        await unwrap(api.DELETE("/api/v1/essays/prompts/{prompt_id}", { params: { path: { prompt_id: target.id } } }));
      toast.push(target.kind === "material" ? "Study material deleted" : "Prompt deleted", "info");
      setPendingDelete(null);
      props.onRefresh();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setDeleting(false);
    }
  };

  const filteredMaterials = () => filterList(props.materials, query(), ["title", "subject", "source_filename"]);
  const filteredQuizzes = () => filterList(props.quizzes, query(), ["title", "subject", "topic"]);
  const filteredPrompts = () => filterList(props.prompts, query(), ["title", "subject", "prompt_text"]);

  return (
    <>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="inline-flex rounded-xl border border-edge bg-surface p-1 text-xs" role="tablist">
          {(["materials", "quizzes", "prompts"] as const).map((t) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab() === t ? "true" : "false"}
              class={[
                "relative rounded-lg px-3.5 py-1.5 font-medium transition-colors",
                tab() === t ? "bg-accent text-brand-ink" : "text-muted hover:text-ink",
              ]}
              onClick={() => setTab(t)}
            >
              {t === "materials" ? "Materials" : t === "quizzes" ? "Quizzes & Attempts" : "Essay Prompts"}
            </button>
          ))}
        </div>
        <div class="relative w-full sm:max-w-xs">
          <Search class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query()}
            aria-label="Filter curriculum"
            placeholder="Filter materials, quizzes, prompts..."
            onInput={(e) => setQuery(e.currentTarget.value)}
            class="w-full rounded-xl border border-edge bg-surface py-1.5 pr-3 pl-9 text-xs text-ink placeholder:text-muted"
          />
        </div>
      </div>

      <Show when={tab() === "materials"}>
        <AdminMaterialsTable
          items={filteredMaterials()}
          ingestingId={ingestingId()}
          onEdit={(m) => setMatEditing(m)}
          onReingest={(id) => void reingest(id)}
          onDelete={(id) => setPendingDelete({ kind: "material", id })}
        />
      </Show>
      <Show when={tab() === "quizzes"}>
        <AdminQuizzesPanel items={filteredQuizzes()} userMap={props.userMap} onChanged={() => props.onRefresh()} />
      </Show>
      <Show when={tab() === "prompts"}>
        <AdminPromptsTable
          items={filteredPrompts()}
          onEdit={(p) => setPromptEditing(p)}
          onDelete={(id) => setPendingDelete({ kind: "prompt", id })}
        />
      </Show>

      <MaterialAdminDialog
        open={Boolean(matEditing())}
        editing={matEditing()}
        onClose={() => setMatEditing(null)}
        onSaved={() => props.onRefresh()}
      />
      <EssayAdminDialog
        open={Boolean(promptEditing())}
        editing={promptEditing()}
        onClose={() => setPromptEditing(null)}
        onCreated={() => props.onRefresh()}
      />
      <ConfirmDialog
        open={Boolean(pendingDelete())}
        title={pendingDelete()?.kind === "material" ? "Delete Study Material?" : "Delete Essay Prompt?"}
        message="This permanently removes the curriculum item and cannot be undone."
        confirmLabel="Delete"
        busy={deleting()}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
