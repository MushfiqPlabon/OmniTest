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
  route("nav-analytics", "/analytics", "Analytics", "Readiness Analytics", "Score trend, what-if simulator & study streak"),
];

export const ADMIN_ROUTE_META: RouteMeta[] = [
  route("nav-admin", "/admin", "Overview", "Institutional Overview", "Cohort KPIs, histogram & calibration matrix"),
  route("nav-students", "/admin/students", "Students", "Enrolled Students", "Search roster, inspect work, toggle access"),
  route("nav-curr", "/admin/curriculum", "Curriculum", "Curriculum Manager", "Author guides, quizzes, and prompts"),
  route("nav-rag", "/chat", "RAG Tutor", "RAG Tutor QA", "Verify citations & tool calling live"),
];
