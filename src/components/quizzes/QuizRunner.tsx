import { Pause, Play, Timer } from "@lucide/solid";
import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { QuizQuestionCard } from "@/components/quizzes/QuizQuestionCard";
import { QuizResults } from "@/components/quizzes/QuizResults";
import { useToast } from "@/state/toast";

function extractAnswer(raw: string, qType: string): string {
  const clean = raw.trim();
  if (qType === "mcq" && clean.length >= 2 && /[A-Za-z]/.test(clean[0]) && [".", ")", ":"].includes(clean[1])) {
    return clean[0].toUpperCase();
  }
  return clean;
}

const fmtTime = (sec: number) =>
  `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

export function QuizRunner(props: { quiz: Schemas["QuizWithQuestionsResponse"] }) {
  const toast = useToast();
  const [answers, setAnswers] = createSignal<Record<string, string>>({});
  const [flagged, setFlagged] = createSignal<Record<string, boolean>>({});
  const [elapsed, setElapsed] = createSignal(0);
  const [timerOn, setTimerOn] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);
  const [result, setResult] = createSignal<Schemas["AttemptResponse"] | null>(null);

  createEffect(
    () => props.quiz.id,
    () => {
      setAnswers({});
      setFlagged({});
      setElapsed(0);
      setTimerOn(false);
      setResult(null);
    },
  );

  let interval: ReturnType<typeof setInterval> | undefined;
  createEffect(
    () => timerOn(),
    (running) => {
      clearInterval(interval);
      if (running) interval = setInterval(() => setElapsed((s) => s + 1), 1000);
    },
  );
  onCleanup(() => clearInterval(interval));

  const questions = () => [...(props.quiz.questions ?? [])].sort((a, b) => a.order_num - b.order_num);
  const answeredCount = () => questions().filter((q) => Boolean((answers()[String(q.id)] ?? "").trim())).length;
  const flaggedCount = () => Object.values(flagged()).filter(Boolean).length;
  const setAnswer = (qid: number, val: string) => setAnswers((prev) => ({ ...prev, [String(qid)]: val }));
  const toggleFlag = (qid: number) => setFlagged((prev) => ({ ...prev, [String(qid)]: !prev[String(qid)] }));

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setTimerOn(false);
    try {
      const normalized: Record<string, string> = {};
      for (const q of questions()) normalized[String(q.id)] = extractAnswer(answers()[String(q.id)] ?? "", q.type);
      const res = await unwrap(
        api.POST("/api/v1/quizzes/{quiz_id}/attempt", {
          params: { path: { quiz_id: props.quiz.id } },
          body: { answers: normalized },
        }),
      );
      setResult(res);
      toast.push(`Score: ${res.score}/${res.max_score} (${res.percentage}%)`, "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to submit quiz", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="space-y-5">
      <div class="reading-surface rounded-2xl p-5">
        <div class="mb-4 space-y-2.5 border-b border-edge pb-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-lg font-bold text-ink">{props.quiz.title}</h2>
              <p class="text-xs text-muted">
                {props.quiz.subject} · {props.quiz.topic} · {props.quiz.difficulty}
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <Show when={flaggedCount() > 0}>
                <span class="rounded-full bg-accent/15 px-2.5 py-1 font-medium text-accent tabular-nums">
                  {flaggedCount()} flagged
                </span>
              </Show>
              <button
                type="button"
                class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-canvas px-2.5 py-1 font-mono text-ink tabular-nums"
                onClick={() => setTimerOn((v) => !v)}
              >
                <Timer class="h-3.5 w-3.5 text-brand" />
                {fmtTime(elapsed())}
                {timerOn() ? <Pause class="h-3 w-3" /> : <Play class="h-3 w-3" />}
              </button>
              <span class="rounded-full bg-canvas px-3 py-1 font-mono text-ink tabular-nums">
                {answeredCount()}/{questions().length} answered
              </span>
            </div>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-canvas">
            <div
              class="h-full rounded-full bg-brand transition-all duration-200"
              style={{ width: `${questions().length ? Math.round((answeredCount() / questions().length) * 100) : 0}%` }}
            />
          </div>
        </div>

        <Show
          when={questions().length > 0}
          fallback={<p class="text-sm text-muted">This quiz has no questions yet.</p>}
        >
          <form onSubmit={handleSubmit} class="space-y-5">
            <For each={questions()}>
              {(q, idx) => (
                <QuizQuestionCard
                  quizId={props.quiz.id}
                  question={q}
                  index={idx()}
                  value={answers()[String(q.id)] ?? ""}
                  flagged={Boolean(flagged()[String(q.id)])}
                  onChange={(val) => setAnswer(q.id, val)}
                  onToggleFlag={() => toggleFlag(q.id)}
                />
              )}
            </For>
            <button
              type="submit"
              disabled={submitting()}
              class="glass-btn rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50"
            >
              {submitting() ? "Grading..." : "Submit Quiz"}
            </button>
          </form>
        </Show>
      </div>

      <Show when={result()} keyed>
        {(res) => <QuizResults result={res} />}
      </Show>
    </div>
  );
}
