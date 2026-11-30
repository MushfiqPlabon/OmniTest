import { ArrowRight, BarChart3, BookOpen, CheckSquare, Wrench } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";

type ToolResult = Record<string, unknown>;

export function ChatToolCards(props: { calls: Schemas["ToolCallRecord"][] }) {
  const navigate = useNavigate();

  return (
    <Show when={props.calls.length > 0}>
      <div class="mt-2.5 space-y-2 border-t border-edge pt-2">
        <For each={props.calls}>
          {(call) => {
            const res = () => (call.result ?? {}) as ToolResult;
            const quizId = () => Number(res().quiz_id ?? 0);
            const hits = () => (Array.isArray(res().results) ? (res().results as ToolResult[]) : []);
            return (
              <div class="rounded-xl border border-edge bg-canvas p-2.5 text-xs">
                <Show when={call.tool === "generate_practice_quiz" && quizId() > 0}>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 font-medium text-ink">
                      <CheckSquare class="h-3.5 w-3.5 text-brand" />
                      <span>{String(res().title ?? "Generated Practice Quiz")}</span>
                    </div>
                    <button
                      type="button"
                      class="glass-btn inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-semibold text-brand-ink"
                      onClick={() => navigate(`/quizzes?quizId=${quizId()}`)}
                    >
                      Start Quiz <ArrowRight class="h-3 w-3" />
                    </button>
                  </div>
                </Show>

                <Show when={call.tool === "search_study_materials" && hits().length > 0}>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <BookOpen class="h-3.5 w-3.5 text-brand" />
                    <span class="font-medium text-ink">Referenced Guides:</span>
                    <For each={hits().slice(0, 3)}>
                      {(h) => (
                        <button
                          type="button"
                          class="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand hover:underline"
                          onClick={() => navigate(`/materials?search=${encodeURIComponent(String(h.title ?? ""))}`)}
                        >
                          {String(h.title ?? "Study Guide")}
                        </button>
                      )}
                    </For>
                  </div>
                </Show>

                <Show when={call.tool === "get_student_progress"}>
                  <div class="flex flex-wrap items-center gap-3 text-[11px] text-ink">
                    <BarChart3 class="h-3.5 w-3.5 text-brand" />
                    <span>
                      Quizzes: {String(res().quiz_attempts ?? 0)} ({String(res().avg_quiz_score ?? 0)}%)
                    </span>
                    <span>
                      Essays: {String(res().essay_submissions ?? 0)} ({String(res().avg_essay_score ?? 0)}%)
                    </span>
                  </div>
                </Show>

                <details class="mt-1 text-[11px] text-muted">
                  <summary class="inline-flex cursor-pointer items-center gap-1 font-medium text-accent">
                    <Wrench class="h-3 w-3" />
                    Tools used ({props.calls.length}): {call.tool}
                  </summary>
                  <pre class="mt-1 overflow-x-auto rounded bg-surface p-1.5 font-mono text-[10px] text-ink">
                    {JSON.stringify(call, null, 2)}
                  </pre>
                </details>
              </div>
            );
          }}
        </For>
      </div>
    </Show>
  );
}
