import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, createStore, onCleanup, onSettled, refresh } from "solid-js";
import { api, unwrap } from "@/api/client";
import type { DisplayMsg } from "@/components/chat/ChatMessageList";
import { createDeltaBatcher, streamChat } from "@/lib/chatStream";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

async function loadSessionDetail(id: number): Promise<{ id: number; msgs: DisplayMsg[] }> {
  const detail = await unwrap(api.GET("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }));
  return {
    id: detail.id,
    msgs: (detail.messages ?? []).map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content })),
  };
}

interface TurnStreamCtx {
  sessionId: () => number | null;
  setSessionId: (id: number | null) => void;
  setMessages: (fn: (draft: DisplayMsg[]) => void) => void;
  setActiveTool: (tool: string | null) => void;
  setSending: (v: boolean) => void;
  draft: () => string;
  setDraft: (v: string) => void;
  refreshSessions: () => void;
  onError: (msg: string) => void;
}

function makeStreamHandlers(
  ctx: TurnStreamCtx,
  replyIdx: number,
  batcher: ReturnType<typeof createDeltaBatcher>,
) {
  return {
    onMeta: (sources: string[]) => ctx.setMessages((d) => { if (d[replyIdx]) d[replyIdx].sources = sources; }),
    onDelta: (delta: string) => batcher.push(delta),
    onToolStart: (tool: string) => ctx.setActiveTool(tool),
    onToolEnd: () => ctx.setActiveTool(null),
    onDone: (res: Parameters<Parameters<typeof streamChat>[1]["onDone"]>[0]) => {
      batcher.cancel();
      ctx.setSessionId(res.session_id);
      ctx.setMessages((d) => {
        const target = d[replyIdx];
        if (target) Object.assign(target, { content: res.message, sources: res.sources, tool_calls: res.tool_calls });
      });
    },
  };
}

function createTurnStreamer(ctx: TurnStreamCtx) {
  let activeAbort: AbortController | null = null;
  let batcher: ReturnType<typeof createDeltaBatcher> | null = null;
  onCleanup(() => { activeAbort?.abort(); batcher?.cancel(); });

  const runTurn = async (text: string, rawDraft: string, userIdx: number) => {
    const replyIdx = userIdx + 1;
    const abort = new AbortController();
    activeAbort = abort;
    batcher = createDeltaBatcher((chunk) => ctx.setMessages((d) => { if (d[replyIdx]) d[replyIdx].content += chunk; }));
    try {
      await streamChat({ message: text, session_id: ctx.sessionId() }, makeStreamHandlers(ctx, replyIdx, batcher), abort.signal);
      ctx.refreshSessions();
    } catch (err) {
      if (abort.signal.aborted) return;
      ctx.setMessages((d) => { d.length = userIdx; });
      if (!ctx.draft().trim()) ctx.setDraft(rawDraft);
      ctx.refreshSessions();
      ctx.onError(errorMessage(err, "Tutor request failed"));
    } finally {
      batcher.cancel();
      if (activeAbort === abort) activeAbort = null;
      ctx.setActiveTool(null);
      ctx.setSending(false);
    }
  };

  return { abortTurn: () => activeAbort?.abort(), runTurn };
}

export function useChatSession() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessionId, setSessionId] = createSignal<number | null>(null);
  const [messages, setMessages] = createStore<DisplayMsg[]>([]);
  const [draft, setDraft] = createSignal("");
  const [sending, setSending] = createSignal(false);
  const [activeTool, setActiveTool] = createSignal<string | null>(null);
  let loadSeq = 0;

  onSettled(() => {
    const q = typeof searchParams.prompt === "string" ? searchParams.prompt : "";
    if (q.trim()) { setDraft(q); setSearchParams({ prompt: undefined }); }
  });

  const sessions = createMemo(async () => unwrap(api.GET("/api/v1/chat/sessions")));
  const refreshSessions = () => void refresh(sessions);
  const streamer = createTurnStreamer({
    sessionId, setSessionId, setMessages, setActiveTool, setSending,
    draft, setDraft, refreshSessions, onError: (m) => toast.push(m, "error"),
  });

  const resetThread = () => { streamer.abortTurn(); loadSeq += 1; setSessionId(null); setMessages((d) => { d.length = 0; }); };

  const openSession = async (id: number) => {
    streamer.abortTurn();
    const seq = ++loadSeq;
    try {
      const { id: sid, msgs } = await loadSessionDetail(id);
      if (seq !== loadSeq) return;
      setSessionId(sid);
      setMessages((d) => { d.length = 0; d.push(...msgs); });
    } catch (err) {
      if (seq !== loadSeq) return;
      resetThread(); refreshSessions(); toast.push(errorMessage(err, "Failed to load conversation"), "error");
    }
  };

  const del = useConfirmDelete(async (id) => {
    await unwrap(api.DELETE("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }));
    if (sessionId() === id) resetThread();
    refreshSessions(); toast.push("Conversation deleted", "info");
  }, "Failed to delete conversation");

  const sendMessage = async (e?: Event) => {
    e?.preventDefault();
    const rawDraft = draft();
    const text = rawDraft.trim();
    if (!text || sending()) return;
    const userIdx = messages.length;
    setDraft(""); setMessages((d) => { d.push({ role: "user", content: text }, { role: "assistant", content: "" }); });
    setSending(true); setActiveTool(null);
    await streamer.runTurn(text, rawDraft, userIdx);
  };

  return { sessions, sessionId, messages, draft, setDraft, sending, activeTool, del, resetThread, openSession, sendMessage, refreshSessions };
}
