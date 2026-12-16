import { api, type Schemas, unwrap } from "@/api/client";
import { INPUT_TAGS } from "@/lib/uiConstants";
import { recordMissedQuestions } from "@/lib/srsDeck";
import { readStorage, scopedStorageKey, writeStorage } from "@/lib/storage";

export interface QuizDraftState {
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  eliminated: Record<string, string[]>;
  elapsed: number;
}

const emptyDraft = (): QuizDraftState => ({ answers: {}, flagged: {}, eliminated: {}, elapsed: 0 });
const keyOf = (quizId: number) => scopedStorageKey(`omnitest_quiz_draft_${quizId}`);
const MCQ_PREFIX_RE = /^([A-Za-z])[.):]/;

export function loadQuizDraft(quizId: number): QuizDraftState {
  const raw = readStorage(keyOf(quizId));
  if (!raw) return emptyDraft();
  try {
    const parsed = JSON.parse(raw) as Partial<QuizDraftState>;
    return {
      answers: parsed.answers ?? {},
      flagged: parsed.flagged ?? {},
      eliminated: parsed.eliminated ?? {},
      elapsed: typeof parsed.elapsed === "number" ? parsed.elapsed : 0,
    };
  } catch {
    return emptyDraft();
  }
}

export function saveQuizDraft(quizId: number, state: QuizDraftState): void {
  const hasData =
    Object.keys(state.answers).length > 0 ||
    Object.keys(state.flagged).length > 0 ||
    Object.keys(state.eliminated).length > 0 ||
    state.elapsed > 0;
  writeStorage(keyOf(quizId), hasData ? JSON.stringify(state) : null);
}

function normalizeAnswer(raw: string, qType: string): string {
  const clean = raw.trim();
  if (qType === "mcq") {
    const m = MCQ_PREFIX_RE.exec(clean);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return clean;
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
  writeStorage(keyOf(quiz.id), null);
  const added = await recordMissedQuestions(quiz, res.details);
  return { res, added };
}

function handleQuizShortcut(
  e: KeyboardEvent,
  opts: {
    questions: () => Schemas["QuestionResponse"][];
    currentIdx: () => number;
    onStep: (delta: number, max: number) => void;
    onFlag: (qid: number) => void;
    onAnswer: (qid: number, val: string) => void;
  },
): void {
  const all = opts.questions();
  const q = all[Math.min(opts.currentIdx(), Math.max(all.length - 1, 0))];
  if (!q) return;
  if (e.key === "ArrowLeft") return opts.onStep(-1, all.length);
  if (e.key === "ArrowRight") return opts.onStep(1, all.length);
  if (e.key.toLowerCase() === "f") return opts.onFlag(q.id);
  if (q.type === "mcq" && ["1", "2", "3", "4"].includes(e.key)) {
    const opt = q.options?.[Number(e.key) - 1];
    if (opt) opts.onAnswer(q.id, opt);
  }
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
    if (!opts.enabled() || (tag && INPUT_TAGS.has(tag))) return;
    handleQuizShortcut(e, opts);
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
