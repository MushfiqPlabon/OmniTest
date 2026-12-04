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

const STUDENT_NAV: PaletteEntry[] = [
  {
    id: "nav-chat",
    group: "Navigate",
    label: "AI Tutor Chat",
    hint: "Ask curriculum questions or generate quizzes",
    path: "/chat",
  },
  {
    id: "nav-quizzes",
    group: "Navigate",
    label: "Practice Quizzes",
    hint: "Take GED/SAT drills & review answers",
    path: "/quizzes",
  },
  {
    id: "nav-review",
    group: "Navigate",
    label: "Review Deck",
    hint: "Spaced-repetition flashcards for missed questions",
    path: "/review",
  },
  {
    id: "nav-essays",
    group: "Navigate",
    label: "Essay Studio",
    hint: "Write timed essays with AI rubric grading",
    path: "/essays",
  },
  {
    id: "nav-materials",
    group: "Navigate",
    label: "Study Library",
    hint: "Read Markdown & LaTeX curriculum guides",
    path: "/materials",
  },
  {
    id: "nav-analytics",
    group: "Navigate",
    label: "Readiness Analytics",
    hint: "Score trend, what-if simulator & study streak",
    path: "/analytics",
  },
];

const ADMIN_NAV: PaletteEntry[] = [
  {
    id: "nav-admin",
    group: "Navigate",
    label: "Institutional Overview",
    hint: "Cohort KPIs, histogram & calibration matrix",
    path: "/admin",
  },
  {
    id: "nav-students",
    group: "Navigate",
    label: "Enrolled Students",
    hint: "Search roster, inspect essays, toggle access",
    path: "/admin/students",
  },
  {
    id: "nav-curr",
    group: "Navigate",
    label: "Curriculum Manager",
    hint: "Author guides, quizzes, and essay prompts",
    path: "/admin/curriculum",
  },
  {
    id: "nav-rag",
    group: "Navigate",
    label: "RAG Tutor QA",
    hint: "Verify citations & tool calling live",
    path: "/chat",
  },
];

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
