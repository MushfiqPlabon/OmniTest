import { Printer } from "@lucide/solid";
import { createMemo, refresh, Show } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import { StudentSubmissionTabs } from "@/components/admin/StudentSubmissionTabs";
import { GlassDialog } from "@/components/GlassDialog";
import { AsyncBoundary } from "@/components/States";
import { formatShortDate } from "@/lib/format";

type StudentSummary = Pick<Schemas["UserResponse"], "id" | "full_name" | "email" | "created_at" | "is_active">;

function StudentDetailBody(props: {
  userId: number;
  student?: StudentSummary | null;
  toggling: boolean;
  onToggleActive: (userId: number, nextActive: boolean) => void | Promise<void>;
}) {
  const submissions = createMemo(async () => {
    const [attRes, essRes] = await Promise.all([
      unwrap(api.GET("/api/v1/quizzes/attempts", { params: { query: { user_id: props.userId, limit: 100 } } })),
      unwrap(api.GET("/api/v1/essays", { params: { query: { user_id: props.userId, limit: 100 } } })),
    ]);
    return { attempts: attRes.items, essays: essRes.items };
  });

  const fallbackStudent = createMemo(async () => {
    if (props.student) return null;
    return await unwrap(api.GET("/api/v1/auth/users/{user_id}", { params: { path: { user_id: props.userId } } }));
  });

  const info = () => props.student ?? fallbackStudent();
  const handleToggle = async (s: StudentSummary) => {
    await props.onToggleActive(s.id, !s.is_active);
    if (!props.student) void refresh(fallbackStudent);
  };

  return (
    <AsyncBoundary label="Loading student submissions…" rows={3}>
      <div class="space-y-4">
        <Show when={info()} keyed>
          {(s) => (
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-canvas p-3">
              <div>
                <p class="text-xs font-medium text-ink">{s.email}</p>
                <p class="text-[11px] text-muted">Joined {formatShortDate(s.created_at)}</p>
              </div>
              <div class="no-print flex items-center gap-2">
                <button type="button" onClick={() => window.print()} class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink">
                  <Printer class="h-3 w-3" /> Print Report
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={s.is_active ? "true" : "false"}
                  disabled={props.toggling}
                  class={["glass-btn rounded-full px-3 py-1 text-xs font-semibold", s.is_active ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger"]}
                  onClick={() => void handleToggle(s)}
                >
                  {s.is_active ? "Active Account" : "Disabled"}
                </button>
              </div>
            </div>
          )}
        </Show>
        <StudentSubmissionTabs attempts={submissions().attempts} essays={submissions().essays} />
      </div>
    </AsyncBoundary>
  );
}

export function StudentDetailDialog(props: {
  userId: number | null;
  student?: StudentSummary | null;
  toggling: boolean;
  onClose: () => void;
  onToggleActive: (userId: number, nextActive: boolean) => void | Promise<void>;
}) {
  return (
    <GlassDialog
      open={props.userId !== null}
      title={props.student?.full_name ?? (props.userId !== null ? `Student #${props.userId}` : "Student Profile")}
      onClose={() => props.onClose()}
    >
      <Show when={props.userId} keyed>
        {(uid) => <StudentDetailBody userId={uid} student={props.student} toggling={props.toggling} onToggleActive={props.onToggleActive} />}
      </Show>
    </GlassDialog>
  );
}
