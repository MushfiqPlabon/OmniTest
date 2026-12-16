import { Edit3, Trash2, Users } from "@lucide/solid";
import { createSignal } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { QuizAttemptsDialog } from "@/components/admin/QuizAttemptsDialog";
import { QuizEditDialog } from "@/components/admin/QuizEditDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/state/toast";
import { useConfirmDelete } from "@/state/useConfirmDelete";

const HEADERS = [
  { label: "Quiz Title" },
  { label: "Subject / Topic" },
  { label: "Difficulty" },
  { label: "Actions", right: true },
] as const;

export function AdminQuizzesPanel(props: { items: Schemas["QuizResponse"][]; onChanged: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = createSignal<Schemas["QuizResponse"] | null>(null);
  const [viewing, setViewing] = createSignal<Schemas["QuizResponse"] | null>(null);

  const del = useConfirmDelete<Schemas["QuizResponse"]>(async (target) => {
    await unwrap(api.DELETE("/api/v1/quizzes/{quiz_id}", { params: { path: { quiz_id: target.id } } }));
    toast.push("Quiz deleted", "info");
    props.onChanged();
  });

  return (
    <>
      <AdminDataTable
        headers={HEADERS}
        items={props.items}
        emptyText="No quizzes created yet."
        renderRow={(q) => (
          <tr class="hover:bg-canvas/50">
            <td class="px-4 py-3 font-medium text-ink">{q.title}</td>
            <td class="px-4 py-3 text-xs text-muted">
              {q.subject} · {q.topic}
            </td>
            <td class="px-4 py-3 text-xs capitalize text-muted">{q.difficulty}</td>
            <td class="px-4 py-3">
              <div class="flex items-center justify-end gap-1">
                <button
                  type="button"
                  class="rounded-lg p-1.5 text-muted hover:text-brand"
                  aria-label={`Attempts for ${q.title}`}
                  onClick={() => setViewing(q)}
                >
                  <Users class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  class="rounded-lg p-1.5 text-muted hover:text-ink"
                  aria-label={`Edit ${q.title}`}
                  onClick={() => setEditing(q)}
                >
                  <Edit3 class="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  class="rounded-lg p-1.5 text-muted hover:text-danger"
                  aria-label={`Delete ${q.title}`}
                  onClick={() => del.setTargetId(q)}
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </td>
          </tr>
        )}
      />
      <QuizEditDialog quiz={editing()} onClose={() => setEditing(null)} onSaved={() => props.onChanged()} />
      <QuizAttemptsDialog quiz={viewing()} onClose={() => setViewing(null)} />
      <ConfirmDialog
        open={del.targetId() !== null}
        title={`Delete "${del.targetId()?.title ?? "quiz"}"?`}
        message="This permanently removes the quiz and its questions."
        busy={del.deleting()}
        onCancel={() => del.setTargetId(null)}
        onConfirm={() => void del.confirm()}
      />
    </>
  );
}
