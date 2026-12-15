import type { CaptionSegment, LanguageCode, RawCaptionCue } from '../types';

const ZH_FILLERS = /(?:^|[\s，,、])(?:呃+|嗯+|啊+|那個+|就是說|然後呢|對對對|其實就是)(?=[\s，,、。！？!?]|$)/g;
const EN_FILLERS = /\b(?:uh+|um+|er+|ah+|you know|sort of|kind of)\b/gi;

const TW_TERM_NORMALIZATIONS: Array<[RegExp, string]> = [
  [/视频/g, '影片'],
  [/软件/g, '軟體'],
  [/硬件/g, '硬體'],
  [/网络/g, '網路'],
  [/信息/g, '資訊'],
  [/程序/g, '程式'],
  [/屏幕/g, '螢幕'],
  [/鼠标/g, '滑鼠'],
  [/点击/g, '點擊'],
  [/设置/g, '設定'],
  [/字幕组/g, '字幕組'],
  [/在线/g, '線上'],
  [/手机/g, '手機'],
  [/平板电脑/g, '平板電腦'],
  [/质量/g, '品質'],
  [/优化/g, '最佳化'],
  [/支持/g, '支援'],
  [/默认/g, '預設'],
];

/**
 * Inserts a single half-width space between CJK characters and ASCII alphanumerics
 * for comfortable scanning by Deaf and hard-of-hearing readers.
 */
export function normalizeCjkSpacing(text: string): string {
  return text
    .replace(/([\u4e00-\u9fff\u3400-\u4dbf])([A-Za-z0-9])/g, '$1 $2')
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff\u3400-\u4dbf])/g, '$1 $2')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function normalizeTaiwanTerms(text: string): string {
  let out = text;
  for (const [pattern, replacement] of TW_TERM_NORMALIZATIONS) {
    out = out.replace(pattern, replacement);
  }
  return normalizeCjkSpacing(out);
}

export function cleanFillerWords(text: string): string {
  return text
    .replace(ZH_FILLERS, ' ')
    .replace(EN_FILLERS, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;!?，。！？])/g, '$1')
    .trim();
}

export function extractHighlights(
  text: string,
  customKeywords: string[]
): string[] {
  const found = new Set<string>();
  const lower = text.toLowerCase();

  for (const kw of customKeywords) {
    const trimmed = kw.trim();
    if (!trimmed) continue;
    if (lower.includes(trimmed.toLowerCase())) {
      found.add(trimmed);
    }
  }

  // Highlight explicit times, dates, percentages, and deadlines
  const numericMatches = text.match(
    /(?:\d{1,2}[:：]\d{2}(?:\s*(?:AM|PM|am|pm))?|\d{1,2}\s*[月/]\s*\d{1,2}\s*日?|\d+(?:\.\d+)?%)/g
  );
  if (numericMatches) {
    numericMatches.forEach((m) => found.add(m.trim()));
  }

  return Array.from(found);
}

export interface MergeOptions {
  maxGapSec?: number;
  maxSentenceChars?: number;
  maxDurationSec?: number;
  filterFillers?: boolean;
  customKeywords?: string[];
}

function endsSentence(text: string): boolean {
  return /[.!?。！？…]$/.test(text.trim());
}

/**
 * Reassembles fragmented YouTube / ASR cues into coherent, context-rich sentences
 * while preserving exact start/end timestamps for accurate synchronized captions.
 */
export function mergeCaptionCues(
  rawCues: RawCaptionCue[],
  options: MergeOptions = {}
): CaptionSegment[] {
  const {
    maxGapSec = 0.85,
    maxSentenceChars = 110,
    maxDurationSec = 7.5,
    filterFillers = true,
    customKeywords = [],
  } = options;

  const sorted = [...rawCues]
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  if (sorted.length === 0) return [];

  const merged: CaptionSegment[] = [];
  let bucket: RawCaptionCue[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const startSec = bucket[0].startSec;
    const endSec = Math.max(
      bucket[bucket.length - 1].endSec,
      startSec + 1.0
    );
    const originalText = bucket
      .map((c) => c.text.trim())
      .join(' ')
      .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, '$1$2')
      .replace(/\s{2,}/g, ' ')
      .trim();

    const cleaned = filterFillers
      ? cleanFillerWords(originalText) || originalText
      : originalText;

    merged.push({
      id: `seg-${merged.length + 1}-${Math.round(startSec * 1000)}`,
      startSec,
      endSec,
      originalText,
      cleanedText: normalizeCjkSpacing(cleaned),
      highlights: extractHighlights(cleaned, customKeywords),
    });
    bucket = [];
  };

  for (const cue of sorted) {
    if (bucket.length === 0) {
      bucket.push(cue);
      if (endsSentence(cue.text)) flush();
      continue;
    }

    const prev = bucket[bucket.length - 1];
    const gap = cue.startSec - prev.endSec;
    const projectedDuration = cue.endSec - bucket[0].startSec;
    const projectedLength =
      bucket.reduce((sum, item) => sum + item.text.length, 0) + cue.text.length + 1;

    if (
      gap > maxGapSec ||
      projectedDuration > maxDurationSec ||
      projectedLength > maxSentenceChars
    ) {
      flush();
      bucket.push(cue);
      if (endsSentence(cue.text)) flush();
    } else {
      bucket.push(cue);
      if (endsSentence(cue.text)) flush();
    }
  }
  flush();

  return merged;
}

export function postProcessTranslation(
  translated: string,
  targetLang: LanguageCode
): string {
  const trimmed = translated.trim();
  if (targetLang === 'zh-TW') {
    return normalizeTaiwanTerms(trimmed);
  }
  return normalizeCjkSpacing(trimmed);
}

/**
 * Finds the active caption segment for a given playback time in seconds.
 */
export function findActiveSegment(
  segments: CaptionSegment[],
  currentTimeSec: number
): CaptionSegment | null {
  if (segments.length === 0) return null;
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    if (currentTimeSec >= seg.startSec - 0.08 && currentTimeSec <= seg.endSec + 0.15) {
      return seg;
    }
  }
  return null;
}
