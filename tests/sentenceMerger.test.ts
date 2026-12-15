import { describe, expect, it } from 'vitest';
import {
  cleanFillerWords,
  extractHighlights,
  findActiveSegment,
  mergeCaptionCues,
  normalizeCjkSpacing,
  postProcessTranslation,
} from '../src/captions/sentenceMerger';

describe('sentenceMerger', () => {
  it('merges fragmented cues into natural complete sentences with accurate timing', () => {
    const segments = mergeCaptionCues([
      { id: '1', startSec: 1.0, endSec: 2.1, text: 'Welcome everyone to' },
      { id: '2', startSec: 2.2, endSec: 3.4, text: 'um the 2026 conference.' },
      { id: '3', startSec: 5.5, endSec: 7.0, text: 'Deadline is 5:00 PM.' },
    ]);

    expect(segments).toHaveLength(2);
    expect(segments[0].startSec).toBe(1.0);
    expect(segments[0].endSec).toBe(3.4);
    expect(segments[0].cleanedText).toBe('Welcome everyone to the 2026 conference.');
    expect(segments[1].highlights).toContain('5:00 PM');
  });

  it('normalizes Taiwan Traditional Chinese terminology and CJK-Latin spacing', () => {
    const out = postProcessTranslation('请在手机屏幕上点击设置视频质量100%', 'zh-TW');
    expect(out).toContain('手機');
    expect(out).toContain('螢幕');
    expect(out).toContain('點擊');
    expect(out).toContain('設定');
    expect(out).toContain('影片');
    expect(out).toContain('品質 100%');
  });

  it('adds half-width spaces between Chinese and English/numbers', () => {
    expect(normalizeCjkSpacing('支援13種語言與Gemini翻譯')).toBe(
      '支援 13 種語言與 Gemini 翻譯'
    );
  });

  it('cleans common filler words while retaining core meaning', () => {
    expect(cleanFillerWords('那個，呃，明天下午 3 點開會。')).toContain('明天下午 3 點開會。');
  });

  it('highlights custom keywords and dates/times', () => {
    const found = extractHighlights('重要提醒：請在 12/20 14:30 前完成 100% 報到', [
      '重要',
      '提醒',
    ]);
    expect(found).toContain('重要');
    expect(found).toContain('提醒');
    expect(found).toContain('14:30');
    expect(found).toContain('100%');
  });

  it('finds active segment accurately for current playback clock', () => {
    const segments = mergeCaptionCues([
      { id: '1', startSec: 0, endSec: 4, text: 'First sentence.' },
      { id: '2', startSec: 5, endSec: 9, text: 'Second sentence.' },
    ]);
    expect(findActiveSegment(segments, 2)?.cleanedText).toBe('First sentence.');
    expect(findActiveSegment(segments, 6.5)?.cleanedText).toBe('Second sentence.');
    expect(findActiveSegment(segments, 20)).toBeNull();
  });
});
