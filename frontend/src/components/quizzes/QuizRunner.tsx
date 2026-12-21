import { Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { ExamToolsDrawer } from "@/components/quizzes/ExamToolsDrawer";
import { QuizNavigator, QuizQuestionList } from "@/components/quizzes/QuizNavigator";
import { QuizResults } from "@/components/quizzes/QuizResults";
import { QuizRunnerHeader } from "@/components/quizzes/QuizRunnerHeader";
import { useQuizSession } from "@/state/useQuizSession";

export function QuizRunner(props: { quiz: Schemas["QuizWithQuestionsResponse"] }) {
  const s = useQuizSession(() => props.quiz);

  return (
    <div class="space-y-5">
      <div class="reading-surface space-y-4 rounded-2xl p-5">
        <QuizRunnerHeader
          quiz={props.quiz}
          answeredCount={s.answeredCount()}
          totalCount={s.questions().length}
          flaggedCount={s.flaggedCount()}
          elapsed={s.elapsed()}
          timerOn={s.timerOn()}
          focusMode={s.focusMode()}
          flaggedOnly={s.flaggedOnly()}
          onToggleTimer={() => s.setTimerOn((v) => !v)}
          onToggleFocus={() => {
            s.setFocusMode((v) => !v);
            s.setFlaggedOnly(false);
          }}
          onToggleFlaggedOnly={() => s.setFlaggedOnly((v) => !v)}
          onOpenTools={() => s.setToolsOpen(true)}
        />
        <Show when={s.questions().length > 0} fallback={<p class="text-sm text-muted">This quiz has no questions yet.</p>}>
          <QuizNavigator
            questions={s.questions()}
            answers={s.draft.answers}
            flagged={s.draft.flagged}
            currentIdx={s.currentIdx()}
            focusMode={s.focusMode()}
            onSelect={(idx) => {
              s.setCurrentIdx(idx);
              s.setFocusMode(true);
              s.setFlaggedOnly(false);
            }}
          />
          <QuizQuestionList
            quizId={props.quiz.id}
            indexById={s.indexById()}
            visible={s.visibleQuestions()}
            draft={s.draft}
            submitting={s.submitting()}
            onSubmit={s.handleSubmit}
            onAnswer={s.setAnswer}
            onToggleFlag={s.toggleFlag}
            onToggleEliminate={s.toggleEliminate}
          />
        </Show>
      </div>
      <ExamToolsDrawer open={s.toolsOpen()} onClose={() => s.setToolsOpen(false)} />
      <Show when={s.result()} keyed>{(res) => <QuizResults result={res} />}</Show>
    </div>
  );
}
