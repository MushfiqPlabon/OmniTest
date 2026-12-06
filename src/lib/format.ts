export type Difficulty = "easy" | "medium" | "hard";

export const SUBJECT_SUGGESTIONS = ["math", "science", "reading", "writing", "social_studies"] as const;

export const INPUT_CLS =
  "w-full rounded-xl border border-edge bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none";

let activeUserId: number | null = null;

export function setStorageUserScope(userId: number | null): void {
  activeUserId = userId;
}

export function scopedStorageKey(base: string): string {
  return activeUserId !== null ? `${base}_u${activeUserId}` : `${base}_anon`;
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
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

export function meanOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, n) => sum + n, 0) / values.length);
}

export function groupBy<T, K>(items: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = [];
      map.set(key, bucket);
    }
    bucket.push(item);
  }
  return map;
}

export function errorMessage(err: unknown, fallback = "Request failed"): string {
  return err instanceof Error ? err.message : fallback;
}
