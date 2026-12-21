interface ReadabilityMetrics {
  words: number;
  paragraphs: number;
  avgSentenceLen: number;
  gradeLevel: number;
}

const NON_ALPHA_RE = /[^a-z]/g;
const TAIL_RE = /(?:[^laeiouy]es|ed|[^laeiouy]e)$/;
const LEAD_Y_RE = /^y/;
const VOWELS_RE = /[aeiouy]{1,2}/g;
const PARA_BREAK_RE = /\n\s*\n/;
const SENTENCE_END_RE = /[.!?]+(?=\s|$)/g;
const wordSegmenter = new Intl.Segmenter("en", { granularity: "word" });

export function countWords(text: string): number {
  let n = 0;
  for (const s of wordSegmenter.segment(text)) if (s.isWordLike) n += 1;
  return n;
}

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(NON_ALPHA_RE, "");
  if (clean.length <= 3) return clean.length ? 1 : 0;
  const trimmed = clean.replace(TAIL_RE, "").replace(LEAD_Y_RE, "");
  let n = 0;
  VOWELS_RE.lastIndex = 0;
  while (VOWELS_RE.exec(trimmed)) n += 1;
  return Math.max(1, n);
}

export function analyzeReadability(text: string): ReadabilityMetrics {
  const trimmed = text.trim();
  if (!trimmed) return { words: 0, paragraphs: 0, avgSentenceLen: 0, gradeLevel: 0 };
  let words = 0;
  let syllables = 0;
  for (const seg of wordSegmenter.segment(trimmed)) {
    if (!seg.isWordLike) continue;
    words += 1;
    syllables += countSyllables(seg.segment);
  }
  const sentences = Math.max(1, trimmed.match(SENTENCE_END_RE)?.length ?? 0);
  const paragraphs = trimmed.split(PARA_BREAK_RE).length;
  const avgSentenceLen = Math.round((words / sentences) * 10) / 10;
  const fk = 0.39 * (words / sentences) + 11.8 * (syllables / Math.max(1, words)) - 15.59;
  const gradeLevel = Math.max(1, Math.round(fk * 10) / 10);
  return { words, paragraphs, avgSentenceLen, gradeLevel };
}
