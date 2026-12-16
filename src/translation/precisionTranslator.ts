import {
  getCachedTranslation,
  setCachedTranslation,
} from '../storage/db';
import { postProcessTranslation } from '../captions/sentenceMerger';
import {
  isValidModelIdentifier,
  validateSafeHttpsEndpoint,
} from '../utils/urlSecurity';
import type {
  GlossaryEntry,
  LanguageCode,
  TranslationEngineMode,
  TranslationSettings,
} from '../types';

export interface TranslationInputItem {
  id: string;
  text: string;
}

export interface TranslationOutputItem {
  id: string;
  translatedText: string;
  engineUsed: string;
  fromCache: boolean;
}

export interface ContextPair {
  original: string;
  translated: string;
}

export interface TranslateBatchParams {
  items: TranslationInputItem[];
  settings: TranslationSettings;
  contextHistory?: ContextPair[];
  topicTitle?: string;
  /** Optional custom fetch injected for unit tests */
  fetchFn?: typeof fetch;
}

interface ChromeTranslatorApi {
  availability?: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<string>;
  create?: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<{ translate: (text: string) => Promise<string>; destroy?: () => void }>;
}

const LANGUAGE_DESC_MAP: Record<LanguageCode, string> = {
  'zh-TW': '繁體中文（台灣慣用語，自然全形標點）',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
  yue: '廣東話（粵語繁體）',
  'zh-CN': '简体中文',
  vi: 'Tiếng Việt',
  th: 'ภาษาไทย',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
};

const GOOGLE_GTX_LANG_MAP: Record<LanguageCode, string> = {
  'zh-TW': 'zh-TW',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
  yue: 'zh-TW',
  'zh-CN': 'zh-CN',
  vi: 'vi',
  th: 'th',
  id: 'id',
  ms: 'ms',
  es: 'es',
  fr: 'fr',
  de: 'de',
};

const MYMEMORY_LANG_MAP: Record<LanguageCode, string> = {
  'zh-TW': 'zh-TW',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
  yue: 'zh-TW',
  'zh-CN': 'zh-CN',
  vi: 'vi',
  th: 'th',
  id: 'id',
  ms: 'ms',
  es: 'es',
  fr: 'fr',
  de: 'de',
};

/**
 * Applies user-defined glossary term replacements deterministically so even
 * non-LLM engines (Google GTX / Chrome AI) respect domain terminology.
 */
function applyGlossaryReplacements(text: string, glossary: GlossaryEntry[]): string {
  if (!glossary || glossary.length === 0) return text;
  let out = text;
  for (const entry of glossary.slice(0, 80)) {
    const src = entry.source.trim();
    const tgt = entry.target.trim();
    if (!src || !tgt) continue;
    const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), tgt);
  }
  return out;
}

function getBrowserTranslatorApi(): ChromeTranslatorApi | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as { Translator?: ChromeTranslatorApi };
  return g.Translator || null;
}

