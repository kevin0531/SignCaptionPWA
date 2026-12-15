import { describe, expect, it } from 'vitest';
import {
  exportTranscript,
  formatShortClock,
  parseFlexibleTranscriptText,
  parseSubtitleFile,
} from '../src/captions/srtVttParser';
import { describeSpeechError } from '../src/captions/audioVadStreamer';
import type { CaptionSegment } from '../src/types';

describe('srtVttParser', () => {
  it('parses standard SRT files with multi-line cues', () => {
    const srt = `1
00:00:01,500 --> 00:00:04,200
Hello everyone,
welcome to the session.

2
00:00:05,000 --> 00:00:08,500
Sign language matters.
`;
    const cues = parseSubtitleFile(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0].startSec).toBeCloseTo(1.5, 2);
    expect(cues[0].endSec).toBeCloseTo(4.2, 2);
    expect(cues[0].text).toBe('Hello everyone, welcome to the session.');
  });

  it('parses WebVTT files and strips HTML tags', () => {
    const vtt = `WEBVTT

00:01.000 --> 00:03.500 align:center
<b>Live</b> caption test
`;
    const cues = parseSubtitleFile(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0].text).toBe('Live caption test');
    expect(cues[0].startSec).toBe(1);
  });

  it('exports bilingual SRT, VTT, and TXT cleanly', () => {
    const segs: CaptionSegment[] = [
      {
        id: 's1',
        startSec: 1.5,
        endSec: 4.0,
        originalText: 'Welcome everyone.',
        cleanedText: 'Welcome everyone.',
        translatedText: '歡迎大家。',
      },
    ];
    const srt = exportTranscript(segs, 'srt', 'bilingual');
    expect(srt).toContain('00:00:01,500 --> 00:00:04,000');
    expect(srt).toContain('歡迎大家。\nWelcome everyone.');

    const vtt = exportTranscript(segs, 'vtt', 'translated-only');
    expect(vtt).toContain('WEBVTT');
    expect(vtt).toContain('00:00:01.500 --> 00:00:04.000');
    expect(vtt).not.toContain('Welcome everyone.');

    const txt = exportTranscript(segs, 'txt', 'bilingual');
    expect(txt).toBe('[00:01] 歡迎大家。 / Welcome everyone.');
    expect(formatShortClock(3665)).toBe('1:01:05');
  });

  it('parses copied YouTube transcript text (both 2-line and inline timestamp formats)', () => {
    const ytCopied = `0:00
Welcome to the sign language broadcast.
0:06
Today we will cover accessibility tools.
1:02:10 Thank you for watching.`;

    const cues = parseFlexibleTranscriptText(ytCopied);
    expect(cues).toHaveLength(3);
    expect(cues[0].startSec).toBe(0);
    expect(cues[0].endSec).toBe(6);
    expect(cues[0].text).toBe('Welcome to the sign language broadcast.');
    expect(cues[1].startSec).toBe(6);
    expect(cues[2].startSec).toBe(3730);
    expect(cues[2].text).toBe('Thank you for watching.');
  });

  it('classifies fatal vs non-fatal Web Speech errors with actionable zh-TW messages', () => {
    const netErr = describeSpeechError('network');
    expect(netErr.fatal).toBe(true);
    expect(netErr.message).toContain('Gemini API Key');

    const permErr = describeSpeechError('not-allowed');
    expect(permErr.fatal).toBe(true);
    expect(permErr.message).toContain('麥克風權限');

    const quiet = describeSpeechError('no-speech');
    expect(quiet.fatal).toBe(false);
    expect(quiet.message).toContain('耳機');
  });
});
