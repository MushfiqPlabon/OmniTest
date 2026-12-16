import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import { ChatSessionSidebar } from "@/components/chat/ChatSessionSidebar";
import { useChatSession } from "@/state/useChatSession";

export function ChatPage() {
  const chat = useChatSession();

  return (
    <div class="grid gap-5 lg:grid-cols-[17rem_1fr]">
      <ChatSessionSidebar
        sessions={chat.sessions}
        activeId={chat.sessionId()}
        onNew={chat.resetThread}
        onSelect={chat.openSession}
        onDelete={(id) => chat.del.setTargetId(id)}
        onRetry={chat.refreshSessions}
      />

      <section class="glass-surface flex min-h-[72dvh] flex-col rounded-3xl p-4 sm:p-5">
        <div class="mb-3 border-b border-edge pb-3">
          <h1 id="page-heading" tabindex="-1" class="text-lg font-bold text-ink">
            AI Tutor Chat
          </h1>
          <p class="text-xs text-muted">Answers cite your curriculum library and generate quizzes on demand.</p>
        </div>
        <ChatMessageList
          messages={chat.messages}
          sending={chat.sending()}
          activeTool={chat.activeTool()}
          onPickPrompt={(p) => {
            chat.setDraft(p);
            void chat.sendMessage();
          }}
        />
        <ChatComposer
          draft={chat.draft()}
          sending={chat.sending()}
          onDraft={chat.setDraft}
          onSend={(e) => void chat.sendMessage(e)}
        />
      </section>
      <ConfirmDialog
        open={chat.del.targetId() !== null}
        title="Delete Conversation?"
        message="This permanently removes the saved chat thread and its messages."
        busy={chat.del.deleting()}
        onCancel={() => chat.del.setTargetId(null)}
        onConfirm={() => void chat.del.confirm()}
      />
    </div>
  );
}
