import Fuse from "fuse.js";
import { createMemo } from "solid-js";

export function useFuzzyFilter<T>(
  items: () => T[],
  keys: string[],
  query: () => string,
  opts: { threshold?: number; limit?: number; enabled?: () => boolean } = {},
): () => T[] {
  const active = () => opts.enabled?.() ?? true;
  const fuse = createMemo(() => {
    if (!active()) return null;
    return new Fuse(items(), { keys, threshold: opts.threshold ?? 0.35 });
  });
  return createMemo(() => {
    if (!active()) return items();
    const q = query().trim();
    const index = fuse();
    if (!q || !index) return items();
    const hits = opts.limit ? index.search(q, { limit: opts.limit }) : index.search(q);
    return hits.map((r) => r.item);
  });
}
