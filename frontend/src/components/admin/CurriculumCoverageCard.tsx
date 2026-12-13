import { Layers } from "@lucide/solid";
import { createMemo, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { textCollator } from "@/lib/format";

interface SubjectRow {
  subject: string;
  materials: number;
  quizzes: number;
  prompts: number;
}

function buildCoverage(
  materials: Schemas["MaterialSummaryResponse"][],
  quizzes: Schemas["QuizResponse"][],
  prompts: Schemas["PromptResponse"][],
): SubjectRow[] {
  const map = new Map<string, SubjectRow>();
  const touch = (raw: string) => {
    const key = raw.trim() || "General";
    let row = map.get(key);
    if (!row) {
      row = { subject: key, materials: 0, quizzes: 0, prompts: 0 };
      map.set(key, row);
    }
    return row;
  };
  for (const m of materials) touch(m.subject).materials += 1;
  for (const q of quizzes) touch(q.subject).quizzes += 1;
  for (const p of prompts) touch(p.subject).prompts += 1;
  return Array.from(map.values()).toSorted((a, b) => textCollator.compare(a.subject, b.subject));
}

export function CurriculumCoverageCard(props: {
  materials: Schemas["MaterialSummaryResponse"][];
  quizzes: Schemas["QuizResponse"][];
  prompts: Schemas["PromptResponse"][];
}) {
  const rows = createMemo(() => buildCoverage(props.materials, props.quizzes, props.prompts));

  return (
    <Show when={rows().length > 0}>
      <div class="reading-surface rounded-2xl p-4">
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 class="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Layers class="h-4 w-4 text-accent" /> Curriculum Coverage by Subject
          </h2>
          <span class="text-xs text-muted">{rows().length} active subject(s)</span>
        </div>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <For each={rows()}>
            {(row) => {
              const total = row.materials + row.quizzes + row.prompts;
              const missingQuiz = row.materials > 0 && row.quizzes === 0;
              return (
                <div class="rounded-xl border border-edge bg-surface/70 p-3 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-ink">{row.subject}</span>
                    <Show when={missingQuiz}>
                      <span class="rounded-full bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                        No Quiz
                      </span>
                    </Show>
                  </div>
                  <div class="mt-2 flex h-1.5 overflow-hidden rounded-full bg-edge/60">
                    <div class="bg-brand" style={{ width: `${(row.materials / Math.max(total, 1)) * 100}%` }} />
                    <div class="bg-accent" style={{ width: `${(row.quizzes / Math.max(total, 1)) * 100}%` }} />
                    <div class="bg-ok" style={{ width: `${(row.prompts / Math.max(total, 1)) * 100}%` }} />
                  </div>
                  <p class="mt-2 text-muted">
                    {row.materials} guide · {row.quizzes} quiz · {row.prompts} prompt
                  </p>
                </div>
              );
            }}
          </For>
        </div>
      </div>
    </Show>
  );
}
