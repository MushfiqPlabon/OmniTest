import { createSignal, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { CurriculumMetaFields } from "@/components/CurriculumMetaFields";
import { DialogFormFooter } from "@/components/DialogFormFooter";
import { MaterialContentFields } from "@/components/materials/MaterialContentFields";
import { saveMaterialSubmission } from "@/components/materials/materialSave";
import { TabList } from "@/components/TabList";
import { type Difficulty, errorMessage, INPUT_CLS } from "@/lib/format";
import { useToast } from "@/state/toast";

const MATERIAL_MODES = [
  { value: "text" as const, label: "Markdown Text" },
  { value: "file" as const, label: "Upload File" },
];

export function MaterialForm(props: {
  editing: Schemas["MaterialResponse"] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [mode, setMode] = createSignal<"text" | "file">("text");
  const [title, setTitle] = createSignal(() => props.editing?.title ?? "");
  const [subject, setSubject] = createSignal(() => props.editing?.subject ?? "");
  const [topic, setTopic] = createSignal(() => props.editing?.topic ?? "");
  const [difficulty, setDifficulty] = createSignal<Difficulty>(
    () => (props.editing?.difficulty as Difficulty) ?? "medium",
  );
  const [source, setSource] = createSignal(() => props.editing?.source ?? "");
  const [content, setContent] = createSignal(() => props.editing?.content ?? "");
  const [file, setFile] = createSignal<File | null>(null);
  const [saving, setSaving] = createSignal(false);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const msg = await saveMaterialSubmission({
        editingId: props.editing?.id ?? null,
        mode: mode(),
        title: title(),
        subject: subject(),
        topic: topic(),
        difficulty: difficulty(),
        source: source(),
        content: content(),
        file: file(),
      });
      toast.push(msg, "success");
      props.onSaved();
      props.onClose();
    } catch (err) {
      toast.push(errorMessage(err, "Failed to save material"), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form class="space-y-3 text-sm" onSubmit={submit}>
      <Show when={!props.editing}>
        <TabList options={MATERIAL_MODES} value={mode()} onChange={setMode} ariaLabel="Material input mode" />
      </Show>

      <label class="block space-y-1 text-xs font-medium text-ink">
        <span>Title</span>
        <input
          class={INPUT_CLS}
          required
          minlength={2}
          maxlength={255}
          value={title()}
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
      </label>

      <CurriculumMetaFields
        listId="material-subjects"
        subject={subject()}
        topic={topic()}
        difficulty={difficulty()}
        onSubject={setSubject}
        onTopic={setTopic}
        onDifficulty={setDifficulty}
      />

      <MaterialContentFields
        isFileMode={!props.editing && mode() === "file"}
        source={source()}
        content={content()}
        file={file()}
        onSource={setSource}
        onContent={setContent}
        onFile={setFile}
      />

      <DialogFormFooter saving={saving()} submitLabel="Save material" onCancel={props.onClose} />
    </form>
  );
}
