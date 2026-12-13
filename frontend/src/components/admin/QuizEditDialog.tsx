import { createSignal, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { CurriculumMetaFields } from "@/components/CurriculumMetaFields";
import { DialogFormFooter } from "@/components/DialogFormFooter";
import { GlassDialog } from "@/components/GlassDialog";
import { type Difficulty, errorMessage, INPUT_CLS } from "@/lib/format";
import { useToast } from "@/state/toast";

function EditQuizForm(props: { quiz: Schemas["QuizResponse"]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = createSignal(() => props.quiz.title);
  const [subject, setSubject] = createSignal(() => props.quiz.subject);
  const [topic, setTopic] = createSignal(() => props.quiz.topic);
  const [difficulty, setDifficulty] = createSignal<Difficulty>(() => (props.quiz.difficulty as Difficulty) ?? "medium");
  const [saving, setSaving] = createSignal(false);

  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await unwrap(
        api.PATCH("/api/v1/quizzes/{quiz_id}", {
          params: { path: { quiz_id: props.quiz.id } },
          body: { title: title().trim(), subject: subject().trim(), topic: topic().trim(), difficulty: difficulty() },
        }),
      );
      toast.push("Quiz updated", "success");
      props.onSaved();
      props.onClose();
    } catch (err) {
      toast.push(errorMessage(err, "Update failed"), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form class="space-y-3 text-sm" onSubmit={save}>
      <label class="block space-y-1 text-xs font-medium text-ink">
        <span>Title</span>
        <input
          class={INPUT_CLS}
          required
          minlength={2}
          value={title()}
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
      </label>
      <CurriculumMetaFields
        listId="quiz-edit-subjects"
        subject={subject()}
        topic={topic()}
        difficulty={difficulty()}
        onSubject={setSubject}
        onTopic={setTopic}
        onDifficulty={setDifficulty}
      />
      <DialogFormFooter saving={saving()} submitLabel="Save changes" onCancel={props.onClose} />
    </form>
  );
}

export function QuizEditDialog(props: {
  quiz: Schemas["QuizResponse"] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <GlassDialog open={Boolean(props.quiz)} title="Edit quiz metadata" onClose={() => props.onClose()}>
      <Show when={props.quiz} keyed>
        {(q) => <EditQuizForm quiz={q} onClose={() => props.onClose()} onSaved={() => props.onSaved()} />}
      </Show>
    </GlassDialog>
  );
}
