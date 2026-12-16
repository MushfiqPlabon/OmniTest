import { ApiError, buildApiHeaders, buildApiUrl, handleUnauthorized, type Schemas } from "@/api/client";
import { isRecord } from "@/lib/format";

export interface StreamHandlers {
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

function dispatchFrame(frame: string, handlers: StreamHandlers): void {
  const dataLines = frame.split("\n").filter((l) => l.startsWith("data:"));
  if (dataLines.length === 0) return;
  const parsed: unknown = JSON.parse(dataLines.map((l) => l.slice(5).trimStart()).join("\n"));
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
  const res = await fetch(buildApiUrl("/api/v1/chat/stream"), {
    method: "POST",
    headers: buildApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) {
    if (res.status === 401) handleUnauthorized();
    const errBody: unknown = await res.json().catch(() => null);
    const msg = isRecord(errBody) && typeof errBody.message === "string" ? errBody.message : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("Streaming response body unavailable");
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");
    let sep = buf.indexOf("\n\n");
    while (sep !== -1) {
      dispatchFrame(buf.slice(0, sep), handlers);
      buf = buf.slice(sep + 2);
      sep = buf.indexOf("\n\n");
    }
  }
  if (buf.trim()) dispatchFrame(buf, handlers);
}