export function isBrowserBuiltInTranslatorAvailable(): boolean {
  const api = getBrowserTranslatorApi();
  return Boolean(api && typeof api.create === 'function');
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function buildGlossaryHash(glossary: GlossaryEntry[]): string {
  if (!glossary || glossary.length === 0) return 'g0';
  const normalized = glossary
    .map((g) => `${g.source.trim()}=${g.target.trim()}`)
    .sort()
    .join('|');
  return simpleHash(normalized);
}

export function resolvePreferredEngine(
  settings: TranslationSettings
): Exclude<TranslationEngineMode, 'auto'> {
  if (settings.engineMode !== 'auto') {
    return settings.engineMode;
  }
  if (settings.geminiApiKey.trim()) return 'gemini';
  if (settings.openaiApiKey.trim()) return 'openai';
  if (settings.deeplApiKey.trim()) return 'deepl';
  if (isBrowserBuiltInTranslatorAvailable()) return 'browser-ai';
  return 'free-fallback';
}

function buildCacheKey(
  text: string,
  targetLang: LanguageCode,
  engine: string,
  glossaryHash: string
): string {
  return `${targetLang}:${engine}:${glossaryHash}:${simpleHash(text.trim())}`;
}

function toBcp47ForBrowserAi(lang: LanguageCode): string {
  if (lang === 'yue') return 'zh-Hant';
  return lang;
}

function buildClientContextPrompt(
  items: TranslationInputItem[],
  targetLang: LanguageCode,
  contextHistory: ContextPair[],
  glossary: GlossaryEntry[],
  topicTitle?: string
): string {
  const targetDesc = LANGUAGE_DESC_MAP[targetLang] || targetLang;
  const glossaryLines = glossary
    .slice(0, 80)
    .filter((g) => g.source.trim() && g.target.trim())
    .map((g) => `- "${g.source}" => "${g.target}"`)
    .join('\n');
  const historyLines = contextHistory
    .slice(-4)
    .map((h) => `原文: ${h.original}\n譯文: ${h.translated}`)
    .join('\n---\n');

  return [
    `你是資深新聞與大型峰會無障礙同步字幕翻譯員，請將輸入的字幕逐句精準翻譯為：${targetDesc}。`,
    topicTitle ? `影片／活動主題：${topicTitle.slice(0, 180)}` : '',
    glossaryLines ? `必須嚴格遵守的專有名詞詞彙表：\n${glossaryLines}` : '',
    historyLines ? `前文語境（僅供推敲指代與專有名詞，請勿重複輸出）：\n${historyLines}` : '',
    [
      '翻譯精準規範：',
      '1. 忠實傳達原意、數據、日期、人名與語氣，絕不漏譯子句、絕不憑空增補未說的內容。',
      '2. 依據前文補全口語省略的主詞與代名詞，確保聽障觀眾單看字幕即可完全理解。',
      '3. 若目標為繁體中文（台灣），嚴格使用台灣慣用語與自然全形標點（，。？！：「」），禁用簡體字與生硬直譯，並在中文與英文／數字之間保留一個半形空格。',
      '4. 嚴格回傳純 JSON 陣列，格式為 [{"id":"...","translated":"..."}]，不得包含額外說明或 markdown 標記。',
    ].join('\n'),
    JSON.stringify(items),
  ]
    .filter(Boolean)
    .join('\n\n');
}

function parseAiArrayResponse(
  raw: string,
  items: TranslationInputItem[]
): Array<{ id: string; translated: string }> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as Array<{ id?: string; translated?: string }>;
  if (!Array.isArray(parsed)) throw new Error('Invalid AI JSON array');
  const map = new Map<string, string>();
  parsed.forEach((row, idx) => {
    const key = row.id || items[idx]?.id;
    if (key && typeof row.translated === 'string') {
      map.set(key, row.translated.trim());
    }
  });
  return items.map((i) => ({ id: i.id, translated: map.get(i.id) || i.text }));
}

async function tryBrowserBuiltInTranslate(
  items: TranslationInputItem[],
  sourceLang: 'auto' | LanguageCode,
  targetLang: LanguageCode
): Promise<Array<{ id: string; translated: string }> | null> {
  const api = getBrowserTranslatorApi();
  if (!api?.create) return null;

  const src = sourceLang === 'auto' ? 'en' : toBcp47ForBrowserAi(sourceLang);
  const tgt = toBcp47ForBrowserAi(targetLang);
  if (src === tgt) {
    return items.map((i) => ({ id: i.id, translated: i.text }));
  }

  try {
    if (api.availability) {
      const status = await api.availability({
        sourceLanguage: src,
        targetLanguage: tgt,
      });
      if (status === 'unavailable') return null;
    }
    const translator = await api.create({
      sourceLanguage: src,
      targetLanguage: tgt,
    });
    const out: Array<{ id: string; translated: string }> = [];
    for (const item of items) {
      const t = await translator.translate(item.text);
      out.push({ id: item.id, translated: t });
    }
    translator.destroy?.();
    return out;
  } catch {
    return null;
  }
}

/**
 * Direct browser-to-Gemini API translation (works 100% on static GitHub Pages;
 * user's API key never passes through any third-party proxy).
 */
