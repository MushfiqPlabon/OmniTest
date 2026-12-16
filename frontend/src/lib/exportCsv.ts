import Papa from "papaparse";
import { downloadUrl } from "@/lib/format";

export function downloadCsv(filename: string, rows: Record<string, string | number | boolean | null>[]) {
  const csv = `\uFEFF${Papa.unparse(rows)}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  downloadUrl(url, filename);
  URL.revokeObjectURL(url);
}
