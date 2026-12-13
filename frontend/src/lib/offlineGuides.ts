import { get, set } from "idb-keyval";
import { api, type Schemas, unwrap } from "@/api/client";
import { isOnline } from "@/state/network";

const STORE_KEY = "omnitest_offline_guides_v1";
const MAX_CACHED = 30;

async function readCachedGuides(): Promise<Schemas["MaterialResponse"][]> {
  try {
    return (await get<Schemas["MaterialResponse"][]>(STORE_KEY)) ?? [];
  } catch {
    return [];
  }
}

export async function saveOfflineGuide(material: Schemas["MaterialResponse"]): Promise<void> {
  try {
    const existing = await readCachedGuides();
    const next = [material, ...existing.filter((g) => g.id !== material.id)].slice(0, MAX_CACHED);
    await set(STORE_KEY, next);
  } catch {
    // Ignore storage restrictions.
  }
}

export async function fetchMaterialById(id: number): Promise<Schemas["MaterialResponse"]> {
  try {
    return await unwrap(api.GET("/api/v1/materials/{material_id}", { params: { path: { material_id: id } } }));
  } catch (err) {
    if (!isOnline() || err instanceof TypeError) {
      const hit = (await readCachedGuides()).find((g) => g.id === id);
      if (hit) return hit;
    }
    throw err;
  }
}

export async function fetchMaterialsPage(q: Record<string, string | number | undefined>) {
  const hasFilter = Boolean(q.subject || q.difficulty || q.search);
  try {
    const res = await unwrap(api.GET("/api/v1/materials", { params: { query: q } }));
    return { ...res, offline: false };
  } catch (err) {
    if (!isOnline() || (err instanceof TypeError && !hasFilter)) {
      const cached = await readCachedGuides();
      if (cached.length > 0)
        return { items: cached, total: cached.length, page: 1, size: cached.length, pages: 1, offline: true };
    }
    throw err;
  }
}