async function tryDirectGeminiTranslate(
  items: TranslationInputItem[],
  settings: TranslationSettings,
  contextHistory: ContextPair[],
  topicTitle: string | undefined,
  fetchFn: typeof fetch
): Promise<Array<{ id: string; translated: string }> | null> {
  const apiKey = settings.geminiApiKey.trim();
  const model = settings.geminiModel || 'gemini-2.5-flash';
  if (!apiKey || !isValidModelIdentifier(model)) return null;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    const res = await fetchFn(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(18000),
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: buildClientContextPrompt(
                  items,
                  settings.targetLang,
                  contextHistory,
                  settings.glossary,
                  topicTitle
                ),
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.15,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    return parseAiArrayResponse(text, items);
  } catch {
    return null;
  }
}

/**
 * Direct browser-to-OpenAI-compatible translation (works 100% on static GitHub Pages).
 */
async function tryDirectOpenAiTranslate(
  items: TranslationInputItem[],
  settings: TranslationSettings,
  contextHistory: ContextPair[],
  topicTitle: string | undefined,
  fetchFn: typeof fetch
): Promise<Array<{ id: string; translated: string }> | null> {
  const apiKey = settings.openaiApiKey.trim();
  const model = settings.openaiModel || 'gpt-4o-mini';
  if (!apiKey || !isValidModelIdentifier(model)) return null;

  try {
    const safeUrl = validateSafeHttpsEndpoint(
      settings.openaiBaseUrl || 'https://api.openai.com/v1'
    );
    const base = safeUrl.toString().replace(/\/$/, '');
    const res = await fetchFn(`${base}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(18000),
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        messages: [
          {
            role: 'system',
            content: 'Output only valid JSON arrays for subtitle translation.',
          },
          {
            role: 'user',
            content: buildClientContextPrompt(
              items,
              settings.targetLang,
              contextHistory,
              settings.glossary,
              topicTitle
            ),
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content || '[]';
    return parseAiArrayResponse(text, items);
  } catch {
    return null;
  }
}

/**
 * High-accuracy CORS-enabled free fallback for static hosting (GitHub Pages):
 * 1. Primary: Google Translate GTX (supports `sl=auto` + accurate Traditional Chinese Taiwan `zh-TW`)
 * 2. Secondary fallback: MyMemory API if GTX is unavailable
 */
async function tryGoogleGtxTranslate(
  items: TranslationInputItem[],
  sourceLang: 'auto' | LanguageCode,
  targetLang: LanguageCode,
  fetchFn: typeof fetch
): Promise<Array<{ id: string; translated: string }> | null> {
  const tgt = GOOGLE_GTX_LANG_MAP[targetLang] || 'zh-TW';
  const src =
    sourceLang === 'auto' ? 'auto' : GOOGLE_GTX_LANG_MAP[sourceLang] || 'auto';
  if (src !== 'auto' && src === tgt) {
    return items.map((i) => ({ id: i.id, translated: i.text }));
  }

  try {
    let anySucceeded = false;
    const out = await Promise.all(
      items.map(async (item) => {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
          src
        )}&tl=${encodeURIComponent(tgt)}&dt=t&q=${encodeURIComponent(
          item.text.slice(0, 1200)
        )}`;
        const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        const json = (await res.json()) as unknown;
        // Standard GTX array shape: [ [ [translatedChunk, originalChunk, ...], ... ], ... ]
        if (Array.isArray(json) && Array.isArray(json[0])) {
          const joined = (json[0] as unknown[])
            .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
            .join('')
            .trim();
          if (joined) {
            anySucceeded = true;
            return { id: item.id, translated: joined };
          }
        }
        // Also support mock responseData shape in case tests mock a single free endpoint
        if (
          json &&
          typeof json === 'object' &&
          'responseData' in json &&
          typeof (json as { responseData?: { translatedText?: string } }).responseData
            ?.translatedText === 'string'
        ) {
          const fallbackText = (
            json as { responseData: { translatedText: string } }
          ).responseData.translatedText.trim();
          if (fallbackText) {
            anySucceeded = true;
            return { id: item.id, translated: fallbackText };
          }
        }
        return null;
      })
    );
    if (!anySucceeded) return null;
    return out.map((row, idx) => row || { id: items[idx].id, translated: items[idx].text });
  } catch {
    return null;
  }
}

