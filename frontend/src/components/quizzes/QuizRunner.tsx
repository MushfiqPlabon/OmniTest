import { createEffect, createMemo, createSignal, createStore, onCleanup, onSettled, Show, snapshot, untrack } from "solid-js";
import type { Schemas } from "@/api/client";
import { ExamToolsDrawer } from "@/components/quizzes/ExamToolsDrawer";
import { QuizNavigator, QuizQuestionList } from "@/components/quizzes/QuizNavigator";
import { QuizResults } from "@/components/quizzes/QuizResults";
import { QuizRunnerHeader } from "@/components/quizzes/QuizRunnerHeader";
import * as qd from "@/lib/quizDraft";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export function QuizRunner(props: { quiz: Schemas["QuizWithQuestionsResponse"] }) {
  const toast = useToast();
  const submitAction = useAsyncAction("Failed to submit quiz");
  const [draft, setDraft] = createStore<qd.QuizDraftState>(untrack(() => qd.loadQuizDraft(props.quiz.id)));
  const [elapsed, setElapsed] = createSignal(untrack(() => draft.elapsed));
  const [timerOn, setTimerOn] = createSignal(false);
  const [focusMode, setFocusMode] = createSignal(false);
  const [flaggedOnly, setFlaggedOnly] = createSignal(false);
  const [currentIdx, setCurrentIdx] = createSignal(0);
  const [toolsOpen, setToolsOpen] = createSignal(false);
  const [result, setResult] = createSignal<Schemas["AttemptResponse"] | null>(null);

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const flushDraft = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    qd.saveQuizDraft(props.quiz.id, { ...snapshot(draft), elapsed: untrack(elapsed) });
  };
  const queueSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushDraft, 300);
  };

  let wasRunning = false;
  createEffect(
    () => timerOn(),
    (running) => {
      if (!running) { if (wasRunning && !untrack(result)) flushDraft(); wasRunning = false; return; }
      wasRunning = true;
      const id = setInterval(() => setElapsed((s) => s + 1), 1000);
      return () => clearInterval(id);
    },
  );
  onCleanup(() => !result() && flushDraft());

  const questions = createMemo(() => (props.quiz.questions ?? []).toSorted((a, b) => a.order_num - b.order_num));
  const indexById = createMemo(() => {
    const map = new Map<number, number>();
    questions().forEach((q, i) => map.set(q.id, i));
    return map;
  });
  const flaggedCount = createMemo(() => { let n = 0; for (const k in draft.flagged) if (draft.flagged[k]) n += 1; return n; });
  const visibleQuestions = createMemo(() => {
    const all = questions();
    if (flaggedOnly()) return all.filter((q) => draft.flagged[String(q.id)]);
    if (focusMode() && all.length > 0) { const cur = all[Math.min(currentIdx(), all.length - 1)]; return cur ? [cur] : []; }
    return all;
  });
  const answeredCount = createMemo(() => {
    let n = 0;
    for (const q of questions()) if ((draft.answers[String(q.id)] ?? "").trim()) n += 1;
    return n;
  });
  const setAnswer = (qid: number, val: string) => { setDraft((s) => { s.answers[String(qid)] = val; }); queueSave(); };
  const toggleFlag = (qid: number) => {
    setDraft((s) => { if (s.flagged[String(qid)]) delete s.flagged[String(qid)]; else s.flagged[String(qid)] = true; });
    if (flaggedOnly() && flaggedCount() === 0) setFlaggedOnly(false);
    queueSave();
  };
  const toggleEliminate = (qid: number, opt: string) => {
    setDraft((s) => {
      const k = String(qid); const list = s.eliminated[k] ?? []; const idx = list.indexOf(opt);
      s.eliminated[k] = idx >= 0 ? list.toSpliced(idx, 1) : [...list, opt];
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

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    clearTimeout(saveTimer);
    saveTimer = undefined;
    setTimerOn(false);
    void submitAction.run(async () => {
      const { res, added } = await qd.submitQuizAttempt(props.quiz, questions(), draft.answers);
      setResult(res);
      toast.push(`Score: ${res.score}/${res.max_score} (${res.percentage}%)${added > 0 ? ` · ${added} added to Review` : ""}`, "success");
    });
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
            submitting={submitAction.busy()}
            onSubmit={handleSubmit}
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
