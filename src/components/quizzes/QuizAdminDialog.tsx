import { createSignal, Show } from "solid-js";
import { api, unwrap } from "@/api/client";
import { CurriculumMetaFields } from "@/components/CurriculumMetaFields";
import { GlassDialog } from "@/components/GlassDialog";
import { ErrorBanner } from "@/components/States";
import { type Difficulty, errorMessage, INPUT_CLS } from "@/lib/format";
import { useToast } from "@/state/toast";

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
  const [saving, setSaving] = createSignal(false);
  const [err, setErr] = createSignal<string | null>(null);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const options = optionsText()
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      await unwrap(
        api.POST("/api/v1/quizzes", {
          body: {
            title: title().trim(),
            subject: subject(),
            topic: topic().trim(),
            difficulty: difficulty(),
            questions: [
              {
                type: options.length > 0 ? "mcq" : "short_answer",
                prompt: prompt().trim(),
                options: options.length > 0 ? options : null,
                correct_answer: correct().trim(),
                explanation: explanation().trim() || null,
                order_num: 1,
              },
            ],
          },
        }),
      );
      toast.push("Quiz created.", "success");
      props.onCreated();
      props.onClose();
    } catch (error) {
      setErr(errorMessage(error, "Failed to create quiz"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Show when={err()}>
        {(msg) => (
          <div class="mb-3">
            <ErrorBanner error={msg()} />
          </div>
        )}
      </Show>
      <form onSubmit={submit} class="space-y-3 text-sm">
        <label class="block space-y-1">
          <span class="font-medium text-ink">Title</span>
          <input
            required
            minlength={2}
            maxlength={255}
            value={title()}
            onInput={(e) => setTitle(e.currentTarget.value)}
            class={INPUT_CLS}
          />
        </label>
        <CurriculumMetaFields
          listId="quiz-subjects"
          subject={subject()}
          topic={topic()}
          difficulty={difficulty()}
          onSubject={setSubject}
          onTopic={setTopic}
          onDifficulty={setDifficulty}
        />
        <label class="block space-y-1">
          <span class="font-medium text-ink">Question prompt</span>
          <input
            required
            minlength={3}
            value={prompt()}
            onInput={(e) => setPrompt(e.currentTarget.value)}
            class={INPUT_CLS}
          />
        </label>
        <label class="block space-y-1">
          <span class="font-medium text-ink">Options (one per line, leave blank for short answer)</span>
          <textarea
            rows={4}
            value={optionsText()}
            onInput={(e) => setOptionsText(e.currentTarget.value)}
            class={`${INPUT_CLS} font-mono text-xs`}
          />
        </label>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block space-y-1">
            <span class="font-medium text-ink">Correct answer</span>
            <input required value={correct()} onInput={(e) => setCorrect(e.currentTarget.value)} class={INPUT_CLS} />
          </label>
          <label class="block space-y-1">
            <span class="font-medium text-ink">Explanation</span>
            <input value={explanation()} onInput={(e) => setExplanation(e.currentTarget.value)} class={INPUT_CLS} />
          </label>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            class="rounded-xl border border-edge px-4 py-2 text-xs font-medium text-muted"
            onClick={() => props.onClose()}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving()}
            class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink disabled:opacity-50"
          >
            {saving() ? "Saving..." : "Save Quiz"}
          </button>
        </div>
      </form>
    </>
  );
}

export function QuizAdminDialog(props: { open: boolean; onClose: () => void; onCreated: () => void }) {
  return (
    <GlassDialog open={props.open} title="Create Practice Quiz" onClose={() => props.onClose()}>
      <Show when={props.open}>
        <QuizAdminForm onClose={() => props.onClose()} onCreated={() => props.onCreated()} />
      </Show>
    </GlassDialog>
  );
}
