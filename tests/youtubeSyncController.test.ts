import { describe, expect, it } from 'vitest';
import {
  computeSyncCorrection,
  describeYoutubeError,
  isYoutubeEmbedForbiddenError,
} from '../src/engines/youtubeSyncController';
import { extractYoutubeVideoId } from '../server/api-router';

describe('youtubeSyncController & URL parsing', () => {
  it('returns noop when drift is below 0.12s', () => {
    const act = computeSyncCorrection(10.05, 10.0, 1);
    expect(act.kind).toBe('noop');
    expect(act.targetRate).toBe(1);
  });

  it('smoothly nudges playbackRate for moderate drift (0.12s..0.65s)', () => {
    const behind = computeSyncCorrection(10.35, 10.0, 1);
    expect(behind.kind).toBe('rate-adjust');
    expect(behind.targetRate).toBeGreaterThan(1);

    const ahead = computeSyncCorrection(10.0, 10.35, 1);
    expect(ahead.kind).toBe('rate-adjust');
    expect(ahead.targetRate).toBeLessThan(1);
  });

  it('seeks immediately for large drift (> 0.65s)', () => {
    const act = computeSyncCorrection(42.5, 10.0, 1);
    expect(act.kind).toBe('seek');
    expect(act.targetTime).toBe(42.5);
  });

  it('detects YouTube embed forbidden errors (101 / 150) with actionable guidance', () => {
    expect(isYoutubeEmbedForbiddenError(101)).toBe(true);
    expect(isYoutubeEmbedForbiddenError(150)).toBe(true);
    expect(isYoutubeEmbedForbiddenError(100)).toBe(false);
    expect(describeYoutubeError(150)).toContain('分頁擷取模式');
  });

  it('extracts YouTube video IDs from watch, live, youtu.be, and mobile URLs', () => {
    expect(extractYoutubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYoutubeVideoId('https://www.youtube.com/live/dQw4w9WgXcQ?si=123')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYoutubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYoutubeVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYoutubeVideoId('youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ'
    );
    expect(
      extractYoutubeVideoId('推薦影片 https://youtu.be/dQw4w9WgXcQ 大家來看')
    ).toBe('dQw4w9WgXcQ');
    expect(extractYoutubeVideoId('https://example.com/not-youtube')).toBeNull();
  });
});
