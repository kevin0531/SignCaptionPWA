import {
  SUPPORTED_LANGUAGES,
  type GlossaryEntry,
  type LanguageCode,
} from '../types';
import { isValidModelIdentifier } from '../utils/urlSecurity';

export interface LiveTranscriptChunk {
  original: string;
  translated?: string;
  isFinal: boolean;
  engineUsed: string;
}

export interface LiveAsrOptions {
  stream?: MediaStream;
  sourceLang: 'auto' | LanguageCode;
  targetLang: LanguageCode;
  geminiApiKey?: string;
  geminiModel?: string;
  glossary?: GlossaryEntry[];
  onChunk: (chunk: LiveTranscriptChunk) => void;
  onStatus?: (status: string) => void;
  onAudioLevel?: (level: number) => void;
  onError?: (message: string, fatal?: boolean) => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as
    | (new () => SpeechRecognitionLike)
    | null;
}

export function isWebSpeechSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function describeSpeechError(code: string): { message: string; fatal: boolean } {
  switch (code) {
    case 'not-allowed':
    case 'permission-denied':
      return {
        message: '麥克風權限被拒絕：請在瀏覽器網址列左側允許麥克風存取後再開啟語音翻譯。',
        fatal: true,
      };
    case 'audio-capture':
      return {
        message: '找不到可用的麥克風輸入裝置，請確認系統麥克風設定。',
        fatal: true,
      };
    case 'service-not-allowed':
    case 'network':
      return {
        message:
          '目前瀏覽器無法連線內建語音辨識服務（常見於內嵌視窗或阻擋語音服務的瀏覽器）。請用 Google Chrome / Edge 開啟，或至「設定」填入 Gemini API Key 使用高精度音訊直譯。',
        fatal: true,
      };
    case 'language-not-supported':
      return {
        message: '瀏覽器內建語音辨識不支援此收音語言，請切換其他收音語言或使用 Gemini 音訊直譯。',
        fatal: true,
      };
    case 'no-speech':
      return {
        message:
          '未偵測到麥克風人聲（若您戴著耳機，請改點「直接抓分頁聲音翻譯」或將影片改為外放）。',
        fatal: false,
      };
    default:
      return {
        message: `語音辨識發生錯誤（${code}），請重試或檢查網路與麥克風設定。`,
        fatal: true,
      };
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('無法轉換音訊資料'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

/**
 * Starts a lightweight Web Audio RMS volume monitor (0..1) so users immediately see
 * whether their microphone or captured tab stream is receiving audio.
 */
function startAudioLevelMonitor(
  stream: MediaStream,
  onAudioLevel?: (level: number) => void
): () => void {
  if (!onAudioLevel || stream.getAudioTracks().length === 0) return () => {};
  let audioCtx: AudioContext | null = null;
  let timerId: number | null = null;

  try {
    audioCtx = new AudioContext();
    const src = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    timerId = window.setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
      const rms = Math.sqrt(sumSq / buf.length);
      // Map RMS (~0..0.25) smoothly to 0..1 bar meter
      onAudioLevel(Math.min(1, rms * 5.5));
    }, 80);
  } catch {
    return () => {};
  }

  return () => {
    if (timerId !== null) window.clearInterval(timerId);
    onAudioLevel(0);
    if (audioCtx) void audioCtx.close().catch(() => {});
  };
}

/**
 * Starts browser-native Web Speech recognition with:
 * - Explicit spoken language selection
 * - Live microphone level meter
 * - Clean stop & actionable message on fatal errors (never loops silently!)
 */
export function startBrowserSpeechRecognition(
  options: LiveAsrOptions
): () => void {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    options.onError?.(
      '此瀏覽器不支援原生語音辨識，請改用 Chrome／Edge 或於「設定」填入 Gemini API Key 使用音訊直譯。',
      true
    );
    return () => {};
  }

  let active = true;
  let micStream: MediaStream | null = null;
  let stopMeter: (() => void) | null = null;

  const recognition = new Ctor();
  const effectiveCode: LanguageCode =
    options.sourceLang === 'auto' ? 'en' : options.sourceLang;
  const langInfo = SUPPORTED_LANGUAGES.find((l) => l.code === effectiveCode);
  recognition.lang = langInfo?.speechLocale || 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;

  // Optionally open mic meter so user sees real-time sound energy reaching the mic
  if (
    options.onAudioLevel &&
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices?.getUserMedia
  ) {
    void navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStream = stream;
        stopMeter = startAudioLevelMonitor(stream, options.onAudioLevel);
      })
      .catch(() => {
        // Recognition itself handles permission errors
      });
  }

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const item = event.results[i];
      const text = item[0]?.transcript?.trim() || '';
      if (!text) continue;
      if (item.isFinal) {
        options.onChunk({
          original: text,
          isFinal: true,
          engineUsed: '即時語音辨識',
        });
      } else {
        interim += `${text} `;
      }
    }
    if (interim.trim()) {
      options.onChunk({
        original: interim.trim(),
        isFinal: false,
        engineUsed: '即時語音辨識',
      });
    }
  };

  recognition.onerror = (ev) => {
    if (ev.error === 'aborted') return;
    const info = describeSpeechError(ev.error);
    if (info.fatal) {
      active = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      stopMeter?.();
      micStream?.getTracks().forEach((t) => t.stop());
    }
    options.onError?.(info.message, info.fatal);
  };

  recognition.onend = () => {
    if (active) {
      try {
        recognition.start();
      } catch {
        active = false;
      }
    }
  };

  try {
    recognition.start();
    const spokenName = langInfo?.label || recognition.lang;
    options.onStatus?.(`麥克風收音中（聽寫語系：${spokenName}）`);
  } catch (err) {
    active = false;
    options.onError?.(
      err instanceof Error ? err.message : '無法啟動瀏覽器語音辨識',
      true
    );
  }

  return () => {
    active = false;
    stopMeter?.();
    micStream?.getTracks().forEach((t) => t.stop());
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

/**
 * VAD-gated audio chunker for Desktop Tab Capture audio tracks AND Mobile/Tablet Mic.
 * Supports both /api/transcribe proxy and direct browser-to-Gemini calls on static GitHub Pages.
 */
export function startVadAudioTranslation(options: LiveAsrOptions): () => void {
  const { stream } = options;
  if (!stream || stream.getAudioTracks().length === 0) {
    options.onError?.(
      '找不到音訊軌道，請確認已允許麥克風或勾選「分享分頁音訊」。',
      true
    );
    return () => {};
  }

  if (typeof MediaRecorder === 'undefined') {
    options.onError?.('此瀏覽器不支援 MediaRecorder 音訊錄製。', true);
    return () => {};
  }

  const audioOnlyStream = new MediaStream(stream.getAudioTracks());
  const mimeType = pickSupportedAudioMimeType();

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let peakRmsInWindow = 0;
  let vadInterval: number | null = null;

  try {
    audioCtx = new AudioContext();
    const src = audioCtx.createMediaStreamSource(audioOnlyStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);

    const buf = new Float32Array(analyser.fftSize);
    vadInterval = window.setInterval(() => {
      if (!analyser) return;
      analyser.getFloatTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        sumSq += buf[i] * buf[i];
      }
      const rms = Math.sqrt(sumSq / buf.length);
      if (rms > peakRmsInWindow) peakRmsInWindow = rms;
      options.onAudioLevel?.(Math.min(1, rms * 5.5));
    }, 90);
  } catch {
    peakRmsInWindow = 0.05;
  }

  let running = true;
  let cycleTimer: number | null = null;
  let activeRecorder: MediaRecorder | null = null;
  const recentContext: Array<{ original: string; translated: string }> = [];
  const CHUNK_MS = 3800;
  const VAD_THRESHOLD = 0.01;

  const targetLangInfo = SUPPORTED_LANGUAGES.find((l) => l.code === options.targetLang);
  const targetLangDesc =
    options.targetLang === 'zh-TW'
      ? '繁體中文（台灣慣用語、自然全形標點、禁用簡體字）'
      : targetLangInfo
      ? `${targetLangInfo.label} (${targetLangInfo.nativeLabel})`
      : options.targetLang;
  const sourceLangInfo =
    options.sourceLang !== 'auto'
      ? SUPPORTED_LANGUAGES.find((l) => l.code === options.sourceLang)
      : undefined;

  const sendAudioChunk = async (blob: Blob) => {
    if (blob.size < 1200) return;
    try {
      const audioBase64 = await blobToBase64(blob);
      const model = options.geminiModel || 'gemini-2.5-flash';
      const mime = blob.type || mimeType || 'audio/webm';

      let result: { original?: string; translated?: string; engineUsed?: string } | null = null;
      const isStaticPagesHost =
        typeof window !== 'undefined' &&
        window.location.hostname.endsWith('.github.io');

      if (!isStaticPagesHost) {
        try {
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            signal: AbortSignal.timeout(16000),
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: mime,
              sourceLang: options.sourceLang,
              targetLang: options.targetLang,
              glossary: options.glossary || [],
              apiKey: options.geminiApiKey || undefined,
              model,
            }),
          });
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            result = (await res.json()) as {
              original?: string;
              translated?: string;
              engineUsed?: string;
            };
          }
        } catch {
          result = null;
        }
      }

      if (!result && options.geminiApiKey && isValidModelIdentifier(model)) {
        const glossaryLines = (options.glossary || [])
          .slice(0, 60)
          .filter((g) => g.source.trim() && g.target.trim())
          .map((g) => `- "${g.source}" => "${g.target}"`)
          .join('\n');
        const historyLines = recentContext
          .slice(-3)
          .map((h) => `原文: ${h.original} / 譯文: ${h.translated}`)
          .join('\n');
        const prompt = [
          `你是專業無障礙同步口譯與即時字幕員。請精準聽寫音訊中的清晰人聲，並將語意自然準確地翻譯為：${targetLangDesc}。`,
          sourceLangInfo
            ? `預期來源語音語言：${sourceLangInfo.label} (${sourceLangInfo.nativeLabel})。`
            : '來源語言為自動偵測。',
          glossaryLines ? `必須嚴格遵守的專有名詞：\n${glossaryLines}` : '',
          historyLines
            ? `前幾句對話語境（僅供保持專有名詞與指代一致，切勿重複輸出前文）：\n${historyLines}`
            : '',
          '防幻覺與精準規範：若音訊僅為靜音、背景音樂、掌聲或環境雜音，請務必回傳 {"original":"","translated":""}，絕不可臆測或輸出「謝謝觀看」「請訂閱」等幻覺文字。中英數間保留半形空格。僅回傳純 JSON 物件 {"original":"...","translated":"..."}。',
        ]
          .filter(Boolean)
          .join('\n');

        const directRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent`,
          {
            method: 'POST',
            signal: AbortSignal.timeout(18000),
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': options.geminiApiKey,
            },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inline_data: { mime_type: mime, data: audioBase64 } },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        if (!directRes.ok) {
          options.onError?.(`Gemini 音訊直譯回應錯誤 (${directRes.status})`, directRes.status === 401 || directRes.status === 403);
          return;
        }
        const json = (await directRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleaned = raw
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(cleaned) as { original?: string; translated?: string };
        result = {
          original: (parsed.original || '').trim(),
          translated: (parsed.translated || '').trim(),
          engineUsed: 'Gemini 音訊直譯',
        };
      }

      if (result && (result.original || result.translated)) {
        const finalOriginal = (result.original || result.translated || '').trim();
        const finalTranslated = (result.translated || result.original || '').trim();
        recentContext.push({ original: finalOriginal, translated: finalTranslated });
        if (recentContext.length > 5) recentContext.shift();

        options.onChunk({
          original: finalOriginal,
          translated: finalTranslated,
          isFinal: true,
          engineUsed: result.engineUsed || 'Gemini 音訊直譯',
        });
      }
    } catch (err) {
      options.onError?.(
        err instanceof Error ? err.message : '音訊辨識網路連線失敗',
        false
      );
    }
  };

  const recordOneCycle = () => {
    if (!running) return;
    peakRmsInWindow = 0;
    const chunks: Blob[] = [];
    try {
      activeRecorder = mimeType
        ? new MediaRecorder(audioOnlyStream, { mimeType })
        : new MediaRecorder(audioOnlyStream);
    } catch {
      activeRecorder = new MediaRecorder(audioOnlyStream);
    }

    activeRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    activeRecorder.onstop = () => {
      const hadSpeech = peakRmsInWindow >= VAD_THRESHOLD || !analyser;
      if (hadSpeech && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        void sendAudioChunk(blob);
      }
      if (running) {
        recordOneCycle();
      }
    };

    activeRecorder.start();
    cycleTimer = window.setTimeout(() => {
      if (activeRecorder && activeRecorder.state === 'recording') {
        activeRecorder.stop();
      }
    }, CHUNK_MS);
  };

  options.onStatus?.('已啟動 VAD 即時音訊辨識與多國翻譯');
  recordOneCycle();

  return () => {
    running = false;
    if (cycleTimer !== null) window.clearTimeout(cycleTimer);
    if (vadInterval !== null) window.clearInterval(vadInterval);
    options.onAudioLevel?.(0);
    if (activeRecorder && activeRecorder.state === 'recording') {
      try {
        activeRecorder.stop();
      } catch {
        // ignore
      }
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
  };
}
