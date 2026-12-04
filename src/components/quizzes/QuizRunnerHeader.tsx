import { Calculator, Flag, Focus, List, Pause, Play, Timer } from "@lucide/solid";
import { Show } from "solid-js";
import type { Schemas } from "@/api/client";

const fmtTime = (sec: number) =>
  `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

export function QuizRunnerHeader(props: {
  quiz: Schemas["QuizWithQuestionsResponse"];
  answeredCount: number;
  totalCount: number;
  flaggedCount: number;
  elapsed: number;
  timerOn: boolean;
  focusMode: boolean;
  flaggedOnly: boolean;
  onToggleTimer: () => void;
  onToggleFocus: () => void;
  onToggleFlaggedOnly: () => void;
  onOpenTools: () => void;
}) {
  return (
    <div class="mb-4 space-y-2.5 border-b border-edge pb-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-bold text-ink">{props.quiz.title}</h2>
          <p class="text-xs text-muted">
            {props.quiz.subject} · {props.quiz.topic} · {props.quiz.difficulty}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-xs">
          <Show when={props.flaggedCount > 0}>
            <button
              type="button"
              aria-pressed={props.flaggedOnly ? "true" : "false"}
              onClick={() => props.onToggleFlaggedOnly()}
              class={[
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium tabular-nums",
                props.flaggedOnly ? "bg-accent text-brand-ink" : "bg-accent/15 text-accent",
              ]}
            >
              <Flag class="h-3 w-3" /> {props.flaggedCount} flagged
            </button>
          </Show>
          <button
            type="button"
            aria-pressed={props.focusMode ? "true" : "false"}
            onClick={() => props.onToggleFocus()}
            class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-canvas px-2.5 py-1 text-ink"
          >
            {props.focusMode ? <List class="h-3.5 w-3.5 text-brand" /> : <Focus class="h-3.5 w-3.5 text-brand" />}
            {props.focusMode ? "All Questions" : "Focus Mode"}
          </button>
          <button
            type="button"
            onClick={() => props.onOpenTools()}
            class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-canvas px-2.5 py-1 text-ink"
          >
            <Calculator class="h-3.5 w-3.5 text-brand" /> Exam Tools
          </button>
          <button
            type="button"
            aria-label="Toggle elapsed timer"
            class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-canvas px-2.5 py-1 font-mono text-ink tabular-nums"
            onClick={() => props.onToggleTimer()}
          >
            <Timer class="h-3.5 w-3.5 text-brand" />
            {fmtTime(props.elapsed)}
            {props.timerOn ? <Pause class="h-3 w-3" /> : <Play class="h-3 w-3" />}
          </button>
          <span class="rounded-full bg-canvas px-3 py-1 font-mono text-ink tabular-nums">
            {props.answeredCount}/{props.totalCount} answered
          </span>
        </div>
      </div>
      <div class="h-1.5 overflow-hidden rounded-full bg-canvas">
        <div
          class="h-full rounded-full bg-brand transition-all duration-200"
          style={{ width: `${props.totalCount ? Math.round((props.answeredCount / props.totalCount) * 100) : 0}%` }}
        />
      </div>
    </div>
  );
}
