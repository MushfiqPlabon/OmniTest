let activeUserId: number | null = null;

export function setStorageUserScope(userId: number | null): void {
  activeUserId = userId;
}

export function scopedStorageKey(base: string): string {
  return activeUserId !== null ? `${base}_u${activeUserId}` : `${base}_anon`;
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, val: string | null): void {
  try {
    if (val) localStorage.setItem(key, val);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage restrictions.
  }
}

const essayDraftKey = (id: number) => scopedStorageKey(`omnitest_essay_draft_${id}`);

export const loadEssayDraft = (id: number): string => readStorage(essayDraftKey(id)) ?? "";

export const saveEssayDraft = (id: number, val: string): void => writeStorage(essayDraftKey(id), val || null);
