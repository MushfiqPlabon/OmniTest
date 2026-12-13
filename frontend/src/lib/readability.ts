interface ReadabilityMetrics {
  words: number;
  paragraphs: number;
  avgSentenceLen: number;
  gradeLevel: number;
}

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, "");
  if (clean.length <= 3) return clean.length ? 1 : 0;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

export function analyzeReadability(text: string): ReadabilityMetrics {
  const trimmed = text.trim();
  if (!trimmed) return { words: 0, paragraphs: 0, avgSentenceLen: 0, gradeLevel: 0 };
  const wordList = trimmed.split(/\s+/);
  const words = wordList.length;
  const paragraphs = trimmed.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const sentences = Math.max(1, (trimmed.match(/[.!?]+(?=\s|$)/g) ?? []).length || 1);
  let syllables = 0;
  for (const w of wordList) syllables += countSyllables(w);
  const avgSentenceLen = Math.round((words / sentences) * 10) / 10;
  const fk = 0.39 * (words / sentences) + 11.8 * (syllables / Math.max(1, words)) - 15.59;
  const gradeLevel = Math.max(1, Math.round(fk * 10) / 10);
  return { words, paragraphs, avgSentenceLen, gradeLevel };
}
