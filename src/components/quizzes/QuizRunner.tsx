import { createEffect, createMemo, createSignal, onCleanup, onSettled, Show, untrack } from "solid-js";
import type { Schemas } from "@/api/client";
import { ExamToolsDrawer } from "@/components/quizzes/ExamToolsDrawer";
import { QuizNavigator, QuizQuestionList } from "@/components/quizzes/QuizNavigator";
import { QuizResults } from "@/components/quizzes/QuizResults";
import { QuizRunnerHeader } from "@/components/quizzes/QuizRunnerHeader";
import { errorMessage } from "@/lib/format";
import * as qd from "@/lib/quizDraft";
import { useToast } from "@/state/toast";

export function QuizRunner(props: { quiz: Schemas["QuizWithQuestionsResponse"] }) {
  const toast = useToast();
  const [draft, setDraft] = createSignal<qd.QuizDraftState>(untrack(() => qd.loadQuizDraft(props.quiz.id)));
  const [elapsed, setElapsed] = createSignal(untrack(() => draft().elapsed));
  const [timerOn, setTimerOn] = createSignal(false);
  const [focusMode, setFocusMode] = createSignal(false);
  const [flaggedOnly, setFlaggedOnly] = createSignal(false);
  const [currentIdx, setCurrentIdx] = createSignal(0);
  const [toolsOpen, setToolsOpen] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);
  const [result, setResult] = createSignal<Schemas["AttemptResponse"] | null>(null);

  const persist = (next: qd.QuizDraftState) => qd.saveQuizDraft(props.quiz.id, { ...next, elapsed: untrack(elapsed) });
  const patchDraft = (fn: (cur: qd.QuizDraftState) => qd.QuizDraftState) => {
    const next = fn(draft());
    setDraft(next);
    persist(next);
  };

  createEffect(
    () => timerOn(),
    (running) => {
      if (!running) return void persist(untrack(draft));
      const id = setInterval(() => setElapsed((s) => s + 1), 1000);
      return () => clearInterval(id);
    },
  );
  onCleanup(() => !result() && persist(draft()));

  const questions = createMemo(() => [...(props.quiz.questions ?? [])].sort((a, b) => a.order_num - b.order_num));
  const indexById = createMemo(() => new Map(questions().map((q, i) => [q.id, i])));
  const flaggedCount = createMemo(() => Object.values(draft().flagged).filter(Boolean).length);
  const visibleQuestions = createMemo(() => {
    const all = questions();
    if (flaggedOnly()) return all.filter((q) => draft().flagged[String(q.id)]);
    return focusMode() && all.length > 0 ? [all[Math.min(currentIdx(), all.length - 1)]] : all;
  });
  const answeredCount = createMemo(
    () => questions().filter((q) => Boolean((draft().answers[String(q.id)] ?? "").trim())).length,
  );
  const setAnswer = (qid: number, val: string) => patchDraft((d) => qd.withDraftAnswer(d, qid, val));
  const toggleFlag = (qid: number) => {
    patchDraft((d) => {
      const next = qd.withDraftFlag(d, qid);
      if (flaggedOnly() && !Object.values(next.flagged).some(Boolean)) setFlaggedOnly(false);
      return next;
    });
  };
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
      const suffix = added > 0 ? ` · ${added} added to Review` : "";
      toast.push(`Score: ${res.score}/${res.max_score} (${res.percentage}%)${suffix}`, "success");
    } catch (err) {
      toast.push(errorMessage(err, "Failed to submit quiz"), "error");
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
          flaggedCount={flaggedCount()}
          elapsed={elapsed()}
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
            indexById={indexById()}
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
