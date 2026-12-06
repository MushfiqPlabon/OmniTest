import { createSignal } from "solid-js";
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

export interface RouteMeta {
  id: string;
  path: string;
  navLabel: string;
  paletteLabel: string;
  hint: string;
}

const route = (id: string, path: string, navLabel: string, paletteLabel: string, hint: string): RouteMeta => ({
  id,
  path,
  navLabel,
  paletteLabel,
  hint,
});

export const STUDENT_ROUTE_META: RouteMeta[] = [
  route("nav-chat", "/chat", "AI Tutor", "AI Tutor Chat", "Ask curriculum questions or generate quizzes"),
  route("nav-quizzes", "/quizzes", "Quizzes", "Practice Quizzes", "Take GED/SAT drills & review answers"),
  route("nav-review", "/review", "Review", "Review Deck", "Spaced-repetition flashcards for missed questions"),
  route("nav-essays", "/essays", "Essays", "Essay Studio", "Write timed essays with AI rubric grading"),
  route("nav-materials", "/materials", "Study Library", "Study Library", "Read Markdown & LaTeX curriculum guides"),
  route(
    "nav-analytics",
    "/analytics",
    "Analytics",
    "Readiness Analytics",
    "Score trend, what-if simulator & study streak",
  ),
];

export const ADMIN_ROUTE_META: RouteMeta[] = [
  route("nav-admin", "/admin", "Overview", "Institutional Overview", "Cohort KPIs, histogram & calibration matrix"),
  route(
    "nav-students",
    "/admin/students",
    "Students",
    "Enrolled Students",
    "Search roster, inspect essays, toggle access",
  ),
  route(
    "nav-curr",
    "/admin/curriculum",
    "Curriculum",
    "Curriculum Manager",
    "Author guides, quizzes, and essay prompts",
  ),
  route("nav-rag", "/chat", "RAG Tutor", "RAG Tutor QA", "Verify citations & tool calling live"),
];

const toNavEntry = (r: RouteMeta): PaletteEntry => ({
  id: r.id,
  group: "Navigate",
  label: r.paletteLabel,
  hint: r.hint,
  path: r.path,
});

const STUDENT_NAV: PaletteEntry[] = STUDENT_ROUTE_META.map(toNavEntry);
const ADMIN_NAV: PaletteEntry[] = ADMIN_ROUTE_META.map(toNavEntry);

const BUILT_IN_ACTIONS: PaletteEntry[] = [
  {
    id: "act-theme",
    group: "Actions",
    label: "Toggle Color Theme",
    hint: "Cycle system, light, and dark appearance",
    run: cycleColorScheme,
  },
  {
    id: "act-chat",
    group: "Actions",
    label: "New AI Tutor Prompt",
    hint: "Jump directly to AI Tutor composer",
    path: "/chat",
  },
];

const [dynamicEntities, setDynamicEntities] = createSignal<PaletteEntry[]>([]);
const [extraActions, setExtraActions] = createSignal<PaletteEntry[]>([]);

export function registerEntityGroup(prefix: string, items: PaletteEntry[]) {
  setDynamicEntities((prev) => [...prev.filter((i) => !i.id.startsWith(`${prefix}:`)), ...items]);
}

export function registerPaletteAction(item: PaletteEntry) {
  setExtraActions((prev) => [...prev.filter((i) => i.id !== item.id), item]);
}

export function unregisterPaletteAction(id: string) {
  setExtraActions((prev) => prev.filter((i) => i.id !== id));
}

export function clearPaletteRegistry() {
  setDynamicEntities([]);
  setExtraActions([]);
}

export function collectPaletteEntries(isAdmin: boolean): PaletteEntry[] {
  const base = isAdmin ? ADMIN_NAV : STUDENT_NAV;
  return [
    ...base,
    ...BUILT_IN_ACTIONS,
    ...extraActions().filter((a) => !a.adminOnly || isAdmin),
    ...dynamicEntities().filter((e) => !e.adminOnly || isAdmin),
  ];
}
