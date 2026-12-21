import { Ban, CheckCircle2, Eye } from "@lucide/solid";
import { Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { formatRelativeTime, formatShortDate } from "@/lib/format";

export function AdminStudentRow(props: {
  student: Schemas["StudentRosterItem"];
  toggling: boolean;
  onToggleActive: (userId: number, nextActive: boolean) => void;
  onInspect: (userId: number) => void;
}) {
  const s = () => props.student;
  return (
    <tr class="hover:bg-surface/60">
      <td class="px-4 py-3">
        <div class="font-medium text-ink">{s().full_name}</div>
        <div class="text-xs text-muted">{s().email}</div>
      </td>
      <td class="px-4 py-3 text-ink">
        {s().quiz_count}
        <Show when={s().quiz_avg !== null}>
          <span class="ml-1.5 text-xs text-muted">({s().quiz_avg}%)</span>
        </Show>
      </td>
      <td class="px-4 py-3 text-ink">
        {s().essay_count}
        <Show when={s().essay_avg !== null}>
          <span class="ml-1.5 text-xs text-muted">({s().essay_avg}%)</span>
        </Show>
      </td>
      <td class="px-4 py-3">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="font-semibold text-ink">{s().overall_avg !== null ? `${s().overall_avg}%` : "—"}</span>
          <Show when={Math.abs(s().z_score) >= 0.5}>
            <span class="rounded-full bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted">
              z={s().z_score.toFixed(1)}
            </span>
          </Show>
          <Show when={s().at_risk}>
            <span class="rounded-full bg-danger/15 px-2 py-0.5 text-[11px] font-semibold text-danger">At-Risk</span>
          </Show>
        </div>
      </td>
      <td class="px-4 py-3 text-xs text-muted" title={s().last_activity ? formatShortDate(s().last_activity!) : "—"}>
        {formatRelativeTime(s().last_activity)}
      </td>
      <td class="px-4 py-3 text-right">
        <div class="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={props.toggling}
            aria-label={`Toggle active status for ${s().full_name}`}
            onClick={() => props.onToggleActive(s().id, !s().is_active)}
            class={[
              "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium",
              s().is_active ? "border-ok/40 text-ok" : "border-danger/40 text-danger",
            ]}
          >
            {s().is_active ? <CheckCircle2 class="h-3.5 w-3.5" /> : <Ban class="h-3.5 w-3.5" />}
            {s().is_active ? "Active" : "Disabled"}
          </button>
          <button
            type="button"
            aria-label={`Inspect ${s().full_name}`}
            onClick={() => props.onInspect(s().id)}
            class="inline-flex items-center gap-1 rounded-lg border border-edge px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
          >
            <Eye class="h-3.5 w-3.5" /> Details
          </button>
        </div>
      </td>
    </tr>
  );
}
