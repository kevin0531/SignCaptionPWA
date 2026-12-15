import type { CaptionSegment, RawCaptionCue } from '../types';

function parseTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

export function formatTimestamp(seconds: number, separator: ',' | '.' = ','): string {
  const clamped = Math.max(0, seconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  const safeMs = ms >= 1000 ? 999 : ms;
  return (
    `${String(hrs).padStart(2, '0')}:` +
    `${String(mins).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')}${separator}` +
    `${String(safeMs).padStart(3, '0')}`
  );
}

export function formatShortClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses both .srt and .vtt subtitle files into RawCaptionCue[].
 */
export function parseSubtitleFile(content: string): RawCaptionCue[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '');

  const blocks = normalized.split(/\n{2,}/);
  const cues: RawCaptionCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timeLineIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIndex < 0) continue;

    const timeLine = lines[timeLineIndex];
    const [rawStart, rawEndPart] = timeLine.split('-->');
    if (!rawStart || !rawEndPart) continue;

    const rawEnd = rawEndPart.trim().split(/\s+/)[0];
    const startSec = parseTimestamp(rawStart);
    const endSec = Math.max(parseTimestamp(rawEnd), startSec + 0.5);

    const text = lines
      .slice(timeLineIndex + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (text) {
      cues.push({
        id: `sub-${cues.length + 1}`,
        startSec,
        endSec,
        text,
      });
    }
  }

  return cues;
}

const LINE_TIMESTAMP_ONLY = /^(\d{1,2}:)?\d{1,2}:\d{2}$/;
const LINE_TIMESTAMP_PREFIX = /^((?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/;

/**
 * Parses SRT, VTT, OR copied YouTube transcript text (both 2-line "0:00\nText"
 * and 1-line "0:00 Text" formats) into synchronized RawCaptionCue[].
 */
export function parseFlexibleTranscriptText(raw: string): RawCaptionCue[] {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];

  // 1. Standard SRT / VTT
  if (trimmed.includes('-->')) {
    const standard = parseSubtitleFile(trimmed);
    if (standard.length > 0) return standard;
  }

  // 2. Copied YouTube transcript format (e.g. "0:00\nHello\n0:05\nWorld" or "0:00 Hello")
  const lines = trimmed
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const rawEntries: Array<{ startSec: number; text: string }> = [];
  let pendingStart: number | null = null;
  let pendingTextParts: string[] = [];

  const flushEntry = () => {
    if (pendingStart !== null && pendingTextParts.length > 0) {
      rawEntries.push({
        startSec: pendingStart,
        text: pendingTextParts.join(' ').replace(/\s+/g, ' ').trim(),
      });
    }
    pendingStart = null;
    pendingTextParts = [];
  };

  for (const line of lines) {
    if (LINE_TIMESTAMP_ONLY.test(line)) {
      flushEntry();
      pendingStart = parseTimestamp(line);
      continue;
    }
    const inlineMatch = line.match(LINE_TIMESTAMP_PREFIX);
    if (inlineMatch) {
      flushEntry();
      rawEntries.push({
        startSec: parseTimestamp(inlineMatch[1]),
        text: inlineMatch[2].trim(),
      });
      continue;
    }
    if (pendingStart !== null) {
      pendingTextParts.push(line);
    }
  }
  flushEntry();

  if (rawEntries.length > 0) {
    return rawEntries.map((entry, idx) => {
      const nextStart = rawEntries[idx + 1]?.startSec;
      const endSec =
        typeof nextStart === 'number' && nextStart > entry.startSec
          ? Math.min(nextStart, entry.startSec + 10)
          : entry.startSec + 4;
      return {
        id: `yt-paste-${idx + 1}-${Math.round(entry.startSec * 1000)}`,
        startSec: entry.startSec,
        endSec,
        text: entry.text,
      };
    });
  }

  // 3. Plain lines without timestamps -> assign sequential 4-second windows
  return lines.map((line, idx) => ({
    id: `plain-${idx + 1}`,
    startSec: idx * 4,
    endSec: idx * 4 + 4,
    text: line,
  }));
}

export type ExportFormat = 'srt' | 'vtt' | 'txt';
export type ExportContentMode = 'bilingual' | 'translated-only' | 'original-only';

function buildSegmentLines(
  seg: CaptionSegment,
  mode: ExportContentMode
): string[] {
  const translated = seg.translatedText?.trim() || '';
  const original = seg.cleanedText.trim() || seg.originalText.trim();
  if (mode === 'original-only') return [original];
  if (mode === 'translated-only') return [translated || original];
  if (translated && translated !== original) {
    return [translated, original];
  }
  return [translated || original];
}

export function exportTranscript(
  segments: CaptionSegment[],
  format: ExportFormat,
  mode: ExportContentMode = 'bilingual'
): string {
  if (format === 'txt') {
    return segments
      .map((seg) => {
        const lines = buildSegmentLines(seg, mode);
        return `[${formatShortClock(seg.startSec)}] ${lines.join(' / ')}`;
      })
      .join('\n');
  }

  if (format === 'vtt') {
    const body = segments
      .map((seg) => {
        const lines = buildSegmentLines(seg, mode);
        return `${formatTimestamp(seg.startSec, '.')} --> ${formatTimestamp(
          seg.endSec,
          '.'
        )}\n${lines.join('\n')}`;
      })
      .join('\n\n');
    return `WEBVTT\n\n${body}\n`;
  }

  // SRT
  return (
    segments
      .map((seg, i) => {
        const lines = buildSegmentLines(seg, mode);
        return `${i + 1}\n${formatTimestamp(seg.startSec, ',')} --> ${formatTimestamp(
          seg.endSec,
          ','
        )}\n${lines.join('\n')}`;
      })
      .join('\n\n') + '\n'
  );
}
