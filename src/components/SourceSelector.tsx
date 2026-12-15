import { useRef, useState } from 'react';
import { KubaiIcon } from './KubaiIcon';
import { extractYoutubeVideoId, isSafeMediaUrl } from '../utils/urlSecurity';
import {
  SUPPORTED_LANGUAGES,
  type ChannelPreset,
  type LanguageCode,
  type TranscriptSession,
  type UiTheme,
} from '../types';
import type { ViewportCapabilities } from '../hooks/useViewportMode';

interface SourceSelectorProps {
  viewport: ViewportCapabilities;
  uiTheme: UiTheme;
  onToggleUiTheme: () => void;
  targetLang: LanguageCode;
  onChangeTargetLang: (lang: LanguageCode) => void;
  onOpenYoutube: (url: string) => Promise<void>;
  onOpenLocalFile: (file: File) => void;
  onOpenHlsUrl: (url: string) => void;
  onOpenCamera: () => Promise<void>;
  onOpenScreenCapture: () => Promise<void>;
  onOpenDemo: () => void;
  presets: ChannelPreset[];
  onResumePreset: (preset: ChannelPreset) => void;
  onDeletePreset: (channelKey: string) => void;
  recentSessions: TranscriptSession[];
  onOpenSettings: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  loadingMessage: string | null;
  errorMessage: string | null;
}

