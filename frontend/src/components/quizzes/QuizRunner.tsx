import { createEffect, createMemo, createSignal, createStore, onCleanup, onSettled, Show, untrack } from "solid-js";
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
  const [draft, setDraft] = createStore<qd.QuizDraftState>(untrack(() => qd.loadQuizDraft(props.quiz.id)));
  const [elapsed, setElapsed] = createSignal(untrack(() => draft.elapsed));
  const [timerOn, setTimerOn] = createSignal(false);
  const [focusMode, setFocusMode] = createSignal(false);
  const [flaggedOnly, setFlaggedOnly] = createSignal(false);
  const [currentIdx, setCurrentIdx] = createSignal(0);
  const [toolsOpen, setToolsOpen] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);
  const [result, setResult] = createSignal<Schemas["AttemptResponse"] | null>(null);

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const flushDraft = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    const snap = { answers: { ...draft.answers }, flagged: { ...draft.flagged }, eliminated: { ...draft.eliminated } };
    qd.saveQuizDraft(props.quiz.id, { ...snap, elapsed: untrack(elapsed) });
  };
  const queueSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushDraft, 300);
  };

  createEffect(
    () => timerOn(),
    (running) => {
      if (!running) return void (!untrack(result) && flushDraft());
      const id = setInterval(() => setElapsed((s) => s + 1), 1000);
      return () => clearInterval(id);
    },
  );
  onCleanup(() => !result() && flushDraft());

  const questions = createMemo(() => (props.quiz.questions ?? []).toSorted((a, b) => a.order_num - b.order_num));
  const indexById = createMemo(() => new Map(questions().map((q, i) => [q.id, i])));
  const flaggedCount = createMemo(() => Object.values(draft.flagged).filter(Boolean).length);
  const visibleQuestions = createMemo(() => {
    const all = questions();
    if (flaggedOnly()) return all.filter((q) => draft.flagged[String(q.id)]);
    if (focusMode() && all.length > 0) {
      const cur = all[Math.min(currentIdx(), all.length - 1)];
      return cur ? [cur] : [];
    }
    return all;
  });
  const answeredCount = createMemo(
    () => questions().filter((q) => Boolean((draft.answers[String(q.id)] ?? "").trim())).length,
  );
  const setAnswer = (qid: number, val: string) => {
    setDraft((s) => { s.answers[String(qid)] = val; });
    queueSave();
  };
  const toggleFlag = (qid: number) => {
    setDraft((s) => { if (s.flagged[String(qid)]) delete s.flagged[String(qid)]; else s.flagged[String(qid)] = true; });
    if (flaggedOnly() && !Object.values(draft.flagged).some(Boolean)) setFlaggedOnly(false);
    queueSave();
  };
  const toggleEliminate = (qid: number, opt: string) => {
    setDraft((s) => {
      const k = String(qid);
      const list = s.eliminated[k] ?? [];
      s.eliminated[k] = list.includes(opt) ? list.filter((x) => x !== opt) : [...list, opt];
    });
    queueSave();
  };
  onSettled(() =>
    qd.bindQuizShortcuts({
      enabled: () => focusMode() && !toolsOpen(),
      questions,
      currentIdx,
      onStep: (d, max) => setCurrentIdx((i) => Math.max(0, Math.min(max - 1, i + d))),
      onFlag: toggleFlag,
      onAnswer: setAnswer,
    }),
  );

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    clearTimeout(saveTimer);
    saveTimer = undefined;
    setSubmitting(true);
    setTimerOn(false);
    try {
      const { res, added } = await qd.submitQuizAttempt(props.quiz, questions(), draft.answers);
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
          onToggleFocus={() => { setFocusMode((v) => !v); setFlaggedOnly(false); }}
          onToggleFlaggedOnly={() => setFlaggedOnly((v) => !v)}
          onOpenTools={() => setToolsOpen(true)}
        />
        <Show when={questions().length > 0} fallback={<p class="text-sm text-muted">This quiz has no questions yet.</p>}>
          <QuizNavigator
            questions={questions()}
            answers={draft.answers}
            flagged={draft.flagged}
            currentIdx={currentIdx()}
            focusMode={focusMode()}
            onSelect={(idx) => { setCurrentIdx(idx); setFocusMode(true); setFlaggedOnly(false); }}
          />
          <QuizQuestionList
            quizId={props.quiz.id}
            indexById={indexById()}
            visible={visibleQuestions()}
            draft={draft}
            submitting={submitting()}
            onSubmit={(e) => void handleSubmit(e)}
            onAnswer={setAnswer}
            onToggleFlag={toggleFlag}
            onToggleEliminate={toggleEliminate}
          />
        </Show>
      </div>
      <ExamToolsDrawer open={toolsOpen()} onClose={() => setToolsOpen(false)} />
      <Show when={result()} keyed>{(res) => <QuizResults result={res} />}</Show>
    </div>
  );
}
