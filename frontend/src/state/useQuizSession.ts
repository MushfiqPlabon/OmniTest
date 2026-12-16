import { createEffect, createMemo, createSignal, createStore, onCleanup, onSettled, snapshot, untrack } from "solid-js";
import type { Schemas } from "@/api/client";
import { createDebounced } from "@/lib/format";
import * as qd from "@/lib/quizDraft";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

function createDraftHandlers(
  setDraft: (fn: (s: qd.QuizDraftState) => void) => void,
  schedule: () => void,
  flaggedOnly: () => boolean,
  flaggedCount: () => number,
  setFlaggedOnly: (v: boolean) => void,
) {
  const setAnswer = (qid: number, val: string) => { setDraft((s) => { s.answers[String(qid)] = val; }); schedule(); };
  const toggleFlag = (qid: number) => {
    setDraft((s) => { if (s.flagged[String(qid)]) delete s.flagged[String(qid)]; else s.flagged[String(qid)] = true; });
    if (flaggedOnly() && flaggedCount() === 0) setFlaggedOnly(false);
    schedule();
  };
  const toggleEliminate = (qid: number, opt: string) => {
    setDraft((s) => {
      const k = String(qid); const list = s.eliminated[k] ?? []; const idx = list.indexOf(opt);
      s.eliminated[k] = idx >= 0 ? list.toSpliced(idx, 1) : [...list, opt];
    });
    schedule();
  };
  return { setAnswer, toggleFlag, toggleEliminate };
}

export function useQuizSession(quiz: () => Schemas["QuizWithQuestionsResponse"]) {
  const toast = useToast();
  const submitAction = useAsyncAction("Failed to submit quiz");
  const [draft, setDraft] = createStore<qd.QuizDraftState>(untrack(() => qd.loadQuizDraft(quiz().id)));
  const [elapsed, setElapsed] = createSignal(untrack(() => draft.elapsed));
  const [timerOn, setTimerOn] = createSignal(false);
  const [focusMode, setFocusMode] = createSignal(false);
  const [flaggedOnly, setFlaggedOnly] = createSignal(false);
  const [currentIdx, setCurrentIdx] = createSignal(0);
  const [toolsOpen, setToolsOpen] = createSignal(false);
  const [result, setResult] = createSignal<Schemas["AttemptResponse"] | null>(null);
  const saver = createDebounced(() => qd.saveQuizDraft(quiz().id, { ...snapshot(draft), elapsed: untrack(elapsed) }), 300);

  createEffect(() => timerOn(), (running, prev) => {
    if (!running) { if (prev && !untrack(result)) saver.flush(); return; }
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  });
  onCleanup(() => { if (!result()) saver.flush(); else saver.cancel(); });

  const questions = createMemo(() => (quiz().questions ?? []).toSorted((a, b) => a.order_num - b.order_num));
  const indexById = createMemo(() => new Map(questions().map((q, i) => [q.id, i] as const)));
  const flaggedCount = createMemo(() => questions().filter((q) => draft.flagged[String(q.id)]).length);
  const answeredCount = createMemo(() => questions().filter((q) => (draft.answers[String(q.id)] ?? "").trim()).length);
  const visibleQuestions = createMemo(() => {
    const all = questions();
    if (flaggedOnly()) return all.filter((q) => draft.flagged[String(q.id)]);
    if (focusMode() && all.length > 0) { const cur = all[Math.min(currentIdx(), all.length - 1)]; return cur ? [cur] : []; }
    return all;
  });

  const actions = createDraftHandlers(setDraft, () => saver.schedule(), flaggedOnly, flaggedCount, setFlaggedOnly);
  onSettled(() =>
    qd.bindQuizShortcuts({
      enabled: () => focusMode() && !toolsOpen(), questions, currentIdx,
      onStep: (d, max) => setCurrentIdx((i) => Math.max(0, Math.min(max - 1, i + d))),
      onFlag: actions.toggleFlag, onAnswer: actions.setAnswer,
    }),
  );

  const handleSubmit = (e: SubmitEvent) => {
    e.preventDefault(); saver.cancel(); setTimerOn(false);
    void submitAction.run(async () => {
      const { res, added } = await qd.submitQuizAttempt(quiz(), questions(), draft.answers);
      setResult(res);
      toast.push(`Score: ${res.score}/${res.max_score} (${res.percentage}%)${added > 0 ? ` · ${added} added to Review` : ""}`, "success");
    });
  };

  return {
    draft, elapsed, timerOn, setTimerOn, focusMode, setFocusMode, flaggedOnly, setFlaggedOnly,
    currentIdx, setCurrentIdx, toolsOpen, setToolsOpen, result, submitting: submitAction.busy,
    questions, indexById, flaggedCount, answeredCount, visibleQuestions, ...actions, handleSubmit,
  };
}
