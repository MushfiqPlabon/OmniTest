import { ArrowLeft, Calculator, CheckSquare, MessageSquare, Printer } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, onSettled, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { MarkdownView } from "@/components/MarkdownView";
import { MaterialToc } from "@/components/materials/MaterialToc";
import { SelectionAskPopover } from "@/components/materials/SelectionAskPopover";
import { ExamToolsDrawer } from "@/components/quizzes/ExamToolsDrawer";
import { ReadAloudButton } from "@/components/ReadAloudButton";
import { saveOfflineGuide } from "@/lib/offlineGuides";

interface MaterialReaderProps {
  material: Schemas["MaterialResponse"];
  onBack: () => void;
  actions?: JSX.Element;
}

export function MaterialReader(props: MaterialReaderProps) {
  const navigate = useNavigate();
  const [renderTick, setRenderTick] = createSignal(0);
  const [toolsOpen, setToolsOpen] = createSignal(false);
  let bodyEl: HTMLDivElement | undefined;
  let progressEl: HTMLDivElement | undefined;

  createEffect(
    () => props.material,
    (m) => {
      void saveOfflineGuide(m);
    },
  );

  onSettled(() => {
    if (typeof window === "undefined" || CSS.supports("animation-timeline", "scroll()")) return;
    const syncProgress = () => {
      if (!progressEl) return;
      const total = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / total));
      progressEl.style.transform = `scaleX(${ratio})`;
    };
    window.addEventListener("scroll", syncProgress, { passive: true });
    return () => window.removeEventListener("scroll", syncProgress);
  });

  return (
    <article class="space-y-4">
      <div ref={progressEl} class="reading-progress-bar no-print" />
      <div class="no-print flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          class="glass-btn inline-flex items-center gap-1.5 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
          onClick={() => props.onBack()}
        >
          <ArrowLeft class="h-3.5 w-3.5" /> Back to library
        </button>
        <div class="flex flex-wrap items-center gap-2">
          <ReadAloudButton text={props.material.content} />
          <button
            type="button"
            onClick={() => setToolsOpen(true)}
            class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
          >
            <Calculator class="h-3.5 w-3.5" /> Formulas
          </button>
          <button
            type="button"
            onClick={() =>
              navigate(
                `/chat?prompt=${encodeURIComponent(`Quiz me on "${props.material.title}" (${props.material.subject}).`)}`,
              )
            }
            class="glass-btn inline-flex items-center gap-1 rounded-xl bg-brand px-3 py-1.5 text-xs font-medium text-brand-ink"
          >
            <MessageSquare class="h-3.5 w-3.5" /> Quiz Me on This Guide
          </button>
          <button
            type="button"
            onClick={() => navigate(`/quizzes?subject=${encodeURIComponent(props.material.subject)}`)}
            class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
          >
            <CheckSquare class="h-3.5 w-3.5" /> Subject Quizzes
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            class="glass-btn inline-flex items-center gap-1 rounded-xl border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink"
          >
            <Printer class="h-3.5 w-3.5" /> Print / Save PDF
          </button>
          <Show when={props.actions}>{props.actions}</Show>
        </div>
      </div>

      <div class="grid gap-5 lg:grid-cols-[15rem_1fr]">
        <MaterialToc content={props.material.content} renderTick={renderTick()} />
        <div ref={bodyEl} class="reading-surface space-y-5 rounded-2xl p-6 sm:p-8">
          <header class="space-y-2 border-b border-edge pb-4">
            <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span class="rounded-full bg-brand/15 px-2.5 py-0.5 font-medium text-brand">
                {props.material.subject}
              </span>
              <span>{props.material.topic}</span>
              <span>· {props.material.difficulty}</span>
              <Show when={props.material.source}>
                <span>· Source: {props.material.source}</span>
              </Show>
            </div>
            <h2 class="text-xl font-bold tracking-tight text-ink sm:text-2xl">{props.material.title}</h2>
          </header>
          <MarkdownView content={props.material.content} onRendered={() => setRenderTick((t) => t + 1)} />
        </div>
      </div>

      <SelectionAskPopover container={() => bodyEl} materialTitle={props.material.title} />
      <ExamToolsDrawer open={toolsOpen()} initialTab="formulas" onClose={() => setToolsOpen(false)} />
    </article>
  );
}
