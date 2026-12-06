import { get, set } from "idb-keyval";
import { createSignal } from "solid-js";
import { type Card, createEmptyCard, fsrs, type Grade, Grades, Rating, show_diff_message } from "ts-fsrs";
import type { Schemas } from "@/api/client";
import { scopedStorageKey } from "@/lib/format";

export interface SrsCardEntry {
  id: string;
  quizId: number;
  quizTitle: string;
  subject: string;
  prompt: string;
  studentAnswer: string;
  correctAnswer: string;
  explanation: string;
  card: Card;
}

const DECK_BASE = "omnitest_srs_deck_v1";
const deckKey = () => scopedStorageKey(DECK_BASE);
const scheduler = fsrs();
const [dueCount, setDueCount] = createSignal(0);

export { dueCount };

export function resetDueCount(): void {
  setDueCount(0);
}

const isDue = (c: SrsCardEntry, now = new Date()) => new Date(c.card.due).getTime() <= now.getTime();
const normalizeCard = (c: Card): Card => ({
  ...c,
  due: new Date(c.due),
  last_review: c.last_review ? new Date(c.last_review) : undefined,
});

export async function loadDeck(): Promise<SrsCardEntry[]> {
  try {
    const raw = (await get<SrsCardEntry[]>(deckKey())) ?? [];
    const list = raw.map((e) => ({ ...e, card: normalizeCard(e.card) }));
    setDueCount(list.filter((c) => isDue(c)).length);
    return list;
  } catch {
    return [];
  }
}

async function saveDeck(list: SrsCardEntry[]): Promise<SrsCardEntry[]> {
  setDueCount(list.filter((c) => isDue(c)).length);
  try {
    await set(deckKey(), list);
  } catch {
    // Ignore storage quota/privacy restrictions.
  }
  return list;
}

export async function recordMissedQuestions(
  quiz: { id: number; title: string; subject: string },
  details: Schemas["AttemptDetailItem"][],
): Promise<number> {
  const missed = details.filter((d) => !d.is_correct);
  if (missed.length === 0) return 0;
  const now = new Date();
  const deck = await loadDeck();
  const byId = new Map(deck.map((c) => [c.id, c]));
  let added = 0;
  for (const m of missed) {
    const id = `${quiz.id}:${m.question_id}`;
    const prev = byId.get(id);
    if (!prev) added += 1;
    const nextCard = prev ? scheduler.next(normalizeCard(prev.card), now, Rating.Again).card : createEmptyCard(now);
    byId.set(id, {
      id,
      quizId: quiz.id,
      quizTitle: quiz.title,
      subject: quiz.subject,
      prompt: m.prompt,
      studentAnswer: m.student_answer,
      correctAnswer: m.correct_answer,
      explanation: m.explanation ?? "",
      card: nextCard,
    });
  }
  await saveDeck([...byId.values()]);
  return added;
}

const GRADE_LABEL: Record<Grade, string> = {
  [Rating.Again]: "Again",
  [Rating.Hard]: "Hard",
  [Rating.Good]: "Good",
  [Rating.Easy]: "Easy",
};

export function previewIntervals(card: Card) {
  const now = new Date();
  const preview = scheduler.repeat(normalizeCard(card), now);
  return Grades.map((g) => ({
    grade: g,
    label: GRADE_LABEL[g],
    hint: show_diff_message(preview[g].card.due, now, true),
  }));
}

export async function rateDeckCard(id: string, grade: Grade): Promise<SrsCardEntry[]> {
  const deck = await loadDeck();
  const updated = deck.map((entry) => {
    if (entry.id !== id) return entry;
    const res = scheduler.next(normalizeCard(entry.card), new Date(), grade);
    return { ...entry, card: res.card };
  });
  return saveDeck(updated);
}

export async function removeDeckCard(id: string): Promise<SrsCardEntry[]> {
  const deck = await loadDeck();
  return saveDeck(deck.filter((c) => c.id !== id));
}

export { isDue };
