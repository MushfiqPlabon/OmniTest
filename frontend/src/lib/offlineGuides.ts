import { get, set } from "idb-keyval";
import { api, type Schemas, unwrap } from "@/api/client";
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

export function syncMaterialPalette(items: Schemas["MaterialResponse"][]) {
  registerEntityGroup(
    "mat",
    items.map((m) => ({
      id: `mat:${m.id}`,
      group: "Jump to Item",
      label: m.title,
      hint: `Guide · ${m.subject} · ${m.topic}`,
      path: `/materials?materialId=${m.id}`,
    })),
  );
}

export function fetchMaterialById(id: number): Promise<Schemas["MaterialResponse"]> {
  return unwrap(api.GET("/api/v1/materials/{material_id}", { params: { path: { material_id: id } } }));
}

export async function fetchMaterialsPage(q: Record<string, string | number | undefined>) {
  const hasFilter = Boolean(q.subject || q.difficulty || q.search);
  try {
    const res = await unwrap(api.GET("/api/v1/materials", { params: { query: q } }));
    return { ...res, offline: false };
  } catch (err) {
    if (!isOnline() || (err instanceof TypeError && !hasFilter)) {
      let cached: Schemas["MaterialResponse"][] = [];
      try {
        cached = (await get<CachedGuide[]>(STORE_KEY)) ?? [];
      } catch {
        cached = [];
      }
      if (cached.length > 0)
        return { items: cached, total: cached.length, page: 1, size: cached.length, pages: 1, offline: true };
    }
    throw err;
  }
}
