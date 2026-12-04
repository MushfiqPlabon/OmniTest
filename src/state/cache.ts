const store = new Map<string, { data: unknown; expiresAt: number }>();
const inflight = new Map<string, Promise<unknown>>();
let scopeToken = "";

export function syncCacheScope(token: string | null) {
  const next = token ?? "";
  if (next !== scopeToken) {
    scopeToken = next;
    store.clear();
    inflight.clear();
  }
}

export function invalidateCache(prefix?: string) {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export async function cachedFetch<T>(key: string, fetcher: () => Promise<T>, ttlMs = 30_000): Promise<T> {
  const scoped = `${scopeToken.slice(-12)}:${key}`;
  const hit = store.get(scoped);
  if (hit && hit.expiresAt > Date.now()) return hit.data as T;
  const pending = inflight.get(scoped);
  if (pending) return pending as Promise<T>;
  const req = fetcher()
    .then((data) => {
      store.set(scoped, { data, expiresAt: Date.now() + ttlMs });
      inflight.delete(scoped);
      return data;
    })
    .catch((err) => {
      inflight.delete(scoped);
      throw err;
    });
  inflight.set(scoped, req);
  return req;
}
