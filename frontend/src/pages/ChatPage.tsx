import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, onSettled, refresh } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatMessageList, type DisplayMsg } from "@/components/chat/ChatMessageList";
import { ChatSessionSidebar } from "@/components/chat/ChatSessionSidebar";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

export function ChatPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessionId, setSessionId] = createSignal<number | null>(null);
  const [messages, setMessages] = createSignal<DisplayMsg[]>([]);
  const [draft, setDraft] = createSignal("");
  const [sending, setSending] = createSignal(false);
  let loadSeq = 0;

  onSettled(() => {
    const qPrompt = typeof searchParams.prompt === "string" ? searchParams.prompt : "";
    if (qPrompt.trim()) {
      setDraft(qPrompt);
      setSearchParams({ prompt: undefined });
    }
  });

  const sessions = createMemo(async () => unwrap(api.GET("/api/v1/chat/sessions")));

  const resetThread = () => {
    loadSeq += 1;
    setSessionId(null);
    setMessages([]);
  };

  const openSession = async (id: number) => {
    const seq = ++loadSeq;
    try {
      const detail = await unwrap(
        api.GET("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }),
      );
      if (seq !== loadSeq) return;
      setSessionId(detail.id);
      setMessages(
        (detail.messages ?? []).map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.content })),
      );
    } catch (err) {
      if (seq !== loadSeq) return;
      resetThread();
      void refresh(sessions);
      toast.push(errorMessage(err, "Failed to load conversation"), "error");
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
    const priorHistory =
      activeSessionId !== null
        ? []
        : messages()
            .slice(-40)
            .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
    const msgIdx = messages().length;
    setDraft("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setSending(true);
    try {
      const res = await unwrap(
        api.POST("/api/v1/chat", { body: { message: text, history: priorHistory, session_id: activeSessionId } }),
      );
      setSessionId(res.session_id);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.message, sources: res.sources, tool_calls: res.tool_calls },
      ]);
      void refresh(sessions);
    } catch (err) {
      setMessages((prev) => prev.filter((_, idx) => idx !== msgIdx));
      if (!draft().trim()) setDraft(rawDraft);
      void refresh(sessions);
      toast.push(errorMessage(err, "Tutor request failed"), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div class="grid gap-5 lg:grid-cols-[17rem_1fr]">
      <ChatSessionSidebar
        sessions={sessions}
        activeId={sessionId()}
        onNew={resetThread}
        onSelect={openSession}
        onDelete={(id) => del.setTargetId(id)}
        onRetry={() => void refresh(sessions)}
      />

      <section class="glass-surface flex min-h-[72dvh] flex-col rounded-3xl p-4 sm:p-5">
        <div class="mb-3 flex items-center justify-between border-b border-edge pb-3">
          <div>
            <h1 id="page-heading" tabindex="-1" class="text-lg font-bold text-ink">
              AI Tutor Chat
            </h1>
            <p class="text-xs text-muted">Answers cite your curriculum library and generate quizzes on demand.</p>
          </div>
        </div>

        <ChatMessageList
          messages={messages()}
          sending={sending()}
          onPickPrompt={(p) => {
            setDraft(p);
            void sendMessage();
          }}
        />
        <ChatComposer draft={draft()} sending={sending()} onDraft={setDraft} onSend={(e) => void sendMessage(e)} />
      </section>

      <ConfirmDialog
        open={del.targetId() !== null}
        title="Delete Conversation?"
        message="This permanently removes the saved chat thread and its messages."
        busy={del.deleting()}
        onCancel={() => del.setTargetId(null)}
        onConfirm={() => void del.confirm()}
      />
    </div>
  );
}
