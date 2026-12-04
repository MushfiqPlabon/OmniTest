import { createEffect, createSignal, onCleanup, onSettled, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { ExamToolsDrawer } from "@/components/quizzes/ExamToolsDrawer";
import { QuizNavigator, QuizQuestionList } from "@/components/quizzes/QuizNavigator";
import { QuizResults } from "@/components/quizzes/QuizResults";
import { QuizRunnerHeader } from "@/components/quizzes/QuizRunnerHeader";
import * as qd from "@/lib/quizDraft";
import { useToast } from "@/state/toast";

export function QuizRunner(props: { quiz: Schemas["QuizWithQuestionsResponse"] }) {
  const toast = useToast();
  const [draft, setDraft] = createSignal<qd.QuizDraftState>(qd.loadQuizDraft(props.quiz.id));
  const [timerOn, setTimerOn] = createSignal(false);
  const [focusMode, setFocusMode] = createSignal(false);
  const [flaggedOnly, setFlaggedOnly] = createSignal(false);
  const [currentIdx, setCurrentIdx] = createSignal(0);
  const [toolsOpen, setToolsOpen] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);
  const [result, setResult] = createSignal<Schemas["AttemptResponse"] | null>(null);

  const patchDraft = (fn: (cur: qd.QuizDraftState) => qd.QuizDraftState) => {
    const next = fn(draft());
    setDraft(next);
    qd.saveQuizDraft(props.quiz.id, next);
  };

  createEffect(
    () => props.quiz.id,
    (id) => {
      setDraft(qd.loadQuizDraft(id));
      setTimerOn(false);
      setFlaggedOnly(false);
      setCurrentIdx(0);
      setResult(null);
    },
  );

  let interval: ReturnType<typeof setInterval> | undefined;
  createEffect(
    () => timerOn(),
    (running) => {
      clearInterval(interval);
      if (running) interval = setInterval(() => patchDraft((d) => ({ ...d, elapsed: d.elapsed + 1 })), 1000);
    },
  );
  onCleanup(() => clearInterval(interval));

  const questions = () => [...(props.quiz.questions ?? [])].sort((a, b) => a.order_num - b.order_num);
  const visibleQuestions = () => {
    const all = questions();
    if (flaggedOnly()) return all.filter((q) => draft().flagged[String(q.id)]);
    return focusMode() && all.length > 0 ? [all[Math.min(currentIdx(), all.length - 1)]] : all;
  };
  const answeredCount = () => questions().filter((q) => Boolean((draft().answers[String(q.id)] ?? "").trim())).length;
  const setAnswer = (qid: number, val: string) => patchDraft((d) => qd.withDraftAnswer(d, qid, val));
  const toggleFlag = (qid: number) => patchDraft((d) => qd.withDraftFlag(d, qid));
  const toggleEliminate = (qid: number, opt: string) => patchDraft((d) => qd.withDraftEliminated(d, qid, opt));

  onSettled(() =>
    qd.bindQuizShortcuts({
      enabled: () => focusMode() && !toolsOpen(),
      questions,
      currentIdx,
      onStep: (delta, max) => setCurrentIdx((i) => Math.max(0, Math.min(max - 1, i + delta))),
      onFlag: toggleFlag,
      onAnswer: setAnswer,
    }),
  );

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setTimerOn(false);
    try {
      const { res, added } = await qd.submitQuizAttempt(props.quiz, questions(), draft().answers);
      setResult(res);
      toast.push(
        added > 0
          ? `Score: ${res.percentage}% · ${added} added to Review`
          : `Score: ${res.score}/${res.max_score} (${res.percentage}%)`,
        "success",
      );
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to submit quiz", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="space-y-5">
      <div class="reading-surface space-y-4 rounded-2xl p-5">
        <QuizRunnerHeader
          quiz={props.quiz}
          answeredCount={answeredCount()}
          totalCount={questions().length}
          flaggedCount={Object.values(draft().flagged).filter(Boolean).length}
          elapsed={draft().elapsed}
          timerOn={timerOn()}
          focusMode={focusMode()}
          flaggedOnly={flaggedOnly()}
          onToggleTimer={() => setTimerOn((v) => !v)}
          onToggleFocus={() => {
            setFocusMode((v) => !v);
            setFlaggedOnly(false);
          }}
          onToggleFlaggedOnly={() => setFlaggedOnly((v) => !v)}
          onOpenTools={() => setToolsOpen(true)}
        />
        <Show
          when={questions().length > 0}
          fallback={<p class="text-sm text-muted">This quiz has no questions yet.</p>}
        >
          <QuizNavigator
            questions={questions()}
            answers={draft().answers}
            flagged={draft().flagged}
            currentIdx={currentIdx()}
            focusMode={focusMode()}
            onSelect={(idx) => {
              setCurrentIdx(idx);
              setFocusMode(true);
              setFlaggedOnly(false);
            }}
          />
          <QuizQuestionList
            quizId={props.quiz.id}
            questions={questions()}
            visible={visibleQuestions()}
            draft={draft()}
            submitting={submitting()}
            onSubmit={(e) => void handleSubmit(e)}
            onAnswer={setAnswer}
            onToggleFlag={toggleFlag}
            onToggleEliminate={toggleEliminate}
          />
        </Show>
      </div>
      <ExamToolsDrawer open={toolsOpen()} onClose={() => setToolsOpen(false)} />
      <Show when={result()} keyed>
        {(res) => <QuizResults result={res} />}
      </Show>
    </div>
  );
}
