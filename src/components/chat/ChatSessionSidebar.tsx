import { Plus, Trash2 } from "@lucide/solid";
import { type Accessor, Errored, For, Loading } from "solid-js";
import type { Schemas } from "@/api/client";
import { ErrorBanner } from "@/components/States";

interface SidebarProps {
  sessions: Accessor<Schemas["SessionResponse"][]>;
  activeId: number | null;
  onNew: () => void;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
  onRetry: () => void;
}

export function ChatSessionSidebar(props: SidebarProps) {
  return (
    <aside class="reading-surface flex h-fit flex-col gap-3 rounded-2xl p-4 lg:max-h-[75dvh]">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold text-ink">Saved Sessions</h2>
        <button
          type="button"
          class="glass-btn inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-xs font-medium text-brand-ink"
          onClick={() => props.onNew()}
        >
          <Plus class="h-3.5 w-3.5" />
          New
        </button>
      </div>

      <Errored
        fallback={(err, reset) => (
          <ErrorBanner
            error={err}
            onRetry={() => {
              props.onRetry();
              reset();
            }}
          />
        )}
      >
        <Loading fallback={<p class="text-xs text-muted">Loading threads...</p>}>
          <div class="flex flex-col gap-1 overflow-y-auto">
            <For each={props.sessions()} fallback={<p class="text-xs text-muted">No saved sessions yet.</p>}>
              {(s) => (
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class={[
                      "min-w-0 flex-1 truncate rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors",
                      props.activeId === s.id ? "bg-brand text-brand-ink" : "text-ink hover:bg-canvas",
                    ]}
                    onClick={() => props.onSelect(s.id)}
                  >
                    {s.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete session ${s.title}`}
                    class="rounded-lg p-1.5 text-muted transition-colors hover:text-danger"
                    onClick={() => props.onDelete(s.id)}
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </For>
          </div>
        </Loading>
      </Errored>
    </aside>
  );
}