export function SourceSelector({
  viewport,
  uiTheme,
  onToggleUiTheme,
  targetLang,
  onChangeTargetLang,
  onOpenYoutube,
  onOpenLocalFile,
  onOpenHlsUrl,
  onOpenCamera,
  onOpenScreenCapture,
  onOpenDemo,
  presets,
  onResumePreset,
  onDeletePreset,
  onOpenSettings,
  canInstallPwa,
  onInstallPwa,
  loadingMessage,
  errorMessage,
}: SourceSelectorProps) {
  const [urlInput, setUrlInput] = useState('');
  const [hlsInput, setHlsInput] = useState('');
  const [hlsError, setHlsError] = useState<string | null>(null);
  const [showHlsBox, setShowHlsBox] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const cleaned = text.trim();
        setUrlInput(cleaned);
        if (extractYoutubeVideoId(cleaned)) {
          await onOpenYoutube(cleaned);
        }
      }
    } catch {
      // Clipboard read requires permission on some mobile browsers
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').trim();
    if (pasted && extractYoutubeVideoId(pasted)) {
      e.preventDefault();
      setUrlInput(pasted);
      void onOpenYoutube(pasted);
    }
  };

  const handleSubmitYoutube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    await onOpenYoutube(urlInput.trim());
  };

  const handleSubmitHls = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = hlsInput.trim();
    if (!cleaned) return;
    if (!isSafeMediaUrl(cleaned)) {
      setHlsError('僅允許安全的 HTTPS 直播網址');
      return;
    }
    setHlsError(null);
    onOpenHlsUrl(cleaned);
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] safe-pt safe-pb">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 md:px-8 md:py-10">
        {/* Clean compact top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent-lens)]">
              <KubaiIcon name="focus" size={26} />
            </div>
            <div>
              <h1 className="m-0 text-xl font-bold tracking-tight md:text-2xl">
                手語放大字幕通
              </h1>
              <p className="m-0 text-base text-[var(--ink-secondary)]">
                框選手語放大 ＋ 多國即時輔助字幕
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--accent-live)] bg-[var(--bg-surface)] px-3.5 py-2 text-base font-medium text-[var(--accent-live)] hover:bg-[var(--bg-elevated)]"
              >
                <KubaiIcon name="download" size={18} />
                安裝 App
              </button>
            )}
            <button
              type="button"
              onClick={onToggleUiTheme}
              aria-label="切換深色或暖淺色佈景"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-base font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="sliders" size={18} className="text-[var(--accent-lens)]" />
              {uiTheme === 'dark' ? '暖色淺色' : '純淨深色'}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="設定"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-base font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="settings" size={18} />
              設定
            </button>
          </div>
        </header>

        {/* Primary Focal Launcher Card */}
        <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-sm md:p-6">
          <form onSubmit={handleSubmitYoutube} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex flex-1 items-center">
              <input
                type="text"
                inputMode="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onPaste={handleInputPaste}
                placeholder="貼上 YouTube 影片或直播連結（貼上後自動載入）…"
                aria-label="YouTube 影片或直播網址"
                className="min-h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-well)] px-4 py-3 pr-24 text-base text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/75"
              />
              <button
                type="button"
                onClick={handlePasteClipboard}
                className="absolute right-2 inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-3 py-1 text-base font-medium text-[var(--ink-primary)] hover:brightness-95"
              >
                <KubaiIcon name="clipboard-paste" size={18} />
                貼上
              </button>
            </div>
            <button
              type="submit"
              disabled={!urlInput.trim() || Boolean(loadingMessage)}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--accent-lens)] px-6 py-3 text-base font-bold text-[var(--accent-lens-ink)] hover:brightness-105 disabled:opacity-50"
            >
              <KubaiIcon name="play" size={20} />
              {loadingMessage ? '載入中…' : '開始觀看'}
            </button>
          </form>

          {/* Compact target language + 1-tap Demo bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
            <label className="flex items-center gap-2 text-base">
              <KubaiIcon name="languages" size={20} className="text-[var(--accent-live)]" />
              <span className="text-[var(--ink-secondary)]">字幕語言</span>
              <select
                value={targetLang}
                onChange={(e) => onChangeTargetLang(e.target.value as LanguageCode)}
                className="min-h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-1.5 text-base font-medium text-[var(--ink-primary)]"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onOpenDemo}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--accent-lens)] bg-[var(--accent-lens)]/12 px-4 py-2 text-base font-semibold text-[var(--accent-lens)] hover:bg-[var(--accent-lens)]/20"
            >
              <KubaiIcon name="sparkles" size={18} />
              體驗示範直播
            </button>
          </div>

          {loadingMessage && (
            <p className="mb-0 mt-3 text-base text-[var(--accent-live)]" role="status">
              {loadingMessage}
            </p>
          )}
          {errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--accent-danger)]/50 bg-[var(--accent-danger)]/10 p-3 text-base text-[var(--ink-primary)]"
            >
              <KubaiIcon
                name="circle-alert"
                size={20}
                className="mt-0.5 text-[var(--accent-danger)]"
              />
              <span>{errorMessage}</span>
            </div>
          )}
        </section>

        {/* Simplified Other Sources Bar */}
        <section
          aria-label="其他影像來源"
          className={`grid grid-cols-1 gap-3 ${
            viewport.canScreenCapture ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.mp4,.webm,.mov,.m4v"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onOpenLocalFile(file);
            }}
          />

          <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-11 items-center gap-2.5 text-left text-base font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-lens)]"
            >
              <KubaiIcon name="file-video" size={22} className="text-[var(--accent-live)]" />
              <span>選擇本機影片</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHlsBox((v) => !v)}
              className="w-fit text-base text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
            >
              或輸入 .m3u8 直播網址
            </button>
            {showHlsBox && (
              <div className="mt-1 space-y-1.5">
                <form onSubmit={handleSubmitHls} className="flex gap-2">
                  <input
                    type="text"
                    value={hlsInput}
                    onChange={(e) => {
                      setHlsInput(e.target.value);
                      if (hlsError) setHlsError(null);
                    }}
                    placeholder="https://.../live.m3u8"
                    className="min-h-10 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 text-base"
                  />
                  <button
                    type="submit"
                    className="min-h-10 rounded-lg bg-[var(--accent-live)] px-3 font-semibold text-white"
                  >
                    播放
                  </button>
                </form>
                {hlsError && (
                  <p className="m-0 text-base text-[var(--accent-danger)]">{hlsError}</p>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void onOpenCamera()}
            className="flex min-h-14 flex-col justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:border-[var(--accent-lens)]"
          >
            <span className="flex items-center gap-2.5 text-base font-semibold text-[var(--ink-primary)]">
              <KubaiIcon name="camera" size={22} className="text-[var(--accent-lens)]" />
              現場鏡頭 ＋ 收音
            </span>
            <span className="text-base text-[var(--ink-secondary)]">
              演講、上課現場放大手譯員
            </span>
          </button>

          {viewport.canScreenCapture && (
            <button
              type="button"
              onClick={() => void onOpenScreenCapture()}
              className="flex min-h-14 flex-col justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:border-[var(--accent-lens)]"
            >
              <span className="flex items-center gap-2.5 text-base font-semibold text-[var(--ink-primary)]">
                <KubaiIcon name="screen-share" size={22} className="text-[var(--accent-ok)]" />
                擷取分頁／視窗
              </span>
              <span className="text-base text-[var(--ink-secondary)]">
                支援 Meet、Zoom 與各直播站
              </span>
            </button>
          )}
        </section>

        {/* Saved Channel Presets */}
        {presets.length > 0 && (
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex items-center gap-2">
              <KubaiIcon name="bookmark" size={20} className="text-[var(--accent-lens)]" />
              <h2 className="m-0 text-base font-semibold">已記憶頻道</h2>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {presets.map((preset) => (
                <div
                  key={preset.channelKey}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] px-3.5 py-2.5"
                >
                  <p className="m-0 min-w-0 flex-1 truncate text-base font-medium text-[var(--ink-primary)]">
                    {preset.channelName}
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {preset.sampleUrl && (
                      <button
                        type="button"
                        onClick={() => onResumePreset(preset)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-3 py-1 text-base font-medium hover:brightness-95"
                      >
                        <KubaiIcon name="play" size={16} />
                        開啟
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset.channelKey)}
                      aria-label={`刪除 ${preset.channelName} 記憶`}
                      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--accent-danger)]"
                    >
                      <KubaiIcon name="trash" size={18} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Quiet unobtrusive signature */}
        <footer className="mt-2 pt-3 text-center">
          <p className="m-0 text-base text-[var(--ink-secondary)]/70">
            Vibe coded by 小凱 (2026)
          </p>
        </footer>
      </div>
    </div>
  );
}
