import { useEffect, useMemo, useRef, useState } from 'react';
import {
  exportTranscript,
  formatShortClock,
  type ExportFormat,
} from '../captions/srtVttParser';
import {
  SUPPORTED_LANGUAGES,
  type CaptionDisplayMode,
  type CaptionSegment,
  type LanguageCode,
} from '../types';
import { KubaiIcon } from './KubaiIcon';

interface InlineTranscriptPanelProps {
  segments: CaptionSegment[];
  activeSegmentId: string | null;
  displayMode: CaptionDisplayMode;
  title: string;
  sourceLang: 'auto' | LanguageCode;
  isLiveAsrActive: boolean;
  canCaptureTabAudio: boolean;
  asrFeedback: string | null;
  onChangeSourceLang: (lang: 'auto' | LanguageCode) => void;
  onChangeDisplayMode: (mode: CaptionDisplayMode) => void;
  onToggleLiveAsr: () => void;
  onStartTabAudioAsr: () => void;
  onSeekTo: (seconds: number) => void;
  onOpenSettings: () => void;
}

/**
 * Embedded live-synced transcript pane docked in the bottom-right corner
 * of the "手語＋逐字稿" (studio-split) workspace view.
 * Includes the integrated Bilingual Toggle Switch for simplified control.
 */
