import { Edit3, Trash2 } from "@lucide/solid";
import type { Schemas } from "@/api/client";
import { AdminDataTable } from "@/components/admin/AdminDataTable";

const HEADERS = [
  { label: "Topic" },
  { label: "Subject / Level" },
  { label: "Max Score" },
  { label: "Prompt Excerpt" },
  { label: "Actions", right: true },
] as const;

export function AdminPromptsTable(props: {
  items: Schemas["PromptResponse"][];
  onEdit: (p: Schemas["PromptResponse"]) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <AdminDataTable
      headers={HEADERS}
      items={props.items}
      emptyText="No essay prompts found."
      renderRow={(p) => (
        <tr class="hover:bg-canvas/50">
          <td class="px-4 py-3 font-medium text-ink">{p.topic}</td>
          <td class="px-4 py-3 text-xs text-muted">
            {p.subject} · {p.difficulty}
          </td>
          <td class="px-4 py-3 font-mono text-xs text-ink tabular-nums">{p.rubric.max_score} pts</td>
          <td class="max-w-xs truncate px-4 py-3 text-xs text-muted">{p.prompt_text}</td>
          <td class="px-4 py-3">
            <div class="flex items-center justify-end gap-1">
              <button
                type="button"
                class="rounded-lg p-1.5 text-muted hover:text-ink"
                aria-label={`Edit ${p.topic}`}
                onClick={() => props.onEdit(p)}
              >
                <Edit3 class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                class="rounded-lg p-1.5 text-muted hover:text-danger"
                aria-label={`Delete ${p.topic}`}
                onClick={() => props.onDelete(p.id)}
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </td>
        </tr>
      )}
    />
  );
}
