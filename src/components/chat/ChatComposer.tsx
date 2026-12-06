import { Send } from "@lucide/solid";
import { VoiceInputButton } from "@/components/chat/VoiceInputButton";

export function ChatComposer(props: {
  draft: string;
  sending: boolean;
  onDraft: (v: string) => void;
  onSend: (e?: Event) => void;
}) {
  return (
    <form onSubmit={(e) => props.onSend(e)} class="mt-4 flex items-end gap-2 border-t border-edge pt-3">
      <textarea
        rows={2}
        maxlength={4000}
        value={props.draft}
        onInput={(e) => props.onDraft(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            props.onSend();
          }
        }}
        placeholder="Ask OmniTest Tutor (Enter to send, Shift+Enter for new line)…"
        class="min-h-[2.75rem] flex-1 resize-none rounded-2xl border border-edge bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-muted"
      />
      <VoiceInputButton
        disabled={props.sending}
        onTranscript={(text) => props.onDraft(props.draft ? `${props.draft.trimEnd()} ${text}` : text)}
      />
      <button
        type="submit"
        disabled={props.sending || !props.draft.trim()}
        aria-label="Send message"
        class="glass-btn inline-flex h-11 items-center gap-1.5 rounded-2xl bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-45"
      >
        <Send class="h-4 w-4" />
        <span class="hidden sm:inline">Send</span>
      </button>
    </form>
  );
}
