import { Edit3, Trash2, Users } from "@lucide/solid";
import { createSignal, For } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { QuizAttemptsDialog } from "@/components/admin/QuizAttemptsDialog";
import { QuizEditDialog } from "@/components/admin/QuizEditDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";

export function AdminQuizzesPanel(props: {
  items: Schemas["QuizResponse"][];
  userMap?: Map<number, Schemas["UserResponse"]>;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = createSignal<Schemas["QuizResponse"] | null>(null);
  const [viewing, setViewing] = createSignal<Schemas["QuizResponse"] | null>(null);
  const [attempts, setAttempts] = createSignal<Schemas["AttemptSummaryResponse"][]>([]);
  const [loadingAttempts, setLoadingAttempts] = createSignal(false);
  const [deleteTarget, setDeleteTarget] = createSignal<Schemas["QuizResponse"] | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const openAttempts = async (q: Schemas["QuizResponse"]) => {
    setViewing(q);
    setAttempts([]);
    setLoadingAttempts(true);
    try {
      const list = await unwrap(
        api.GET("/api/v1/quizzes/{quiz_id}/attempts", {
          params: { path: { quiz_id: q.id }, query: { limit: 50, offset: 0 } },
        }),
      );
      if (viewing()?.id === q.id) setAttempts(list);
    } catch (err) {
      if (viewing()?.id === q.id) toast.push(errorMessage(err, "Failed to load attempts"), "error");
    } finally {
      if (viewing()?.id === q.id) setLoadingAttempts(false);
    }
  };

  const confirmRemove = async () => {
    const target = deleteTarget();
    if (!target) return;
    setDeleting(true);
    try {
      await unwrap(api.DELETE("/api/v1/quizzes/{quiz_id}", { params: { path: { quiz_id: target.id } } }));
      toast.push("Quiz deleted", "info");
      setDeleteTarget(null);
      props.onChanged();
    } catch (err) {
      toast.push(errorMessage(err, "Delete failed"), "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div class="reading-surface overflow-x-auto rounded-2xl">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-edge text-xs uppercase tracking-wider text-muted">
            <tr>
              <th class="px-4 py-3 font-semibold">Quiz Title</th>
              <th class="px-4 py-3 font-semibold">Subject / Topic</th>
              <th class="px-4 py-3 font-semibold">Difficulty</th>
              <th class="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-edge">
            <For
              each={props.items}
              fallback={
                <tr>
                  <td colspan="4" class="px-4 py-6 text-center text-xs text-muted">
                    No quizzes created yet.
                  </td>
                </tr>
              }
            >
              {(q) => (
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
                        onClick={() => void openAttempts(q)}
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
                        onClick={() => setDeleteTarget(q)}
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
      <QuizEditDialog quiz={editing()} onClose={() => setEditing(null)} onSaved={() => props.onChanged()} />
      <QuizAttemptsDialog
        quiz={viewing()}
        attempts={attempts()}
        userMap={props.userMap}
        loading={loadingAttempts()}
        onClose={() => setViewing(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget())}
        title={`Delete "${deleteTarget()?.title ?? "quiz"}"?`}
        message="This permanently removes the quiz and its questions."
        confirmLabel="Delete"
        busy={deleting()}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmRemove()}
      />
    </>
  );
}
