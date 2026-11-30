import { ArrowRight, Search } from "@lucide/solid";
import Fuse from "fuse.js";
import { createEffect, createMemo, createSignal, For, onCleanup } from "solid-js";
import { GlassDialog } from "@/components/GlassDialog";

interface CommandItem {
  label: string;
  hint: string;
  path: string;
}

const STUDENT_COMMANDS: CommandItem[] = [
  { label: "AI Tutor Chat", hint: "Ask curriculum questions or generate quizzes", path: "/chat" },
  { label: "Practice Quizzes", hint: "Take GED/SAT drills & review answers", path: "/quizzes" },
  { label: "Essay Studio", hint: "Write timed essays with AI rubric grading", path: "/essays" },
  { label: "Study Library", hint: "Read Markdown & LaTeX curriculum guides", path: "/materials" },
  { label: "Readiness Analytics", hint: "Check score trend, regression & study streak", path: "/analytics" },
];

const ADMIN_COMMANDS: CommandItem[] = [
  { label: "Institutional Overview", hint: "Cohort KPIs, median/IQR & readiness tiers", path: "/admin" },
  { label: "Enrolled Students", hint: "Search roster, inspect essays, toggle access", path: "/admin/students" },
  { label: "Curriculum Manager", hint: "Author guides, quizzes, and essay prompts", path: "/admin/curriculum" },
  { label: "RAG Tutor QA", hint: "Verify citations & tool calling live", path: "/chat" },
];

export function CommandPalette(props: {
  open: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onOpenToggle: () => void;
  onNavigate: (path: string) => void;
}) {
  const [query, setQuery] = createSignal("");
  let inputEl: HTMLInputElement | undefined;

  const onKey = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      props.onOpenToggle();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  }

  createEffect(
    () => props.open,
    (isOpen) => {
      if (isOpen) {
        setQuery("");
        queueMicrotask(() => inputEl?.focus());
      }
    },
  );

  const items = () => (props.isAdmin ? ADMIN_COMMANDS : STUDENT_COMMANDS);
  const fuse = createMemo(() => new Fuse(items(), { keys: ["label", "hint"], threshold: 0.4 }));
  const matches = () => {
    const q = query().trim();
    return q
      ? fuse()
          .search(q)
          .map((r) => r.item)
      : items();
  };

  const choose = (path: string) => {
    props.onClose();
    props.onNavigate(path);
  };

  return (
    <GlassDialog open={props.open} title="Quick Jump" onClose={() => props.onClose()}>
      <div class="space-y-3">
        <div class="relative">
          <Search class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            ref={inputEl}
            type="search"
            value={query()}
            aria-label="Jump to workspace section"
            placeholder="Type a destination (e.g. students, quizzes, essays)..."
            onInput={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches()[0]) {
                e.preventDefault();
                choose(matches()[0].path);
              }
            }}
            class="w-full rounded-xl border border-edge bg-canvas py-2 pr-3 pl-9 text-sm text-ink placeholder:text-muted"
          />
        </div>

        <div class="divide-y divide-edge">
          <For each={matches()} fallback={<p class="py-3 text-center text-xs text-muted">No matching commands.</p>}>
            {(item) => (
              <button
                type="button"
                class="flex w-full items-center justify-between gap-2 px-2 py-2.5 text-left text-sm transition-colors hover:bg-canvas"
                onClick={() => choose(item.path)}
              >
                <div>
                  <p class="font-medium text-ink">{item.label}</p>
                  <p class="text-xs text-muted">{item.hint}</p>
                </div>
                <ArrowRight class="h-4 w-4 text-muted" />
              </button>
            )}
          </For>
        </div>
      </div>
    </GlassDialog>
  );
}
