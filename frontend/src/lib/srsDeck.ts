import { get, set } from "idb-keyval";
import { createSignal } from "solid-js";
import { type Card, createEmptyCard, fsrs, type Grade, Grades, Rating, show_diff_message } from "ts-fsrs";
import type { Schemas } from "@/api/client";
import { scopedStorageKey } from "@/state/storageScope";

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

type DeckMap = Record<string, SrsCardEntry>;
const DECK_BASE = "omnitest_srs_deck_v1";
const deckKey = () => scopedStorageKey(DECK_BASE);
const scheduler = fsrs();
const [dueCount, setDueCount] = createSignal(0);

export { dueCount };

export function resetDueCount(): void {
  setDueCount(0);
}

export const isDue = (c: SrsCardEntry, nowMs = Date.now()) => c.card.due.getTime() <= nowMs;

const normalizeCard = (c: Card): Card => ({
  ...c,
  due: c.due instanceof Date ? c.due : new Date(c.due),
  last_review: c.last_review ? (c.last_review instanceof Date ? c.last_review : new Date(c.last_review)) : undefined,
});

function countDue(map: DeckMap, nowMs = Date.now()): number {
  let count = 0;
  for (const entry of Object.values(map)) {
    if (entry.card.due.getTime() <= nowMs) count += 1;
  }
  return count;
}

async function readDeckMap(): Promise<DeckMap> {
  try {
    const raw = await get<DeckMap | SrsCardEntry[]>(deckKey());
    if (!raw) return {};
    const out: DeckMap = {};
    const entries = Array.isArray(raw) ? raw : Object.values(raw);
    for (const e of entries) out[e.id] = { ...e, card: normalizeCard(e.card) };
    return out;
  } catch {
    return {};
  }
}

export async function loadDeck(): Promise<SrsCardEntry[]> {
  const map = await readDeckMap();
  setDueCount(countDue(map));
  return Object.values(map);
}

async function saveDeckMap(map: DeckMap): Promise<SrsCardEntry[]> {
  setDueCount(countDue(map));
  try {
    await set(deckKey(), map);
  } catch {
    // Ignore storage quota/privacy restrictions.
  }
  return Object.values(map);
}

export async function recordMissedQuestions(
  quiz: { id: number; title: string; subject: string },
  details: Schemas["AttemptDetailItem"][],
): Promise<number> {
  const missed = details.filter((d) => !d.is_correct);
  if (missed.length === 0) return 0;
  const now = new Date();
  const map = await readDeckMap();
  let added = 0;
  for (const m of missed) {
    const id = `${quiz.id}:${m.question_id}`;
    const prev = map[id];
    if (!prev) added += 1;
    const nextCard = prev ? scheduler.next(prev.card, now, Rating.Again).card : createEmptyCard(now);
    map[id] = {
      id,
      quizId: quiz.id,
      quizTitle: quiz.title,
      subject: quiz.subject,
      prompt: m.prompt,
      studentAnswer: m.student_answer,
      correctAnswer: m.correct_answer,
      explanation: m.explanation ?? "",
      card: nextCard,
    };
  }
  await saveDeckMap(map);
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
  const map = await readDeckMap();
  const entry = map[id];
  if (entry) {
    map[id] = { ...entry, card: scheduler.next(entry.card, new Date(), grade).card };
  }
  return saveDeckMap(map);
}

export async function removeDeckCard(id: string): Promise<SrsCardEntry[]> {
  const map = await readDeckMap();
  delete map[id];
  return saveDeckMap(map);
}
