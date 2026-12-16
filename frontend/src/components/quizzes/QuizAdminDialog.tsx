import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { CurriculumMetaFields } from "@/components/CurriculumMetaFields";
import { DialogFormFooter } from "@/components/DialogFormFooter";
import { GlassDialog } from "@/components/GlassDialog";
import { ErrorBanner } from "@/components/States";
import { type Difficulty, INPUT_CLS } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

function QuestionDetailsFields(props: {
  prompt: string;
  optionsText: string;
  correct: string;
  explanation: string;
  onPrompt: (v: string) => void;
  onOptions: (v: string) => void;
  onCorrect: (v: string) => void;
  onExplanation: (v: string) => void;
}) {
  return (
    <>
      <label class="block space-y-1">
        <span class="font-medium text-ink">Question prompt</span>
        <input required minlength={3} value={props.prompt} onInput={(e) => props.onPrompt(e.currentTarget.value)} class={INPUT_CLS} />
      </label>
      <label class="block space-y-1">
        <span class="font-medium text-ink">Options (one per line, leave blank for short answer)</span>
        <textarea rows={4} value={props.optionsText} onInput={(e) => props.onOptions(e.currentTarget.value)} class={`${INPUT_CLS} font-mono text-xs`} />
      </label>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block space-y-1">
          <span class="font-medium text-ink">Correct answer</span>
          <input required value={props.correct} onInput={(e) => props.onCorrect(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <label class="block space-y-1">
          <span class="font-medium text-ink">Explanation</span>
          <input value={props.explanation} onInput={(e) => props.onExplanation(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
      </div>
    </>
  );
}

function QuizAdminForm(props: { onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const [title, setTitle] = createSignal("");
  const [subject, setSubject] = createSignal("math");
  const [topic, setTopic] = createSignal("linear equations");
  const [difficulty, setDifficulty] = createSignal<Difficulty>("medium");
  const [prompt, setPrompt] = createSignal("");
  const [optionsText, setOptionsText] = createSignal("A. x = 2\nB. x = 4\nC. x = 6\nD. x = 8");
  const [correct, setCorrect] = createSignal("B");
  const [explanation, setExplanation] = createSignal("");
  const { busy: saving, error: err, run } = useAsyncAction("Failed to create quiz", { inlineError: true });

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    void run(async () => {
      const options = optionsText().split("\n").map((l) => l.trim()).filter(Boolean);
      await unwrap(
        api.POST("/api/v1/quizzes", {
          body: {
            title: title().trim(), subject: subject().trim(), topic: topic().trim(), difficulty: difficulty(),
            questions: [{
              type: options.length > 0 ? "mcq" : "short_answer",
              prompt: prompt().trim(), options: options.length > 0 ? options : null,
              correct_answer: correct().trim(), explanation: explanation().trim() || null, order_num: 1,
            }],
          },
        }),
      );
      toast.push("Quiz created.", "success");
      props.onCreated();
      props.onClose();
    });
  };

  return (
    <>
      <Show when={err()}>{(msg) => <div class="mb-3"><ErrorBanner error={msg()} /></div>}</Show>
      <form onSubmit={submit} class="space-y-3 text-sm">
        <label class="block space-y-1">
          <span class="font-medium text-ink">Title</span>
          <input required minlength={2} maxlength={255} value={title()} onInput={(e) => setTitle(e.currentTarget.value)} class={INPUT_CLS} />
        </label>
        <CurriculumMetaFields listId="quiz-subjects" subject={subject()} topic={topic()} difficulty={difficulty()} onSubject={setSubject} onTopic={setTopic} onDifficulty={setDifficulty} />
        <QuestionDetailsFields prompt={prompt()} optionsText={optionsText()} correct={correct()} explanation={explanation()} onPrompt={setPrompt} onOptions={setOptionsText} onCorrect={setCorrect} onExplanation={setExplanation} />
        <DialogFormFooter saving={saving()} submitLabel="Save Quiz" onCancel={props.onClose} />
      </form>
    </>
  );
}

export function QuizAdminDialog(props: { open: boolean; onClose: () => void; onCreated: () => void }) {
  return (
    <GlassDialog open={props.open} title="Create Practice Quiz" onClose={() => props.onClose()}>
      <QuizAdminForm onClose={() => props.onClose()} onCreated={() => props.onCreated()} />
    </GlassDialog>
  );
}
