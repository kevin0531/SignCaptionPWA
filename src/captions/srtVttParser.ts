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
