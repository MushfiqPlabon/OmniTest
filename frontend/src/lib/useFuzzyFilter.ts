import Fuse from "fuse.js";
import { createMemo } from "solid-js";

export function useFuzzyFilter<T>(
  items: () => T[],
  keys: string[],
  query: () => string,
  opts: { threshold?: number; limit?: number; enabled?: () => boolean } = {},
): () => T[] {
  const active = () => opts.enabled?.() ?? true;
  const fuse = createMemo(() => new Fuse(items(), { keys, threshold: opts.threshold ?? 0.35 }), { lazy: true });
  return createMemo(() => {
    const list = items();
    if (!active()) return list;
    const q = query().trim();
    if (!q) return opts.limit ? list.slice(0, opts.limit) : list;
    const hits = opts.limit ? fuse().search(q, { limit: opts.limit }) : fuse().search(q);
    return hits.map((r) => r.item);
  });
}
