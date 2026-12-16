import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_CROP_RECT,
  DEFAULT_PIP_POSITION,
  type ActiveMediaSource,
  type AppSettings,
  type CaptionDisplayMode,
  type CaptionSegment,
  type ChannelPreset,
  type FitMode,
  type LayoutMode,
  type NormalizedCropRect,
  type PipPosition,
  type TranscriptSession,
} from './types';
import {
  fetchYoutubeCaptionsIfAvailable,
  resolveYoutubeMeta,
} from './engines/youtubeMetaClient';
import { isSafeMediaUrl } from './utils/urlSecurity';
import {
  deleteChannelPreset,
  getChannelPreset,
  listChannelPresets,
  listTranscriptSessions,
  loadAppSettings,
  saveAppSettings,
  saveChannelPreset,
  saveTranscriptSession,
} from './storage/db';
import {
  extractHighlights,
  findActiveSegment,
  mergeCaptionCues,
  postProcessTranslation,
} from './captions/sentenceMerger';
import {
  parseFlexibleTranscriptText,
  parseSubtitleFile,
} from './captions/srtVttParser';
import {
  startBrowserSpeechRecognition,
  startVadAudioTranslation,
} from './captions/audioVadStreamer';
import {
  translateCaptionBatch,
  type ContextPair,
} from './translation/precisionTranslator';
import {
  buildDemoSegments,
  createDemoBroadcastStream,
  DEMO_DURATION_SEC,
  type DemoStreamController,
} from './engines/demoBroadcastStream';
import { useViewportMode } from './hooks/useViewportMode';
import { useWakeLock } from './hooks/useWakeLock';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { SourceSelector } from './components/SourceSelector';
import { ResponsiveStage } from './components/ResponsiveStage';
import { TranscriptDrawer } from './components/TranscriptDrawer';
import { SettingsDialog } from './components/SettingsDialog';
import { KubaiIcon } from './components/KubaiIcon';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const viewport = useViewportMode();

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [presets, setPresets] = useState<ChannelPreset[]>([]);
  const [recentSessions, setRecentSessions] = useState<TranscriptSession[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    null
  );

  const [activeSource, setActiveSource] = useState<ActiveMediaSource | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Magnifier state (auto-synced with ChannelPreset in IndexedDB)
  const [crop, setCrop] = useState<NormalizedCropRect>(DEFAULT_CROP_RECT);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('studio-split');
  const [fitMode, setFitMode] = useState<FitMode>('cover');
  const [splitRatio, setSplitRatio] = useState<number>(0.6);
  const [rightSplitRatio, setRightSplitRatio] = useState<number>(0.48);
  const [pip, setPip] = useState<PipPosition>(DEFAULT_PIP_POSITION);
  const [magnifierVisible, setMagnifierVisible] = useState(true);
  const [isCropping, setIsCropping] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);

  // Playback & caption timeline state
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [segments, setSegments] = useState<CaptionSegment[]>([]);
  const [interimText, setInterimText] = useState<string | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isLiveAsrActive, setIsLiveAsrActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [asrFeedback, setAsrFeedback] = useState<string | null>(null);
  const [engineBadge, setEngineBadge] = useState('輔助字幕待命');
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(
    null
  );

  // Panels
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Demo controller, live ASR, timers, and current-time ref (avoids stale closures in live ASR)
  const demoCtrlRef = useRef<DemoStreamController | null>(null);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const stopAsrRef = useRef<(() => void) | null>(null);
  const translatingIdsRef = useRef<Set<string>>(new Set());
  const failedTranslationCooldownRef = useRef<Map<string, number>>(new Map());
  const sessionIdRef = useRef<string>('');
  const toastTimerRef = useRef<number | null>(null);
  const currentTimeRef = useRef<number>(0);
  const liveStartMsRef = useRef<number>(0);
  currentTimeRef.current = currentTimeSec;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  // Sync UI theme (Dark / Light) to <html> and mobile browser status bar color
  useEffect(() => {
    const theme = settings.uiTheme || 'light';
    document.documentElement.dataset.theme = theme;
    const themeMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (themeMeta) {
      themeMeta.content = theme === 'light' ? '#FAF5EC' : '#18191C';
    }
  }, [settings.uiTheme]);

  // Keep screen awake during active watching or live capture on phone / tablet
  useWakeLock(Boolean(activeSource));

  // Initial load from IndexedDB + PWA install event + Web Share Target URL handling
  useEffect(() => {
    const boot = async () => {
      const [loadedSettings, loadedPresets, loadedSessions] = await Promise.all([
        loadAppSettings(),
        listChannelPresets(),
        listTranscriptSessions(),
      ]);
      setSettings(loadedSettings);
      setPresets(loadedPresets);
      setRecentSessions(loadedSessions);

      // Android Web Share Target (?share_url=... or ?share_text=...)
      const params = new URLSearchParams(window.location.search);
      const sharedUrl =
        params.get('share_url') ||
        params.get('url') ||
        params.get('share_text') ||
        '';
      const ytMatch = sharedUrl.match(/https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/\S+/i);
      if (ytMatch) {
        window.history.replaceState({}, '', window.location.pathname);
        void handleOpenYoutubeRef.current?.(ytMatch[0]);
      }
    };
    void boot();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const defaultLayoutForDevice = useCallback((): LayoutMode => {
    if (viewport.deviceClass === 'mobile') return 'split-vertical';
    if (viewport.deviceClass === 'tablet') {
      return viewport.isPortrait ? 'split-vertical' : 'studio-split';
    }
    return 'studio-split';
  }, [viewport.deviceClass, viewport.isPortrait]);

  const applyChannelPresetOrDefault = useCallback(
    async (source: ActiveMediaSource) => {
      const preset = await getChannelPreset(source.channelKey);
      if (preset) {
        setCrop(preset.crop);
        // On mobile portrait, prefer split-vertical unless user explicitly uses studio-split/focus/pip
        const restoredLayout =
          viewport.deviceClass === 'mobile' && preset.layoutMode === 'split-horizontal'
            ? 'split-vertical'
            : preset.layoutMode;
        setLayoutMode(restoredLayout);
        setFitMode(preset.fitMode);
        setSplitRatio(preset.splitRatio);
        setRightSplitRatio(preset.rightSplitRatio ?? 0.48);
        setPip(preset.pip);
        setIsCropping(false);
        setOnboardingStep(0);
        showToast(`已自動套用「${preset.channelName}」的記憶框選設定`);
      } else {
        setCrop(DEFAULT_CROP_RECT);
        setLayoutMode(defaultLayoutForDevice());
        setFitMode(viewport.deviceClass === 'mobile' ? 'contain' : 'cover');
        setSplitRatio(viewport.deviceClass === 'mobile' ? 0.38 : 0.62);
        setRightSplitRatio(0.48);
        setPip(DEFAULT_PIP_POSITION);
        // Never block initial YouTube playback with a dark crop overlay; let user press "框選手語" anytime
        setIsCropping(false);
        setOnboardingStep(0);
      }
    },
    [defaultLayoutForDevice, showToast, viewport.deviceClass]
  );

  const persistCurrentPreset = useCallback(
    async (overrides?: Partial<ChannelPreset>) => {
      if (!activeSource) return;
      const preset: ChannelPreset = {
        channelKey: activeSource.channelKey,
        channelName: activeSource.channelName,
        sourceType: activeSource.type,
        sampleUrl: activeSource.url,
        crop: overrides?.crop ?? crop,
        layoutMode: overrides?.layoutMode ?? layoutMode,
        fitMode: overrides?.fitMode ?? fitMode,
        splitRatio: overrides?.splitRatio ?? splitRatio,
        rightSplitRatio: overrides?.rightSplitRatio ?? rightSplitRatio,
        pip: overrides?.pip ?? pip,
        updatedAt: Date.now(),
      };
      await saveChannelPreset(preset);
      setPresets(await listChannelPresets());
    },
    [activeSource, crop, fitMode, layoutMode, pip, rightSplitRatio, splitRatio]
  );

  // Stop live ASR & media streams cleanly
  const cleanupActiveSession = useCallback(() => {
    stopAsrRef.current?.();
    stopAsrRef.current = null;
    setIsLiveAsrActive(false);
    setAudioLevel(0);
    setAsrFeedback(null);
    setInterimText(null);
    translatingIdsRef.current.clear();

    if (demoCtrlRef.current) {
      demoCtrlRef.current.destroy();
      demoCtrlRef.current = null;
    }
    if (activeSource?.mediaStream) {
      activeSource.mediaStream.getTracks().forEach((t) => t.stop());
    }
    if (activeSource?.objectUrl) {
      URL.revokeObjectURL(activeSource.objectUrl);
    }
  }, [activeSource]);

  const handleUpdateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await saveAppSettings(next);
  }, []);

  // Lookahead precision translation scheduler for pre-loaded cues (YouTube CC / SRT / VTT)
  useEffect(() => {
    if (!activeSource || activeSource.type === 'demo' || segments.length === 0) return;

    const targetLang = settings.translation.targetLang;
    const nowMs = Date.now();
    // Find current + next 45 seconds of untranslated segments (respecting cooldown on errors)
    const candidates = segments
      .filter((seg) => {
        const key = `${seg.id}:${targetLang}`;
        const blockedUntil = failedTranslationCooldownRef.current.get(key) || 0;
        return (
          seg.endSec >= currentTimeSec - 2 &&
          seg.startSec <= currentTimeSec + 45 &&
          (seg.targetLang !== targetLang || !seg.translatedText) &&
          !translatingIdsRef.current.has(key) &&
          nowMs >= blockedUntil
        );
      })
      .slice(0, 6);

    if (candidates.length === 0) return;

    candidates.forEach((c) =>
      translatingIdsRef.current.add(`${c.id}:${targetLang}`)
    );

    const firstIndex = segments.findIndex((s) => s.id === candidates[0].id);
    const contextHistory: ContextPair[] = segments
      .slice(Math.max(0, firstIndex - 3), Math.max(0, firstIndex))
      .filter((s) => s.translatedText && s.targetLang === targetLang)
      .map((s) => ({
        original: s.cleanedText,
        translated: s.translatedText!,
      }));

    let cancelled = false;
    setIsTranslating(true);

    void translateCaptionBatch({
      items: candidates.map((c) => ({ id: c.id, text: c.cleanedText })),
      settings: settings.translation,
      contextHistory,
      topicTitle: activeSource.title,
    })
      .then((results) => {
        if (cancelled) return;
        const map = new Map(results.map((r) => [r.id, r]));
        const latestEngine = results[0]?.engineUsed || '精準翻譯';
        if (latestEngine === '原文保留') {
          const until = Date.now() + 20_000;
          candidates.forEach((c) =>
            failedTranslationCooldownRef.current.set(`${c.id}:${targetLang}`, until)
          );
        }
        setEngineBadge(latestEngine);
        setSegments((prev) =>
          prev.map((seg) => {
            const hit = map.get(seg.id);
            if (!hit) return seg;
            return {
              ...seg,
              translatedText: hit.translatedText,
              targetLang,
              engineUsed: hit.engineUsed,
              highlights: extractHighlights(
                hit.translatedText,
                settings.captionStyle.customKeywords
              ),
            };
          })
        );
      })
      .finally(() => {
        if (!cancelled) setIsTranslating(false);
        candidates.forEach((c) =>
          translatingIdsRef.current.delete(`${c.id}:${targetLang}`)
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeSource,
    currentTimeSec,
    segments,
    settings.translation,
    settings.captionStyle.customKeywords,
  ]);

  // Keep demo segments synced when targetLang changes
  useEffect(() => {
    if (activeSource?.type !== 'demo') return;
    const next = buildDemoSegments(settings.translation.targetLang).map((s) => ({
      ...s,
      highlights: extractHighlights(
        s.translatedText || s.cleanedText,
        settings.captionStyle.customKeywords
      ),
    }));
    setSegments(next);
    setEngineBadge('內建多語精準示範');
  }, [activeSource?.type, settings.translation.targetLang, settings.captionStyle.customKeywords]);

  // Demo timer tick
  useEffect(() => {
    if (activeSource?.type !== 'demo') return;
    const id = window.setInterval(() => {
      if (demoCtrlRef.current) {
        setCurrentTimeSec(demoCtrlRef.current.getCurrentTime());
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [activeSource?.type]);

  // Auto-save transcript session periodically when segments exist
  useEffect(() => {
    if (!activeSource || segments.length === 0 || !sessionIdRef.current) return;
    const timer = window.setTimeout(() => {
      void saveTranscriptSession({
        id: sessionIdRef.current,
        title: activeSource.title,
        channelName: activeSource.channelName,
        sourceType: activeSource.type,
        sourceUrl: activeSource.url,
        targetLang: settings.translation.targetLang,
        segments,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }).then(async () => {
        setRecentSessions(await listTranscriptSessions());
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [activeSource, segments, settings.translation.targetLang]);

  const handleOpenYoutube = useCallback(
    async (rawUrl: string) => {
      setErrorMessage(null);
      setLoadingMessage('正在解析 YouTube 影片資訊與頻道記憶…');
      try {
        const customProxyUrl = settings.translation.captionProxyUrl;
        const meta = await resolveYoutubeMeta(rawUrl, fetch, customProxyUrl);

        cleanupActiveSession();
        sessionIdRef.current = `sess-${Date.now()}`;

        const nextSource: ActiveMediaSource = {
          type: 'youtube',
          videoId: meta.videoId,
          url: rawUrl,
          title: meta.title,
          channelKey: meta.channelKey,
          channelName: meta.channelName,
          embeddable: meta.embeddable,
          availableCaptionTracks: meta.captionTracks,
        };

        setActiveSource(nextSource);
        setSegments([]);
        setCurrentTimeSec(0);
        await applyChannelPresetOrDefault(nextSource);

        if (!meta.staticHostMode) {
          setLoadingMessage('正在擷取並重組 YouTube 字幕語句…');
          const capData = await fetchYoutubeCaptionsIfAvailable(
            meta.videoId,
            fetch,
            customProxyUrl
          );
          if (capData && capData.cues.length > 0) {
            const merged = mergeCaptionCues(capData.cues, {
              filterFillers: settings.captionStyle.filterFillerWords,
              customKeywords: settings.captionStyle.customKeywords,
            });
            setSegments(merged);
            setEngineBadge(`已載入字幕 (${capData.selectedLang || 'CC'})`);
            showToast(`已載入並重組 ${merged.length} 句上下文字幕，將自動精準翻譯`);
          } else {
            setEngineBadge('此影片無 CC，可抓分頁聲音或貼上逐字稿');
            showToast('此影片未提供原生字幕，可點擊「抓分頁聲音翻譯」或右側「貼上逐字稿」');
          }
        } else {
          setEngineBadge('可點「抓分頁聲音」或右側「貼上逐字稿」');
          showToast('已載入 YouTube 影片；可點右側「抓分頁聲音翻譯」或貼上 YouTube 逐字稿');
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '無法開啟此連結');
      } finally {
        setLoadingMessage(null);
      }
    },
    [
      applyChannelPresetOrDefault,
      cleanupActiveSession,
      settings.captionStyle.customKeywords,
      settings.captionStyle.filterFillerWords,
      settings.translation.captionProxyUrl,
      showToast,
    ]
  );

  const handleOpenYoutubeRef = useRef(handleOpenYoutube);
  handleOpenYoutubeRef.current = handleOpenYoutube;

  const handleOpenDemo = useCallback(async () => {
    setErrorMessage(null);
    cleanupActiveSession();
    sessionIdRef.current = `demo-${Date.now()}`;
    const ctrl = createDemoBroadcastStream();
    demoCtrlRef.current = ctrl;
    setDemoPlaying(true);

    const nextSource: ActiveMediaSource = {
      type: 'demo',
      title: '2026 無障礙與手語即時轉播（互動示範）',
      channelKey: 'demo:accessibility-summit',
      channelName: '示範無障礙轉播頻道',
      mediaStream: ctrl.stream,
    };
    setActiveSource(nextSource);
    setCurrentTimeSec(0);
    setSegments(buildDemoSegments(settings.translation.targetLang));
    await applyChannelPresetOrDefault(nextSource);
    showToast('已開啟示範直播：可隨時拖曳框選手語區、切換 4 種版面與 13 種語言');
  }, [applyChannelPresetOrDefault, cleanupActiveSession, settings.translation.targetLang, showToast]);

  const handleOpenLocalFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      cleanupActiveSession();
      sessionIdRef.current = `file-${Date.now()}`;
      const objectUrl = URL.createObjectURL(file);
      const nextSource: ActiveMediaSource = {
        type: 'file',
        title: file.name,
        channelKey: `file:${file.name.replace(/\d+/g, '#')}`,
        channelName: `本機影片：${file.name}`,
        objectUrl,
      };
      setActiveSource(nextSource);
      setSegments([]);
      setCurrentTimeSec(0);
      setEngineBadge('本機影片（可匯入 SRT 或開啟語音辨識）');
      await applyChannelPresetOrDefault(nextSource);
    },
    [applyChannelPresetOrDefault, cleanupActiveSession]
  );

  const handleOpenHlsUrl = useCallback(
    async (url: string) => {
      setErrorMessage(null);
      if (!isSafeMediaUrl(url)) {
        setErrorMessage('僅允許安全的 HTTPS 直播串流網址');
        return;
      }
      cleanupActiveSession();
      sessionIdRef.current = `hls-${Date.now()}`;
      let hostLabel = 'HLS 直播流';
      try {
        hostLabel = new URL(url).hostname;
      } catch {
        // ignore
      }
      const nextSource: ActiveMediaSource = {
        type: 'hls',
        title: `HLS 直播：${hostLabel}`,
        channelKey: `hls:${hostLabel}`,
        channelName: hostLabel,
        url,
      };
      setActiveSource(nextSource);
      setSegments([]);
      setCurrentTimeSec(0);
      setEngineBadge('HLS 直播（可開啟即時語音辨識）');
      await applyChannelPresetOrDefault(nextSource);
    },
    [applyChannelPresetOrDefault, cleanupActiveSession]
  );

  const handleOpenCamera = useCallback(async () => {
    setErrorMessage(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage('此瀏覽器不支援相機存取（請確認網址為 HTTPS 或 localhost）。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: true,
      });
      cleanupActiveSession();
      sessionIdRef.current = `cam-${Date.now()}`;
      const nextSource: ActiveMediaSource = {
        type: 'camera',
        title: '現場鏡頭手語放大與即時字幕',
        channelKey: 'camera:field-assist',
        channelName: '現場鏡頭模式',
        mediaStream: stream,
      };
      setActiveSource(nextSource);
      setSegments([]);
      setCurrentTimeSec(0);
      setEngineBadge('現場收音待命（點擊麥克風開始辨識）');
      await applyChannelPresetOrDefault(nextSource);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `無法啟動鏡頭與麥克風：${err.message}`
          : '無法取得鏡頭與麥克風權限'
      );
    }
  }, [applyChannelPresetOrDefault, cleanupActiveSession]);

  const handleOpenScreenCapture = useCallback(async () => {
    setErrorMessage(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErrorMessage('此裝置不支援分頁／視窗擷取。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60 } },
        audio: true,
      });
      cleanupActiveSession();
      sessionIdRef.current = `screen-${Date.now()}`;
      const trackLabel = stream.getVideoTracks()[0]?.label || '擷取分頁／視窗';
      const nextSource: ActiveMediaSource = {
        type: 'screen-capture',
        title: `分頁擷取：${trackLabel}`,
        channelKey: `screen:${trackLabel.slice(0, 40)}`,
        channelName: trackLabel,
        mediaStream: stream,
      };
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        showToast('分頁畫面分享已結束');
      });
      setActiveSource(nextSource);
      setSegments([]);
      setCurrentTimeSec(0);
      setEngineBadge(
        stream.getAudioTracks().length > 0
          ? '已擷取分頁音訊（點擊即時語音辨識即可翻譯）'
          : '僅畫面擷取（建議重新分享並勾選分頁音訊）'
      );
      await applyChannelPresetOrDefault(nextSource);
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') return;
      setErrorMessage(
        err instanceof Error ? `無法擷取分頁畫面：${err.message}` : '擷取分頁畫面失敗'
      );
    }
  }, [applyChannelPresetOrDefault, cleanupActiveSession, showToast]);

  // Shared helper to push live ASR chunks into timeline with 0ms UI latency
  const pushLiveChunkWithSettings = useCallback(
    async (
      chunk: {
        original: string;
        translated?: string;
        isFinal: boolean;
        engineUsed: string;
      },
      effectiveTranslationSettings: AppSettings['translation']
    ) => {
      setAsrFeedback(null);
      if (!chunk.isFinal) {
        setInterimText(chunk.original);
        return;
      }
      setInterimText(null);
      const elapsedLiveSec = (Date.now() - liveStartMsRef.current) / 1000;
      const nowSec =
        currentTimeRef.current > 0 ? currentTimeRef.current : elapsedLiveSec;
      const segId = `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const immediateTranslated = chunk.translated
        ? postProcessTranslation(chunk.translated, effectiveTranslationSettings.targetLang)
        : undefined;

      const baseSeg: CaptionSegment = {
        id: segId,
        startSec: nowSec,
        endSec: nowSec + 4,
        originalText: chunk.original,
        cleanedText: chunk.original,
        translatedText: immediateTranslated,
        targetLang: effectiveTranslationSettings.targetLang,
        engineUsed: chunk.engineUsed,
        isLive: true,
        highlights: extractHighlights(
          immediateTranslated || chunk.original,
          settings.captionStyle.customKeywords
        ),
      };
      setEngineBadge(chunk.engineUsed);
      setSegments((prev) => [...prev.slice(-299), baseSeg]);

      if (!immediateTranslated) {
        setIsTranslating(true);
        try {
          const res = await translateCaptionBatch({
            items: [{ id: segId, text: chunk.original }],
            settings: effectiveTranslationSettings,
            topicTitle: activeSource?.title,
          });
          const translated = res[0]?.translatedText || chunk.original;
          const engineUsed = `${chunk.engineUsed} ＋ ${res[0]?.engineUsed || '翻譯'}`;
          setEngineBadge(engineUsed);
          setSegments((prev) =>
            prev.map((s) =>
              s.id === segId
                ? {
                    ...s,
                    translatedText: translated,
                    engineUsed,
                    highlights: extractHighlights(
                      translated,
                      settings.captionStyle.customKeywords
                    ),
                  }
                : s
            )
          );
        } finally {
          setIsTranslating(false);
        }
      }
    },
    [activeSource?.title, settings.captionStyle.customKeywords]
  );

  // Start or stop Live ASR with instant display, live audio meter, and clean fatal error feedback
  const startLiveAsrWithLang = useCallback(
    async (overrideSourceLang?: 'auto' | AppSettings['translation']['targetLang']) => {
      stopAsrRef.current?.();
      stopAsrRef.current = null;
      setAsrFeedback(null);
      setAudioLevel(0);

      const effectiveTranslationSettings = overrideSourceLang
        ? { ...settings.translation, sourceLang: overrideSourceLang }
        : settings.translation;

      liveStartMsRef.current = Date.now();
      const pushLiveChunk = (chunk: {
        original: string;
        translated?: string;
        isFinal: boolean;
        engineUsed: string;
      }) => pushLiveChunkWithSettings(chunk, effectiveTranslationSettings);

      const startMicGeminiVad = async (): Promise<boolean> => {
        if (
          !effectiveTranslationSettings.geminiApiKey.trim() ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          return false;
        }
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const stopVad = startVadAudioTranslation({
            stream: micStream,
            sourceLang: effectiveTranslationSettings.sourceLang,
            targetLang: effectiveTranslationSettings.targetLang,
            geminiApiKey: effectiveTranslationSettings.geminiApiKey.trim(),
            geminiModel: effectiveTranslationSettings.geminiModel,
            glossary: effectiveTranslationSettings.glossary,
            onChunk: (c) => void pushLiveChunk(c),
            onAudioLevel: setAudioLevel,
            onStatus: (s) => {
              setEngineBadge(s);
              showToast(s);
            },
            onError: (msg, fatal) => {
              setAsrFeedback(msg);
              showToast(msg);
              if (fatal) {
                stopAsrRef.current?.();
                stopAsrRef.current = null;
                setIsLiveAsrActive(false);
              }
            },
          });
          stopAsrRef.current = () => {
            stopVad();
            micStream.getTracks().forEach((t) => t.stop());
          };
          setIsLiveAsrActive(true);
          return true;
        } catch {
          setAsrFeedback('無法取得麥克風權限，請於瀏覽器網址列允許麥克風存取。');
          return false;
        }
      };

      const hasStreamAudio = Boolean(
        activeSource?.mediaStream && activeSource.mediaStream.getAudioTracks().length > 0
      );

      // Prefer direct tab/camera audio stream -> Gemini VAD when Gemini key is set
      if (hasStreamAudio && effectiveTranslationSettings.geminiApiKey.trim()) {
        stopAsrRef.current = startVadAudioTranslation({
          stream: activeSource!.mediaStream,
          sourceLang: effectiveTranslationSettings.sourceLang,
          targetLang: effectiveTranslationSettings.targetLang,
          geminiApiKey: effectiveTranslationSettings.geminiApiKey.trim(),
          geminiModel: effectiveTranslationSettings.geminiModel,
          glossary: effectiveTranslationSettings.glossary,
          onChunk: (c) => void pushLiveChunk(c),
          onAudioLevel: setAudioLevel,
          onStatus: (s) => {
            setEngineBadge(s);
            showToast(s);
          },
          onError: (msg, fatal) => {
            setAsrFeedback(msg);
            showToast(msg);
            if (fatal) {
              stopAsrRef.current?.();
              stopAsrRef.current = null;
              setIsLiveAsrActive(false);
            }
          },
        });
        setIsLiveAsrActive(true);
        return;
      }

      // If Gemini key is set on YouTube/local video, Gemini mic VAD works even in browsers that block Google Web Speech
      if (effectiveTranslationSettings.geminiApiKey.trim()) {
        const started = await startMicGeminiVad();
        if (started) return;
      }

      // Free browser Web Speech API (with live audio level meter + fatal error stop)
      if (viewport.canWebSpeech) {
        stopAsrRef.current = startBrowserSpeechRecognition({
          sourceLang: effectiveTranslationSettings.sourceLang,
          targetLang: effectiveTranslationSettings.targetLang,
          onChunk: (c) => void pushLiveChunk(c),
          onAudioLevel: setAudioLevel,
          onStatus: (s) => {
            setEngineBadge(s);
            showToast(s);
          },
          onError: (msg, fatal) => {
            setAsrFeedback(msg);
            showToast(msg);
            if (fatal) {
              stopAsrRef.current = null;
              setIsLiveAsrActive(false);
              setAudioLevel(0);
              setEngineBadge('語音辨識已停止');
            }
          },
        });
        setIsLiveAsrActive(true);
        return;
      }

      const fallbackMsg =
        '此瀏覽器不支援內建語音辨識；請改用 Google Chrome／Edge，或於「設定」填入 Gemini API Key，或直接點右側「貼上」YouTube 逐字稿。';
      setAsrFeedback(fallbackMsg);
      showToast(fallbackMsg);
    },
    [
      activeSource,
      pushLiveChunkWithSettings,
      settings.translation,
      showToast,
      viewport.canWebSpeech,
    ]
  );

  // Direct Desktop Tab / Source Audio Capture -> Gemini VAD live translation (works even with headphones!)
  const handleStartTabAudioAsr = useCallback(async () => {
    const apiKey = settings.translation.geminiApiKey.trim();
    if (!apiKey) {
      const msg =
        '直接抓分頁／影片聲音翻譯需使用免費 Gemini API Key（瀏覽器免費語音辨識僅支援麥克風）。請先於「設定」填入 Key，即可一鍵直抓本分頁音訊。';
      setAsrFeedback(msg);
      showToast('請先於設定填入免費 Gemini API Key，即可直接抓分頁聲音翻譯');
      setSettingsOpen(true);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      const msg =
        '此裝置或瀏覽器不支援分頁音訊擷取；請改用桌機 Chrome／Edge，或點擊「貼上逐字稿」。';
      setAsrFeedback(msg);
      showToast(msg);
      return;
    }

    stopAsrRef.current?.();
    stopAsrRef.current = null;
    setAsrFeedback(null);
    setAudioLevel(0);

    try {
      const displayOpts = {
        video: true,
        audio: true,
        preferCurrentTab: true,
      } as DisplayMediaStreamOptions;
      const captureStream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
      const audioTracks = captureStream.getAudioTracks();

      if (audioTracks.length === 0) {
        captureStream.getTracks().forEach((t) => t.stop());
        const msg =
          '未擷取到分頁音訊：請在瀏覽器選擇「此分頁」時，確認已開啟底部的「同時分享分頁音訊」開關。';
        setAsrFeedback(msg);
        showToast(msg);
        return;
      }

      liveStartMsRef.current = Date.now();
      const effectiveTranslationSettings = settings.translation;
      const audioOnlyStream = new MediaStream(audioTracks);

      const stopVad = startVadAudioTranslation({
        stream: audioOnlyStream,
        sourceLang: effectiveTranslationSettings.sourceLang,
        targetLang: effectiveTranslationSettings.targetLang,
        geminiApiKey: apiKey,
        geminiModel: effectiveTranslationSettings.geminiModel,
        glossary: effectiveTranslationSettings.glossary,
        onChunk: (c) => void pushLiveChunkWithSettings(c, effectiveTranslationSettings),
        onAudioLevel: setAudioLevel,
        onStatus: (s) => {
          setEngineBadge(`分頁直抓：${s}`);
          showToast(`已開始直接抓取分頁聲音並即時翻譯（戴耳機也能用）`);
        },
        onError: (msg, fatal) => {
          setAsrFeedback(msg);
          showToast(msg);
          if (fatal) {
            stopAsrRef.current?.();
            stopAsrRef.current = null;
            setIsLiveAsrActive(false);
            setAudioLevel(0);
          }
        },
      });

      const cleanupAll = () => {
        stopVad();
        captureStream.getTracks().forEach((t) => t.stop());
      };

      audioTracks[0].addEventListener('ended', () => {
        stopVad();
        captureStream.getTracks().forEach((t) => t.stop());
        stopAsrRef.current = null;
        setIsLiveAsrActive(false);
        setAudioLevel(0);
        setEngineBadge('分頁音訊擷取已停止');
      });

      stopAsrRef.current = cleanupAll;
      setIsLiveAsrActive(true);
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        return;
      }
      const msg =
        err instanceof Error ? `無法擷取分頁聲音：${err.message}` : '無法擷取分頁聲音';
      setAsrFeedback(msg);
      showToast(msg);
    }
  }, [pushLiveChunkWithSettings, settings.translation, showToast]);

  const handleToggleLiveAsr = useCallback(async () => {
    if (isLiveAsrActive) {
      stopAsrRef.current?.();
      stopAsrRef.current = null;
      setIsLiveAsrActive(false);
      setAudioLevel(0);
      setInterimText(null);
      setEngineBadge('輔助字幕待命');
      showToast('已停止即時語音辨識');
      return;
    }
    await startLiveAsrWithLang();
  }, [isLiveAsrActive, showToast, startLiveAsrWithLang]);

  const handlePasteTranscriptText = useCallback(
    (rawText: string) => {
      const cues = parseFlexibleTranscriptText(rawText);
      if (cues.length === 0) {
        showToast('無法從貼上的文字中解析出有效逐字稿內容');
        return;
      }
      const merged = mergeCaptionCues(cues, {
        filterFillers: settings.captionStyle.filterFillerWords,
        customKeywords: settings.captionStyle.customKeywords,
      });
      setAsrFeedback(null);
      setSegments(merged);
      setEngineBadge(`已載入 ${merged.length} 句逐字稿，翻譯中…`);
      showToast(`已載入 ${merged.length} 句逐字稿，自動精準翻譯並同步時間軸`);
    },
    [settings.captionStyle.customKeywords, settings.captionStyle.filterFillerWords, showToast]
  );

  const handleImportSubtitleFile = useCallback(
    async (file: File) => {
      if (file.size > 5 * 1024 * 1024) {
        showToast('字幕檔案超過 5 MB 上限，請選擇標準 .srt 或 .vtt 檔案');
        return;
      }
      const text = await file.text();
      const rawCues = parseSubtitleFile(text);
      if (rawCues.length === 0) {
        showToast('無法從檔案中解析出有效字幕段落（支援 .srt / .vtt）');
        return;
      }
      const merged = mergeCaptionCues(rawCues, {
        filterFillers: settings.captionStyle.filterFillerWords,
        customKeywords: settings.captionStyle.customKeywords,
      });
      setSegments(merged);
      setEngineBadge(`已匯入 ${file.name}`);
      showToast(`已匯入並重組 ${merged.length} 句字幕，開始精準多國翻譯`);
    },
    [settings.captionStyle.customKeywords, settings.captionStyle.filterFillerWords, showToast]
  );

  const handleSeekTo = useCallback(
    (seconds: number) => {
      if (activeSource?.type === 'demo' && demoCtrlRef.current) {
        demoCtrlRef.current.seek(seconds);
        setCurrentTimeSec(seconds);
      } else {
        setSeekRequest((prev) => ({ time: seconds, seq: (prev?.seq || 0) + 1 }));
        setCurrentTimeSec(seconds);
      }
      if (viewport.deviceClass === 'mobile') {
        setTranscriptOpen(false);
      }
    },
    [activeSource?.type, viewport.deviceClass]
  );

  // Determine currently active caption segment (live mode shows latest segment)
  const activeSegment = useMemo(() => {
    if (segments.length === 0) return null;
    if (isLiveAsrActive || activeSource?.type === 'camera' || activeSource?.type === 'screen-capture') {
      return segments[segments.length - 1];
    }
    return findActiveSegment(segments, currentTimeSec);
  }, [activeSource?.type, currentTimeSec, isLiveAsrActive, segments]);

  // Global keyboard shortcuts while viewing
  useKeyboardShortcuts({
    enabled: Boolean(activeSource) && !settingsOpen,
    onToggleMagnifierOverlay: () => setMagnifierVisible((v) => !v),
    onToggleCaptions: () => {
      void handleUpdateSettings({
        ...settings,
        captionStyle: {
          ...settings.captionStyle,
          enabled: !settings.captionStyle.enabled,
        },
      });
    },
    onToggleCropMode: () => setIsCropping((v) => !v),
    onToggleTranscript: () => setTranscriptOpen((v) => !v),
    onToggleFullscreen: () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }
    },
    onTogglePlayPause:
      activeSource?.type === 'demo'
        ? () => {
            const next = !demoPlaying;
            demoCtrlRef.current?.setPlaying(next);
            setDemoPlaying(next);
          }
        : undefined,
  });

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  // Clean up any open streams, timers, or object URLs on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      stopAsrRef.current?.();
      demoCtrlRef.current?.destroy();
    };
  }, []);

  const handleStableTimeUpdate = useCallback((sec: number) => {
    setCurrentTimeSec(sec);
  }, []);

  return (
    <>
      {!activeSource ? (
        <SourceSelector
          viewport={viewport}
          uiTheme={settings.uiTheme || 'light'}
          onToggleUiTheme={() => {
            const nextTheme = settings.uiTheme === 'light' ? 'dark' : 'light';
            void handleUpdateSettings({ ...settings, uiTheme: nextTheme });
          }}
          targetLang={settings.translation.targetLang}
          onChangeTargetLang={(lang) => {
            void handleUpdateSettings({
              ...settings,
              translation: { ...settings.translation, targetLang: lang },
            });
          }}
          onOpenYoutube={handleOpenYoutube}
          onOpenLocalFile={(f) => void handleOpenLocalFile(f)}
          onOpenHlsUrl={(u) => void handleOpenHlsUrl(u)}
          onOpenCamera={handleOpenCamera}
          onOpenScreenCapture={handleOpenScreenCapture}
          onOpenDemo={() => void handleOpenDemo()}
          presets={presets}
          onResumePreset={(p) => {
            if (p.sampleUrl && p.sourceType === 'youtube') {
              void handleOpenYoutube(p.sampleUrl);
            } else if (p.sampleUrl && p.sourceType === 'hls') {
              void handleOpenHlsUrl(p.sampleUrl);
            }
          }}
          onDeletePreset={(key) => {
            void deleteChannelPreset(key).then(async () => {
              setPresets(await listChannelPresets());
              showToast('已移除該頻道記憶');
            });
          }}
          recentSessions={recentSessions}
          onOpenSettings={() => setSettingsOpen(true)}
          canInstallPwa={Boolean(installPrompt)}
          onInstallPwa={() => void handleInstallPwa()}
          loadingMessage={loadingMessage}
          errorMessage={errorMessage}
        />
      ) : (
        <ResponsiveStage
          source={activeSource}
          viewport={viewport}
          settings={settings}
          crop={crop}
          layoutMode={layoutMode}
          fitMode={fitMode}
          splitRatio={splitRatio}
          rightSplitRatio={rightSplitRatio}
          pip={pip}
          magnifierVisible={magnifierVisible}
          isCropping={isCropping}
          onboardingStep={onboardingStep}
          segments={segments}
          activeSegment={activeSegment}
          interimText={interimText}
          isTranslating={isTranslating}
          isLiveAsrActive={isLiveAsrActive}
          audioLevel={audioLevel}
          asrFeedback={asrFeedback}
          engineBadge={engineBadge}
          seekRequest={seekRequest}
          onChangeCrop={setCrop}
          onConfirmCrop={() => {
            setIsCropping(false);
            setOnboardingStep(0);
            if (!settings.hasCompletedOnboarding) {
              void handleUpdateSettings({
                ...settings,
                hasCompletedOnboarding: true,
              });
            }
            void persistCurrentPreset({ crop });
            showToast(`已記憶「${activeSource.channelName}」的手語框選範圍`);
          }}
          onToggleCropMode={() => setIsCropping((v) => !v)}
          onChangeLayoutMode={(mode) => {
            setLayoutMode(mode);
            void persistCurrentPreset({ layoutMode: mode });
          }}
          onChangeFitMode={(fit) => {
            setFitMode(fit);
            void persistCurrentPreset({ fitMode: fit });
          }}
          onChangeSplitRatio={(r) => {
            setSplitRatio(r);
            void persistCurrentPreset({ splitRatio: r });
          }}
          onChangeRightSplitRatio={(r) => {
            setRightSplitRatio(r);
            void persistCurrentPreset({ rightSplitRatio: r });
          }}
          onChangePip={(nextPip) => {
            setPip(nextPip);
            void persistCurrentPreset({ pip: nextPip });
          }}
          onToggleMagnifierVisible={() => setMagnifierVisible((v) => !v)}
          onToggleCaptions={() => {
            void handleUpdateSettings({
              ...settings,
              captionStyle: {
                ...settings.captionStyle,
                enabled: !settings.captionStyle.enabled,
              },
            });
          }}
          onChangeSourceLang={(lang) => {
            void handleUpdateSettings({
              ...settings,
              translation: { ...settings.translation, sourceLang: lang },
            });
            if (isLiveAsrActive) {
              void startLiveAsrWithLang(lang);
            }
          }}
          onChangeTargetLang={(lang) => {
            void handleUpdateSettings({
              ...settings,
              translation: { ...settings.translation, targetLang: lang },
            });
          }}
          onChangeDisplayMode={(mode: CaptionDisplayMode) => {
            void handleUpdateSettings({
              ...settings,
              captionStyle: { ...settings.captionStyle, displayMode: mode },
            });
          }}
          onAdjustFontSize={(delta) => {
            const nextSize = Math.min(
              44,
              Math.max(18, settings.captionStyle.fontSizePx + delta)
            );
            void handleUpdateSettings({
              ...settings,
              captionStyle: { ...settings.captionStyle, fontSizePx: nextSize },
            });
          }}
          onToggleLiveAsr={() => void handleToggleLiveAsr()}
          onStartTabAudioAsr={() => void handleStartTabAudioAsr()}
          onPasteTranscriptText={handlePasteTranscriptText}
          onOpenTranscript={() => setTranscriptOpen(true)}
          onSeekTo={handleSeekTo}
          onImportSubtitleFile={handleImportSubtitleFile}
          onOpenSettings={() => setSettingsOpen(true)}
          onBackHome={() => {
            cleanupActiveSession();
            setActiveSource(null);
            setSegments([]);
            setTranscriptOpen(false);
          }}
          onSwitchToScreenCapture={
            viewport.canScreenCapture ? () => void handleOpenScreenCapture() : undefined
          }
          onTimeUpdate={handleStableTimeUpdate}
          demoControls={
            activeSource.type === 'demo'
              ? {
                  isPlaying: demoPlaying,
                  onTogglePlay: () => {
                    const next = !demoPlaying;
                    demoCtrlRef.current?.setPlaying(next);
                    setDemoPlaying(next);
                  },
                }
              : undefined
          }
        />
      )}

      <TranscriptDrawer
        open={transcriptOpen}
        isMobile={viewport.deviceClass === 'mobile'}
        displayMode={settings.captionStyle.displayMode}
        segments={segments}
        activeSegmentId={activeSegment?.id || null}
        title={activeSource?.title || 'transcript'}
        onClose={() => setTranscriptOpen(false)}
        onSeekTo={handleSeekTo}
        onImportSubtitleFile={handleImportSubtitleFile}
      />

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        presets={presets}
        canBrowserTranslator={viewport.canBrowserTranslator}
        onUpdateSettings={(next) => void handleUpdateSettings(next)}
        onDeletePreset={(key) => {
          void deleteChannelPreset(key).then(async () => {
            setPresets(await listChannelPresets());
            showToast('已移除該頻道記憶');
          });
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Non-intrusive accessible confirmation toast (bottom-aligned so header & interpreter stay clear) */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 flex w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 items-center gap-2 rounded-xl border border-[var(--accent-lens)] bg-[var(--bg-canvas)]/95 px-4 py-2.5 text-base font-medium text-[var(--ink-primary)] shadow-2xl md:bottom-5 md:left-auto md:right-5 md:w-auto md:translate-x-0"
        >
          <KubaiIcon name="circle-check" size={20} className="text-[var(--accent-lens)]" />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}

// Keep unused constant referenced cleanly for Vite tree-shaking
void DEMO_DURATION_SEC;
