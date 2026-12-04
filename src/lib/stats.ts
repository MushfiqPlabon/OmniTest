import {
  linearRegression,
  linearRegressionLine,
  mean,
  median,
  quantile,
  sampleCorrelation,
  standardDeviation,
  zScore,
} from "simple-statistics";

export interface ScoreStats {
  count: number;
  mean: number | null;
  median: number | null;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  stdDev: number | null;
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export function computeScoreStats(scores: number[]): ScoreStats {
  if (scores.length === 0) return { count: 0, mean: null, median: null, q1: null, q3: null, iqr: null, stdDev: null };
  const sorted = [...scores].sort((a, b) => a - b);
  const q1 = Math.round(quantile(sorted, 0.25));
  const q3 = Math.round(quantile(sorted, 0.75));
  return {
    count: scores.length,
    mean: Math.round(mean(scores)),
    median: Math.round(median(sorted)),
    q1,
    q3,
    iqr: q3 - q1,
    stdDev: scores.length >= 2 ? Math.round(standardDeviation(scores) * 10) / 10 : 0,
  };
}

export function computeRegressionForecast(scores: number[], horizon = 2) {
  if (scores.length < 2) return null;
  const pts: [number, number][] = scores.map((y, i) => [i, y]);
  const reg = linearRegression(pts);
  const line = linearRegressionLine(reg);
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const total = scores.length + horizon;
  const forecastLine = Array.from({ length: total }, (_, i) => clamp(line(i)));
  return {
    slope: Math.round(reg.m * 10) / 10,
    projectedNext: clamp(line(scores.length)),
    forecastLine,
  };
}

export function computeQuizEssayCorrelation(pairs: [number, number][]): number | null {
  if (pairs.length < 2) return null;
  const xs = pairs.map((p) => p[0]);
  const ys = pairs.map((p) => p[1]);
  if (new Set(xs).size < 2 || new Set(ys).size < 2) return null;
  const r = sampleCorrelation(xs, ys);
  return Number.isFinite(r) ? Math.round(r * 100) / 100 : null;
}

export function computeZScores(values: number[]): number[] {
  if (values.length < 3) return values.map(() => 0);
  const avg = mean(values);
  const sd = standardDeviation(values);
  if (sd === 0) return values.map(() => 0);
  return values.map((v) => Math.round(zScore(v, avg, sd) * 100) / 100);
}

export function estimateExamBands(avgPct: number | null) {
  if (avgPct === null) return { ged: null, sat: null, tier: "No Data" };
  const clamped = Math.max(0, Math.min(100, avgPct));
  const ged = Math.round(100 + clamped);
  const sat = Math.round((400 + clamped * 12) / 10) * 10;
  const tier =
    clamped >= 85 ? "Honors Ready" : clamped >= 70 ? "Exam Ready" : clamped >= 55 ? "Developing" : "Needs Focus";
  return { ged, sat, tier };
}

export function computeStudyStreak(isoDates: string[]) {
  if (isoDates.length === 0) return { currentStreak: 0, activeDays: 0 };
  const days = [...new Set(isoDates.map((d) => new Date(d).toISOString().slice(0, 10)))].sort().reverse();
  let streak = 1;
  for (let i = 1; i < days.length; i++) {
    const prev = Date.parse(`${days[i - 1]}T00:00:00Z`);
    const cur = Date.parse(`${days[i]}T00:00:00Z`);
    if (Math.round((prev - cur) / 86400000) === 1) streak++;
    else break;
  }
  return { currentStreak: streak, activeDays: days.length };
}

export const essayPercent = (e: { score: number; max_score: number }): number =>
  e.max_score > 0 ? Math.round((e.score / e.max_score) * 100) : 0;

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return "Never";
  const diffDays = Math.round((Date.parse(iso) - Date.now()) / 86400000);
  if (Math.abs(diffDays) < 1) return "Today";
  if (Math.abs(diffDays) < 30) return rtf.format(diffDays, "day");
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
