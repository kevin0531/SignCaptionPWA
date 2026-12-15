import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resolvePreferredEngine,
  translateCaptionBatch,
} from '../src/translation/precisionTranslator';
import { clearTranslationCache } from '../src/storage/db';
import { DEFAULT_APP_SETTINGS, type TranslationSettings } from '../src/types';

describe('precisionTranslator', () => {
  beforeEach(async () => {
    await clearTranslationCache();
  });

  it('prioritizes BYOK engines in auto mode when keys are present', () => {
    const base: TranslationSettings = { ...DEFAULT_APP_SETTINGS.translation };
    expect(resolvePreferredEngine({ ...base, geminiApiKey: 'AIzaTest' })).toBe('gemini');
    expect(resolvePreferredEngine({ ...base, openaiApiKey: 'sk-test' })).toBe('openai');
    expect(resolvePreferredEngine({ ...base, deeplApiKey: 'dl-key:fx' })).toBe('deepl');
  });

  it('sends rolling context and glossary and caches subsequent identical translations', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [{ id: 's1', translated: '歡迎使用手語放大字幕通' }],
          engineUsed: 'Gemini (2.5-flash)',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    const settings: TranslationSettings = {
      ...DEFAULT_APP_SETTINGS.translation,
      engineMode: 'gemini',
      geminiApiKey: 'AIzaTestKey',
      targetLang: 'zh-TW',
      glossary: [{ id: 'g1', source: 'SignCaption', target: '手語放大字幕通' }],
    };

    const first = await translateCaptionBatch({
      items: [{ id: 's1', text: 'Welcome to SignCaption' }],
      settings,
      contextHistory: [{ original: 'Hello', translated: '你好' }],
      topicTitle: 'Accessibility Keynote',
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(first[0].translatedText).toBe('歡迎使用手語放大字幕通');
    expect(first[0].fromCache).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const bodySent = JSON.parse(String(mockFetch.mock.calls[0][1]?.body));
    expect(bodySent.contextHistory).toHaveLength(1);
    expect(bodySent.glossary).toHaveLength(1);
    expect(bodySent.topicTitle).toBe('Accessibility Keynote');

    // Second identical call should hit local cache with zero network requests
    const second = await translateCaptionBatch({
      items: [{ id: 's1', text: 'Welcome to SignCaption' }],
      settings,
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    expect(second[0].fromCache).toBe(true);
    expect(second[0].translatedText).toBe('歡迎使用手語放大字幕通');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('gracefully degrades to free fallback when Tier 1 BYOK request fails', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [{ id: 's2', translated: '備援翻譯結果' }],
            engineUsed: '免費基礎翻譯引擎',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const settings: TranslationSettings = {
      ...DEFAULT_APP_SETTINGS.translation,
      engineMode: 'gemini',
      geminiApiKey: 'bad-key',
      targetLang: 'zh-TW',
    };

    const out = await translateCaptionBatch({
      items: [{ id: 's2', text: 'Fallback test' }],
      settings,
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(out[0].translatedText).toBe('備援翻譯結果');
    expect(out[0].engineUsed).toContain('自動降級');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
