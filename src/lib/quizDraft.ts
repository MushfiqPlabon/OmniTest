import { api, type Schemas, unwrap } from "@/api/client";
import { recordMissedQuestions } from "@/lib/srsDeck";
import { cachedFetch, invalidateCache } from "@/state/cache";
import { registerEntityGroup } from "@/state/commandRegistry";

export interface QuizDraftState {
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  eliminated: Record<string, string[]>;
  elapsed: number;
}

const EMPTY_DRAFT: QuizDraftState = { answers: {}, flagged: {}, eliminated: {}, elapsed: 0 };
const keyOf = (quizId: number) => `omnitest_quiz_draft_${quizId}`;

export function loadQuizDraft(quizId: number): QuizDraftState {
  try {
    const raw = localStorage.getItem(keyOf(quizId));
    if (!raw) return { ...EMPTY_DRAFT };
    const parsed = JSON.parse(raw) as Partial<QuizDraftState>;
    return {
      answers: parsed.answers ?? {},
      flagged: parsed.flagged ?? {},
      eliminated: parsed.eliminated ?? {},
      elapsed: typeof parsed.elapsed === "number" ? parsed.elapsed : 0,
    };
  } catch {
    return { ...EMPTY_DRAFT };
  }
}

export function saveQuizDraft(quizId: number, state: QuizDraftState): void {
  try {
    const hasData =
      Object.keys(state.answers).length > 0 ||
      Object.keys(state.flagged).length > 0 ||
      Object.keys(state.eliminated).length > 0 ||
      state.elapsed > 0;
    if (hasData) localStorage.setItem(keyOf(quizId), JSON.stringify(state));
    else localStorage.removeItem(keyOf(quizId));
  } catch {
    // Ignore storage quota/privacy restrictions.
  }
}

export function clearQuizDraft(quizId: number): void {
  try {
    localStorage.removeItem(keyOf(quizId));
  } catch {
    // Ignore storage restrictions.
  }
}

export function withDraftAnswer(d: QuizDraftState, qid: number, val: string): QuizDraftState {
  return { ...d, answers: { ...d.answers, [String(qid)]: val } };
}

export function withDraftFlag(d: QuizDraftState, qid: number): QuizDraftState {
  return { ...d, flagged: { ...d.flagged, [String(qid)]: !d.flagged[String(qid)] } };
}

export function withDraftEliminated(d: QuizDraftState, qid: number, opt: string): QuizDraftState {
  const cur = d.eliminated[String(qid)] ?? [];
  const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt];
  return { ...d, eliminated: { ...d.eliminated, [String(qid)]: next } };
}

function normalizeAnswer(raw: string, qType: string): string {
  const clean = raw.trim();
  return qType === "mcq" && clean.length >= 2 && /[A-Za-z]/.test(clean[0]) && [".", ")", ":"].includes(clean[1])
    ? clean[0].toUpperCase()
    : clean;
}

export async function submitQuizAttempt(
  quiz: Schemas["QuizWithQuestionsResponse"],
  questions: Schemas["QuestionResponse"][],
  answers: Record<string, string>,
) {
  const normalized: Record<string, string> = {};
  for (const q of questions) normalized[String(q.id)] = normalizeAnswer(answers[String(q.id)] ?? "", q.type);
  const res = await unwrap(
    api.POST("/api/v1/quizzes/{quiz_id}/attempt", {
      params: { path: { quiz_id: quiz.id } },
      body: { answers: normalized },
    }),
  );
  clearQuizDraft(quiz.id);
  invalidateCache("analytics:");
  invalidateCache("admin:");
  const added = await recordMissedQuestions(quiz, res.details);
  return { res, added };
}

export async function fetchQuizzesPage(q: Record<string, string | number | undefined>) {
  const hasFilter = Boolean(q.subject || q.difficulty || q.search);
  const run = async () => {
    const res = await unwrap(api.GET("/api/v1/quizzes", { params: { query: q } }));
    registerEntityGroup(
      "quiz",
      res.items.map((item) => ({
        id: `quiz:${item.id}`,
        group: "Jump to Item" as const,
        label: item.title,
        hint: `Quiz · ${item.subject} · ${item.difficulty}`,
        path: `/quizzes?quizId=${item.id}`,
      })),
    );
    return res;
  };
  return hasFilter ? run() : cachedFetch(`quizzes:p=${q.page ?? 1}`, run);
}

export function bindQuizShortcuts(opts: {
  enabled: () => boolean;
  questions: () => Schemas["QuestionResponse"][];
  currentIdx: () => number;
  onStep: (delta: number, max: number) => void;
  onFlag: (qid: number) => void;
  onAnswer: (qid: number, val: string) => void;
}): () => void {
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (!opts.enabled() || (tag && ["INPUT", "TEXTAREA", "SELECT"].includes(tag))) return;
    const all = opts.questions();
    const q = all[Math.min(opts.currentIdx(), Math.max(all.length - 1, 0))];
    if (!q) return;
    if (e.key === "ArrowLeft") opts.onStep(-1, all.length);
    else if (e.key === "ArrowRight") opts.onStep(1, all.length);
    else if (e.key.toLowerCase() === "f") opts.onFlag(q.id);
    else if (/^[1-4]$/.test(e.key) && q.type === "mcq" && q.options?.[Number(e.key) - 1]) {
      opts.onAnswer(q.id, q.options[Number(e.key) - 1]);
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
