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

function extractDataJson(frame: string): string {
  const trimmed = frame.trimStart();
  if (trimmed.indexOf("\n") === -1) return trimmed.startsWith("data:") ? trimmed.slice(5).trimStart() : "";
  const lines: string[] = [];
  for (const line of frame.split("\n")) {
    if (line.startsWith("data:")) lines.push(line.slice(5).trimStart());
  }
  return lines.join("\n");
}

function dispatchFrame(frame: string, handlers: StreamHandlers): void {
  const jsonText = extractDataJson(frame);
  if (!jsonText) return;
  const parsed: unknown = JSON.parse(jsonText);
  if (!isRecord(parsed) || typeof parsed.type !== "string") return;
  if (parsed.type === "meta") handlers.onMeta?.(toStringList(parsed.sources));
  else if (parsed.type === "delta" && typeof parsed.delta === "string") handlers.onDelta(parsed.delta);
  else if (parsed.type === "tool_start" && typeof parsed.tool === "string") handlers.onToolStart?.(parsed.tool);
  else if (parsed.type === "tool_end" && typeof parsed.tool === "string") handlers.onToolEnd?.(parsed.tool);
  else if (parsed.type === "error") throw new Error(typeof parsed.message === "string" ? parsed.message : "Tutor error");
  else if (parsed.type === "done" && typeof parsed.session_id === "number" && typeof parsed.message === "string") {
    const calls = Array.isArray(parsed.tool_calls) ? parsed.tool_calls.map(toToolCall).filter((c) => c !== null) : [];
    handlers.onDone({
      session_id: parsed.session_id,
      message: parsed.message,
      sources: toStringList(parsed.sources),
      tool_calls: calls,
    });
  }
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
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += value.includes("\r") ? value.replaceAll("\r\n", "\n") : value;
      let offset = 0;
      let sep = buf.indexOf("\n\n", offset);
      while (sep !== -1) {
        dispatchFrame(buf.slice(offset, sep), handlers);
        offset = sep + 2;
        sep = buf.indexOf("\n\n", offset);
      }
      if (offset > 0) buf = buf.slice(offset);
    }
    if (buf.trim()) dispatchFrame(buf, handlers);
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
