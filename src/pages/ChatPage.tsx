import { Send } from "@lucide/solid";
import { createMemo, createSignal, refresh } from "solid-js";
import { api, unwrap } from "@/api/client";
import { ChatMessageList, type DisplayMsg } from "@/components/chat/ChatMessageList";
import { ChatSessionSidebar } from "@/components/chat/ChatSessionSidebar";
import { useToast } from "@/state/toast";

export function ChatPage() {
  const toast = useToast();
  const [sessionId, setSessionId] = createSignal<number | null>(null);
  const [messages, setMessages] = createSignal<DisplayMsg[]>([]);
  const [draft, setDraft] = createSignal("");
  const [sending, setSending] = createSignal(false);

  const sessions = createMemo(async () => unwrap(api.GET("/api/v1/chat/sessions")));

  const resetThread = () => {
    setSessionId(null);
    setMessages([]);
  };

  const openSession = async (id: number) => {
    try {
      const detail = await unwrap(
        api.GET("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }),
      );
      setSessionId(detail.id);
      setMessages(
        (detail.messages ?? []).map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.content,
        })),
      );
    } catch (err) {
      resetThread();
      void refresh(sessions);
      toast.push(err instanceof Error ? err.message : "Failed to load conversation", "error");
    }
  };

  const deleteSession = async (id: number) => {
    try {
      await unwrap(api.DELETE("/api/v1/chat/sessions/{session_id}", { params: { path: { session_id: id } } }));
      if (sessionId() === id) resetThread();
      void refresh(sessions);
      toast.push("Conversation deleted", "info");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Failed to delete conversation", "error");
    }
  };

  const sendMessage = async (e?: Event) => {
    e?.preventDefault();
    const text = draft().trim();
    if (!text || sending()) return;
    const priorHistory = messages().map((m) => ({ role: m.role, content: m.content }));
    setDraft("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setSending(true);
    try {
      const res = await unwrap(
        api.POST("/api/v1/chat", { body: { message: text, history: priorHistory, session_id: sessionId() } }),
      );
      setSessionId(res.session_id);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.message, sources: res.sources, tool_calls: res.tool_calls },
      ]);
      void refresh(sessions);
    } catch (err) {
      void refresh(sessions);
      toast.push(err instanceof Error ? err.message : "Tutor request failed", "error");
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
        onDelete={deleteSession}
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

        <ChatMessageList messages={messages()} sending={sending()} />

        <form onSubmit={sendMessage} class="mt-4 flex items-end gap-2 border-t border-edge pt-3">
          <textarea
            rows={2}
            value={draft()}
            onInput={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder="Ask OmniTest Tutor (Enter to send, Shift+Enter for new line)..."
            class="min-h-[2.75rem] flex-1 resize-none rounded-2xl border border-edge bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={sending() || !draft().trim()}
            aria-label="Send message"
            class="glass-btn inline-flex h-11 items-center gap-1.5 rounded-2xl bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-45"
          >
            <Send class="h-4 w-4" />
            <span class="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}
