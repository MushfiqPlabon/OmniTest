import { Grid3X3 } from "@lucide/solid";
import { createMemo, For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import type { AttemptRow } from "@/components/admin/adminStats";
import { type Difficulty, meanOrNull } from "@/lib/format";

const DIFFS: Difficulty[] = ["easy", "medium", "hard"];

interface MatrixRow {
  subject: string;
  cells: Record<Difficulty, { avg: number | null; count: number; alert: boolean }>;
}

function buildMatrix(quizzes: Schemas["QuizResponse"][], attempts: AttemptRow[]): MatrixRow[] {
  const byQuiz = new Map(quizzes.map((q) => [q.id, q]));
  const map = new Map<string, Record<Difficulty, number[]>>();
  for (const a of attempts) {
    const q = byQuiz.get(a.quiz_id);
    const subject = (q?.subject ?? a.quiz_subject ?? "general").trim() || "general";
    const diff = (DIFFS.includes(q?.difficulty as Difficulty) ? q?.difficulty : "medium") as Difficulty;
    const row = map.get(subject) ?? { easy: [], medium: [], hard: [] };
    row[diff].push(a.percentage);
    map.set(subject, row);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subject, buckets]) => {
      const cell = (d: Difficulty) => {
        const vals = buckets[d];
        const avg = meanOrNull(vals);
        if (avg === null) return { avg: null, count: 0, alert: false };
        const alert = (d === "easy" && avg < 60) || (d === "hard" && avg > 90);
        return { avg, count: vals.length, alert };
      };
      return { subject, cells: { easy: cell("easy"), medium: cell("medium"), hard: cell("hard") } };
    });
}

export function DifficultyMatrixCard(props: { quizzes: Schemas["QuizResponse"][]; attempts: AttemptRow[] }) {
  const rows = createMemo(() => buildMatrix(props.quizzes, props.attempts));

  return (
    <Show when={rows().length > 0}>
      <div class="reading-surface overflow-x-auto rounded-2xl p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 class="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Grid3X3 class="h-4 w-4 text-accent" /> Subject × Difficulty Calibration Matrix
          </h3>
          <span class="text-xs text-muted">Flags Easy &lt;60% or Hard &gt;90% for difficulty review</span>
        </div>
        <table class="w-full text-left text-xs">
          <thead class="border-b border-edge uppercase text-muted">
            <tr>
              <th class="py-2 pr-3 font-semibold">Subject</th>
              <th class="py-2 px-3 font-semibold">Easy</th>
              <th class="py-2 px-3 font-semibold">Medium</th>
              <th class="py-2 pl-3 font-semibold">Hard</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-edge/70">
            <For each={rows()}>
              {(r) => (
                <tr>
                  <td class="py-2 pr-3 font-semibold capitalize text-ink">{r.subject}</td>
                  <For each={DIFFS}>
                    {(d) => {
                      const c = r.cells[d];
                      return (
                        <td class="py-2 px-3 font-mono tabular-nums">
                          <Show when={c.avg !== null} fallback={<span class="text-muted">—</span>}>
                            <span
                              class={[
                                "rounded-md px-2 py-0.5 font-semibold",
                                c.alert ? "bg-danger/15 text-danger" : "bg-surface text-ink",
                              ]}
                            >
                              {c.avg}% ({c.count})
                            </span>
                          </Show>
                        </td>
                      );
                    }}
                  </For>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </Show>
  );
}
