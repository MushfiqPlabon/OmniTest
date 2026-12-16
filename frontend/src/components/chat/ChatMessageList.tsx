import autoAnimate from "@formkit/auto-animate";
import { BookOpen, Sparkles } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { createEffect, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { CopyButton } from "@/components/CopyButton";
import { ChatToolCards } from "@/components/chat/ChatToolCards";
import { MarkdownView } from "@/components/MarkdownView";

export interface DisplayMsg {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  tool_calls?: Schemas["ToolCallRecord"][];
}

const STARTER_PROMPTS = [
  "What is the formula for the slope of a line?",
  "Generate a 3-question GED Math practice quiz on algebra.",
  "Check my quiz and essay study progress so far.",
];

export function ChatMessageList(props: {
  messages: DisplayMsg[];
  sending: boolean;
  activeTool?: string | null;
  onPickPrompt?: (prompt: string) => void;
}) {
  const navigate = useNavigate();
  let listEl: HTMLDivElement | undefined;

  createEffect(
    () => [props.messages.length, props.messages.at(-1)?.content.length ?? 0, props.sending, props.activeTool] as const,
    () => {
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
    },
  );

  return (
    <div
      ref={(el) => {
        listEl = el;
        autoAnimate(el);
      }}
      class="flex-1 space-y-4 overflow-y-auto pr-1"
    >
      <Show when={props.messages.length === 0}>
        <div class="reading-surface my-6 space-y-3 rounded-2xl p-6 text-center">
          <p class="text-sm font-medium text-ink">Ask a GED or Digital SAT question to get started.</p>
          <div class="flex flex-wrap justify-center gap-2">
            <For each={STARTER_PROMPTS}>
              {(prompt) => (
                <button
                  type="button"
                  class="glass-btn inline-flex items-center gap-1.5 rounded-full border border-edge bg-canvas px-3 py-1.5 text-xs text-ink hover:border-brand"
                  onClick={() => props.onPickPrompt?.(prompt)}
                >
                  <Sparkles class="h-3 w-3 text-brand" />
                  {prompt}
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>

      <For each={props.messages}>
        {(msg) => (
          <div class={["flex", msg.role === "user" ? "justify-end" : "justify-start"]}>
            <div
              class={[
                "max-w-[85%] rounded-2xl px-4 py-3 text-sm",
                msg.role === "user" ? "bg-brand text-brand-ink" : "reading-surface text-ink",
              ]}
            >
              <Show when={msg.role === "assistant"} fallback={<p class="whitespace-pre-wrap">{msg.content}</p>}>
                <MarkdownView content={msg.content} />
                <div class="mt-1.5 flex justify-end">
                  <CopyButton text={msg.content} label="Copy tutor reply" />
                </div>
              </Show>

              <Show when={msg.sources && msg.sources.length > 0}>
                <div class="mt-2 flex flex-wrap gap-1.5 border-t border-edge pt-2">
                  <For each={msg.sources}>
                    {(src) => (
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-medium text-brand hover:underline"
                        onClick={() => navigate(`/materials?search=${encodeURIComponent(src)}`)}
                      >
                        <BookOpen class="h-3 w-3" />
                        {src}
                      </button>
                    )}
                  </For>
                </div>
              </Show>

              <ChatToolCards calls={msg.tool_calls ?? []} />
            </div>
          </div>
        )}
      </For>

      <Show when={props.sending && (!props.messages.at(-1)?.content || props.activeTool)}>
        <div class="reading-surface inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs text-muted">
          {props.activeTool ? `Running ${props.activeTool}...` : "Thinking & checking study guides..."}
        </div>
      </Show>
    </div>
  );
}
