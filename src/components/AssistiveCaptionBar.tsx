import type { ReactNode } from 'react';
import {
  SUPPORTED_LANGUAGES,
  type CaptionDisplayMode,
  type CaptionSegment,
  type CaptionStyleSettings,
  type CaptionTheme,
  type LanguageCode,
} from '../types';
import { KubaiIcon } from './KubaiIcon';

interface AssistiveCaptionBarProps {
  activeSegment: CaptionSegment | null;
  totalSegments?: number;
  interimText: string | null;
  styleSettings: CaptionStyleSettings;
  sourceLang: 'auto' | LanguageCode;
  targetLang: LanguageCode;
  isTranslating: boolean;
  isLiveAsrActive: boolean;
  audioLevel: number;
  asrFeedback: string | null;
  engineBadge: string;
  onChangeSourceLang: (lang: 'auto' | LanguageCode) => void;
  onChangeTargetLang: (lang: LanguageCode) => void;
  onChangeDisplayMode: (mode: CaptionDisplayMode) => void;
  onAdjustFontSize: (delta: number) => void;
  onOpenTranscript: () => void;
  hideTranscriptButton?: boolean;
  compact?: boolean;
}

const THEME_STYLES: Record<
  CaptionTheme,
  { bg: string; primaryText: string; secondaryText: string; border: string; markBg: string; markText: string }
> = {
  'classic-dark': {
    bg: 'rgba(20, 21, 24, VAR_OPACITY)',
    primaryText: '#FFFFFF',
    secondaryText: '#B4BAC6',
    border: 'rgba(255, 255, 255, 0.2)',
    markBg: '#F5B731',
    markText: '#131417',
  },
  'high-contrast-yellow': {
    bg: 'rgba(18, 19, 22, VAR_OPACITY)',
    primaryText: '#FDE047',
    secondaryText: '#E5E7EB',
    border: '#F5B731',
    markBg: '#4CC2FF',
    markText: '#131417',
  },
  'deep-navy': {
    bg: 'rgba(18, 28, 46, VAR_OPACITY)',
    primaryText: '#F8FAFC',
    secondaryText: '#BAE6FD',
    border: '#4CC2FF',
    markBg: '#F5B731',
    markText: '#131417',
  },
  'soft-light': {
    bg: 'rgba(255, 253, 248, VAR_OPACITY)',
    primaryText: '#2D251E',
    secondaryText: '#635547',
    border: '#C5B49B',
    markBg: '#FDE68A',
    markText: '#2D251E',
  },
};

function renderHighlightedText(
  text: string,
  highlights: string[] | undefined,
  enabled: boolean,
  markBg: string,
  markText: string
): ReactNode {
  if (!enabled || !highlights || highlights.length === 0) {
    return text;
  }

  const rawList = highlights
    .map((h) => h.trim())
    .filter((h) => h.length > 0)
    .slice(0, 40);
  if (rawList.length === 0) return text;

  const lowerSet = new Set(rawList.map((h) => h.toLowerCase()));
  const escaped = rawList.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) => {
    if (!lowerSet.has(part.toLowerCase())) return <span key={idx}>{part}</span>;
    return (
      <mark
        key={idx}
        style={{ backgroundColor: markBg, color: markText }}
        className="rounded px-1.5 py-0.5 font-bold"
      >
        {part}
      </mark>
    );
  });
}

