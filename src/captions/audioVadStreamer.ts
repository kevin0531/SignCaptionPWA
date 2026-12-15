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
  onError?: (message: string) => void;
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
 * Starts browser-native Web Speech recognition (free, zero API key, works on desktop & mobile mic).
 */
export function startBrowserSpeechRecognition(
  options: LiveAsrOptions
): () => void {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    options.onError?.('此瀏覽器不支援原生語音辨識，請在設定中填入 Gemini API Key 使用音訊直譯模式。');
    return () => {};
  }

  let active = true;
  const recognition = new Ctor();
  const langInfo = SUPPORTED_LANGUAGES.find(
    (l) => l.code === (options.sourceLang === 'auto' ? 'zh-TW' : options.sourceLang)
  );
  recognition.lang = langInfo?.speechLocale || 'zh-TW';
  recognition.continuous = true;
  recognition.interimResults = true;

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
          engineUsed: '瀏覽器原生語音辨識',
        });
      } else {
        interim += `${text} `;
      }
    }
    if (interim.trim()) {
      options.onChunk({
        original: interim.trim(),
        isFinal: false,
        engineUsed: '瀏覽器原生語音辨識',
      });
    }
  };

  recognition.onerror = (ev) => {
    if (ev.error === 'aborted' || ev.error === 'no-speech') return;
    options.onError?.(`瀏覽器語音辨識錯誤：${ev.error}`);
  };

  recognition.onend = () => {
    if (active) {
      try {
        recognition.start();
      } catch {
        // ignore restart race
      }
    }
  };

  try {
    recognition.start();
    options.onStatus?.('已啟動免費麥克風即時辨識');
  } catch (err) {
    options.onError?.(
      err instanceof Error ? err.message : '無法啟動瀏覽器語音辨識'
    );
  }

  return () => {
    active = false;
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

/**
 * VAD-gated audio chunker for both Desktop Tab Capture audio tracks AND Mobile/Tablet Mic.
 * Only transmits chunks that contain actual speech energy (saving bandwidth & API cost),
 * sending them directly to Gemini Multimodal audio-to-translation via /api/transcribe.
 */
export function startVadAudioTranslation(options: LiveAsrOptions): () => void {
  const { stream } = options;
  if (!stream || stream.getAudioTracks().length === 0) {
    options.onError?.('找不到音訊軌道，請確認已允許麥克風或勾選「分享分頁音訊」。');
    return () => {};
  }

  if (typeof MediaRecorder === 'undefined') {
    options.onError?.('此瀏覽器不支援 MediaRecorder 音訊錄製。');
    return () => {};
  }

  const audioOnlyStream = new MediaStream(stream.getAudioTracks());
  const mimeType = pickSupportedAudioMimeType();

  // Energy-based Voice Activity Detection via Web Audio AnalyserNode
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
    }, 120);
  } catch {
    // Proceed without VAD gating if AudioContext fails
    peakRmsInWindow = 0.05;
  }

  let running = true;
  let cycleTimer: number | null = null;
  let activeRecorder: MediaRecorder | null = null;
  const CHUNK_MS = 3500;
  const VAD_THRESHOLD = 0.012;

  const sendAudioChunk = async (blob: Blob) => {
    if (blob.size < 1200) return;
    try {
      const audioBase64 = await blobToBase64(blob);
      const model = options.geminiModel || 'gemini-2.5-flash';
      const mime = blob.type || mimeType || 'audio/webm';

      // 1. Try /api/transcribe when backend proxy exists
      let result: { original?: string; translated?: string; engineUsed?: string } | null = null;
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

      // 2. Direct browser-to-Gemini Multimodal fallback (for pure static GitHub Pages!)
      if (!result && options.geminiApiKey && isValidModelIdentifier(model)) {
        const glossaryLines = (options.glossary || [])
          .slice(0, 60)
          .map((g) => `- ${g.source} => ${g.target}`)
          .join('\n');
        const prompt = [
          `請精準聽寫此段語音並翻譯為目標語言 (${options.targetLang})。`,
          glossaryLines ? `專有名詞：\n${glossaryLines}` : '',
          `若為靜音或雜音請回傳 {"original":"","translated":""}。僅回傳純 JSON 物件 {"original":"...","translated":"..."}。`,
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
          options.onError?.(`Gemini 音訊直譯回應錯誤 (${directRes.status})`);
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
          engineUsed: 'Gemini 瀏覽器直譯',
        };
      }

      if (result && (result.original || result.translated)) {
        options.onChunk({
          original: result.original || result.translated || '',
          translated: result.translated || result.original || '',
          isFinal: true,
          engineUsed: result.engineUsed || 'Gemini 音訊直譯',
        });
      }
    } catch (err) {
      options.onError?.(
        err instanceof Error ? err.message : '音訊辨識網路連線失敗'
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
