import { useMemo, useState } from 'react';
import {
  exportTranscript,
  formatShortClock,
  type ExportFormat,
} from '../captions/srtVttParser';
import type { CaptionDisplayMode, CaptionSegment } from '../types';
import { KubaiIcon } from './KubaiIcon';

interface TranscriptDrawerProps {
  open: boolean;
  isMobile: boolean;
  displayMode: CaptionDisplayMode;
  segments: CaptionSegment[];
  activeSegmentId: string | null;
  title: string;
  onChangeDisplayMode: (mode: CaptionDisplayMode) => void;
  onClose: () => void;
  onSeekTo: (seconds: number) => void;
}

export function TranscriptDrawer({
  open,
  isMobile,
  displayMode,
  segments,
  activeSegmentId,
  title,
  onChangeDisplayMode,
  onClose,
  onSeekTo,
}: TranscriptDrawerProps) {
  const [query, setQuery] = useState('');
  const [copiedNotice, setCopiedNotice] = useState(false);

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

  if (!open) return null;

  const triggerDownload = (format: ExportFormat) => {
    const content = exportTranscript(segments, format, displayMode);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = title.replace(/[^\w\u4e00-\u9fff-]+/g, '_').slice(0, 40) || 'transcript';
    a.download = `${safeTitle}.${format}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleCopyAll = async () => {
    const text = exportTranscript(segments, 'txt', displayMode);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const containerClass = isMobile
    ? 'fixed inset-x-0 bottom-0 z-50 flex max-h-[78dvh] flex-col rounded-t-2xl border-t-2 border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl safe-pb'
    : 'fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl';

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="即時逐字稿面板"
        className={containerClass}
      >
        {/* Header with integrated Bilingual Switch */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <KubaiIcon name="subtitles" size={22} className="text-[var(--accent-live)]" />
            <h2 className="m-0 truncate text-lg font-bold">
              逐字稿（{segments.length}）
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={isBilingual}
              aria-label="雙語對照顯示開關"
              onClick={() =>
                onChangeDisplayMode(isBilingual ? 'translated-only' : 'bilingual')
              }
              className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1 text-base font-medium transition-colors ${
                isBilingual
                  ? 'border-[var(--accent-live)] bg-[var(--accent-live)]/14 text-[var(--accent-live)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]'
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
              onClick={onClose}
              aria-label="關閉逐字稿面板"
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="x" size={20} />
            </button>
          </div>
        </div>

        {/* Search + Export Bar */}
        <div className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] p-4">
          <div className="relative flex items-center">
            <KubaiIcon
              name="search"
              size={18}
              className="pointer-events-none absolute left-3 text-[var(--ink-secondary)]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋字幕關鍵字…"
              className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] py-2 pl-10 pr-3 text-base"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={segments.length === 0}
              onClick={() => triggerDownload('srt')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base disabled:opacity-40"
            >
              <KubaiIcon name="download" size={18} />
              匯出 SRT
            </button>
            <button
              type="button"
              disabled={segments.length === 0}
              onClick={() => triggerDownload('txt')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base disabled:opacity-40"
            >
              TXT
            </button>
            <button
              type="button"
              disabled={segments.length === 0}
              onClick={() => void handleCopyAll()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base disabled:opacity-40"
            >
              <KubaiIcon name={copiedNotice ? 'check' : 'copy'} size={18} />
              {copiedNotice ? '已複製' : '複製全文'}
            </button>
          </div>
        </div>

        {/* Scrollable cue list */}
        <div className="flex-1 overflow-y-auto bg-[var(--bg-well)] p-3">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-base text-[var(--ink-secondary)]">
              {segments.length === 0
                ? '目前尚無逐字稿內容，請啟動即時語音翻譯或分頁聲音翻譯。'
                : '找不到符合此關鍵字的句子。'}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {filtered.map((seg) => {
                const isActive = seg.id === activeSegmentId;
                return (
                  <li key={seg.id}>
                    <button
                      type="button"
                      onClick={() => onSeekTo(seg.startSec)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        isActive
                          ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/12'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-mono-num text-base font-semibold text-[var(--accent-lens)]">
                          {formatShortClock(seg.startSec)}
                        </span>
                        {seg.engineUsed && (
                          <span className="text-base text-[var(--ink-secondary)]">
                            {seg.engineUsed}
                          </span>
                        )}
                      </div>
                      <p className="m-0 text-base font-semibold leading-relaxed text-[var(--ink-primary)]">
                        {displayMode === 'original-only'
                          ? seg.cleanedText
                          : seg.translatedText || seg.cleanedText}
                      </p>
                      {isBilingual &&
                        seg.translatedText &&
                        seg.translatedText !== seg.cleanedText && (
                          <p className="mt-1 border-t border-[var(--border-subtle)] pt-1 text-base text-[var(--ink-secondary)]">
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
      </aside>
    </>
  );
}
