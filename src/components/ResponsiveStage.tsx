import { useEffect, useRef, useState } from 'react';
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
  onStartTabAudioAsr: () => void;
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
  onStartTabAudioAsr,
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

  const ytMainMountRef = useRef<HTMLDivElement | null>(null);
  const ytMagMountRef = useRef<HTMLDivElement | null>(null);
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

  // Initialize YouTube IFrame API into clean mount containers (guarantees onReady/seek/time sync)
  useEffect(() => {
    if (!isYoutube || !source.videoId) return;
    let cancelled = false;
    let mainPlayer: YoutubePlayerLike | null = null;
    let magPlayer: YoutubePlayerLike | null = null;
    const coordinator = ytCoordinatorRef.current;
    const resumeSec = Math.floor(lastYtTimeRef.current || 0);

    setYtError(null);
    setYtStarted(false);

    const safeOrigin =
      typeof window !== 'undefined' && window.location.origin.startsWith('http')
        ? window.location.origin
        : undefined;

    const setup = async () => {
      try {
        const YT = await loadYoutubeIframeApi();
        if (cancelled) return;

        if (ytMainMountRef.current) {
          ytMainMountRef.current.innerHTML = '';
          const mainHost = document.createElement('div');
          mainHost.style.width = '100%';
          mainHost.style.height = '100%';
          ytMainMountRef.current.appendChild(mainHost);

          mainPlayer = new YT.Player(mainHost, {
            videoId: source.videoId,
            width: '100%',
            height: '100%',
            playerVars: {
              playsinline: 1,
              rel: 0,
              modestbranding: 1,
              cc_load_policy: 0,
              ...(resumeSec > 1 ? { start: resumeSec } : {}),
              ...(safeOrigin ? { origin: safeOrigin } : {}),
            },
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

        if (magnifierVisible && ytMagMountRef.current) {
          ytMagMountRef.current.innerHTML = '';
          const magHost = document.createElement('div');
          magHost.style.width = '100%';
          magHost.style.height = '100%';
          ytMagMountRef.current.appendChild(magHost);

          magPlayer = new YT.Player(magHost, {
            videoId: source.videoId,
            width: '100%',
            height: '100%',
            playerVars: {
              playsinline: 1,
              controls: 0,
              disablekb: 1,
              fs: 0,
              mute: 1,
              rel: 0,
              iv_load_policy: 3,
              modestbranding: 1,
              cc_load_policy: 0,
              ...(resumeSec > 1 ? { start: resumeSec } : {}),
              ...(safeOrigin ? { origin: safeOrigin } : {}),
            },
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
        // Fallback: if ad-blocker blocked iframe_api script, inject direct embed iframe so video still plays
        if (!cancelled && ytMainMountRef.current && source.videoId) {
          const encodedId = encodeURIComponent(source.videoId);
          ytMainMountRef.current.innerHTML = '';
          const fallbackIframe = document.createElement('iframe');
          fallbackIframe.src = `https://www.youtube.com/embed/${encodedId}?playsinline=1&rel=0&modestbranding=1`;
          fallbackIframe.allow =
            'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
          fallbackIframe.allowFullscreen = true;
          fallbackIframe.style.width = '100%';
          fallbackIframe.style.height = '100%';
          fallbackIframe.style.border = '0';
          ytMainMountRef.current.appendChild(fallbackIframe);
        }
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
      lastYtTimeRef.current = seekRequest.time;
      ytCoordinatorRef.current.seekBoth(seekRequest.time);
      ytCoordinatorRef.current.startSynchronizedPlayback();
      setYtStarted(true);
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

  const resolvedPip = resolvePipBox(pip, stageBoxSize.width, stageBoxSize.height);

  // Main Video Element Block
  const mainVideoBlock = (
    <div className="relative z-10 h-full w-full overflow-hidden bg-black">
      {isYoutube && source.videoId ? (
        <>
          <div
            key={`yt-main-box-${source.videoId}-${layoutMode}`}
            ref={ytMainMountRef}
            className="yt-iframe-host h-full w-full"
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

  // Magnified Sign Language Interpreter Viewport Block
  // Supports pure icon-only controls & hiding header when docked inside Floating PiP's unified icon bar
  const renderMagnifierBlock = (hideHeader = false) => (
    <div
      className="flex h-full w-full flex-col overflow-hidden bg-[#090D14]"
      aria-label="手語翻譯員放大顯示區"
    >
      {!hideHeader && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
          <span
            title={`手語放大 ${iframeCss.zoomFactor}x`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-base font-semibold text-[var(--accent-lens)]"
          >
            <KubaiIcon name="hand" size={18} />
            <span className="font-mono-num">{iframeCss.zoomFactor}x</span>
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeFitMode(fitMode === 'cover' ? 'contain' : 'cover')}
              aria-label={fitMode === 'cover' ? '切換為完整顯示' : '切換為滿版裁切'}
              title={fitMode === 'cover' ? '目前：滿版裁切（點擊切換完整顯示）' : '目前：完整顯示（點擊切換滿版裁切）'}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]"
            >
              <KubaiIcon name={fitMode === 'cover' ? 'shrink' : 'expand'} size={18} />
            </button>
            <button
              type="button"
              onClick={onToggleCropMode}
              aria-label="重新框選手語區"
              title="重新框選手語區"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]"
            >
              <KubaiIcon name="focus" size={18} />
            </button>
          </div>
        </div>
      )}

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
              clipPath: `inset(${clipTop}px ${clipRight}px ${clipBottom}px ${clipLeft}px)`,
              pointerEvents: 'none',
            }}
          >
            <div
              key={`yt-mag-box-${source.videoId}-${layoutMode}`}
              ref={ytMagMountRef}
              className="yt-iframe-host h-full w-full"
            />
          </div>
        ) : (
          <canvas ref={magCanvasRef} className="block h-full w-full" />
        )}
      </div>
    </div>
  );

  const cornerOptions: Array<{
    corner: PipCorner;
    label: string;
    icon: 'arrow-up-left' | 'arrow-up-right' | 'arrow-down-left' | 'arrow-down-right';
  }> = [
    { corner: 'top-left', label: '停靠左上角', icon: 'arrow-up-left' },
    { corner: 'top-right', label: '停靠右上角', icon: 'arrow-up-right' },
    { corner: 'bottom-left', label: '停靠左下角', icon: 'arrow-down-left' },
    { corner: 'bottom-right', label: '停靠右下角', icon: 'arrow-down-right' },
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
                className={`relative z-20 flex min-h-0 min-w-0 flex-1 ${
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
                  {renderMagnifierBlock(false)}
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
                    sourceUrl={source.url}
                    sourceLang={settings.translation.sourceLang}
                    isLiveAsrActive={isLiveAsrActive}
                    canCaptureTabAudio={viewport.canScreenCapture}
                    asrFeedback={asrFeedback}
                    onChangeSourceLang={onChangeSourceLang}
                    onToggleLiveAsr={onToggleLiveAsr}
                    onStartTabAudioAsr={onStartTabAudioAsr}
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
                    {renderMagnifierBlock(false)}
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
              <div className="relative min-h-0 w-full flex-1">{renderMagnifierBlock(false)}</div>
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
                  {/* Unified Pure-Icon Draggable PiP Top Bar (Zero Text) */}
                  <div
                    onPointerDown={(e) => startPipDrag(e, 'move')}
                    title="拖曳移動小窗"
                    className="touch-none-surface flex shrink-0 cursor-move items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1"
                  >
                    <span
                      aria-label="拖曳移動小窗"
                      title="拖曳移動小窗"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--accent-lens)]"
                    >
                      <KubaiIcon name="move" size={18} />
                    </span>

                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex items-center gap-1"
                    >
                      {cornerOptions.map(({ corner, label, icon }) => (
                        <button
                          key={corner}
                          type="button"
                          aria-label={label}
                          title={label}
                          onClick={() => onChangePip({ ...pip, corner })}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                            pip.corner === corner
                              ? 'bg-[var(--accent-lens)] text-[var(--accent-lens-ink)]'
                              : 'bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <KubaiIcon name={icon} size={16} />
                        </button>
                      ))}
                    </div>

                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex items-center gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => onChangeFitMode(fitMode === 'cover' ? 'contain' : 'cover')}
                        aria-label={fitMode === 'cover' ? '切換為完整顯示' : '切換為滿版裁切'}
                        title={
                          fitMode === 'cover'
                            ? '目前：滿版裁切（點擊切換完整顯示）'
                            : '目前：完整顯示（點擊切換滿版裁切）'
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:text-[var(--accent-lens)]"
                      >
                        <KubaiIcon name={fitMode === 'cover' ? 'shrink' : 'expand'} size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={onToggleCropMode}
                        aria-label="重新框選手語區"
                        title="重新框選手語區"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:text-[var(--accent-lens)]"
                      >
                        <KubaiIcon name="focus" size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="relative min-h-0 flex-1">{renderMagnifierBlock(true)}</div>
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
              {renderMagnifierBlock(false)}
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
            totalSegments={segments.length}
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
