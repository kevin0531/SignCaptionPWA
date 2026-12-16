import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isSafeMediaUrl,
  isValidModelIdentifier,
  validateSafeHttpsEndpoint,
} from '../src/utils/urlSecurity';
import { handleApiRequest } from '../server/api-router';
import { resolveYoutubeMeta } from '../src/engines/youtubeMetaClient';
import { translateCaptionBatch } from '../src/translation/precisionTranslator';
import { clearTranslationCache } from '../src/storage/db';
import { DEFAULT_APP_SETTINGS } from '../src/types';

describe('Security hardening & static GitHub Pages compatibility', () => {
  beforeEach(async () => {
    await clearTranslationCache();
  });

  it('blocks SSRF targets (loopback, metadata IP, RFC1918, non-HTTPS, credentials)', () => {
    expect(() => validateSafeHttpsEndpoint('http://api.openai.com/v1')).toThrow();
    expect(() => validateSafeHttpsEndpoint('https://127.0.0.1/admin')).toThrow();
    expect(() => validateSafeHttpsEndpoint('https://localhost:8080/api')).toThrow();
    expect(() =>
      validateSafeHttpsEndpoint('https://169.254.169.254/latest/meta-data')
    ).toThrow();
    expect(() => validateSafeHttpsEndpoint('https://192.168.1.1/v1')).toThrow();
    expect(() =>
      validateSafeHttpsEndpoint('https://user:pass@api.openai.com/v1')
    ).toThrow();
    expect(() =>
      validateSafeHttpsEndpoint('https://evil.example/timedtext', ['youtube.com'])
    ).toThrow();

    expect(
      validateSafeHttpsEndpoint('https://api.openai.com/v1').hostname
    ).toBe('api.openai.com');
    expect(
      validateSafeHttpsEndpoint('https://www.youtube.com/api/timedtext', ['youtube.com'])
        .hostname
    ).toBe('www.youtube.com');
  });

  it('rejects unsafe javascript:/data: media URLs and malformed model names', () => {
    expect(isSafeMediaUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeMediaUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeMediaUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeMediaUrl('https://stream.example.com/live.m3u8')).toBe(true);
    expect(isSafeMediaUrl('http://127.0.0.1:5179/live.m3u8')).toBe(true);

    expect(isValidModelIdentifier('gemini-2.5-flash')).toBe(true);
    expect(isValidModelIdentifier('gpt-4o-mini')).toBe(true);
    expect(isValidModelIdentifier('../secret?key=1')).toBe(false);
  });

  it('enforces API payload limits and blocks SSRF baseUrl on /api/translate', async () => {
    const oversizedItems = Array.from({ length: 35 }, (_, i) => ({
      id: `i-${i}`,
      text: 'hello',
    }));
    const overRes = await handleApiRequest(
      new Request('http://127.0.0.1/api/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: oversizedItems,
          sourceLang: 'en',
          targetLang: 'zh-TW',
        }),
      })
    );
    expect(overRes.status).toBe(400);
    expect(overRes.headers.get('x-content-type-options')).toBe('nosniff');

    const ssrfRes = await handleApiRequest(
      new Request('http://127.0.0.1/api/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: [{ id: '1', text: 'test' }],
          sourceLang: 'en',
          targetLang: 'zh-TW',
          engine: 'openai',
          apiKey: 'sk-test',
          baseUrl: 'https://169.254.169.254/latest',
        }),
      })
    );
    expect(ssrfRes.status).toBe(400);
  });

  it('falls back cleanly to noembed metadata on static GitHub Pages (404 /api)', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            title: 'Public Accessibility Stream',
            author_name: 'PTS Sign Channel',
            author_url: 'https://www.youtube.com/@ptssign',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const meta = await resolveYoutubeMeta(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      mockFetch as unknown as typeof fetch
    );
    expect(meta.videoId).toBe('dQw4w9WgXcQ');
    expect(meta.staticHostMode).toBe(true);
    expect(meta.channelName).toBe('PTS Sign Channel');
    expect(meta.channelKey).toBe('yt:https://www.youtube.com/@ptssign');
  });

  it('translates directly via Gemini from browser on static host when /api returns 404', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify([
                        { id: 's1', translated: '靜態網站也能直接翻譯' },
                      ]),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const out = await translateCaptionBatch({
      items: [{ id: 's1', text: 'Static site direct translation works' }],
      settings: {
        ...DEFAULT_APP_SETTINGS.translation,
        engineMode: 'gemini',
        geminiApiKey: 'AIzaDirectTest',
        targetLang: 'zh-TW',
      },
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(out[0].translatedText).toBe('靜態網站也能直接翻譯');
    expect(out[0].engineUsed).toContain('Gemini 直連');
    // Verify API key was passed in header, never leaked in URL query string
    const calledUrl = String(mockFetch.mock.calls[1][0]);
    const calledHeaders = mockFetch.mock.calls[1][1]?.headers as Record<string, string>;
    expect(calledUrl).not.toContain('AIzaDirectTest');
    expect(calledHeaders['x-goog-api-key']).toBe('AIzaDirectTest');
  });

  it('translates accurately via Google GTX CORS fallback with sl=auto & glossary enforcement on static host', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            [
              ['歡迎來到人工智慧手語轉播，請開啟 SignCaption。', 'Welcome to AI sign broadcast, open SignCaption.'],
            ],
            null,
            'en',
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const out = await translateCaptionBatch({
      items: [{ id: 'f1', text: 'Welcome to AI sign broadcast, open SignCaption.' }],
      settings: {
        ...DEFAULT_APP_SETTINGS.translation,
        engineMode: 'free-fallback',
        sourceLang: 'auto',
        targetLang: 'zh-TW',
        glossary: [{ id: 'g1', source: 'SignCaption', target: '手語放大字幕通' }],
      },
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(out[0].translatedText).toBe('歡迎來到人工智慧手語轉播，請開啟手語放大字幕通。');
    expect(out[0].engineUsed).toBe('免費精準翻譯引擎');
    const calledUrl = String(mockFetch.mock.calls[1][0]);
    expect(calledUrl).toContain('translate.googleapis.com/translate_a/single');
    expect(calledUrl).toContain('sl=auto');
    expect(calledUrl).toContain('tl=zh-TW');
  });
});
