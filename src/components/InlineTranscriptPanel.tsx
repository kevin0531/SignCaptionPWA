import { useEffect, useMemo, useRef, useState } from 'react';
import {
  exportTranscript,
  formatShortClock,
  type ExportFormat,
} from '../captions/srtVttParser';
import type { CaptionDisplayMode, CaptionSegment } from '../types';
import { KubaiIcon } from './KubaiIcon';

interface InlineTranscriptPanelProps {
  segments: CaptionSegment[];
  activeSegmentId: string | null;
  displayMode: CaptionDisplayMode;
  title: string;
  onSeekTo: (seconds: number) => void;
  onImportSubtitleFile: (file: File) => Promise<void>;
}

/**
 * Embedded live-synced transcript pane docked in the bottom-right corner
 * of the "手語＋逐字稿" (studio-split) workspace view.
 */
export function InlineTranscriptPanel({
  segments,
  activeSegmentId,
  displayMode,
  title,
  onSeekTo,
  onImportSubtitleFile,
}: InlineTranscriptPanelProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const subFileRef = useRef<HTMLInputElement | null>(null);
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

  // Smoothly keep the currently spoken sentence visible inside the docked pane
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
      {/* Docked panel header */}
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

        <div className="flex shrink-0 items-center gap-1">
          <input
            ref={subFileRef}
            type="file"
            accept=".srt,.vtt,text/vtt,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportSubtitleFile(file);
            }}
          />
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            aria-label="搜尋逐字稿"
            className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border ${
              showSearch
                ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/15 text-[var(--accent-live)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]'
            }`}
          >
            <KubaiIcon name="search" size={18} />
          </button>
          <button
            type="button"
            onClick={() => subFileRef.current?.click()}
            title="匯入 SRT／VTT 字幕檔"
            aria-label="匯入字幕檔"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]"
          >
            <KubaiIcon name="upload" size={18} />
          </button>
          <button
            type="button"
            disabled={segments.length === 0}
            onClick={() => triggerDownload('srt')}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-base font-medium text-[var(--ink-primary)] hover:border-[var(--accent-lens)] disabled:opacity-40"
          >
            <KubaiIcon name="download" size={16} />
            SRT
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

      {/* Scrollable synced transcript list */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-well)] p-2.5">
        {filtered.length === 0 ? (
          <p className="m-0 p-4 text-center text-base text-[var(--ink-secondary)]">
            {segments.length === 0
              ? '尚無逐字稿，可播放含字幕影片、匯入 SRT／VTT，或啟動即時語音辨識。'
              : '找不到符合此關鍵字的逐字稿內容。'}
          </p>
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
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      isActive
                        ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/14'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center justify-between gap-2">
                      <span className="font-mono-num text-base font-semibold text-[var(--accent-lens)]">
                        {formatShortClock(seg.startSec)}
                      </span>
                      {isActive && (
                        <span className="text-base font-medium text-[var(--accent-live)]">
                          播放中
                        </span>
                      )}
                    </div>
                    <p className="m-0 text-base font-semibold leading-snug text-[var(--ink-primary)]">
                      {primaryLine}
                    </p>
                    {showOriginal && (
                      <p className="mt-1 text-base leading-snug text-[var(--ink-secondary)]">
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
