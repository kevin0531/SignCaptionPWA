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
  sourceUrl?: string;
  sourceLang: 'auto' | LanguageCode;
  isLiveAsrActive: boolean;
  canCaptureTabAudio: boolean;
  asrFeedback: string | null;
  onChangeSourceLang: (lang: 'auto' | LanguageCode) => void;
  onToggleLiveAsr: () => void;
  onStartTabAudioAsr: () => void;
  onPasteTranscriptText: (rawText: string) => void;
  onSeekTo: (seconds: number) => void;
  onImportSubtitleFile: (file: File) => Promise<void>;
  onOpenSettings: () => void;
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
  sourceUrl,
  sourceLang,
  isLiveAsrActive,
  canCaptureTabAudio,
  asrFeedback,
  onChangeSourceLang,
  onToggleLiveAsr,
  onStartTabAudioAsr,
  onPasteTranscriptText,
  onSeekTo,
  onImportSubtitleFile,
  onOpenSettings,
}: InlineTranscriptPanelProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteDraft, setPasteDraft] = useState('');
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

  const handleApplyPaste = () => {
    if (!pasteDraft.trim()) return;
    onPasteTranscriptText(pasteDraft);
    setPasteDraft('');
    setShowPasteBox(false);
  };

  const handleQuickClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const trimmed = text.trim();
      // Ignore if clipboard still only holds the YouTube URL just pasted by the user
      const isJustUrl = /^https?:\/\/\S+$/i.test(trimmed);
      if (trimmed && !isJustUrl) {
        onPasteTranscriptText(trimmed);
        setShowPasteBox(false);
        return;
      }
    } catch {
      // Fallback to manual paste textarea if clipboard permission blocked
    }
    setShowPasteBox(true);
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
            onClick={() => setShowPasteBox((v) => !v)}
            title="貼上 YouTube 逐字稿文字"
            aria-label="貼上逐字稿"
            className={`inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-base font-medium ${
              showPasteBox
                ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/15 text-[var(--accent-lens)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-lens)]'
            }`}
          >
            <KubaiIcon name="clipboard-paste" size={16} />
            貼上
          </button>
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

      {/* Inline Paste YouTube Transcript Drawer */}
      {showPasteBox && (
        <div className="shrink-0 space-y-2 border-b border-[var(--border-subtle)] bg-[var(--bg-well)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-base text-[var(--ink-secondary)]">
              請貼上 YouTube「顯示逐字稿」複製的文字（含 0:00 時間軸）或 SRT：
            </p>
            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-base font-medium text-[var(--accent-live)] underline underline-offset-4"
              >
                <KubaiIcon name="external-link" size={16} />
                開啟原片複製
              </a>
            )}
          </div>
          <textarea
            rows={4}
            value={pasteDraft}
            onChange={(e) => setPasteDraft(e.target.value)}
            placeholder={'0:00\nWelcome everyone...\n0:05\nToday we will talk about...'}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 text-base text-[var(--ink-primary)]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPasteBox(false)}
              className="min-h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleApplyPaste}
              disabled={!pasteDraft.trim()}
              className="min-h-10 rounded-lg bg-[var(--accent-lens)] px-4 py-1.5 text-base font-bold text-[var(--accent-lens-ink)] disabled:opacity-40"
            >
              載入並翻譯
            </button>
          </div>
        </div>
      )}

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

      {/* Actionable ASR feedback notice (visible immediately if mic fails or browser blocks Web Speech) */}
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

      {/* Scrollable synced transcript list OR actionable empty guide */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-well)] p-2.5">
        {filtered.length === 0 ? (
          segments.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-base">
              <p className="m-0 font-semibold text-[var(--ink-primary)]">
                開始產生即時逐字稿與翻譯
              </p>
              <p className="m-0 text-[var(--ink-secondary)]">
                純靜態網頁無法自動抓 YouTube 原生字幕，請任選一種方式：
              </p>

              {/* Inline speech recognition language picker + start button */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="選擇語音辨識收音語系"
                  value={sourceLang === 'auto' ? 'en' : sourceLang}
                  onChange={(e) =>
                    onChangeSourceLang(e.target.value as LanguageCode)
                  }
                  className="min-h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-2.5 py-1 text-base"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      影片語音：{l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onToggleLiveAsr}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-base font-semibold ${
                    isLiveAsrActive
                      ? 'bg-[var(--accent-live)] text-[#131417]'
                      : 'bg-[var(--accent-lens)] text-[var(--accent-lens-ink)]'
                  }`}
                >
                  <KubaiIcon name={isLiveAsrActive ? 'mic' : 'audio-waveform'} size={18} />
                  {isLiveAsrActive ? '收音辨識中…' : '啟動麥克風收音'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                {canCaptureTabAudio && (
                  <button
                    type="button"
                    onClick={onStartTabAudioAsr}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--accent-live)] bg-[var(--accent-live)]/12 px-3 py-1.5 text-base font-semibold text-[var(--accent-live)] hover:bg-[var(--accent-live)]/20"
                  >
                    <KubaiIcon name="volume-2" size={18} />
                    直接抓分頁聲音翻譯
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleQuickClipboardPaste()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base font-medium hover:border-[var(--accent-lens)]"
                >
                  <KubaiIcon name="clipboard-paste" size={18} />
                  貼上 YouTube 逐字稿
                </button>
                <button
                  type="button"
                  onClick={() => subFileRef.current?.click()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-base font-medium hover:border-[var(--accent-lens)]"
                >
                  <KubaiIcon name="upload" size={18} />
                  匯入 SRT／VTT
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
