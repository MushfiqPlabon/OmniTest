import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, createStore, onCleanup, onSettled, refresh } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatMessageList, type DisplayMsg } from "@/components/chat/ChatMessageList";
import { ChatSessionSidebar } from "@/components/chat/ChatSessionSidebar";
import { createDeltaBatcher, streamChat } from "@/lib/chatStream";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

export function ChatPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessionId, setSessionId] = createSignal<number | null>(null);
  const [messages, setMessages] = createStore<DisplayMsg[]>([]);
  const [draft, setDraft] = createSignal("");
  const [sending, setSending] = createSignal(false);
  const [activeTool, setActiveTool] = createSignal<string | null>(null);
  let loadSeq = 0;
  let activeAbort: AbortController | null = null;
  let batcher: ReturnType<typeof createDeltaBatcher> | null = null;
  onCleanup(() => { activeAbort?.abort(); batcher?.cancel(); });

  onSettled(() => {
    const qPrompt = typeof searchParams.prompt === "string" ? searchParams.prompt : "";
    if (qPrompt.trim()) { setDraft(qPrompt); setSearchParams({ prompt: undefined }); }
  });

  const sessions = createMemo(async () => unwrap(api.GET("/api/v1/chat/sessions")));

  const resetThread = () => {
    activeAbort?.abort();
    loadSeq += 1;
    setSessionId(null);
    setMessages((d) => { d.length = 0; });
  };

  const openSession = async (id: number) => {
    activeAbort?.abort();
    const seq = ++loadSeq;
    try {
      const detail = await unwrap(api.GET("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }));
      if (seq !== loadSeq) return;
      setSessionId(detail.id);
      setMessages((d) => {
        d.length = 0;
        for (const m of detail.messages ?? []) d.push({ role: m.role === "user" ? "user" : "assistant", content: m.content });
      });
    } catch (err) {
      if (seq !== loadSeq) return;
      resetThread(); void refresh(sessions); toast.push(errorMessage(err, "Failed to load conversation"), "error");
    }
  };

  const del = useConfirmDelete(async (id) => {
    await unwrap(api.DELETE("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }));
    if (sessionId() === id) resetThread();
    void refresh(sessions);
    toast.push("Conversation deleted", "info");
  }, "Failed to delete conversation");

  const sendMessage = async (e?: Event) => {
    e?.preventDefault();
    const rawDraft = draft();
    const text = rawDraft.trim();
    if (!text || sending()) return;
    const activeSessionId = sessionId();
    const priorHistory = activeSessionId !== null ? [] : messages.slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
    const userIdx = messages.length;
    const replyIdx = userIdx + 1;
    setDraft("");
    setMessages((d) => { d.push({ role: "user", content: text }, { role: "assistant", content: "" }); });
    setSending(true);
    setActiveTool(null);
    const abort = new AbortController();
    activeAbort = abort;
    batcher = createDeltaBatcher((chunk) => setMessages((d) => { if (d[replyIdx]) d[replyIdx].content += chunk; }));
    try {
      await streamChat(
        { message: text, history: priorHistory, session_id: activeSessionId },
        {
          onMeta: (sources) => setMessages((d) => { if (d[replyIdx]) d[replyIdx].sources = sources; }),
          onDelta: (delta) => batcher?.push(delta),
          onToolStart: (tool) => setActiveTool(tool),
          onToolEnd: () => setActiveTool(null),
          onDone: (res) => {
            batcher?.cancel();
            setSessionId(res.session_id);
            setMessages((d) => {
              const target = d[replyIdx];
              if (target) Object.assign(target, { content: res.message, sources: res.sources, tool_calls: res.tool_calls });
            });
          },
        },
        abort.signal,
      );
      void refresh(sessions);
    } catch (err) {
      if (!abort.signal.aborted) {
        setMessages((d) => { d.length = userIdx; });
        if (!draft().trim()) setDraft(rawDraft);
        void refresh(sessions);
        toast.push(errorMessage(err, "Tutor request failed"), "error");
      }
    } finally {
      batcher?.cancel();
      if (activeAbort === abort) activeAbort = null;
      setActiveTool(null);
      setSending(false);
    }
  };

  return (
    <div class="grid gap-5 lg:grid-cols-[17rem_1fr]">
      <ChatSessionSidebar sessions={sessions} activeId={sessionId()} onNew={resetThread} onSelect={openSession} onDelete={(id) => del.setTargetId(id)} onRetry={() => void refresh(sessions)} />

      <section class="glass-surface flex min-h-[72dvh] flex-col rounded-3xl p-4 sm:p-5">
        <div class="mb-3 border-b border-edge pb-3">
          <h1 id="page-heading" tabindex="-1" class="text-lg font-bold text-ink">AI Tutor Chat</h1>
          <p class="text-xs text-muted">Answers cite your curriculum library and generate quizzes on demand.</p>
        </div>
        <ChatMessageList messages={messages} sending={sending()} activeTool={activeTool()} onPickPrompt={(p) => { setDraft(p); void sendMessage(); }} />
        <ChatComposer draft={draft()} sending={sending()} onDraft={setDraft} onSend={(e) => void sendMessage(e)} />
      </section>
      <ConfirmDialog open={del.targetId() !== null} title="Delete Conversation?" message="This permanently removes the saved chat thread and its messages." busy={del.deleting()} onCancel={() => del.setTargetId(null)} onConfirm={() => void del.confirm()} />
    </div>
  );
}
