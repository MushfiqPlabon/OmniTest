import type { Schemas } from "@/api/client";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { MaterialAdminActions } from "@/components/materials/MaterialAdminActions";
import { createSelectionMap } from "@/lib/format";

const HEADERS = [
  { label: "Title" },
  { label: "Subject / Topic" },
  { label: "Difficulty" },
  { label: "Actions", right: true },
] as const;

export function AdminMaterialsTable(props: {
  items: Schemas["MaterialSummaryResponse"][];
  ingestingId: number | null;
  onEdit: (m: Schemas["MaterialSummaryResponse"]) => void;
  onReingest: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  const busy = createSelectionMap(() => props.ingestingId);

  return (
    <AdminDataTable
      headers={HEADERS}
      items={props.items}
      emptyText="No study materials found."
      renderRow={(m) => (
        <tr class="hover:bg-canvas/50">
          <td class="px-4 py-3 font-medium text-ink">{m.title}</td>
          <td class="px-4 py-3 text-xs text-muted">
            {m.subject} · {m.topic}
          </td>
          <td class="px-4 py-3 text-xs capitalize text-muted">{m.difficulty}</td>
          <td class="px-4 py-3">
            <div class="flex justify-end">
              <MaterialAdminActions
                busy={Boolean(busy[String(m.id)])}
                onEdit={() => props.onEdit(m)}
                onReingest={() => props.onReingest(m.id)}
                onDelete={() => props.onDelete(m.id)}
              />
            </div>
          </td>
        </tr>
      )}
    />
  );
}
