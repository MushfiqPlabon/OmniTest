import { EventSourceParserStream } from "eventsource-parser/stream";
import { api, type Schemas, unwrap } from "@/api/client";
import { isRecord } from "@/lib/format";

interface StreamHandlers {
  onMeta?: (sources: string[]) => void;
  onDelta: (chunk: string) => void;
  onToolStart?: (tool: string) => void;
  onToolEnd?: (tool: string) => void;
  onDone: (res: Schemas["ChatResponse"]) => void;
}

const toToolCall = (raw: unknown): Schemas["ToolCallRecord"] | null => {
  if (!isRecord(raw) || typeof raw.tool !== "string") return null;
  return {
    tool: raw.tool,
    arguments: isRecord(raw.arguments) ? raw.arguments : {},
    result: isRecord(raw.result) ? raw.result : null,
  };
};

const toStringList = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];

function handleDoneFrame(parsed: Record<string, unknown>, handlers: StreamHandlers): void {
  if (typeof parsed.session_id !== "number" || typeof parsed.message !== "string") return;
  const calls = Array.isArray(parsed.tool_calls) ? parsed.tool_calls.map(toToolCall).filter((c) => c !== null) : [];
  handlers.onDone({
    session_id: parsed.session_id,
    message: parsed.message,
    sources: toStringList(parsed.sources),
    tool_calls: calls,
  });
}

const FRAME_HANDLERS: Record<string, (p: Record<string, unknown>, h: StreamHandlers) => void> = {
  meta: (p, h) => h.onMeta?.(toStringList(p.sources)),
  delta: (p, h) => {
    if (typeof p.delta === "string") h.onDelta(p.delta);
  },
  tool_start: (p, h) => {
    if (typeof p.tool === "string") h.onToolStart?.(p.tool);
  },
  tool_end: (p, h) => {
    if (typeof p.tool === "string") h.onToolEnd?.(p.tool);
  },
  error: (p) => {
    throw new Error(typeof p.message === "string" ? p.message : "Tutor error");
  },
  done: handleDoneFrame,
};

function dispatchFrame(jsonText: string, handlers: StreamHandlers): void {
  if (!jsonText) return;
  const parsed: unknown = JSON.parse(jsonText);
  if (!isRecord(parsed) || typeof parsed.type !== "string") return;
  FRAME_HANDLERS[parsed.type]?.(parsed, handlers);
}

export async function streamChat(
  body: Schemas["ChatRequest"],
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const stream = await unwrap(
    api.POST("/api/v1/chat/stream", { body, parseAs: "stream", ...(signal ? { signal } : {}) }),
  );
  if (!stream) throw new Error("Streaming response body unavailable");
  const reader = stream.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      dispatchFrame(value.data, handlers);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function createDeltaBatcher(onFlush: (chunk: string) => void) {
  let rafId = 0;
  const pending: string[] = [];
  const flush = () => {
    rafId = 0;
    if (pending.length === 0) return;
    const chunk = pending.join("");
    pending.length = 0;
    onFlush(chunk);
  };
  return {
    push(delta: string) {
      pending.push(delta);
      if (!rafId) rafId = requestAnimationFrame(flush);
    },
    cancel() {
      cancelAnimationFrame(rafId);
      rafId = 0;
      pending.length = 0;
    },
  };
}
