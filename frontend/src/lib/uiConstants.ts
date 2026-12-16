export type Difficulty = "easy" | "medium" | "hard";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
export const SUBJECT_SUGGESTIONS = ["math", "science", "reading", "writing", "social_studies"] as const;
export const INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export const INPUT_CLS =
  "w-full rounded-xl border border-edge bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none";