export function AssistiveCaptionBar({
  activeSegment,
  totalSegments = 0,
  interimText,
  styleSettings,
  sourceLang,
  targetLang,
  isTranslating,
  isLiveAsrActive,
  audioLevel,
  asrFeedback,
  engineBadge,
  onChangeSourceLang,
  onChangeTargetLang,
  onChangeDisplayMode,
  onAdjustFontSize,
  onOpenTranscript,
  hideTranscriptButton = false,
  compact = false,
}: AssistiveCaptionBarProps) {
  if (!styleSettings.enabled) return null;

  const palette = THEME_STYLES[styleSettings.theme] || THEME_STYLES['high-contrast-yellow'];
  const backgroundColor = palette.bg.replace(
    'VAR_OPACITY',
    String(Math.min(Math.max(styleSettings.bgOpacity, 0.45), 1))
  );

  const translatedLine =
    activeSegment?.translatedText || activeSegment?.cleanedText || interimText || '';
  const originalLine = activeSegment?.cleanedText || activeSegment?.originalText || '';
  const showOriginalLine =
    styleSettings.displayMode === 'bilingual' &&
    originalLine &&
    originalLine !== translatedLine;

  const mainText =
    styleSettings.displayMode === 'original-only'
      ? originalLine || interimText || ''
      : translatedLine;

  const isBilingual = styleSettings.displayMode === 'bilingual';

  const handleToggleBilingual = () => {
    onChangeDisplayMode(isBilingual ? 'translated-only' : 'bilingual');
  };

  const isLightCaption = styleSettings.theme === 'soft-light';
  const ctrlSurfaceClass = isLightCaption
    ? 'border-slate-400 bg-slate-200/80 text-slate-900 hover:bg-slate-300/80'
    : 'border-white/20 bg-black/45 text-white hover:bg-black/65';
  const dividerBorderClass = isLightCaption ? 'border-slate-300' : 'border-white/15';

  return (
    <section
      aria-label="輔助字幕顯示區"
      aria-live="polite"
      style={{
        backgroundColor,
        borderColor: palette.border,
      }}
      className={`flex w-full flex-col rounded-xl border-2 shadow-lg ${
        compact ? 'gap-1.5 px-3 py-2' : 'gap-2 px-3.5 py-3 md:px-5 md:py-3.5'
      }`}
    >
      {/* Caption quick-control header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-1.5 border-b pb-1.5 ${dividerBorderClass}`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {!compact && (
            <span
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-base font-medium ${
                isLightCaption ? 'bg-slate-200/90' : 'bg-white/10'
              }`}
              style={{ color: palette.secondaryText }}
            >
              <KubaiIcon
                name={isLiveAsrActive ? 'audio-waveform' : 'sparkles'}
                size={18}
                className="text-[var(--accent-live)]"
              />
              {isLiveAsrActive
                ? '收音中'
                : isTranslating
                ? '精準翻譯中…'
                : engineBadge || '輔助字幕'}
              {isLiveAsrActive && (
                <span
                  aria-label="收音音量強度"
                  className="inline-flex h-2.5 w-14 overflow-hidden rounded-full bg-white/15"
                >
                  <span
                    style={{ width: `${Math.max(8, Math.round(audioLevel * 100))}%` }}
                    className="h-full rounded-full bg-[var(--accent-ok)] transition-all duration-75"
                  />
                </span>
              )}
            </span>
          )}

          {isLiveAsrActive && (
            <select
              aria-label="切換收音辨識原語"
              value={sourceLang === 'auto' ? 'en' : sourceLang}
              onChange={(e) => onChangeSourceLang(e.target.value as LanguageCode)}
              className={`min-h-10 max-w-[155px] truncate rounded-lg border px-2 py-1 text-base font-medium ${ctrlSurfaceClass}`}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  聽：{l.label}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="切換字幕目標語言"
            value={targetLang}
            onChange={(e) => onChangeTargetLang(e.target.value as LanguageCode)}
            className={`min-h-10 max-w-[175px] truncate rounded-lg border px-2.5 py-1 text-base font-medium ${ctrlSurfaceClass}`}
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Bilingual Translation Toggle Switch (Default OFF = Single Traditional Chinese Translation) */}
          <button
            type="button"
            role="switch"
            aria-checked={isBilingual}
            aria-label="雙語對照翻譯開關"
            onClick={handleToggleBilingual}
            className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 py-1 text-base font-medium transition-colors ${
              isBilingual
                ? isLightCaption
                  ? 'border-sky-700 bg-sky-100 text-slate-900'
                  : 'border-[var(--accent-live)] bg-[var(--accent-live)]/20 text-white'
                : ctrlSurfaceClass
            }`}
          >
            <span>雙語</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                isBilingual ? 'bg-[var(--accent-live)]' : 'bg-slate-500'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  isBilingual ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
          <button
            type="button"
            aria-label="縮小字幕字體"
            onClick={() => onAdjustFontSize(-2)}
            className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border ${ctrlSurfaceClass}`}
          >
            <KubaiIcon name="minus" size={18} />
          </button>
          <button
            type="button"
            aria-label="放大字幕字體"
            onClick={() => onAdjustFontSize(2)}
            className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border ${ctrlSurfaceClass}`}
          >
            <KubaiIcon name="plus" size={18} />
          </button>
          {!compact && !hideTranscriptButton && (
            <button
              type="button"
              onClick={onOpenTranscript}
              className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1 text-base font-medium ${ctrlSurfaceClass}`}
            >
              <KubaiIcon name="panel-right-open" size={18} />
              逐字稿
            </button>
          )}
        </div>
      </div>

      {/* Main high-contrast subtitle body */}
      <div
        className={`overflow-y-auto text-center ${
          compact ? 'max-h-[126px] min-h-[3em]' : 'min-h-[3.2em]'
        }`}
      >
        {mainText ? (
          <>
            <p
              style={{
                color: palette.primaryText,
                fontSize: `${Math.max(18, styleSettings.fontSizePx)}px`,
                lineHeight: styleSettings.lineHeight,
              }}
              className="m-0 font-bold tracking-normal"
            >
              {renderHighlightedText(
                mainText,
                activeSegment?.highlights,
                styleSettings.highlightKeywords,
                palette.markBg,
                palette.markText
              )}
            </p>
            {showOriginalLine && (
              <p
                style={{
                  color: palette.secondaryText,
                  fontSize: `${Math.max(16, Math.round(styleSettings.fontSizePx * 0.78))}px`,
                  lineHeight: 1.4,
                }}
                className="mt-1.5 font-normal opacity-95"
              >
                {originalLine}
              </p>
            )}
          </>
        ) : (
          <p
            style={{ color: asrFeedback ? 'var(--accent-danger)' : palette.secondaryText }}
            className="m-0 py-2 text-base"
          >
            {asrFeedback ||
              (isLiveAsrActive
                ? '正在即時聆聽音訊…（若戴著耳機，可改點右側「抓分頁聲音翻譯」或貼上逐字稿）'
                : totalSegments > 0
                ? `已載入 ${totalSegments} 句逐字稿（播放影片或點擊右側逐字稿立即同步）`
                : '點擊「語音翻譯」即時收音，或於右側逐字稿「直接抓分頁聲音」／「貼上逐字稿」。')}
          </p>
        )}
      </div>
    </section>
  );
}