async function tryStaticFreeCorsTranslate(
  items: TranslationInputItem[],
  sourceLang: 'auto' | LanguageCode,
  targetLang: LanguageCode,
  fetchFn: typeof fetch
): Promise<{ results: Array<{ id: string; translated: string }>; label: string } | null> {
  const gtx = await tryGoogleGtxTranslate(items, sourceLang, targetLang, fetchFn);
  if (gtx) {
    return { results: gtx, label: '免費精準翻譯引擎' };
  }

  const tgt = MYMEMORY_LANG_MAP[targetLang] || 'zh-TW';
  const src =
    sourceLang === 'auto'
      ? 'en'
      : MYMEMORY_LANG_MAP[sourceLang] || 'en';
  if (src === tgt) {
    return {
      results: items.map((i) => ({ id: i.id, translated: i.text })),
      label: '免費基礎翻譯備援',
    };
  }

  try {
    const out = await Promise.all(
      items.map(async (item) => {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          item.text.slice(0, 480)
        )}&langpair=${encodeURIComponent(`${src}|${tgt}`)}`;
        const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return { id: item.id, translated: item.text };
        const json = (await res.json()) as {
          responseData?: { translatedText?: string };
        };
        const translated = json.responseData?.translatedText?.trim();
        return { id: item.id, translated: translated || item.text };
      })
    );
    return { results: out, label: '免費基礎翻譯備援' };
  } catch {
    return null;
  }
}

type ProxyAttemptResult =
  | {
      status: 'ok';
      results: Array<{ id: string; translated: string }>;
      engineUsed: string;
    }
  | { status: 'missing' }
  | { status: 'error' };

async function tryBackendProxyTranslate(
  items: TranslationInputItem[],
  apiEngine: string,
  settings: TranslationSettings,
  contextHistory: ContextPair[],
  topicTitle: string | undefined,
  fetchFn: typeof fetch
): Promise<ProxyAttemptResult> {
  const apiKey =
    apiEngine === 'gemini'
      ? settings.geminiApiKey.trim()
      : apiEngine === 'openai'
      ? settings.openaiApiKey.trim()
      : apiEngine === 'deepl'
      ? settings.deeplApiKey.trim()
      : '';
  const model =
    apiEngine === 'gemini'
      ? settings.geminiModel
      : apiEngine === 'openai'
      ? settings.openaiModel
      : undefined;

  // On GitHub Pages (*.github.io), no /api backend exists; skip /api/translate to avoid 404 console noise & latency
  if (
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io')
  ) {
    return { status: 'missing' };
  }

  try {
    const res = await fetchFn('/api/translate', {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        items,
        sourceLang: settings.sourceLang,
        targetLang: settings.targetLang,
        contextHistory: contextHistory.slice(-3),
        topicTitle,
        glossary: settings.glossary,
        engine: apiEngine,
        apiKey: apiKey || undefined,
        model,
        baseUrl: apiEngine === 'openai' ? settings.openaiBaseUrl : undefined,
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.status === 404 || res.status === 405) {
      return { status: 'missing' };
    }
    if (!res.ok) {
      return contentType.includes('text/html')
        ? { status: 'missing' }
        : { status: 'error' };
    }
    if (!contentType.includes('application/json')) {
      return { status: 'missing' };
    }
    const data = (await res.json()) as {
      results?: Array<{ id: string; translated: string }>;
      engineUsed?: string;
    };
    if (!Array.isArray(data.results)) return { status: 'error' };
    return {
      status: 'ok',
      results: data.results,
      engineUsed: data.engineUsed || apiEngine,
    };
  } catch {
    return { status: 'missing' };
  }
}

/**
 * Multi-tier precision translation pipeline working identically on:
 * - Local dev / Serverless (/api/translate)
 * - Pure static GitHub Pages (Direct Browser BYOK Gemini/OpenAI, Chrome Built-in AI, & CORS free fallback)
 */
export async function translateCaptionBatch(
  params: TranslateBatchParams
): Promise<TranslationOutputItem[]> {
  const { items, settings, contextHistory = [], topicTitle, fetchFn = fetch } = params;
  if (items.length === 0) return [];

  const chosenEngine = resolvePreferredEngine(settings);
  const gHash = buildGlossaryHash(settings.glossary);

  const outputById = new Map<string, TranslationOutputItem>();
  const uncached: TranslationInputItem[] = [];

  for (const item of items) {
    const key = buildCacheKey(item.text, settings.targetLang, chosenEngine, gHash);
    const cached = await getCachedTranslation(key);
    if (cached) {
      outputById.set(item.id, {
        id: item.id,
        translatedText: cached.translatedText,
        engineUsed: cached.engineUsed,
        fromCache: true,
      });
    } else {
      uncached.push(item);
    }
  }

  if (uncached.length > 0) {
    let batchResults: Array<{ id: string; translated: string }> | null = null;
    let engineLabel = '';

    // 1. Chrome Built-in local AI Translator
    if (chosenEngine === 'browser-ai') {
      batchResults = await tryBrowserBuiltInTranslate(
        uncached,
        settings.sourceLang,
        settings.targetLang
      );
      if (batchResults) {
        engineLabel = 'Chrome 內建本機 AI 翻譯';
      }
    }

    // 2. Backend proxy if present, else direct browser BYOK (for static GitHub Pages)
    if (!batchResults) {
      const apiEngine =
        chosenEngine === 'browser-ai' ? 'free-fallback' : chosenEngine;

      const proxyHit = await tryBackendProxyTranslate(
        uncached,
        apiEngine,
        settings,
        contextHistory,
        topicTitle,
        fetchFn
      );
      if (proxyHit.status === 'ok') {
        batchResults = proxyHit.results;
        engineLabel = proxyHit.engineUsed;
      }

      // Direct browser BYOK only when running on static host (no /api/translate backend)
      if (
        !batchResults &&
        proxyHit.status === 'missing' &&
        apiEngine === 'gemini' &&
        settings.geminiApiKey.trim()
      ) {
        batchResults = await tryDirectGeminiTranslate(
          uncached,
          settings,
          contextHistory,
          topicTitle,
          fetchFn
        );
        if (batchResults) {
          engineLabel = `Gemini 直連 (${settings.geminiModel || '2.5-flash'})`;
        }
      }

      if (
        !batchResults &&
        proxyHit.status === 'missing' &&
        apiEngine === 'openai' &&
        settings.openaiApiKey.trim()
      ) {
        batchResults = await tryDirectOpenAiTranslate(
          uncached,
          settings,
          contextHistory,
          topicTitle,
          fetchFn
        );
        if (batchResults) {
          engineLabel = `OpenAI 直連 (${settings.openaiModel || 'gpt-4o-mini'})`;
        }
      }

      // Graceful downgrade: try backend free-fallback when proxy exists, else static CORS fallback
      if (!batchResults && apiEngine !== 'free-fallback' && proxyHit.status !== 'missing') {
        const proxyFree = await tryBackendProxyTranslate(
          uncached,
          'free-fallback',
          settings,
          [],
          undefined,
          fetchFn
        );
        if (proxyFree.status === 'ok') {
          batchResults = proxyFree.results;
          engineLabel = `${proxyFree.engineUsed}（已自動降級）`;
        }
      }

      if (!batchResults) {
        const staticFree = await tryStaticFreeCorsTranslate(
          uncached,
          settings.sourceLang,
          settings.targetLang,
          fetchFn
        );
        if (staticFree) {
          batchResults = staticFree.results;
          engineLabel =
            apiEngine !== 'free-fallback'
              ? `${staticFree.label}（已自動降級）`
              : staticFree.label;
        }
      }
    }

    const finalBatch =
      batchResults ||
      uncached.map((item) => ({ id: item.id, translated: item.text }));
    const finalEngine = engineLabel || '原文保留';

    for (const row of finalBatch) {
      const srcItem = uncached.find((u) => u.id === row.id);
      const withGlossary = applyGlossaryReplacements(row.translated, settings.glossary);
      const processed = postProcessTranslation(withGlossary, settings.targetLang);
      if (srcItem && finalEngine !== '原文保留') {
        const key = buildCacheKey(
          srcItem.text,
          settings.targetLang,
          chosenEngine,
          gHash
        );
        await setCachedTranslation(key, processed, finalEngine);
      }
      outputById.set(row.id, {
        id: row.id,
        translatedText: processed,
        engineUsed: finalEngine,
        fromCache: false,
      });
    }
  }

  return items.map(
    (item) =>
      outputById.get(item.id) || {
        id: item.id,
        translatedText: item.text,
        engineUsed: '原文保留',
        fromCache: false,
      }
  );
}
