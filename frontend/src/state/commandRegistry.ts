import { createEffect, createSignal, isPending } from "solid-js";
import type { Schemas } from "@/api/client";
import { ADMIN_ROUTE_META, type RouteMeta, STUDENT_ROUTE_META } from "@/state/routes";
import { cycleColorScheme } from "@/state/theme";

export interface PaletteEntry {
  id: string;
  group: "Navigate" | "Actions" | "Jump to Item";
  label: string;
  hint: string;
  adminOnly?: boolean;
  path?: string;
  run?: () => void;
}

const toNavEntry = (r: RouteMeta): PaletteEntry => ({ id: r.id, group: "Navigate", label: r.paletteLabel, hint: r.hint, path: r.path });

const STUDENT_NAV: PaletteEntry[] = STUDENT_ROUTE_META.map(toNavEntry);
const ADMIN_NAV: PaletteEntry[] = ADMIN_ROUTE_META.map(toNavEntry);
const BUILT_IN_ACTIONS: PaletteEntry[] = [
  { id: "act-theme", group: "Actions", label: "Toggle Color Theme", hint: "Cycle system/light/dark", run: cycleColorScheme },
  { id: "act-chat", group: "Actions", label: "New AI Tutor Prompt", hint: "Jump to AI Tutor", path: "/chat" },
  { id: "act-billing", group: "Navigate", label: "Plans & Billing", hint: "Usage quotas, Stripe (USD) & SSLCommerz (BDT) plans", path: "/billing" },
  { id: "act-settings", group: "Navigate", label: "Account & 2FA Security", hint: "Email verification, TOTP QR & backup codes", path: "/settings" },
];

const [entityGroups, setEntityGroups] = createSignal<Record<string, PaletteEntry[]>>({});
const [extraActions, setExtraActions] = createSignal<PaletteEntry[]>([]);

function registerEntityGroup(prefix: string, items: PaletteEntry[]) {
  setEntityGroups((prev) => ({ ...prev, [prefix]: items }));
}

export function registerPaletteAction(item: PaletteEntry) {
  setExtraActions((prev) => [...prev.filter((i) => i.id !== item.id), item]);
}

export function unregisterPaletteAction(id: string) {
  setExtraActions((prev) => prev.filter((i) => i.id !== id));
}

export function clearPaletteRegistry() {
  setEntityGroups({});
  setExtraActions([]);
}

export function collectPaletteEntries(isAdmin: boolean): PaletteEntry[] {
  const out: PaletteEntry[] = [...(isAdmin ? ADMIN_NAV : STUDENT_NAV), ...BUILT_IN_ACTIONS];
  for (const a of extraActions()) if (!a.adminOnly || isAdmin) out.push(a);
  for (const group of Object.values(entityGroups())) {
    for (const e of group) if (!e.adminOnly || isAdmin) out.push(e);
  }
  return out;
}

export function usePaletteSync<T>(readReady: () => T, sync: (val: NonNullable<T>) => void) {
  createEffect(
    () => {
      if (isPending(() => readReady())) return null;
      try {
        return readReady() ?? null;
      } catch {
        return null;
      }
    },
    (val) => {
      if (val) sync(val as NonNullable<T>);
    },
  );
}

const syncJump = <T>(prefix: string, items: T[], map: (item: T) => Omit<PaletteEntry, "group">) =>
  registerEntityGroup(prefix, items.map((item) => ({ group: "Jump to Item", ...map(item) })));

export const syncMaterialPalette = (items: Schemas["MaterialSummaryResponse"][]) =>
  syncJump("mat", items, (m) => ({
    id: `mat:${m.id}`,
    label: m.title,
    hint: `Guide · ${m.subject} · ${m.topic}`,
    path: `/materials?materialId=${m.id}`,
  }));

export const syncQuizPalette = (items: Schemas["QuizResponse"][]) =>
  syncJump("quiz", items, (q) => ({
    id: `quiz:${q.id}`,
    label: q.title,
    hint: `Quiz · ${q.subject} · ${q.difficulty}`,
    path: `/quizzes?quizId=${q.id}`,
  }));

export const syncStudentPalette = (users: Schemas["StudentRosterItem"][]) =>
  syncJump("stu", users, (u) => ({
    id: `stu:${u.id}`,
    label: u.full_name,
    hint: `Student · ${u.email}`,
    adminOnly: true,
    path: `/admin/students?search=${encodeURIComponent(u.email)}`,
  }));
