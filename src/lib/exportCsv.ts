import Papa from "papaparse";

export function downloadCsv(filename: string, rows: Record<string, string | number | boolean | null>[]) {
  const csv = `\uFEFF${Papa.unparse(rows)}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
