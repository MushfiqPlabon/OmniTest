import { createEffect, createSignal, isPending } from "solid-js";
import type { Schemas } from "@/api/client";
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

interface RouteMeta {
  id: string;
  path: string;
  navLabel: string;
  paletteLabel: string;
  hint: string;
}

const route = (id: string, path: string, navLabel: string, paletteLabel: string, hint: string): RouteMeta => ({ id, path, navLabel, paletteLabel, hint });

export const STUDENT_ROUTE_META: RouteMeta[] = [
  route("nav-chat", "/chat", "AI Tutor", "AI Tutor Chat", "Ask curriculum questions or generate quizzes"),
  route("nav-quizzes", "/quizzes", "Quizzes", "Practice Quizzes", "Take GED/SAT drills & review answers"),
  route("nav-review", "/review", "Review", "Review Deck", "Spaced-repetition flashcards for missed questions"),
  route("nav-essays", "/essays", "Essays", "Essay Studio", "Write timed essays with AI rubric grading"),
  route("nav-materials", "/materials", "Study Library", "Study Library", "Read Markdown & LaTeX curriculum guides"),
  route("nav-analytics", "/analytics", "Analytics", "Readiness Analytics", "Score trend, what-if simulator & study streak"),
];

export const ADMIN_ROUTE_META: RouteMeta[] = [
  route("nav-admin", "/admin", "Overview", "Institutional Overview", "Cohort KPIs, histogram & calibration matrix"),
  route("nav-students", "/admin/students", "Students", "Enrolled Students", "Search roster, inspect work, toggle access"),
  route("nav-curr", "/admin/curriculum", "Curriculum", "Curriculum Manager", "Author guides, quizzes, and prompts"),
  route("nav-rag", "/chat", "RAG Tutor", "RAG Tutor QA", "Verify citations & tool calling live"),
];

const toNavEntry = (r: RouteMeta): PaletteEntry => ({ id: r.id, group: "Navigate", label: r.paletteLabel, hint: r.hint, path: r.path });

const STUDENT_NAV: PaletteEntry[] = STUDENT_ROUTE_META.map(toNavEntry);
const ADMIN_NAV: PaletteEntry[] = ADMIN_ROUTE_META.map(toNavEntry);
const BUILT_IN_ACTIONS: PaletteEntry[] = [
  { id: "act-theme", group: "Actions", label: "Toggle Color Theme", hint: "Cycle system/light/dark", run: cycleColorScheme },
  { id: "act-chat", group: "Actions", label: "New AI Tutor Prompt", hint: "Jump to AI Tutor", path: "/chat" },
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
