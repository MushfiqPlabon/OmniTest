import { Upload } from "@lucide/solid";
import { createSignal, Show } from "solid-js";
import { MarkdownView } from "@/components/MarkdownView";
import { INPUT_CLS } from "@/lib/uiConstants";

export function MaterialContentFields(props: {
  isFileMode: boolean;
  source: string;
  content: string;
  file: File | null;
  onSource: (v: string) => void;
  onContent: (v: string) => void;
  onFile: (f: File | null) => void;
}) {
  const [preview, setPreview] = createSignal(false);

  return (
    <Show
      when={props.isFileMode}
      fallback={
        <>
          <label class="block space-y-1 text-xs font-medium text-ink">
            <span>Source (optional URL or citation)</span>
            <input
              class={INPUT_CLS}
              value={props.source}
              onInput={(e) => props.onSource(e.currentTarget.value)}
            />
          </label>
          <div class="space-y-1 text-xs font-medium text-ink">
            <div class="flex items-center justify-between">
              <span>Markdown / LaTeX Content</span>
              <button
                type="button"
                class="rounded-lg border border-edge bg-surface px-2.5 py-0.5 text-[11px] font-medium text-brand"
                onClick={() => setPreview((v) => !v)}
              >
                {preview() ? "Edit Markdown" : "Live Preview"}
              </button>
            </div>
            <Show
              when={preview()}
              fallback={
                <textarea
                  class={`${INPUT_CLS} min-h-36 font-mono text-xs`}
                  required
                  minlength={10}
                  maxlength={200000}
                  value={props.content}
                  onInput={(e) => props.onContent(e.currentTarget.value)}
                />
              }
            >
              <div class="reading-surface max-h-56 overflow-y-auto rounded-xl p-3 text-xs">
                <Show when={props.content.trim()} fallback={<p class="text-muted">Nothing to preview yet.</p>}>
                  <MarkdownView content={props.content} />
                </Show>
              </div>
            </Show>
          </div>
        </>
      }
    >
      <label class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-edge bg-canvas/60 p-6 text-center text-xs text-muted hover:border-brand">
        <Upload class="h-5 w-5 text-brand" />
        <span>{props.file?.name ?? "Choose a Markdown (.md) or text (.txt) file"}</span>
        <input
          type="file"
          accept=".md,.txt"
          class="sr-only"
          onChange={(e) => props.onFile(e.currentTarget.files?.[0] ?? null)}
        />
      </label>
    </Show>
  );
}
