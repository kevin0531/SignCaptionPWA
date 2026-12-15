import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clamp,
  computeIframeCropCss,
  resolvePipBox,
} from '../engines/cropMath';
import { startCanvasMagnifier } from '../engines/canvasMagnifier';
import {
  describeYoutubeError,
  DualYoutubeSyncCoordinator,
  isYoutubeEmbedForbiddenError,
  loadYoutubeIframeApi,
  type YoutubePlayerLike,
} from '../engines/youtubeSyncController';
import {
  openDocumentPipWindow,
  type DocumentPipSession,
} from '../engines/documentPip';
import type {
  ActiveMediaSource,
  AppSettings,
  CaptionDisplayMode,
  CaptionSegment,
  FitMode,
  LanguageCode,
  LayoutMode,
  NormalizedCropRect,
  PipCorner,
  PipPosition,
} from '../types';
import type { ViewportCapabilities } from '../hooks/useViewportMode';
import { CropSelectorOverlay } from './CropSelectorOverlay';
import { AssistiveCaptionBar } from './AssistiveCaptionBar';
import { InlineTranscriptPanel } from './InlineTranscriptPanel';
import { KubaiIcon } from './KubaiIcon';

interface ResponsiveStageProps {
  source: ActiveMediaSource;
  viewport: ViewportCapabilities;
  settings: AppSettings;
  crop: NormalizedCropRect;
  layoutMode: LayoutMode;
  fitMode: FitMode;
  splitRatio: number;
  rightSplitRatio: number;
  pip: PipPosition;
  magnifierVisible: boolean;
  isCropping: boolean;
  onboardingStep: number;
  segments: CaptionSegment[];
  activeSegment: CaptionSegment | null;
  interimText: string | null;
  isTranslating: boolean;
  isLiveAsrActive: boolean;
  audioLevel: number;
  asrFeedback: string | null;
  engineBadge: string;
  seekRequest: { time: number; seq: number } | null;
  onChangeCrop: (next: NormalizedCropRect) => void;
  onConfirmCrop: () => void;
  onToggleCropMode: () => void;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  onChangeFitMode: (fit: FitMode) => void;
  onChangeSplitRatio: (ratio: number) => void;
  onChangeRightSplitRatio: (ratio: number) => void;
  onChangePip: (pip: PipPosition) => void;
  onToggleMagnifierVisible: () => void;
  onToggleCaptions: () => void;
  onChangeSourceLang: (lang: 'auto' | LanguageCode) => void;
  onChangeTargetLang: (lang: LanguageCode) => void;
  onChangeDisplayMode: (mode: CaptionDisplayMode) => void;
  onAdjustFontSize: (delta: number) => void;
  onToggleLiveAsr: () => void;
  onPasteTranscriptText: (rawText: string) => void;
  onOpenTranscript: () => void;
  onSeekTo: (seconds: number) => void;
  onImportSubtitleFile: (file: File) => Promise<void>;
  onOpenSettings: () => void;
  onBackHome: () => void;
  onSwitchToScreenCapture?: () => void;
  onTimeUpdate: (currentSec: number, durationSec: number) => void;
  demoControls?: {
    isPlaying: boolean;
    onTogglePlay: () => void;
  };
}

