import { get, update } from "idb-keyval";
import { createSignal } from "solid-js";
import { type Card, createEmptyCard, fsrs, type Grade, Grades, Rating, show_diff_message } from "ts-fsrs";
import type { Schemas } from "@/api/client";
import { scopedStorageKey } from "@/lib/storage";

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
let cachedKey: string | null = null;
let cachedMap: DeckMap | null = null;

export { dueCount };

export function resetDueCount(): void {
  cachedKey = null;
  cachedMap = null;
  setDueCount(0);
}

export const isDue = (c: SrsCardEntry, nowMs = Date.now()) => c.card.due.getTime() <= nowMs;

function summarizeMap(map: DeckMap): SrsCardEntry[] {
  const list = Object.values(map);
  const nowMs = Date.now();
  let due = 0;
  for (const entry of list) if (entry.card.due.getTime() <= nowMs) due += 1;
  setDueCount(due);
  return list;
}

async function readDeckMap(): Promise<DeckMap> {
  const key = deckKey();
  if (cachedKey === key && cachedMap) return cachedMap;
  try {
    const map = (await get<DeckMap>(key)) ?? {};
    cachedKey = key;
    cachedMap = map;
    return map;
  } catch {
    return {};
  }
}

export async function loadDeck(): Promise<SrsCardEntry[]> {
  return summarizeMap(await readDeckMap());
}

async function mutateDeck(fn: (map: DeckMap) => void): Promise<SrsCardEntry[]> {
  const key = deckKey();
  let nextMap: DeckMap = cachedKey === key && cachedMap ? { ...cachedMap } : {};
  try {
    await update<DeckMap | undefined>(key, (raw) => {
      const map = raw ?? {};
      fn(map);
      nextMap = map;
      return map;
    });
  } catch {
    fn(nextMap);
  }
  cachedKey = key;
  cachedMap = nextMap;
  return summarizeMap(nextMap);
}

export async function recordMissedQuestions(
  quiz: { id: number; title: string; subject: string },
  details: Schemas["AttemptDetailItem"][],
): Promise<number> {
  if (!details.some((d) => !d.is_correct)) return 0;
  const now = new Date();
  let added = 0;
  await mutateDeck((map) => {
    for (const m of details) {
      if (m.is_correct) continue;
      const id = `${quiz.id}:${m.question_id}`;
      const prev = map[id];
      if (!prev) added += 1;
      map[id] = {
        id, quizId: quiz.id, quizTitle: quiz.title, subject: quiz.subject,
        prompt: m.prompt, studentAnswer: m.student_answer, correctAnswer: m.correct_answer,
        explanation: m.explanation ?? "", card: prev ? scheduler.next(prev.card, now, Rating.Again).card : createEmptyCard(now),
      };
    }
  });
  return added;
}

const GRADE_LABEL: Record<Grade, string> = { [Rating.Again]: "Again", [Rating.Hard]: "Hard", [Rating.Good]: "Good", [Rating.Easy]: "Easy" };

export function previewIntervals(card: Card) {
  const now = new Date();
  const preview = scheduler.repeat(card, now);
  return Grades.map((g) => ({ grade: g, label: GRADE_LABEL[g], hint: show_diff_message(preview[g].card.due, now, true) }));
}

export async function rateDeckCard(id: string, grade: Grade): Promise<SrsCardEntry[]> {
  return mutateDeck((map) => {
    const entry = map[id];
    if (entry) map[id] = { ...entry, card: scheduler.next(entry.card, new Date(), grade).card };
  });
}

export async function removeDeckCard(id: string): Promise<SrsCardEntry[]> {
  return mutateDeck((map) => {
    delete map[id];
  });
}
