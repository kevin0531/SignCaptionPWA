import { useRef, useState } from 'react';
import { KubaiIcon } from './KubaiIcon';
import { isSafeMediaUrl } from '../utils/urlSecurity';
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
  recentSessions,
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
      if (text) setUrlInput(text.trim());
    } catch {
      // Clipboard API requires user permission on some mobile browsers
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
      setHlsError('僅允許安全的 HTTPS 直播串流網址');
      return;
    }
    setHlsError(null);
    onOpenHlsUrl(cleaned);
  };

  const deviceBadgeText =
    viewport.deviceClass === 'mobile'
      ? '手機模式（上下零遮擋分割）'
      : viewport.deviceClass === 'tablet'
      ? '平板模式（左右並排與觸控框選）'
      : '桌機模式（含分頁擷取與置頂小窗）';

  const deviceIcon =
    viewport.deviceClass === 'mobile'
      ? 'smartphone'
      : viewport.deviceClass === 'tablet'
      ? 'tablet'
      : 'monitor';

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] safe-pt safe-pb">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-5 md:px-8 md:py-8">
        {/* Top instrument header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent-lens)]">
              <KubaiIcon name="focus" size={28} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight md:text-2xl">
                手語放大字幕通
              </h1>
              <p className="text-base text-[var(--ink-secondary)]">
                即時框選手語翻譯員放大 ＋ 多國語言精準輔助字幕
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--accent-live)] bg-[var(--bg-surface)] px-4 py-2 text-base font-medium text-[var(--accent-live)] hover:bg-[var(--bg-elevated)]"
              >
                <KubaiIcon name="download" size={20} />
                安裝為 App
              </button>
            )}
            <button
              type="button"
              onClick={onToggleUiTheme}
              aria-label="切換深色或淺色佈景主題"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-base font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="sliders" size={20} className="text-[var(--accent-lens)]" />
              {uiTheme === 'dark' ? '切換淺色系' : '切換深色系'}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-base font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="settings" size={20} />
              翻譯與字幕設定
            </button>
          </div>
        </header>

        {/* Status strip: current device adaptive layout & target language */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center gap-2.5 text-base text-[var(--ink-secondary)]">
            <KubaiIcon name={deviceIcon} size={22} className="text-[var(--accent-lens)]" />
            <span>{deviceBadgeText}</span>
          </div>

          <label className="flex items-center gap-3 text-base">
            <KubaiIcon name="languages" size={20} className="text-[var(--accent-live)]" />
            <span className="text-[var(--ink-secondary)]">字幕翻譯目標語</span>
            <select
              value={targetLang}
              onChange={(e) => onChangeTargetLang(e.target.value as LanguageCode)}
              className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-base font-medium text-[var(--ink-primary)]"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}（{lang.nativeLabel}）
                </option>
              ))}
            </select>
          </label>
        </section>

        {/* Primary YouTube Launcher (works across Desktop, Tablet, and Mobile) */}
        <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KubaiIcon name="link" size={22} className="text-[var(--accent-lens)]" />
              <h2 className="text-lg font-semibold md:text-xl">
                貼上 YouTube 影片或直播網址
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenDemo}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--accent-lens)] bg-[var(--accent-lens)]/15 px-4 py-2 text-base font-semibold text-[var(--accent-lens)] hover:bg-[var(--accent-lens)]/25"
            >
              <KubaiIcon name="play" size={20} />
              體驗示範直播（含手語與多語字幕）
            </button>
          </div>

          <form onSubmit={handleSubmitYoutube} className="flex flex-col gap-3 md:flex-row">
            <div className="relative flex flex-1 items-center">
              <input
                type="url"
                inputMode="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... 或 /live/..."
                aria-label="YouTube 影片或直播網址"
                className="min-h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-well)] px-4 py-3 pr-28 text-base text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/70"
              />
              <button
                type="button"
                onClick={handlePasteClipboard}
                className="absolute right-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-base text-[var(--ink-primary)] hover:bg-[var(--border-strong)]"
              >
                <KubaiIcon name="clipboard-paste" size={18} />
                貼上
              </button>
            </div>
            <button
              type="submit"
              disabled={!urlInput.trim() || Boolean(loadingMessage)}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--accent-lens)] px-6 py-3 text-base font-bold text-[var(--accent-lens-ink)] hover:brightness-105 disabled:opacity-50"
            >
              <KubaiIcon name="zoom-in" size={20} />
              {loadingMessage ? '載入中…' : '開啟放大與字幕'}
            </button>
          </form>

          {loadingMessage && (
            <p className="mt-3 text-base text-[var(--accent-live)]" role="status">
              {loadingMessage}
            </p>
          )}
          {errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-[var(--accent-danger)]/50 bg-[var(--accent-danger)]/10 p-3.5 text-base text-[var(--ink-primary)]"
            >
              <KubaiIcon
                name="circle-alert"
                size={22}
                className="mt-0.5 text-[var(--accent-danger)]"
              />
              <span>{errorMessage}</span>
            </div>
          )}
        </section>

        {/* Secondary Cross-Platform Input Sources */}
        <section aria-label="其他影像來源" className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Local Video / HLS */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 text-[var(--accent-live)]">
                <KubaiIcon name="file-video" size={24} />
                <h3 className="text-lg font-semibold text-[var(--ink-primary)]">
                  本機影片與 HLS 直播
                </h3>
              </div>
              <p className="text-base text-[var(--ink-secondary)]">
                支援 MP4、WebM、MOV 與公開 .m3u8 直播流，60fps 零延遲裁切並可匯入 SRT／VTT 字幕。
              </p>
            </div>
            <div className="flex flex-col gap-2">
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
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-base font-medium hover:border-[var(--accent-lens)]"
              >
                <KubaiIcon name="upload" size={20} />
                選擇影片檔案
              </button>
              <button
                type="button"
                onClick={() => setShowHlsBox((v) => !v)}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-transparent px-4 py-2 text-base text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                輸入 .m3u8 直播網址
              </button>
              {showHlsBox && (
                <div className="mt-1 space-y-1.5">
                  <form onSubmit={handleSubmitHls} className="flex gap-2">
                    <input
                      type="url"
                      value={hlsInput}
                      onChange={(e) => {
                        setHlsInput(e.target.value);
                        if (hlsError) setHlsError(null);
                      }}
                      placeholder="https://.../live.m3u8"
                      className="min-h-11 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 text-base"
                    />
                    <button
                      type="submit"
                      className="min-h-11 rounded-lg bg-[var(--accent-live)] px-3 font-semibold text-white"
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
          </div>

          {/* Live Camera + Mic (Mobile / Tablet / Laptop Field Assist) */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 text-[var(--accent-lens)]">
                <KubaiIcon name="camera" size={24} />
                <h3 className="text-lg font-semibold text-[var(--ink-primary)]">
                  現場鏡頭 ＋ 麥克風
                </h3>
              </div>
              <p className="text-base text-[var(--ink-secondary)]">
                適合實體演講、校園課堂與研討會：以手機或平板鏡頭對準台上手譯員放大，同時現場收音翻譯字幕。
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onOpenCamera()}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-base font-medium hover:border-[var(--accent-lens)]"
            >
              <KubaiIcon name="camera" size={20} />
              啟動現場鏡頭模式
            </button>
          </div>

          {/* Desktop Screen / Tab Capture */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 text-[var(--accent-ok)]">
                <KubaiIcon name="screen-share" size={24} />
                <h3 className="text-lg font-semibold text-[var(--ink-primary)]">
                  桌機分頁／視窗擷取
                </h3>
              </div>
              <p className="text-base text-[var(--ink-secondary)]">
                通吃公視+、國會直播、Google Meet、Teams、Zoom 與禁止嵌入之 YouTube 影片，並支援系統置頂浮動視窗。
              </p>
            </div>
            {viewport.canScreenCapture ? (
              <button
                type="button"
                onClick={() => void onOpenScreenCapture()}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-base font-medium hover:border-[var(--accent-lens)]"
              >
                <KubaiIcon name="screen-share" size={20} />
                選擇分頁或視窗
              </button>
            ) : (
              <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-well)] px-3 py-2.5 text-base text-[var(--ink-secondary)]">
                行動端瀏覽器不開放跨分頁擷取，請使用上方 YouTube 連結、本機影片或現場鏡頭。
              </p>
            )}
          </div>
        </section>

        {/* Saved Channel Presets (Channel Memory like Reference Extension) */}
        {presets.length > 0 && (
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="mb-3 flex items-center gap-2.5">
              <KubaiIcon name="bookmark" size={22} className="text-[var(--accent-lens)]" />
              <h2 className="text-lg font-semibold">已記憶頻道框選設定</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {presets.map((preset) => (
                <div
                  key={preset.channelKey}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-[var(--ink-primary)]">
                      {preset.channelName}
                    </p>
                    <p className="text-base text-[var(--ink-secondary)]">
                      放大框 {Math.round(preset.crop.width * 100)}% ×{' '}
                      {Math.round(preset.crop.height * 100)}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {preset.sampleUrl && (
                      <button
                        type="button"
                        onClick={() => onResumePreset(preset)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-3.5 py-2 text-base font-medium hover:bg-[var(--border-strong)]"
                      >
                        <KubaiIcon name="play" size={18} />
                        開啟
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset.channelKey)}
                      aria-label={`刪除 ${preset.channelName} 記憶`}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)]"
                    >
                      <KubaiIcon name="trash" size={18} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Saved Transcripts Summary */}
        {recentSessions.length > 0 && (
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="mb-2 flex items-center gap-2.5">
              <KubaiIcon name="subtitles" size={22} className="text-[var(--accent-live)]" />
              <h2 className="text-lg font-semibold">
                本機已保存 {recentSessions.length} 場雙語逐字稿紀錄
              </h2>
            </div>
            <p className="text-base text-[var(--ink-secondary)]">
              所有頻道框選座標、翻譯快取與 API Key 皆僅儲存於您的裝置本機，不上傳第三方追蹤伺服器。
            </p>
          </section>
        )}
        {/* Subtle quiet footer signature */}
        <footer className="mt-2 border-t border-[var(--border-subtle)]/70 pt-4 text-center">
          <p className="m-0 text-base text-[var(--ink-secondary)]/70">
            Vibe coded by 小凱 (2026)
          </p>
        </footer>
      </div>
    </div>
  );
}
