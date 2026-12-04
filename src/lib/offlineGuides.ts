import { get, set } from "idb-keyval";
import { api, type Schemas, unwrap } from "@/api/client";
import { cachedFetch } from "@/state/cache";
import { registerEntityGroup } from "@/state/commandRegistry";
import { isOnline } from "@/state/network";

const STORE_KEY = "omnitest_offline_guides_v1";
const MAX_CACHED = 30;

type CachedGuide = Schemas["MaterialResponse"] & {
  savedAt: number;
};

export async function saveOfflineGuide(material: Schemas["MaterialResponse"]): Promise<void> {
  try {
    const existing = (await get<CachedGuide[]>(STORE_KEY)) ?? [];
    const next = [{ ...material, savedAt: Date.now() }, ...existing.filter((g) => g.id !== material.id)].slice(
      0,
      MAX_CACHED,
    );
    await set(STORE_KEY, next);
  } catch {
    // Ignore storage restrictions.
  }
}

export async function listOfflineGuides(): Promise<Schemas["MaterialResponse"][]> {
  try {
    return (await get<CachedGuide[]>(STORE_KEY)) ?? [];
  } catch {
    return [];
  }
}

export async function fetchMaterialsPage(q: Record<string, string | number | undefined>) {
  const hasFilter = Boolean(q.subject || q.difficulty || q.search);
  const run = async () => {
    try {
      const res = await unwrap(api.GET("/api/v1/materials", { params: { query: q } }));
      registerEntityGroup(
        "mat",
        res.items.map((m) => ({
          id: `mat:${m.id}`,
          group: "Jump to Item" as const,
          label: m.title,
          hint: `Guide · ${m.subject} · ${m.topic}`,
          path: `/materials?search=${encodeURIComponent(m.title)}`,
        })),
      );
      return { ...res, offline: false };
    } catch (err) {
      if (!isOnline() || (err instanceof TypeError && !hasFilter)) {
        const cached = await listOfflineGuides();
        if (cached.length > 0)
          return { items: cached, total: cached.length, page: 1, size: cached.length, pages: 1, offline: true };
      }
      throw err;
    }
  };
  return hasFilter ? run() : cachedFetch(`materials:p=${q.page ?? 1}`, run);
}