export function InlineTranscriptPanel({
  segments,
  activeSegmentId,
  displayMode,
  title,
  sourceLang,
  isLiveAsrActive,
  canCaptureTabAudio,
  asrFeedback,
  onChangeSourceLang,
  onChangeDisplayMode,
  onToggleLiveAsr,
  onStartTabAudioAsr,
  onSeekTo,
  onOpenSettings,
}: InlineTranscriptPanelProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  const isBilingual = displayMode === 'bilingual';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (s) =>
        s.originalText.toLowerCase().includes(q) ||
        s.cleanedText.toLowerCase().includes(q) ||
        (s.translatedText || '').toLowerCase().includes(q)
    );
  }, [segments, query]);

  useEffect(() => {
    if (!query && activeItemRef.current) {
      activeItemRef.current.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [activeSegmentId, query]);

  const triggerDownload = (format: ExportFormat) => {
    const content = exportTranscript(segments, format, displayMode);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle =
      title.replace(/[^\w\u4e00-\u9fff-]+/g, '_').slice(0, 40) || 'transcript';
    a.download = `${safeTitle}.${format}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <section
      aria-label="右下角即時逐字稿視窗"
      className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-surface)]"
    >
      {/* Clean docked header with integrated Bilingual Switch */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <KubaiIcon
            name="subtitles"
            size={18}
            className="text-[var(--accent-live)]"
          />
          <h2 className="m-0 truncate text-base font-semibold text-[var(--ink-primary)]">
            逐字稿（{segments.length}）
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Integrated Bilingual Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={isBilingual}
            aria-label="雙語對照顯示開關"
            title={isBilingual ? '目前：雙語對照（點擊切換單一譯文）' : '目前：單一譯文（點擊開啟雙語對照）'}
            onClick={() =>
              onChangeDisplayMode(isBilingual ? 'translated-only' : 'bilingual')
            }
            className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-base font-medium transition-colors ${
              isBilingual
                ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/14 text-[var(--accent-live)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]'
            }`}
          >
            <span>雙語</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                isBilingual ? 'bg-[var(--accent-live)]' : 'bg-[var(--ink-secondary)]/45'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                  isBilingual ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            aria-label="搜尋逐字稿"
            title="搜尋逐字稿"
            className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border transition-colors ${
              showSearch
                ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/15 text-[var(--accent-live)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]'
            }`}
          >
            <KubaiIcon name="search" size={18} />
          </button>

          <button
            type="button"
            disabled={segments.length === 0}
            onClick={() => triggerDownload('srt')}
            aria-label="匯出 SRT 字幕"
            title="匯出 SRT 字幕"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)] disabled:opacity-35"
          >
            <KubaiIcon name="download" size={18} />
          </button>
        </div>
      </div>

      {/* Collapsible search input */}
      {showSearch && (
        <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-well)] px-3 py-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="輸入關鍵字篩選逐字稿…"
            className="min-h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-base"
          />
        </div>
      )}

      {/* Actionable ASR feedback notice */}
      {asrFeedback && (
        <div
          role="alert"
          className="shrink-0 border-b border-[var(--accent-danger)]/40 bg-[var(--accent-danger)]/10 px-3 py-2.5 text-base text-[var(--ink-primary)]"
        >
          <p className="m-0 leading-snug">{asrFeedback}</p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-1.5 text-base font-semibold text-[var(--accent-lens)] underline underline-offset-4"
          >
            前往「設定」填入免費 Gemini API Key
          </button>
        </div>
      )}

      {/* Scrollable synced transcript list OR focused live-translation starter */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-well)] p-2.5">
        {filtered.length === 0 ? (
          segments.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-base shadow-xs">
              <p className="m-0 font-semibold text-[var(--ink-primary)]">
                開始即時語音翻譯與逐字稿
              </p>

              {/* Compact spoken language selector */}
              <label className="flex flex-wrap items-center gap-2 text-base">
                <span className="text-[var(--ink-secondary)]">影片語音</span>
                <select
                  aria-label="選擇語音辨識收音語系"
                  value={sourceLang === 'auto' ? 'en' : sourceLang}
                  onChange={(e) =>
                    onChangeSourceLang(e.target.value as LanguageCode)
                  }
                  className="min-h-10 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-2.5 py-1 text-base font-medium"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Focused primary voice actions */}
              <div className="flex flex-wrap gap-2">
                {canCaptureTabAudio && (
                  <button
                    type="button"
                    onClick={onStartTabAudioAsr}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent-lens)] px-3.5 py-2 text-base font-bold text-[var(--accent-lens-ink)] shadow-xs hover:brightness-105"
                  >
                    <KubaiIcon name="volume-2" size={18} />
                    直接抓分頁聲音翻譯
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleLiveAsr}
                  className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2 text-base font-semibold transition-colors ${
                    isLiveAsrActive
                      ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/16 text-[var(--accent-live)]'
                      : canCaptureTabAudio
                      ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]'
                      : 'border-transparent bg-[var(--accent-lens)] font-bold text-[var(--accent-lens-ink)]'
                  }`}
                >
                  <KubaiIcon
                    name={isLiveAsrActive ? 'mic' : 'audio-waveform'}
                    size={18}
                  />
                  {isLiveAsrActive ? '停止麥克風收音' : '啟動麥克風收音'}
                </button>
              </div>
            </div>
          ) : (
            <p className="m-0 p-4 text-center text-base text-[var(--ink-secondary)]">
              找不到符合此關鍵字的逐字稿內容。
            </p>
          )
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {filtered.map((seg) => {
              const isActive = seg.id === activeSegmentId;
              const primaryLine =
                displayMode === 'original-only'
                  ? seg.cleanedText || seg.originalText
                  : seg.translatedText || seg.cleanedText;
              const showOriginal =
                isBilingual &&
                Boolean(seg.translatedText) &&
                seg.translatedText !== seg.cleanedText;

              return (
                <li key={seg.id}>
                  <button
                    ref={isActive ? activeItemRef : null}
                    type="button"
                    onClick={() => onSeekTo(seg.startSec)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      isActive
                        ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/12 shadow-xs'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-mono-num text-base font-semibold text-[var(--accent-lens)]">
                        {formatShortClock(seg.startSec)}
                      </span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-base font-semibold text-[var(--accent-live)]">
                          <span className="h-2 w-2 rounded-full bg-[var(--accent-live)]" />
                          同步中
                        </span>
                      )}
                    </div>
                    <p className="m-0 text-base font-semibold leading-relaxed text-[var(--ink-primary)]">
                      {primaryLine}
                    </p>
                    {showOriginal && (
                      <p className="mt-1 border-t border-[var(--border-subtle)] pt-1 text-base leading-snug text-[var(--ink-secondary)]">
                        {seg.cleanedText}
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
