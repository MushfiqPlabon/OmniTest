import { ArrowLeft, Send } from "@lucide/solid";
import { createEffect, createSignal, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { EssayFeedback } from "@/components/essays/EssayFeedback";
import { EssayRubricChecklist } from "@/components/essays/EssayRubricChecklist";
import { ReadAloudButton } from "@/components/ReadAloudButton";
import { analyzeReadability, loadEssayDraft, saveEssayDraft } from "@/lib/readability";
import { invalidateCache } from "@/state/cache";
import { useToast } from "@/state/toast";

interface EssayWorkspaceProps {
  prompt: Schemas["PromptResponse"];
  onBack: () => void;
  onGraded: () => void;
}

export function EssayWorkspace(props: EssayWorkspaceProps) {
  const toast = useToast();
  const [draft, setDraft] = createSignal(loadEssayDraft(props.prompt.id));
  const [submitting, setSubmitting] = createSignal(false);
  const [graded, setGraded] = createSignal<Schemas["EssayResponse"] | null>(null);

  createEffect(
    () => props.prompt.id,
    (id) => {
      setDraft(loadEssayDraft(id));
      setGraded(null);
    },
  );

  const updateDraft = (val: string) => {
    setDraft(val);
    saveEssayDraft(props.prompt.id, val);
  };

  const metrics = () => analyzeReadability(draft());
  const wordCount = () => metrics().words;

  const submitEssay = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!draft().trim()) return;
    setSubmitting(true);
    try {
      const res = await unwrap(
        api.POST("/api/v1/essays/prompts/{prompt_id}/submit", {
          params: { path: { prompt_id: props.prompt.id } },
          body: { response_text: draft() },
        }),
      );
      updateDraft("");
      invalidateCache("analytics:");
      invalidateCache("admin:");
      setGraded(res);
      props.onGraded();
      toast.push("Essay graded", "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to grade essay", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="space-y-4">
      <button
        type="button"
        class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
        onClick={() => props.onBack()}
      >
        <ArrowLeft class="h-3.5 w-3.5" /> All prompts
      </button>

      <article class="reading-surface space-y-2 rounded-2xl p-5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full bg-brand/15 px-2.5 py-0.5 font-medium text-brand">{props.prompt.subject}</span>
            <span>{props.prompt.topic}</span>
            <span>· {props.prompt.difficulty}</span>
            <span class="tabular-nums">· {props.prompt.rubric.max_score} pts max</span>
          </div>
          <ReadAloudButton text={props.prompt.prompt_text} label="Read Prompt" />
        </div>
        <p class="text-sm leading-relaxed font-medium text-ink sm:text-base">{props.prompt.prompt_text}</p>
      </article>

      <Show
        when={graded()}
        keyed
        fallback={
          <div class="grid gap-5 lg:grid-cols-[1fr_18rem]">
            <form class="reading-surface space-y-3 rounded-2xl p-5" onSubmit={submitEssay}>
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  Your response{" "}
                  <Show when={draft().length > 0}>
                    <span class="text-ok">· Draft auto-saved</span>
                  </Show>
                </span>
                <span class="font-mono tabular-nums">
                  {wordCount()} words
                  <Show when={wordCount() > 0}>
                    {" "}
                    · {metrics().paragraphs} para · ~{metrics().avgSentenceLen} w/sent · FK Grade {metrics().gradeLevel}
                  </Show>
                </span>
              </div>
              <textarea
                class="min-h-60 w-full rounded-xl border border-edge bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink"
                required
                placeholder="Write a structured response addressing the prompt..."
                value={draft()}
                onInput={(e) => updateDraft(e.currentTarget.value)}
              />
              <div class="flex justify-end">
                <button
                  type="submit"
                  class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink disabled:opacity-50"
                  disabled={submitting() || !draft().trim()}
                >
                  <Send class="h-4 w-4" />
                  {submitting() ? "Grading..." : "Submit for grading"}
                </button>
              </div>
            </form>
            <EssayRubricChecklist rubric={props.prompt.rubric} wordCount={wordCount()} />
          </div>
        }
      >
        {(g) => (
          <EssayFeedback
            essay={g}
            rubric={props.prompt.rubric}
            onReset={() => {
              setGraded(null);
              updateDraft("");
            }}
          />
        )}
      </Show>
    </div>
  );
}