export function ResponsiveStage({
  source,
  viewport,
  settings,
  crop,
  layoutMode,
  fitMode,
  splitRatio,
  rightSplitRatio,
  pip,
  magnifierVisible,
  isCropping,
  onboardingStep,
  segments,
  activeSegment,
  interimText,
  isTranslating,
  isLiveAsrActive,
  audioLevel,
  asrFeedback,
  engineBadge,
  seekRequest,
  onChangeCrop,
  onConfirmCrop,
  onToggleCropMode,
  onChangeLayoutMode,
  onChangeFitMode,
  onChangeSplitRatio,
  onChangeRightSplitRatio,
  onChangePip,
  onToggleMagnifierVisible,
  onToggleCaptions,
  onChangeSourceLang,
  onChangeTargetLang,
  onChangeDisplayMode,
  onAdjustFontSize,
  onToggleLiveAsr,
  onPasteTranscriptText,
  onOpenTranscript,
  onSeekTo,
  onImportSubtitleFile,
  onOpenSettings,
  onBackHome,
  onSwitchToScreenCapture,
  onTimeUpdate,
  demoControls,
}: ResponsiveStageProps) {
  const stageShellRef = useRef<HTMLDivElement | null>(null);
  const splitAreaRef = useRef<HTMLDivElement | null>(null);
  const rightColumnRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const magCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const magViewportRef = useRef<HTMLDivElement | null>(null);

  const ytMainIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytMagIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytCoordinatorRef = useRef<DualYoutubeSyncCoordinator>(
    new DualYoutubeSyncCoordinator()
  );

  const cropRef = useRef(crop);
  cropRef.current = crop;
  const fitModeRef = useRef(fitMode);
  fitModeRef.current = fitMode;
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;
  const lastYtTimeRef = useRef<number>(0);

  const [magBoxSize, setMagBoxSize] = useState({ width: 320, height: 240 });
  const [stageBoxSize, setStageBoxSize] = useState({ width: 1000, height: 560 });
  const [ytError, setYtError] = useState<{ code: number; message: string } | null>(
    null
  );
  const [ytStarted, setYtStarted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [docPipSession, setDocPipSession] = useState<DocumentPipSession | null>(null);
  const docPipSessionRef = useRef<DocumentPipSession | null>(null);
  const docPipStopCanvasRef = useRef<(() => void) | null>(null);
  docPipSessionRef.current = docPipSession;

  const isYoutube = source.type === 'youtube';
  const isMobile = viewport.deviceClass === 'mobile';

  // Observe magnifier viewport size & stage container size
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    if (magViewportRef.current) {
      const el = magViewportRef.current;
      const update = () => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setMagBoxSize({ width: r.width, height: r.height });
        }
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      cleanups.push(() => ro.disconnect());
    }
    if (splitAreaRef.current) {
      const el = splitAreaRef.current;
      const update = () => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setStageBoxSize({ width: r.width, height: r.height });
        }
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      cleanups.push(() => ro.disconnect());
    }
    return () => cleanups.forEach((fn) => fn());
  }, [layoutMode, magnifierVisible]);

  // Listen to fullscreenchange
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Attach native <video> source (Local file, HLS, Camera, Screen Capture, or Demo Stream)
  useEffect(() => {
    if (isYoutube) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let hlsInstance: { destroy: () => void } | null = null;

    if (source.mediaStream) {
      video.srcObject = source.mediaStream;
      video.muted = source.type === 'camera' || source.type === 'demo';
      void video.play().catch(() => {});
    } else if (source.type === 'hls' && source.url) {
      video.srcObject = null;
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = source.url;
        void video.play().catch(() => {});
      } else {
        const streamUrl = source.url;
        void import('hls.js').then(({ default: Hls }) => {
          if (cancelled || !Hls.isSupported()) return;
          const instance = new Hls();
          hlsInstance = instance;
          instance.loadSource(streamUrl);
          instance.attachMedia(video);
          instance.on(Hls.Events.MANIFEST_PARSED, () => {
            void video.play().catch(() => {});
          });
        });
      }
    } else if (source.objectUrl) {
      video.srcObject = null;
      video.src = source.objectUrl;
    }

    const handleTime = () => {
      if (source.type !== 'demo') {
        onTimeUpdateRef.current(video.currentTime || 0, video.duration || 0);
      }
    };
    video.addEventListener('timeupdate', handleTime);

    return () => {
      cancelled = true;
      video.removeEventListener('timeupdate', handleTime);
      if (hlsInstance) {
        hlsInstance.destroy();
      }
      if (video.srcObject) {
        video.srcObject = null;
      }
    };
  }, [isYoutube, source]);

  // Start 60fps Canvas magnifier for all non-YouTube sources
  useEffect(() => {
    if (isYoutube || !magnifierVisible) return;
    const video = videoRef.current;
    const canvas = magCanvasRef.current;
    if (!video || !canvas) return;

    return startCanvasMagnifier({
      video,
      canvas,
      getCrop: () => cropRef.current,
      getFitMode: () => fitModeRef.current,
      smoothFactor: source.type === 'camera' ? 0.18 : 0.35,
    });
  }, [isYoutube, magnifierVisible, source, layoutMode]);

  // Attach YouTube IFrame API directly onto real-origin main & magnifier <iframe> elements
  useEffect(() => {
    if (!isYoutube || !source.videoId) return;
    let cancelled = false;
    let mainPlayer: YoutubePlayerLike | null = null;
    let magPlayer: YoutubePlayerLike | null = null;
    const coordinator = ytCoordinatorRef.current;

    setYtError(null);
    setYtStarted(false);

    const setup = async () => {
      try {
        const YT = await loadYoutubeIframeApi();
        if (cancelled) return;

        if (ytMainIframeRef.current) {
          mainPlayer = new YT.Player(ytMainIframeRef.current, {
            events: {
              onReady: () => {
                if (!cancelled && mainPlayer) {
                  coordinator.attachMain(mainPlayer);
                  coordinator.startDriftMonitor((t, d) => {
                    lastYtTimeRef.current = t;
                    onTimeUpdateRef.current(t, d);
                  });
                }
              },
              onStateChange: (ev: { data: number }) => {
                if (ev.data === 1) setYtStarted(true);
                coordinator.handleMainStateChange(ev.data);
              },
              onError: (ev: { data: number }) => {
                setYtError({
                  code: ev.data,
                  message: describeYoutubeError(ev.data),
                });
              },
            },
          });
        }

        if (magnifierVisible && ytMagIframeRef.current) {
          magPlayer = new YT.Player(ytMagIframeRef.current, {
            events: {
              onReady: () => {
                if (!cancelled && magPlayer) {
                  magPlayer.mute();
                  coordinator.attachMagnifier(magPlayer);
                }
              },
            },
          });
        }
      } catch {
        // Direct embed iframes remain visible and playable even if iframe_api is blocked
      }
    };

    void setup();

    return () => {
      cancelled = true;
      coordinator.stopDriftMonitor();
      coordinator.attachMain(null);
      coordinator.attachMagnifier(null);
      try {
        mainPlayer?.destroy();
        magPlayer?.destroy();
      } catch {
        // ignore destroy errors
      }
    };
  }, [isYoutube, source.videoId, layoutMode, magnifierVisible]);

  // Handle external seek requests (e.g. clicking a line in TranscriptDrawer / InlineTranscriptPanel)
  useEffect(() => {
    if (!seekRequest) return;
    if (isYoutube) {
      ytCoordinatorRef.current.seekBoth(seekRequest.time);
    } else if (videoRef.current && source.type !== 'demo') {
      videoRef.current.currentTime = seekRequest.time;
    }
  }, [seekRequest, isYoutube, source.type]);

  // Keep Document PiP caption synced
  useEffect(() => {
    if (!docPipSession) return;
    const translated =
      activeSegment?.translatedText || activeSegment?.cleanedText || interimText || '';
    const original =
      settings.captionStyle.displayMode === 'bilingual' &&
      activeSegment?.cleanedText !== translated
        ? activeSegment?.cleanedText
        : '';
    docPipSession.updateCaption(translated, original);
  }, [docPipSession, activeSegment, interimText, settings.captionStyle.displayMode]);

  // Close Document PiP cleanly only on component unmount
  useEffect(() => {
    return () => {
      docPipStopCanvasRef.current?.();
      docPipSessionRef.current?.close();
    };
  }, []);

  const handleToggleDocumentPip = async () => {
    if (docPipSession) {
      docPipStopCanvasRef.current?.();
      docPipStopCanvasRef.current = null;
      docPipSession.close();
      setDocPipSession(null);
      return;
    }
    const video = videoRef.current;
    if (!video || isYoutube) return;
    try {
      const session = await openDocumentPipWindow(() => {
        docPipStopCanvasRef.current?.();
        docPipStopCanvasRef.current = null;
        setDocPipSession(null);
      });
      setDocPipSession(session);
      docPipStopCanvasRef.current = startCanvasMagnifier({
        video,
        canvas: session.canvas,
        getCrop: () => cropRef.current,
        getFitMode: () => fitModeRef.current,
      });
    } catch {
      // User dismissed or unsupported
    }
  };

  const handleToggleFullscreen = async () => {
    if (!stageShellRef.current) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await stageShellRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  // Drag split divider (horizontal, vertical, or right-column top/bottom)
  const startSplitDrag = (
    e: React.PointerEvent,
    orientation: 'horizontal' | 'vertical' | 'right-vertical'
  ) => {
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      if (orientation === 'right-vertical') {
        const rect = rightColumnRef.current?.getBoundingClientRect();
        if (!rect) return;
        const ratio = (ev.clientY - rect.top) / rect.height;
        onChangeRightSplitRatio(Number(clamp(ratio, 0.28, 0.72).toFixed(3)));
        return;
      }
      const rect = splitAreaRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio =
        orientation === 'horizontal'
          ? (ev.clientX - rect.left) / rect.width
          : (ev.clientY - rect.top) / rect.height;
      onChangeSplitRatio(Number(clamp(ratio, 0.28, 0.72).toFixed(3)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag / Resize Floating PiP window
  const startPipDrag = (e: React.PointerEvent, mode: 'move' | 'resize') => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const resolved = resolvePipBox(pip, stageBoxSize.width, stageBoxSize.height);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (mode === 'move') {
        const nextLeft = clamp(
          resolved.left + dx,
          12,
          Math.max(12, stageBoxSize.width - resolved.width - 12)
        );
        const nextTop = clamp(
          resolved.top + dy,
          12,
          Math.max(12, stageBoxSize.height - resolved.height - 12)
        );
        onChangePip({
          ...pip,
          corner: 'custom',
          xRatio: nextLeft / Math.max(stageBoxSize.width, 1),
          yRatio: nextTop / Math.max(stageBoxSize.height, 1),
        });
      } else {
        onChangePip({
          ...pip,
          widthPx: Math.round(clamp(resolved.width + dx, 180, stageBoxSize.width * 0.75)),
          heightPx: Math.round(clamp(resolved.height + dy, 150, stageBoxSize.height * 0.8)),
        });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const iframeCss = computeIframeCropCss(
    crop,
    magBoxSize.width,
    magBoxSize.height,
    16 / 9,
    fitMode
  );

  const clipTop = Math.max(0, Math.round(-iframeCss.offsetY));
  const clipLeft = Math.max(0, Math.round(-iframeCss.offsetX));
  const clipRight = Math.max(
    0,
    Math.round(iframeCss.innerWidthPx + iframeCss.offsetX - magBoxSize.width)
  );
  const clipBottom = Math.max(
    0,
    Math.round(iframeCss.innerHeightPx + iframeCss.offsetY - magBoxSize.height)
  );

  const { mainYoutubeEmbedSrc, magYoutubeEmbedSrc } = useMemo(() => {
    if (!source.videoId) {
      return { mainYoutubeEmbedSrc: '', magYoutubeEmbedSrc: '' };
    }
    const origin =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : '';
    const safeOriginParam = origin ? `&origin=${encodeURIComponent(origin)}` : '';
    const resumeSec = Math.floor(lastYtTimeRef.current || 0);
    const startParam = resumeSec > 1 ? `&start=${resumeSec}` : '';
    const encodedId = encodeURIComponent(source.videoId);
    return {
      mainYoutubeEmbedSrc: `https://www.youtube.com/embed/${encodedId}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&cc_load_policy=0${startParam}${safeOriginParam}`,
      magYoutubeEmbedSrc: `https://www.youtube.com/embed/${encodedId}?enablejsapi=1&playsinline=1&controls=0&disablekb=1&fs=0&mute=1&rel=0&iv_load_policy=3&modestbranding=1&cc_load_policy=0${startParam}${safeOriginParam}`,
    };
  }, [source.videoId, layoutMode]);

  const resolvedPip = resolvePipBox(pip, stageBoxSize.width, stageBoxSize.height);

  // Main Video Element Block
  const mainVideoBlock = (
    <div className="relative z-10 h-full w-full overflow-hidden bg-black">
      {isYoutube && source.videoId ? (
        <>
          <iframe
            key={`yt-main-${source.videoId}-${layoutMode}`}
            ref={ytMainIframeRef}
            src={mainYoutubeEmbedSrc}
            title={source.title}
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="block h-full w-full border-0"
          />
          {/* Non-blocking single-gesture sync helper pill (never covers desktop YouTube controls) */}
          {!ytStarted && !ytError && !isCropping && (
            <button
              type="button"
              onClick={() => {
                ytCoordinatorRef.current.startSynchronizedPlayback();
                setYtStarted(true);
              }}
              className="absolute bottom-14 left-3 z-20 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-lens)] px-4 py-2 text-base font-bold text-[var(--accent-lens-ink)] shadow-xl hover:brightness-105"
            >
              <KubaiIcon name="play" size={18} />
              同步播放
            </button>
          )}
          {ytError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)]/95 p-6 text-center">
              <KubaiIcon name="circle-alert" size={36} className="text-[var(--accent-danger)]" />
              <p className="max-w-lg text-base font-medium text-[var(--ink-primary)]">
                {ytError.message}
              </p>
              {isYoutubeEmbedForbiddenError(ytError.code) &&
                viewport.canScreenCapture &&
                onSwitchToScreenCapture && (
                  <button
                    type="button"
                    onClick={onSwitchToScreenCapture}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--accent-lens)] px-5 py-2.5 text-base font-bold text-[var(--accent-lens-ink)]"
                  >
                    <KubaiIcon name="screen-share" size={20} />
                    改用桌機分頁擷取繞過限制
                  </button>
                )}
            </div>
          )}
        </>
      ) : (
        <video
          ref={videoRef}
          playsInline
          controls={source.type === 'file' || source.type === 'hls'}
          className="h-full w-full object-contain"
        />
      )}

      {/* Demo Play/Pause helper button */}
      {source.type === 'demo' && demoControls && !isCropping && (
        <button
          type="button"
          onClick={demoControls.onTogglePlay}
          className="absolute bottom-3 left-3 z-20 inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/20 bg-black/75 px-3.5 py-2 text-base font-medium text-white hover:bg-black/90"
        >
          <KubaiIcon name={demoControls.isPlaying ? 'pause' : 'play'} size={18} />
          {demoControls.isPlaying ? '暫停示範' : '繼續示範'}
        </button>
      )}

      {/* Interactive Optical Reticle Crop Overlay */}
      {isCropping && (
        <CropSelectorOverlay
          crop={crop}
          onChangeCrop={onChangeCrop}
          onConfirm={onConfirmCrop}
          onCancel={onboardingStep === 0 ? onToggleCropMode : undefined}
          onboardingStep={onboardingStep}
        />
      )}
    </div>
  );

  // Magnified Sign Language Interpreter Viewport Block (header bar outside canvas so face & hands are NEVER covered)
  const magnifierBlock = (
    <div
      className="flex h-full w-full flex-col overflow-hidden bg-[#090D14]"
      aria-label="手語翻譯員放大顯示區"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-base font-semibold text-[var(--accent-lens)]">
          <KubaiIcon name="hand" size={18} />
          手語放大 {iframeCss.zoomFactor}x
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeFitMode(fitMode === 'cover' ? 'contain' : 'cover')}
            className="min-h-9 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-base font-medium text-[var(--ink-primary)] hover:border-[var(--accent-lens)]"
          >
            {fitMode === 'cover' ? '滿版裁切' : '完整顯示'}
          </button>
          <button
            type="button"
            onClick={onToggleCropMode}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-base font-medium text-[var(--ink-primary)] hover:border-[var(--accent-lens)]"
          >
            <KubaiIcon name="focus" size={18} />
            重框
          </button>
        </div>
      </div>

      <div
        ref={magViewportRef}
        style={{
          overflow: 'clip',
          clipPath: 'inset(0px)',
          contain: 'layout paint size',
          isolation: 'isolate',
        }}
        className="relative min-h-0 w-full flex-1 bg-[#090D14]"
      >
        {isYoutube && source.videoId ? (
          <div
            style={{
              position: 'absolute',
              width: `${iframeCss.innerWidthPx}px`,
              height: `${iframeCss.innerHeightPx}px`,
              left: `${iframeCss.offsetX}px`,
              top: `${iframeCss.offsetY}px`,
              pointerEvents: 'none',
            }}
          >
            <iframe
              key={`yt-mag-${source.videoId}-${layoutMode}`}
              ref={ytMagIframeRef}
              src={magYoutubeEmbedSrc}
              title="手語翻譯員放大鏡"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="autoplay; encrypted-media"
              tabIndex={-1}
              style={{
                clipPath: `inset(${clipTop}px ${clipRight}px ${clipBottom}px ${clipLeft}px)`,
                pointerEvents: 'none',
              }}
              className="block h-full w-full border-0"
            />
          </div>
        ) : (
          <canvas ref={magCanvasRef} className="block h-full w-full" />
        )}
      </div>
    </div>
  );

  const cornerOptions: Array<[PipCorner, string]> = [
    ['top-left', '左上'],
    ['top-right', '右上'],
    ['bottom-left', '左下'],
    ['bottom-right', '右下'],
  ];

  const layoutButtons: Array<{
    id: LayoutMode;
    label: string;
    icon:
      | 'panel-right-open'
      | 'square-split-horizontal'
      | 'picture-in-picture'
      | 'scan-user';
  }> = [
    { id: 'studio-split', label: '手語＋逐字稿', icon: 'panel-right-open' },
    { id: 'split-horizontal', label: '左右並排', icon: 'square-split-horizontal' },
    { id: 'pip', label: '小窗', icon: 'picture-in-picture' },
    { id: 'interpreter-focus', label: '專注手語', icon: 'scan-user' },
  ];

  return (
    <div
      ref={stageShellRef}
      className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)] safe-pt"
    >
      {/* Simplified Top Control Bar */}
      <header className="relative z-30 flex shrink-0 flex-nowrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 md:flex-wrap md:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 md:flex-none md:shrink-0">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base font-medium hover:border-[var(--accent-lens)]"
          >
            <KubaiIcon name="x" size={18} />
            返回
          </button>
          <div className="min-w-0 md:hidden 2xl:block 2xl:max-w-[240px]">
            <p className="m-0 truncate text-base font-semibold text-[var(--ink-primary)]">
              {source.title}
            </p>
          </div>
        </div>

        {/* Simplified Desktop & Tablet Controls */}
        {!isMobile && (
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="切換手語放大擺放模式"
              className="flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] p-1"
            >
              {layoutButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onChangeLayoutMode(btn.id)}
                  className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-base font-medium ${
                    layoutMode === btn.id
                      ? 'bg-[var(--accent-lens)] font-bold text-[var(--accent-lens-ink)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <KubaiIcon name={btn.icon} size={18} />
                  {btn.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleCropMode}
              className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-base font-medium ${
                isCropping
                  ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/20 text-[var(--accent-lens)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
              }`}
            >
              <KubaiIcon name="focus" size={18} />
              框選手語
            </button>

            <button
              type="button"
              onClick={onToggleLiveAsr}
              className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-base font-medium ${
                isLiveAsrActive
                  ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/20 text-[var(--accent-live)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
              }`}
            >
              <KubaiIcon name={isLiveAsrActive ? 'mic' : 'mic-off'} size={18} />
              {isLiveAsrActive ? '停止收音' : '語音翻譯'}
            </button>

            {viewport.canDocumentPip && !isYoutube && (
              <button
                type="button"
                onClick={() => void handleToggleDocumentPip()}
                className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-base font-medium ${
                  docPipSession
                    ? 'border-[var(--accent-ok)] bg-[var(--accent-ok)]/20 text-[var(--accent-ok)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                }`}
              >
                <KubaiIcon name="external-link" size={18} />
                {docPipSession ? '關置頂窗' : '置頂窗'}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              aria-label="切換全螢幕"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name={isFullscreen ? 'minimize' : 'maximize'} size={18} />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="設定"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="settings" size={18} />
            </button>
          </div>
        )}

        {/* Mobile compact top-right settings button */}
        {isMobile && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLiveAsr}
              aria-label="即時語音辨識"
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border ${
                isLiveAsrActive
                  ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/20 text-[var(--accent-live)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
              }`}
            >
              <KubaiIcon name={isLiveAsrActive ? 'mic' : 'mic-off'} size={20} />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="設定"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="settings" size={20} />
            </button>
          </div>
        )}
      </header>

      {/* Main Responsive Video + Magnifier Stage */}
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden p-2.5 md:p-3.5">
        <div
          ref={splitAreaRef}
          className="relative flex min-h-0 flex-1 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-black"
        >
          {/* MODE 0: Studio Split (Left Main Video + Top-Right Sign Magnifier + Bottom-Right Transcript) */}
          {magnifierVisible && layoutMode === 'studio-split' && (
            <div
              className={`flex h-full w-full ${
                isMobile ? 'flex-col' : 'flex-row'
              }`}
            >
              <div
                style={
                  isMobile
                    ? { height: `${clamp(splitRatio, 0.3, 0.55) * 100}%` }
                    : { width: `${splitRatio * 100}%` }
                }
                className="relative min-h-0 min-w-0 shrink-0"
              >
                {mainVideoBlock}
              </div>

              <div
                role="separator"
                aria-orientation={isMobile ? 'horizontal' : 'vertical'}
                aria-label="拖曳調整主畫面與右側面板比例"
                onPointerDown={(e) =>
                  startSplitDrag(e, isMobile ? 'vertical' : 'horizontal')
                }
                className={`touch-none-surface flex shrink-0 items-center justify-center bg-[var(--bg-surface)] hover:bg-[var(--accent-lens)]/30 ${
                  isMobile ? 'h-3.5 w-full cursor-row-resize' : 'h-full w-3.5 cursor-col-resize'
                }`}
              >
                <span
                  className={`rounded-full bg-[var(--accent-lens)] ${
                    isMobile ? 'h-1 w-14' : 'h-12 w-1'
                  }`}
                />
              </div>

              {/* Right Column: Top-Right = Sign Magnifier, Bottom-Right = Live Transcript */}
              <div
                ref={rightColumnRef}
                className={`flex min-h-0 min-w-0 flex-1 ${
                  isMobile ? 'flex-row' : 'flex-col'
                }`}
              >
                <div
                  style={
                    isMobile
                      ? { width: '50%' }
                      : { height: `${rightSplitRatio * 100}%` }
                  }
                  className="relative min-h-0 min-w-0 shrink-0"
                >
                  {magnifierBlock}
                </div>

                {!isMobile && (
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="拖曳調整右上手語放大與右下逐字稿高度比例"
                    onPointerDown={(e) => startSplitDrag(e, 'right-vertical')}
                    className="touch-none-surface flex h-3.5 w-full shrink-0 cursor-row-resize items-center justify-center bg-[var(--bg-surface)] hover:bg-[var(--accent-lens)]/30"
                  >
                    <span className="h-1 w-14 rounded-full bg-[var(--accent-live)]" />
                  </div>
                )}

                <div
                  className={`relative min-h-0 min-w-0 flex-1 ${
                    isMobile ? 'border-l border-[var(--border-strong)]' : ''
                  }`}
                >
                  <InlineTranscriptPanel
                    segments={segments}
                    activeSegmentId={activeSegment?.id || null}
                    displayMode={settings.captionStyle.displayMode}
                    title={source.title}
                    sourceLang={settings.translation.sourceLang}
                    isLiveAsrActive={isLiveAsrActive}
                    asrFeedback={asrFeedback}
                    onChangeSourceLang={onChangeSourceLang}
                    onToggleLiveAsr={onToggleLiveAsr}
                    onPasteTranscriptText={onPasteTranscriptText}
                    onSeekTo={onSeekTo}
                    onImportSubtitleFile={onImportSubtitleFile}
                    onOpenSettings={onOpenSettings}
                  />
                </div>
              </div>
            </div>
          )}

          {/* MODE 1: Split Horizontal (or Full Main Video when Magnifier Hidden) */}
          {(!magnifierVisible || layoutMode === 'split-horizontal') && (
            <div className="flex h-full w-full flex-row">
              <div
                style={{
                  width: magnifierVisible ? `${splitRatio * 100}%` : '100%',
                }}
                className="relative h-full min-w-0"
              >
                {mainVideoBlock}
              </div>

              {magnifierVisible && (
                <>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="拖曳調整原畫面與手語放大寬度比例"
                    onPointerDown={(e) => startSplitDrag(e, 'horizontal')}
                    className="touch-none-surface flex w-3.5 shrink-0 cursor-col-resize items-center justify-center bg-[var(--bg-surface)] hover:bg-[var(--accent-lens)]/30"
                  >
                    <span className="h-12 w-1 rounded-full bg-[var(--accent-lens)]" />
                  </div>
                  <div className="relative h-full min-w-0 flex-1">
                    {magnifierBlock}
                  </div>
                </>
              )}
            </div>
          )}

          {/* MODE 2: Split Vertical (Mobile Portrait Zero-Overlap Default!) */}
          {magnifierVisible && layoutMode === 'split-vertical' && (
            <div className="flex h-full w-full flex-col">
              <div
                style={{ height: `${splitRatio * 100}%` }}
                className="relative min-h-0 w-full"
              >
                {mainVideoBlock}
              </div>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="拖曳調整原影片與手語放大高度比例"
                onPointerDown={(e) => startSplitDrag(e, 'vertical')}
                className="touch-none-surface flex h-4 shrink-0 cursor-row-resize items-center justify-center bg-[var(--bg-surface)] hover:bg-[var(--accent-lens)]/30"
              >
                <span className="h-1 w-14 rounded-full bg-[var(--accent-lens)]" />
              </div>
              <div className="relative min-h-0 w-full flex-1">{magnifierBlock}</div>
            </div>
          )}

          {/* MODE 3: Floating PiP Window (4-corner snap + draggable + resizable) */}
          {magnifierVisible && layoutMode === 'pip' && (
            <div className="relative h-full w-full">
              {mainVideoBlock}
              {!isCropping && (
                <div
                  style={{
                    left: `${resolvedPip.left}px`,
                    top: `${resolvedPip.top}px`,
                    width: `${resolvedPip.width}px`,
                    height: `${resolvedPip.height}px`,
                  }}
                  className="absolute z-20 flex flex-col overflow-hidden rounded-xl border-2 border-[var(--accent-lens)] bg-[#090D14] shadow-2xl"
                >
                  {/* Draggable PiP Title Bar + 4 Corner Snap Buttons */}
                  <div
                    onPointerDown={(e) => startPipDrag(e, 'move')}
                    className="touch-none-surface flex cursor-move items-center justify-between gap-1 bg-[var(--bg-surface)] px-2 py-1"
                  >
                    <span className="inline-flex items-center gap-1 text-base font-semibold text-[var(--accent-lens)]">
                      <KubaiIcon name="move" size={16} />
                      小窗
                    </span>
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex items-center gap-1"
                    >
                      {cornerOptions.map(([c, label]) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onChangePip({ ...pip, corner: c })}
                          className={`rounded px-1.5 py-0.5 text-base ${
                            pip.corner === c
                              ? 'bg-[var(--accent-lens)] font-bold text-[var(--accent-lens-ink)]'
                              : 'bg-[var(--bg-elevated)] text-[var(--ink-secondary)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="relative min-h-0 flex-1">{magnifierBlock}</div>
                  {/* Resize handle */}
                  <div
                    role="button"
                    aria-label="拖曳調整小窗大小"
                    onPointerDown={(e) => startPipDrag(e, 'resize')}
                    className="touch-none-surface absolute bottom-0 right-0 z-30 h-7 w-7 cursor-nwse-resize rounded-tl-lg bg-[var(--accent-lens)]/85"
                  />
                </div>
              )}
            </div>
          )}

          {/* MODE 4: Interpreter Focus (Magnified Interpreter Primary + Original Inset) */}
          {magnifierVisible && layoutMode === 'interpreter-focus' && (
            <div className="relative h-full w-full">
              {magnifierBlock}
              <div className="absolute bottom-3 right-3 z-20 aspect-video w-[34%] min-w-[160px] max-w-[360px] overflow-hidden rounded-xl border-2 border-[var(--border-strong)] bg-black shadow-2xl">
                {mainVideoBlock}
              </div>
              {isCropping && (
                <div className="absolute inset-0 z-30">{mainVideoBlock}</div>
              )}
            </div>
          )}
        </div>

        {/* Dedicated Non-Overlapping High-Contrast Assistive Caption Zone */}
        <div className="shrink-0">
          <AssistiveCaptionBar
            activeSegment={activeSegment}
            interimText={interimText}
            styleSettings={settings.captionStyle}
            sourceLang={settings.translation.sourceLang}
            targetLang={settings.translation.targetLang}
            isTranslating={isTranslating}
            isLiveAsrActive={isLiveAsrActive}
            audioLevel={audioLevel}
            asrFeedback={asrFeedback}
            engineBadge={engineBadge}
            onChangeSourceLang={onChangeSourceLang}
            onChangeTargetLang={onChangeTargetLang}
            onChangeDisplayMode={onChangeDisplayMode}
            onAdjustFontSize={onAdjustFontSize}
            onOpenTranscript={onOpenTranscript}
            hideTranscriptButton={layoutMode === 'studio-split' && magnifierVisible}
            compact={isMobile}
          />
        </div>
      </main>

      {/* Mobile Bottom Ergonomic Action Dock (48px+ touch targets, safe-area padded) */}
      {isMobile && (
        <nav
          aria-label="手機快捷控制列"
          className="grid shrink-0 grid-cols-5 gap-1 border-t border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 pt-2 safe-pb"
        >
          <button
            type="button"
            onClick={onToggleCropMode}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-base font-medium ${
              isCropping
                ? 'bg-[var(--accent-lens)] text-[var(--accent-lens-ink)]'
                : 'text-[var(--ink-primary)]'
            }`}
          >
            <KubaiIcon name="focus" size={20} />
            <span>框選</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const order: LayoutMode[] = [
                'split-vertical',
                'studio-split',
                'interpreter-focus',
                'pip',
                'split-horizontal',
              ];
              const next = order[(order.indexOf(layoutMode) + 1) % order.length];
              onChangeLayoutMode(next);
            }}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-base font-medium text-[var(--ink-primary)]"
          >
            <KubaiIcon name="square-split-vertical" size={20} />
            <span>版面</span>
          </button>

          <button
            type="button"
            onClick={onToggleCaptions}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-base font-medium ${
              settings.captionStyle.enabled
                ? 'text-[var(--accent-live)]'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            <KubaiIcon
              name={settings.captionStyle.enabled ? 'subtitles' : 'captions-off'}
              size={20}
            />
            <span>字幕</span>
          </button>

          <button
            type="button"
            onClick={onOpenTranscript}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-base font-medium text-[var(--ink-primary)]"
          >
            <KubaiIcon name="panel-bottom-open" size={20} />
            <span>逐字稿</span>
          </button>

          <button
            type="button"
            onClick={onToggleMagnifierVisible}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-base font-medium text-[var(--ink-primary)]"
          >
            <KubaiIcon name={magnifierVisible ? 'zoom-out' : 'zoom-in'} size={20} />
            <span>{magnifierVisible ? '隱藏' : '放大'}</span>
          </button>
        </nav>
      )}
    </div>
  );
}
