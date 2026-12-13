let activeUserId: number | null = null;

export function setStorageUserScope(userId: number | null): void {
  activeUserId = userId;
}

export function scopedStorageKey(base: string): string {
  return activeUserId !== null ? `${base}_u${activeUserId}` : `${base}_anon`;
}
