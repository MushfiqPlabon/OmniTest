import { del, get, set, update } from "idb-keyval";
import { api, type Schemas, unwrap } from "@/api/client";
import { isOnline } from "@/state/network";

const STORE_KEY = "omnitest_offline_guides_v1";
const MAX_CACHED = 30;
const guideKey = (id: number) => `omnitest_offline_guide_${id}`;

async function readIndex(): Promise<Schemas["MaterialSummaryResponse"][]> {
  try {
    return (await get<Schemas["MaterialSummaryResponse"][]>(STORE_KEY)) ?? [];
  } catch {
    return [];
  }
}

export async function saveOfflineGuide(material: Schemas["MaterialResponse"]): Promise<void> {
  const { content: _, ...summary } = material;
  const evicted: number[] = [];
  try {
    await set(guideKey(material.id), material);
    await update<Schemas["MaterialSummaryResponse"][]>(STORE_KEY, (prev) => {
      const next = [summary, ...(prev ?? []).filter((g) => g.id !== material.id)];
      if (next.length > MAX_CACHED) {
        for (const item of next.slice(MAX_CACHED)) evicted.push(item.id);
      }
      return next.slice(0, MAX_CACHED);
    });
    for (const id of evicted) void del(guideKey(id));
  } catch {
    // Ignore storage restrictions.
  }
}

export async function fetchMaterialById(id: number): Promise<Schemas["MaterialResponse"]> {
  try {
    return await unwrap(api.GET("/api/v1/materials/{material_id}", { params: { path: { material_id: id } } }));
  } catch (err) {
    if (!isOnline() || err instanceof TypeError) {
      const hit = await get<Schemas["MaterialResponse"]>(guideKey(id)).catch(() => undefined);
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
      const cached = await readIndex();
      if (cached.length > 0)
        return { items: cached, total: cached.length, page: 1, size: cached.length, pages: 1, offline: true };
    }
    throw err;
  }
}
