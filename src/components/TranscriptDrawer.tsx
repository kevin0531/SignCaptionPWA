import { useMemo, useRef, useState } from 'react';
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
  onClose: () => void;
  onSeekTo: (seconds: number) => void;
  onImportSubtitleFile: (file: File) => Promise<void>;
}

export function TranscriptDrawer({
  open,
  isMobile,
  displayMode,
  segments,
  activeSegmentId,
  title,
  onClose,
  onSeekTo,
  onImportSubtitleFile,
}: TranscriptDrawerProps) {
  const [query, setQuery] = useState('');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const subFileRef = useRef<HTMLInputElement | null>(null);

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
        className="fixed inset-0 z-40 bg-black/55"
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="雙語即時逐字稿面板"
        className={containerClass}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <KubaiIcon name="subtitles" size={22} className="text-[var(--accent-live)]" />
            <h2 className="text-lg font-bold">
              {displayMode === 'bilingual' ? '雙語逐字稿' : '即時逐字稿'}（{segments.length} 句）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉逐字稿面板"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]"
          >
            <KubaiIcon name="x" size={20} />
          </button>
        </div>

        {/* Search + Import + Export Bar */}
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
              onClick={() => subFileRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base hover:border-[var(--accent-lens)]"
            >
              <KubaiIcon name="upload" size={18} />
              匯入 SRT／VTT
            </button>
            <button
              type="button"
              disabled={segments.length === 0}
              onClick={() => triggerDownload('srt')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base disabled:opacity-40"
            >
              <KubaiIcon name="download" size={18} />
              SRT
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
        <div className="flex-1 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-base text-[var(--ink-secondary)]">
              {segments.length === 0
                ? '目前尚無字幕內容，可匯入 .srt / .vtt 或啟動即時語音辨識。'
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
                          : 'border-[var(--border-subtle)] bg-[var(--bg-well)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-mono-num text-base font-medium text-[var(--accent-lens)]">
                          {formatShortClock(seg.startSec)}
                        </span>
                        {seg.engineUsed && (
                          <span className="text-base text-[var(--ink-secondary)]">
                            {seg.engineUsed}
                          </span>
                        )}
                      </div>
                      <p className="m-0 text-base font-semibold text-[var(--ink-primary)]">
                        {displayMode === 'original-only'
                          ? seg.cleanedText
                          : seg.translatedText || seg.cleanedText}
                      </p>
                      {displayMode === 'bilingual' &&
                        seg.translatedText &&
                        seg.translatedText !== seg.cleanedText && (
                          <p className="mt-1 text-base text-[var(--ink-secondary)]">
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
