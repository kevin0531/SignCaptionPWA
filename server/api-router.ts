import type {
  GlossaryEntry,
  LanguageCode,
  RawCaptionCue,
  YoutubeCaptionTrackInfo,
} from '../src/types';
import {
  extractYoutubeVideoId,
  isValidModelIdentifier,
  validateSafeHttpsEndpoint,
} from '../src/utils/urlSecurity';

export { extractYoutubeVideoId };

const MAX_TRANSLATE_ITEMS = 30;
const MAX_ITEM_TEXT_CHARS = 2000;
const MAX_GLOSSARY_ITEMS = 100;
const MAX_AUDIO_BASE64_CHARS = 6_000_000;
const FETCH_TIMEOUT_MS = 20_000;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  });
}

interface YoutubePlayerExtract {
  title: string;
  channelId: string;
  channelName: string;
  embeddable: boolean;
  captionTracks: YoutubeCaptionTrackInfo[];
}

async function fetchYoutubePlayerData(videoId: string): Promise<YoutubePlayerExtract> {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=zh-TW`;
  const resp = await fetch(watchUrl, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'user-agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'accept-language': 'zh-TW,zh;q=0.9,en;q=0.8',
    },
  });

  if (!resp.ok) {
    throw new Error(`YouTube 頁面回應狀態 ${resp.status}`);
  }
  const html = await resp.text();

  const marker = 'var ytInitialPlayerResponse = ';
  const altMarker = 'ytInitialPlayerResponse = ';
  let idx = html.indexOf(marker);
  let start = idx >= 0 ? idx + marker.length : -1;
  if (start < 0) {
    idx = html.indexOf(altMarker);
    start = idx >= 0 ? idx + altMarker.length : -1;
  }

  let playerJson: Record<string, unknown> | null = null;
  if (start >= 0) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    if (end > start) {
      try {
        playerJson = JSON.parse(html.slice(start, end)) as Record<string, unknown>;
      } catch {
        playerJson = null;
      }
    }
  }

  const videoDetails = (playerJson?.videoDetails || {}) as Record<string, unknown>;
  const playability = (playerJson?.playabilityStatus || {}) as Record<string, unknown>;
  const captionsRoot = (
    (playerJson?.captions as Record<string, unknown> | undefined)
      ?.playerCaptionsTracklistRenderer as Record<string, unknown> | undefined
  );
  const rawTracks = Array.isArray(captionsRoot?.captionTracks)
    ? (captionsRoot.captionTracks as Array<Record<string, unknown>>)
    : [];

  const captionTracks: YoutubeCaptionTrackInfo[] = rawTracks
    .map((track) => {
      const nameObj = track.name as
        | { simpleText?: string; runs?: Array<{ text?: string }> }
        | undefined;
      const name =
        nameObj?.simpleText ||
        nameObj?.runs?.map((r) => r.text || '').join('') ||
        String(track.languageCode || '');
      return {
        languageCode: String(track.languageCode || 'und'),
        name,
        isAuto: track.kind === 'asr',
        baseUrl: typeof track.baseUrl === 'string' ? track.baseUrl : undefined,
      };
    })
    .filter((t) => Boolean(t.baseUrl));

  let title = typeof videoDetails.title === 'string' ? videoDetails.title : '';
  let channelName =
    typeof videoDetails.author === 'string' ? videoDetails.author : '';
  let channelId =
    typeof videoDetails.channelId === 'string' ? videoDetails.channelId : '';

  if (!title || !channelName) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(
          videoId
        )}&format=json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (oembedRes.ok) {
        const oembed = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          author_url?: string;
        };
        title = title || oembed.title || `YouTube 影片 ${videoId}`;
        channelName = channelName || oembed.author_name || 'YouTube 頻道';
        channelId = channelId || oembed.author_url || `yt:${videoId}`;
      }
    } catch {
      // ignore fallback failure
    }
  }

  const embeddable = playability.playableInEmbed !== false;

  return {
    title: title || `YouTube 影片 ${videoId}`,
    channelId: channelId || `yt:${videoId}`,
    channelName: channelName || 'YouTube 頻道',
    embeddable,
    captionTracks,
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchYoutubeCaptions(
  videoId: string,
  preferredLang?: string
): Promise<{
  tracks: YoutubeCaptionTrackInfo[];
  selectedLang: string | null;
  cues: RawCaptionCue[];
}> {
  const data = await fetchYoutubePlayerData(videoId);
  const tracks = data.captionTracks;
  if (tracks.length === 0) {
    return { tracks: [], selectedLang: null, cues: [] };
  }

  let selected = tracks.find(
    (t) => preferredLang && t.languageCode === preferredLang && !t.isAuto
  );
  if (!selected && preferredLang) {
    selected = tracks.find((t) =>
      t.languageCode.toLowerCase().startsWith(preferredLang.toLowerCase())
    );
  }
  if (!selected) {
    selected =
      tracks.find((t) => !t.isAuto && /^zh(-TW|-Hant)?$/i.test(t.languageCode)) ||
      tracks.find((t) => !t.isAuto) ||
      tracks[0];
  }

  if (!selected?.baseUrl) {
    return { tracks, selectedLang: null, cues: [] };
  }

  // SSRF protection: ensure caption URL is strictly HTTPS on youtube.com
  const captionUrl = validateSafeHttpsEndpoint(selected.baseUrl, ['youtube.com']);
  captionUrl.searchParams.set('fmt', 'json3');

  const res = await fetch(captionUrl.toString(), {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    return { tracks, selectedLang: selected.languageCode, cues: [] };
  }

  const rawText = await res.text();
  const cues: RawCaptionCue[] = [];

  if (rawText.trim().startsWith('{')) {
    const parsed = JSON.parse(rawText) as {
      events?: Array<{
        tStartMs?: number;
        dDurationMs?: number;
        segs?: Array<{ utf8?: string }>;
      }>;
    };
    const events = parsed.events || [];
    events.forEach((ev, i) => {
      if (!ev.segs || typeof ev.tStartMs !== 'number') return;
      const joined = decodeHtmlEntities(ev.segs.map((s) => s.utf8 || '').join(''));
      if (!joined) return;
      const startSec = ev.tStartMs / 1000;
      const durationSec = Math.max((ev.dDurationMs ?? 2500) / 1000, 0.5);
      cues.push({
        id: `yt-${i}-${ev.tStartMs}`,
        startSec,
        endSec: startSec + durationSec,
        text: joined,
      });
    });
  } else {
    const regex = /<text start="([^"]+)"(?: dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/g;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = regex.exec(rawText)) !== null) {
      const startSec = Number(match[1]) || 0;
      const dur = Number(match[2]) || 2.5;
      const text = decodeHtmlEntities(match[3]);
      if (text) {
        cues.push({
          id: `yt-xml-${idx++}`,
          startSec,
          endSec: startSec + dur,
          text,
        });
      }
    }
  }

  return {
    tracks: tracks.map(({ languageCode, name, isAuto }) => ({
      languageCode,
      name,
      isAuto,
    })),
    selectedLang: selected.languageCode,
    cues,
  };
}

const LANGUAGE_NAME_MAP: Record<LanguageCode, string> = {
  'zh-TW': '繁體中文（台灣慣用語，使用台灣詞彙與自然全形標點）',
  en: 'English',
  ja: '日本語（自然な丁寧語または話し言葉）',
  ko: '한국어',
  yue: '廣東話（粵語繁體書面／自然口語）',
  'zh-CN': '简体中文',
  vi: 'Tiếng Việt',
  th: 'ภาษาไทย',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
};

const GOOGLE_LANG_MAP: Record<LanguageCode, string> = {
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

interface TranslateRequestPayload {
  items: Array<{ id: string; text: string }>;
  sourceLang: 'auto' | LanguageCode;
  targetLang: LanguageCode;
  contextHistory?: Array<{ original: string; translated: string }>;
  topicTitle?: string;
  glossary?: GlossaryEntry[];
  engine?: 'gemini' | 'openai' | 'deepl' | 'free-fallback';
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

function buildContextTranslationPrompt(payload: TranslateRequestPayload): string {
  const targetDesc = LANGUAGE_NAME_MAP[payload.targetLang] || payload.targetLang;
  const glossaryLines = (payload.glossary || [])
    .slice(0, MAX_GLOSSARY_ITEMS)
    .filter((g) => g.source.trim() && g.target.trim())
    .map((g) => `- "${g.source}" => "${g.target}"`)
    .join('\n');
  const historyLines = (payload.contextHistory || [])
    .slice(-3)
    .map((h) => `原文: ${h.original}\n譯文: ${h.translated}`)
    .join('\n---\n');

  return [
    `你是專業無障礙即時字幕翻譯員，請將輸入的字幕句子精準翻譯為：${targetDesc}。`,
    payload.topicTitle ? `影片／場合主題：${payload.topicTitle.slice(0, 200)}` : '',
    glossaryLines ? `專有名詞詞彙表（務必遵守）：\n${glossaryLines}` : '',
    historyLines ? `前文語境（供代名詞與術語一致性參考，勿重複輸出）：\n${historyLines}` : '',
    `規則：`,
    `1. 保留完整原意與語氣，補全省略主詞使聽障觀眾一眼看懂，去除無意義口吃重複。`,
    `2. 若目標語為繁體中文（台灣），嚴格採用台灣慣用語，中文與英文／數字間保留一個半形空格。`,
    `3. 嚴格回傳 JSON 陣列：[{"id":"...","translated":"..."}]，元素數量與 id 必須與輸入完全一致，不要加任何 markdown 標記或解說。`,
    `輸入待譯字幕 JSON：`,
    JSON.stringify(payload.items),
  ]
    .filter(Boolean)
    .join('\n\n');
}

function parseJsonArrayResponse(
  raw: string,
  expectedItems: Array<{ id: string; text: string }>
): Array<{ id: string; translated: string }> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as Array<{ id?: string; translated?: string }>;
  if (!Array.isArray(parsed)) {
    throw new Error('AI 翻譯回應非預期陣列格式');
  }
  const byId = new Map<string, string>();
  parsed.forEach((row, idx) => {
    const key = row.id || expectedItems[idx]?.id;
    if (key && typeof row.translated === 'string') {
      byId.set(key, row.translated.trim());
    }
  });
  return expectedItems.map((item) => ({
    id: item.id,
    translated: byId.get(item.id) || item.text,
  }));
}

async function translateWithGemini(
  payload: TranslateRequestPayload,
  apiKey: string
): Promise<Array<{ id: string; translated: string }>> {
  const model = payload.model || 'gemini-2.5-flash';
  if (!isValidModelIdentifier(model)) {
    throw new Error('無效的模型名稱格式');
  }
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: buildContextTranslationPrompt(payload) }] }],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API 回應錯誤 (${res.status})`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
  return parseJsonArrayResponse(text, payload.items);
}

