import { createSignal, createStore, snapshot, untrack } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { CurriculumMetaFields } from "@/components/CurriculumMetaFields";
import { DialogFormFooter } from "@/components/DialogFormFooter";
import { EssayRubricFields } from "@/components/essays/EssayRubricFields";
import { GlassDialog } from "@/components/GlassDialog";
import { type Difficulty, INPUT_CLS } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

const defaultCriteria = (): Schemas["RubricCriterion"][] => [
  { name: "Thesis & Clarity", max: 4, desc: "Clear central claim and focus" },
  { name: "Evidence & Depth", max: 4, desc: "Accurate reasoning and examples" },
  { name: "Organization & Mechanics", max: 4, desc: "Coherent flow and precision" },
];

function EssayPromptForm(props: {
  editing?: Schemas["PromptResponse"] | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [subject, setSubject] = createSignal(() => props.editing?.subject ?? "");
  const [topic, setTopic] = createSignal(() => props.editing?.topic ?? "");
  const [difficulty, setDifficulty] = createSignal<Difficulty>(() => props.editing?.difficulty ?? "medium");
  const [promptText, setPromptText] = createSignal(() => props.editing?.prompt_text ?? "");
  const [maxScore, setMaxScore] = createSignal(() => props.editing?.rubric.max_score ?? 12);
  const [criteria, setCriteria] = createStore<Schemas["RubricCriterion"][]>(
    untrack(() => (props.editing?.rubric.criteria?.length ? props.editing.rubric.criteria.map((c) => ({ ...c })) : defaultCriteria())),
  );
  const saveAction = useAsyncAction("Failed to save prompt");

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    void saveAction.run(async () => {
      const body = {
        subject: subject().trim(),
        topic: topic().trim(),
        difficulty: difficulty(),
        prompt_text: promptText().trim(),
        rubric: { max_score: Number(maxScore()) || 12, criteria: snapshot(criteria).filter((c) => c.name.trim()) },
      };
      if (props.editing) {
        const id = props.editing.id;
        await unwrap(api.PATCH("/api/v1/essays/prompts/{prompt_id}", { params: { path: { prompt_id: id } }, body }));
        toast.push("Essay prompt updated", "success");
      } else {
        await unwrap(api.POST("/api/v1/essays/prompts", { body }));
        toast.push("Essay prompt created", "success");
      }
      props.onCreated();
      props.onClose();
    });
  };

  return (
    <form class="space-y-4 text-sm" onSubmit={submit}>
      <CurriculumMetaFields
        listId="essay-subjects"
        subject={subject()}
        topic={topic()}
        difficulty={difficulty()}
        onSubject={setSubject}
        onTopic={setTopic}
        onDifficulty={setDifficulty}
      />
      <label class="block space-y-1 text-xs font-medium text-ink">
        <span>Prompt instructions</span>
        <textarea
          class={`${INPUT_CLS} min-h-24`}
          required
          minlength={10}
          value={promptText()}
          onInput={(e) => setPromptText(e.currentTarget.value)}
        />
      </label>
      <EssayRubricFields
        maxScore={maxScore()}
        onMaxScore={setMaxScore}
        criteria={criteria}
        onUpdate={(idx, field, val) =>
          setCriteria((list) => {
            const item = list[idx];
            if (item) (item as Record<string, unknown>)[field] = val;
          })
        }
        onAdd={() => setCriteria((list) => { list.push({ name: "", max: 4, desc: "" }); })}
        onRemove={(idx) => setCriteria((list) => { list.splice(idx, 1); })}
      />
      <DialogFormFooter
        saving={saveAction.busy()}
        submitLabel={props.editing ? "Save changes" : "Create prompt"}
        onCancel={props.onClose}
      />
    </form>
  );
}

export function EssayAdminDialog(props: {
  open: boolean;
  editing?: Schemas["PromptResponse"] | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  return (
    <GlassDialog
      open={props.open}
      title={props.editing ? "Edit essay prompt" : "New essay prompt"}
      onClose={() => props.onClose()}
    >
      <EssayPromptForm editing={props.editing} onClose={() => props.onClose()} onCreated={() => props.onCreated()} />
    </GlassDialog>
  );
}
