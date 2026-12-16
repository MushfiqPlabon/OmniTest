import { scopedStorageKey } from "@/state/storageScope";

const draftKey = (id: number) => scopedStorageKey(`omnitest_essay_draft_${id}`);

export function loadEssayDraft(id: number): string {
  try {
    return localStorage.getItem(draftKey(id)) ?? "";
  } catch {
    return "";
  }
}

export function saveEssayDraft(id: number, val: string): void {
  try {
    if (val) localStorage.setItem(draftKey(id), val);
    else localStorage.removeItem(draftKey(id));
  } catch {
    // Ignore storage restrictions.
  }
}