async function translateWithOpenAI(
  payload: TranslateRequestPayload,
  apiKey: string
): Promise<Array<{ id: string; translated: string }>> {
  const safeBase = validateSafeHttpsEndpoint(
    payload.baseUrl || 'https://api.openai.com/v1'
  );
  const baseUrl = safeBase.toString().replace(/\/$/, '');
  const model = payload.model || 'gpt-4o-mini';
  if (!isValidModelIdentifier(model)) {
    throw new Error('無效的模型名稱格式');
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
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
          content:
            'You are a precision multilingual accessibility subtitle translator. Always output valid JSON arrays only.',
        },
        { role: 'user', content: buildContextTranslationPrompt(payload) },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI API 回應錯誤 (${res.status})`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content || '[]';
  return parseJsonArrayResponse(text, payload.items);
}

async function translateWithDeepL(
  payload: TranslateRequestPayload,
  apiKey: string
): Promise<Array<{ id: string; translated: string }>> {
  const isFree = apiKey.endsWith(':fx');
  const host = isFree ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const deeplTargetMap: Record<LanguageCode, string> = {
    'zh-TW': 'ZH-HANT',
    'zh-CN': 'ZH-HANS',
    yue: 'ZH-HANT',
    en: 'EN-US',
    ja: 'JA',
    ko: 'KO',
    vi: 'EN-US',
    th: 'EN-US',
    id: 'ID',
    ms: 'EN-US',
    es: 'ES',
    fr: 'FR',
    de: 'DE',
  };

  const res = await fetch(`${host}/v2/translate`, {
    method: 'POST',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'content-type': 'application/json',
      authorization: `DeepL-Auth-Key ${apiKey}`,
    },
    body: JSON.stringify({
      text: payload.items.map((i) => i.text),
      target_lang: deeplTargetMap[payload.targetLang] || 'ZH-HANT',
      context: payload.topicTitle?.slice(0, 200) || undefined,
    }),
  });

  if (!res.ok) {
    throw new Error(`DeepL API 回應錯誤 (${res.status})`);
  }
  const data = (await res.json()) as { translations?: Array<{ text: string }> };
  return payload.items.map((item, idx) => ({
    id: item.id,
    translated: data.translations?.[idx]?.text || item.text,
  }));
}

async function translateWithFreeFallback(
  payload: TranslateRequestPayload
): Promise<Array<{ id: string; translated: string }>> {
  const tl = GOOGLE_LANG_MAP[payload.targetLang] || 'zh-TW';
  const sl =
    payload.sourceLang === 'auto'
      ? 'auto'
      : GOOGLE_LANG_MAP[payload.sourceLang] || 'auto';

  const results = await Promise.all(
    payload.items.map(async (item) => {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        sl
      )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(item.text)}`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!res.ok) return { id: item.id, translated: item.text };
        const json = (await res.json()) as unknown[];
        const sentences = Array.isArray(json[0]) ? (json[0] as unknown[][]) : [];
        const combined = sentences
          .map((seg) => (typeof seg[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim();
        return { id: item.id, translated: combined || item.text };
      } catch {
        return { id: item.id, translated: item.text };
      }
    })
  );
  return results;
}

