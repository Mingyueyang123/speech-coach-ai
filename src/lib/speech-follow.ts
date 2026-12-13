import type { TrainingLanguage } from "./types";

export interface SpeechMatch {
  progress: number;
  confidence: number;
  matched: boolean;
}

export function normalizeSpeechText(text: string, language: TrainingLanguage): string {
  const normalized = text.normalize("NFKC").toLocaleLowerCase(language).replace(/[\p{P}\p{S}\s]+/gu, "");
  return language === "en-US" ? normalized.replace(/[^a-z0-9]/g, "") : normalized;
}

function bigrams(value: string): string[] {
  if (value.length < 2) return value ? [value] : [];
  return Array.from({ length: value.length - 1 }, (_, index) => value.slice(index, index + 2));
}

function diceSimilarity(left: string, right: string): number {
  const leftPairs = bigrams(left);
  const rightPairs = bigrams(right);
  if (!leftPairs.length || !rightPairs.length) return 0;
  const remaining = [...rightPairs];
  let overlap = 0;
  for (const pair of leftPairs) {
    const index = remaining.indexOf(pair);
    if (index >= 0) {
      overlap += 1;
      remaining.splice(index, 1);
    }
  }
  return (2 * overlap) / (leftPairs.length + rightPairs.length);
}

export function findSpeechProgress(
  script: string,
  spoken: string,
  language: TrainingLanguage,
  previousProgress = 0,
): SpeechMatch {
  return matchSpeech(normalizeSpeechText(script, language), spoken, language, previousProgress);
}

export function matchSpeech(source: string, spoken: string, language: TrainingLanguage, previousProgress: number): SpeechMatch {
  const heard = normalizeSpeechText(spoken.slice(-160), language);
  const minimum = language === "zh-CN" ? 3 : 5;
  if (source.length < minimum || heard.length < minimum) {
    return { progress: previousProgress, confidence: 0, matched: false };
  }

  const cursor = Math.round(source.length * previousProgress);
  const searchFloor = Math.max(0, cursor - 36);
  const nearby = source.slice(searchFloor, cursor + 180);
  // Short partials can move locally. Require more evidence before skipping lines.
  for (let size = Math.min(36, heard.length); size >= minimum; size -= 1) {
    const needle = heard.slice(-size);
    const reach = size < minimum + 2 ? 12 : size < minimum + 5 ? 60 : 180;
    let index = nearby.indexOf(needle, Math.max(0, cursor - searchFloor - size));
    if (index >= 0 && searchFloor + index <= cursor + reach) {
      index += searchFloor;
      const progress = Math.max(previousProgress, (index + size) / source.length);
      return { progress, confidence: Math.min(1, 0.75 + size / 100), matched: true };
    }
  }

  const longAnchor = language === "zh-CN" ? 10 : 16;
  if (heard.length >= longAnchor) {
    const anchor = heard.slice(-longAnchor);
    const found = source.indexOf(anchor, cursor);
    if (found >= 0 && source.indexOf(anchor, found + 1) < 0) {
      return { progress: (found + longAnchor) / source.length, confidence: .9, matched: true };
    }
  }
  const sampleSize = Math.min(language === "zh-CN" ? 18 : 28, heard.length);
  const sample = heard.slice(-sampleSize);
  const start = Math.max(0, cursor - sampleSize);
  const end = Math.min(source.length - sampleSize, cursor + (sampleSize < longAnchor ? 30 : 180));
  let bestScore = 0;
  let bestIndex = -1;
  for (let index = start; index <= end; index += 1) {
    const score = diceSimilarity(sample, source.slice(index, index + sampleSize));
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  if (bestIndex >= 0 && bestScore >= 0.62 && sampleSize >= minimum + 2) {
    const progress = Math.max(previousProgress, Math.min(1, (bestIndex + sampleSize) / source.length));
    return { progress, confidence: bestScore, matched: true };
  }
  return { progress: previousProgress, confidence: bestScore, matched: false };
}

export function indexScript(script: string, language: TrainingLanguage) {
  let source = "";
  const paragraphs = script.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(text => {
    const start = source.length;
    const offsets: number[] = [];
    let offset = 0;
    for (const char of text) {
      offset += char.length;
      const normalized = normalizeSpeechText(char, language);
      source += normalized;
      for (let i = 0; i < normalized.length; i++) offsets.push(offset);
    }
    return { text, start, end: source.length, offsets };
  });
  return { source, paragraphs };
}

export type ScriptIndex = ReturnType<typeof indexScript>;

export function readingPosition(index: ScriptIndex, progress: number, cues: number) {
  const count = Math.round(progress * index.source.length);
  const paragraph = Math.max(0, index.paragraphs.findIndex(p => p.end >= count));
  const current = index.paragraphs[paragraph];
  const offset = current?.offsets[count - current.start - 1] ?? 0;
  const cue = index.paragraphs.length === cues ? paragraph : progressToSection(progress, cues);
  return { paragraph, offset, cue };
}

export function progressToSection(progress: number, sectionCount: number): number {
  if (sectionCount <= 1) return 0;
  return Math.min(sectionCount - 1, Math.floor(Math.max(0, Math.min(0.999, progress)) * sectionCount));
}
