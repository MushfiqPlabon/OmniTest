export type Difficulty = "easy" | "medium" | "hard";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
export const SUBJECT_SUGGESTIONS = ["math", "science", "reading", "writing", "social_studies"] as const;
export const INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export const INPUT_CLS =
  "w-full rounded-xl border border-edge bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none";

import { createProjection } from "solid-js";

export const DAY_MS = 86_400_000;
const shortDateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
export const textCollator = new Intl.Collator(undefined, { sensitivity: "base" });

export function formatShortDate(iso: string): string {
  return shortDateFmt.format(new Date(iso));
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return "Never";
  const diffDays = Math.round((Date.parse(iso) - Date.now()) / DAY_MS);
  if (Math.abs(diffDays) < 1) return "Today";
  if (Math.abs(diffDays) < 30) return rtf.format(diffDays, "day");
  return shortDateFmt.format(new Date(iso));
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function toPercent(score: number, maxScore: number): number {
  return maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
}

const READINESS_TIERS: readonly { label: string; min: number }[] = [
  { label: "Honors Ready", min: 90 },
  { label: "Exam Ready", min: 75 },
  { label: "Developing", min: 60 },
  { label: "Needs Focus", min: 0 },
];

export function estimateExamBands(avgPct: number | null) {
  if (avgPct === null) return { ged: null, sat: null, tier: "No Data" };
  const clamped = Math.max(0, Math.min(100, avgPct));
  const ged = Math.round(100 + clamped);
  const sat = Math.round((400 + clamped * 12) / 10) * 10;
  const tier = READINESS_TIERS.find((t) => clamped >= t.min)?.label ?? "Needs Focus";
  return { ged, sat, tier };
}

export function nextSortDir<K extends string>(
  curKey: K,
  curDir: "ascending" | "descending",
  nextKey: K,
): "ascending" | "descending" {
  if (curKey === nextKey) return curDir === "ascending" ? "descending" : "ascending";
  return nextKey === "name" ? "ascending" : "descending";
}

export const chatPromptUrl = (prompt: string) => `/chat?prompt=${encodeURIComponent(prompt)}`;
export const pctLabel = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : `${v}%`);

export const slugify = (raw: string, fallback = "item"): string =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || fallback;

export function downloadUrl(url: string, filename: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
}

export function errorMessage(err: unknown, fallback = "Request failed"): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string" && err) return err;
  if (isRecord(err) && typeof err.message === "string" && err.message) return err.message;
  return fallback;
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function createSelectionMap<K extends string | number>(selected: () => K | null | undefined) {
  let prev: K | null | undefined;
  return createProjection<Record<string, boolean>>((draft) => {
    const next = selected();
    if (prev !== null && prev !== undefined && prev !== next) delete draft[String(prev)];
    if (next !== null && next !== undefined) draft[String(next)] = true;
    prev = next;
  }, {});
}