interface TranscribePayload {
  audioBase64: string;
  mimeType: string;
  targetLang: LanguageCode;
  sourceLang: 'auto' | LanguageCode;
  contextHistory?: Array<{ original: string; translated: string }>;
  glossary?: GlossaryEntry[];
  apiKey?: string;
  model?: string;
}

async function transcribeAndTranslateWithGemini(
  payload: TranscribePayload,
  apiKey: string
): Promise<{ original: string; translated: string }> {
  const model = payload.model || 'gemini-2.5-flash';
  if (!isValidModelIdentifier(model)) {
    throw new Error('無效的模型名稱格式');
  }
  const targetDesc = LANGUAGE_NAME_MAP[payload.targetLang] || payload.targetLang;
  const glossaryLines = (payload.glossary || [])
    .slice(0, MAX_GLOSSARY_ITEMS)
    .map((g) => `- ${g.source} => ${g.target}`)
    .join('\n');

  const prompt = [
    `請精準聽寫這段音訊，並將聽寫內容翻譯成 ${targetDesc}。`,
    glossaryLines ? `專有名詞詞彙表：\n${glossaryLines}` : '',
    `若音訊為純靜音或無意義雜音，請回傳 {"original":"","translated":""}。`,
    `請嚴格只回傳 JSON 物件：{"original":"原文聽寫","translated":"目標語言精準翻譯"}。`,
  ]
    .filter(Boolean)
    .join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: payload.mimeType || 'audio/webm',
                data: payload.audioBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini 語音直譯回應錯誤 (${res.status})`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as { original?: string; translated?: string };
  return {
    original: (parsed.original || '').trim(),
    translated: (parsed.translated || '').trim(),
  };
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/health') {
    return jsonResponse({ ok: true, service: 'sign-caption-pwa-api' });
  }

  if (path === '/api/youtube/meta' && request.method === 'GET') {
    const rawUrl = url.searchParams.get('url') || '';
    const videoId = extractYoutubeVideoId(rawUrl);
    if (!videoId) {
      return jsonResponse({ error: '無法解析 YouTube 影片網址或 ID' }, 400);
    }
    try {
      const meta = await fetchYoutubePlayerData(videoId);
      return jsonResponse({
        videoId,
        title: meta.title,
        channelKey: `yt:${meta.channelId}`,
        channelName: meta.channelName,
        embeddable: meta.embeddable,
        captionTracks: meta.captionTracks.map(({ languageCode, name, isAuto }) => ({
          languageCode,
          name,
          isAuto,
        })),
      });
    } catch {
      return jsonResponse(
        {
          videoId,
          title: `YouTube 影片 ${videoId}`,
          channelKey: `yt:${videoId}`,
          channelName: 'YouTube 頻道',
          embeddable: true,
          captionTracks: [],
        },
        200
      );
    }
  }

  if (path === '/api/youtube/captions' && request.method === 'GET') {
    const videoId = extractYoutubeVideoId(url.searchParams.get('videoId') || '');
    const lang = url.searchParams.get('lang') || undefined;
    if (!videoId) {
      return jsonResponse({ error: '缺少有效 videoId' }, 400);
    }
    try {
      const result = await fetchYoutubeCaptions(videoId, lang);
      return jsonResponse(result);
    } catch (err) {
      return jsonResponse(
        {
          tracks: [],
          selectedLang: null,
          cues: [],
          error: err instanceof Error ? err.message : '擷取字幕失敗',
        },
        200
      );
    }
  }

  if (path === '/api/translate' && request.method === 'POST') {
    try {
      const payload = (await request.json()) as TranslateRequestPayload;
      if (!Array.isArray(payload.items) || payload.items.length === 0) {
        return jsonResponse({ results: [], engineUsed: 'none' });
      }
      if (payload.items.length > MAX_TRANSLATE_ITEMS) {
        return jsonResponse(
          { error: `單次翻譯筆數不得超過 ${MAX_TRANSLATE_ITEMS} 句` },
          400
        );
      }
      for (const item of payload.items) {
        if (typeof item.text !== 'string' || item.text.length > MAX_ITEM_TEXT_CHARS) {
          return jsonResponse(
            { error: `單句文字長度不得超過 ${MAX_ITEM_TEXT_CHARS} 字元` },
            400
          );
        }
      }

      const envGeminiKey =
        typeof process !== 'undefined' ? process.env.GEMINI_API_KEY || '' : '';
      const envOpenAiKey =
        typeof process !== 'undefined' ? process.env.OPENAI_API_KEY || '' : '';
      const envDeepLKey =
        typeof process !== 'undefined' ? process.env.DEEPL_API_KEY || '' : '';

      const effectiveGeminiKey =
        payload.apiKey && payload.engine === 'gemini' ? payload.apiKey : envGeminiKey;
      const effectiveOpenAiKey =
        payload.apiKey && payload.engine === 'openai' ? payload.apiKey : envOpenAiKey;
      const effectiveDeepLKey =
        payload.apiKey && payload.engine === 'deepl' ? payload.apiKey : envDeepLKey;

      if (payload.engine === 'gemini' && effectiveGeminiKey) {
        const results = await translateWithGemini(payload, effectiveGeminiKey);
        return jsonResponse({
          results,
          engineUsed: `Gemini (${payload.model || '2.5-flash'})`,
        });
      }
      if (payload.engine === 'openai' && effectiveOpenAiKey) {
        const results = await translateWithOpenAI(payload, effectiveOpenAiKey);
        return jsonResponse({
          results,
          engineUsed: `OpenAI (${payload.model || 'gpt-4o-mini'})`,
        });
      }
      if (payload.engine === 'deepl' && effectiveDeepLKey) {
        const results = await translateWithDeepL(payload, effectiveDeepLKey);
        return jsonResponse({ results, engineUsed: 'DeepL API' });
      }

      const results = await translateWithFreeFallback(payload);
      return jsonResponse({ results, engineUsed: '免費基礎翻譯引擎' });
    } catch (err) {
      const status =
        err instanceof Error &&
        (err.message.includes('安全防護') ||
          err.message.includes('無效的') ||
          err.message.includes('僅允許'))
          ? 400
          : 500;
      return jsonResponse(
        { error: err instanceof Error ? err.message : '翻譯服務發生錯誤' },
        status
      );
    }
  }

  if (path === '/api/transcribe' && request.method === 'POST') {
    try {
      const payload = (await request.json()) as TranscribePayload;
      if (
        typeof payload.audioBase64 !== 'string' ||
        payload.audioBase64.length === 0 ||
        payload.audioBase64.length > MAX_AUDIO_BASE64_CHARS
      ) {
        return jsonResponse({ error: '音訊資料格式無效或超過大小上限' }, 400);
      }
      const envGeminiKey =
        typeof process !== 'undefined' ? process.env.GEMINI_API_KEY || '' : '';
      const apiKey = payload.apiKey || envGeminiKey;
      if (!apiKey) {
        return jsonResponse(
          { error: '即時音訊直譯需要填入 Gemini API Key，或切換使用瀏覽器免費語音辨識。' },
          400
        );
      }
      const result = await transcribeAndTranslateWithGemini(payload, apiKey);
      return jsonResponse({ ...result, engineUsed: 'Gemini 音訊直譯' });
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : '音訊辨識翻譯失敗' },
        500
      );
    }
  }

  return jsonResponse({ error: 'Not Found' }, 404);
}
