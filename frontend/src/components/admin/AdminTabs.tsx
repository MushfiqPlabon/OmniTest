import { Search } from "@lucide/solid";
import { createSignal, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { AdminMaterialsTable } from "@/components/admin/AdminMaterialsTable";
import { AdminPromptsTable } from "@/components/admin/AdminPromptsTable";
import { AdminQuizzesPanel } from "@/components/admin/AdminQuizzesPanel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EssayAdminDialog } from "@/components/essays/EssayAdminDialog";
import { MaterialAdminDialog } from "@/components/materials/MaterialAdminDialog";
import { deleteMaterialById, useMaterialReingest } from "@/components/materials/materialSave";
import { TabList } from "@/components/TabList";
import { useFuzzyFilter } from "@/lib/useFuzzyFilter";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

const ADMIN_TABS = [
  { value: "materials" as const, label: "Materials" },
  { value: "quizzes" as const, label: "Quizzes & Attempts" },
  { value: "prompts" as const, label: "Essay Prompts" },
];

export function AdminTabs(props: {
  materials: Schemas["MaterialSummaryResponse"][];
  quizzes: Schemas["QuizResponse"][];
  prompts: Schemas["PromptResponse"][];
  onRefresh: () => void;
}) {
  const toast = useToast();
  const [tab, setTab] = createSignal<"materials" | "quizzes" | "prompts">("materials");
  const [query, setQuery] = createSignal("");
  const [matEditId, setMatEditId] = createSignal<number | null>(null);
  const [promptEditing, setPromptEditing] = createSignal<Schemas["PromptResponse"] | null>(null);
  const { ingestingId, reingest } = useMaterialReingest();

  const del = useConfirmDelete<{ kind: "material" | "prompt"; id: number }>(async (target) => {
    if (target.kind === "material") await deleteMaterialById(target.id);
    else await unwrap(api.DELETE("/api/v1/essays/prompts/{prompt_id}", { params: { path: { prompt_id: target.id } } }));
    toast.push(target.kind === "material" ? "Study material deleted" : "Prompt deleted", "info");
    props.onRefresh();
  });

  const filteredMaterials = useFuzzyFilter(() => props.materials, ["title", "subject", "topic", "source"], query, {
    enabled: () => tab() === "materials",
  });
  const filteredQuizzes = useFuzzyFilter(() => props.quizzes, ["title", "subject", "topic"], query, {
    enabled: () => tab() === "quizzes",
  });
  const filteredPrompts = useFuzzyFilter(() => props.prompts, ["topic", "subject", "prompt_text"], query, {
    enabled: () => tab() === "prompts",
  });

  return (
    <>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <TabList options={ADMIN_TABS} value={tab()} onChange={setTab} activeTone="accent" ariaLabel="Curriculum sections" />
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
          onEdit={(m) => setMatEditId(m.id)}
          onReingest={(id) => void reingest(id)}
          onDelete={(id) => del.setTargetId({ kind: "material", id })}
        />
      </Show>
      <Show when={tab() === "quizzes"}>
        <AdminQuizzesPanel items={filteredQuizzes()} onChanged={() => props.onRefresh()} />
      </Show>
      <Show when={tab() === "prompts"}>
        <AdminPromptsTable
          items={filteredPrompts()}
          onEdit={setPromptEditing}
          onDelete={(id) => del.setTargetId({ kind: "prompt", id })}
        />
      </Show>
      <MaterialAdminDialog
        open={matEditId() !== null}
        editingId={matEditId()}
        onClose={() => setMatEditId(null)}
        onSaved={() => props.onRefresh()}
      />
      <EssayAdminDialog
        open={Boolean(promptEditing())}
        editing={promptEditing()}
        onClose={() => setPromptEditing(null)}
        onCreated={() => props.onRefresh()}
      />
      <ConfirmDialog
        open={del.targetId() !== null}
        title={del.targetId()?.kind === "material" ? "Delete Study Material?" : "Delete Essay Prompt?"}
        message="This permanently removes the curriculum item and cannot be undone."
        busy={del.deleting()}
        onCancel={() => del.setTargetId(null)}
        onConfirm={() => void del.confirm()}
      />
    </>
  );
}
