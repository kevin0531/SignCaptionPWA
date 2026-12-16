import { useRef, useState } from 'react';
import { KubaiIcon } from './KubaiIcon';
import { extractYoutubeVideoId, isSafeMediaUrl } from '../utils/urlSecurity';
import {
  SUPPORTED_LANGUAGES,
  type ChannelPreset,
  type LanguageCode,
  type TranslationEngineMode,
  type TranslationSettings,
  type UiTheme,
} from '../types';
import type { ViewportCapabilities } from '../hooks/useViewportMode';

interface SourceSelectorProps {
  viewport: ViewportCapabilities;
  uiTheme: UiTheme;
  onToggleUiTheme: () => void;
  translationSettings: TranslationSettings;
  onChangeTargetLang: (lang: LanguageCode) => void;
  onChangeEngineMode: (mode: TranslationEngineMode) => void;
  onUpdateTranslationPatch: (patch: Partial<TranslationSettings>) => void;
  onOpenYoutube: (url: string) => Promise<void>;
  onOpenLocalFile: (file: File) => void;
  onOpenHlsUrl: (url: string) => void;
  onOpenCamera: () => Promise<void>;
  onOpenScreenCapture: () => Promise<void>;
  onOpenDemo: () => void;
  presets: ChannelPreset[];
  onResumePreset: (preset: ChannelPreset) => void;
  onDeletePreset: (channelKey: string) => void;
  onOpenSettings: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  loadingMessage: string | null;
  errorMessage: string | null;
}

const ENGINE_OPTIONS: Array<{
  mode: TranslationEngineMode;
  label: string;
  hint: string;
}> = [
  {
    mode: 'auto',
    label: '自動最佳引擎',
    hint: '有 API Key 自動用高精準 AI，無 Key 使用免費精準翻譯',
  },
  {
    mode: 'gemini',
    label: 'Gemini AI 精準翻譯（推薦）',
    hint: '上下文語境理解、台灣繁中慣用語與直抓分頁音訊翻譯',
  },
  {
    mode: 'openai',
    label: 'OpenAI 相容 API',
    hint: '支援 GPT-4o-mini 及相容端點進行上下文精準字幕翻譯',
  },
  {
    mode: 'deepl',
    label: 'DeepL 專業翻譯',
    hint: '支援多國語言高品質自然句構翻譯',
  },
  {
    mode: 'browser-ai',
    label: 'Chrome 內建本機 AI',
    hint: '於瀏覽器本機離線運算（需支援 Chrome Translator API）',
  },
  {
    mode: 'free-fallback',
    label: '免費精準翻譯（免 Key）',
    hint: '免設定金鑰，支援自動偵測來源語言與繁體中文翻譯',
  },
];

export function SourceSelector({
  viewport,
  uiTheme,
  onToggleUiTheme,
  translationSettings,
  onChangeTargetLang,
  onChangeEngineMode,
  onUpdateTranslationPatch,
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
  const [editingKey, setEditingKey] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const currentEngine = translationSettings.engineMode;
  const activeEngineMeta =
    ENGINE_OPTIONS.find((o) => o.mode === currentEngine) || ENGINE_OPTIONS[0];

  const keyFieldConfig =
    currentEngine === 'gemini'
      ? {
          field: 'geminiApiKey' as const,
          label: 'Gemini API Key',
          placeholder: '填入 AIza...（僅存於本機瀏覽器）',
          value: translationSettings.geminiApiKey,
        }
      : currentEngine === 'openai'
      ? {
          field: 'openaiApiKey' as const,
          label: 'OpenAI API Key',
          placeholder: '填入 sk-...（僅存於本機瀏覽器）',
          value: translationSettings.openaiApiKey,
        }
      : currentEngine === 'deepl'
      ? {
          field: 'deeplApiKey' as const,
          label: 'DeepL API Key',
          placeholder: '填入 DeepL Auth Key（:fx）',
          value: translationSettings.deeplApiKey,
        }
      : null;

  const hasCurrentKey = Boolean(keyFieldConfig?.value.trim());
  const hasAnyAiKey = Boolean(
    translationSettings.geminiApiKey.trim() ||
      translationSettings.openaiApiKey.trim() ||
      translationSettings.deeplApiKey.trim()
  );

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--ink-primary)] safe-pt safe-pb">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
        {/* Serene Editorial Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div
              style={{ boxShadow: 'var(--shadow-soft)' }}
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-lens)]/30 bg-[var(--bg-surface)] text-[var(--accent-lens)]"
            >
              <KubaiIcon name="focus" size={26} />
            </div>
            <div>
              <h1 className="m-0 text-xl font-bold tracking-tight md:text-2xl">
                手語放大字幕通
              </h1>
              <p className="m-0 text-base text-[var(--ink-secondary)]">
                手語即時放大・多國精準輔助字幕
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--accent-live)] bg-[var(--bg-surface)] px-3.5 py-2 text-base font-medium text-[var(--accent-live)] transition-colors hover:bg-[var(--bg-elevated)]"
              >
                <KubaiIcon name="download" size={18} />
                安裝 App
              </button>
            )}
            <button
              type="button"
              onClick={onToggleUiTheme}
              aria-label="切換深色或暖淺色佈景"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-base font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="sliders" size={18} className="text-[var(--accent-lens)]" />
              {uiTheme === 'dark' ? '暖色淺色' : '純淨深色'}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="設定"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-base font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
            >
              <KubaiIcon name="settings" size={18} />
              設定
            </button>
          </div>
        </header>

        {/* Primary Focal Launcher Card */}
        <section
          style={{ boxShadow: 'var(--shadow-card)' }}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 md:p-7"
        >
          {/* YouTube URL Form (auto-opens on Cmd+V / mobile paste) */}
          <form onSubmit={handleSubmitYoutube} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex flex-1 items-center">
              <KubaiIcon
                name="link"
                size={20}
                className="pointer-events-none absolute left-3.5 text-[var(--ink-secondary)]"
              />
              <input
                type="text"
                inputMode="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onPaste={handleInputPaste}
                placeholder="輸入或貼上 YouTube 影片／直播連結，貼上後自動載入…"
                aria-label="YouTube 影片或直播網址"
                className="min-h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-well)] py-3 pl-11 pr-4 text-base text-[var(--ink-primary)] transition-colors placeholder:text-[var(--ink-secondary)]/75 focus:border-[var(--accent-lens)]"
              />
            </div>
            <button
              type="submit"
              disabled={!urlInput.trim() || Boolean(loadingMessage)}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--accent-lens)] px-6 py-3 text-base font-bold text-[var(--accent-lens-ink)] shadow-xs transition-all hover:brightness-105 disabled:opacity-45"
            >
              <KubaiIcon name="play" size={20} />
              {loadingMessage ? '載入中…' : '開始觀看'}
            </button>
          </form>

          {/* Direct Target Language + Translation Engine Selection Strip */}
          <div className="mt-5 grid grid-cols-1 gap-3.5 border-t border-[var(--border-subtle)] pt-5 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-base">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)]">
                <KubaiIcon name="languages" size={18} className="text-[var(--accent-live)]" />
                翻譯目標語言
              </span>
              <select
                aria-label="選擇翻譯目標語言"
                value={translationSettings.targetLang}
                onChange={(e) => onChangeTargetLang(e.target.value as LanguageCode)}
                className="min-h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-2 text-base font-medium text-[var(--ink-primary)]"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}（{lang.nativeLabel}）
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-base">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)]">
                <KubaiIcon name="sparkles" size={18} className="text-[var(--accent-lens)]" />
                翻譯引擎
              </span>
              <select
                aria-label="直接選擇翻譯引擎"
                value={currentEngine}
                onChange={(e) => {
                  setEditingKey(false);
                  onChangeEngineMode(e.target.value as TranslationEngineMode);
                }}
                className="min-h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-well)] px-3.5 py-2 text-base font-medium text-[var(--ink-primary)]"
              >
                {ENGINE_OPTIONS.map((opt) => (
                  <option key={opt.mode} value={opt.mode}>
                    {opt.mode === 'browser-ai' && !viewport.canBrowserTranslator
                      ? `${opt.label}（此裝置不支援）`
                      : opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Contextual Inline Key Bar for BYOK Engines (or concise engine capability hint) */}
          <div className="mt-3.5 flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 text-base text-[var(--ink-secondary)]">
                {activeEngineMeta.hint}
              </p>

              {keyFieldConfig && hasCurrentKey && !editingKey && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-base font-semibold text-[var(--accent-ok)]">
                    <KubaiIcon name="circle-check" size={18} />
                    已填入 Key
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingKey(true)}
                    className="text-base text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
                  >
                    更換
                  </button>
                </div>
              )}

              {currentEngine === 'auto' && hasAnyAiKey && (
                <span className="inline-flex items-center gap-1.5 text-base font-semibold text-[var(--accent-ok)]">
                  <KubaiIcon name="circle-check" size={18} />
                  已啟用高精度 AI Key
                </span>
              )}
            </div>

            {keyFieldConfig && (!hasCurrentKey || editingKey) && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="password"
                  value={keyFieldConfig.value}
                  onChange={(e) =>
                    onUpdateTranslationPatch({
                      [keyFieldConfig.field]: e.target.value,
                    })
                  }
                  placeholder={keyFieldConfig.placeholder}
                  aria-label={keyFieldConfig.label}
                  className="min-h-10 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-base text-[var(--ink-primary)]"
                />
                {editingKey && (
                  <button
                    type="button"
                    onClick={() => setEditingKey(false)}
                    className="min-h-10 rounded-lg bg-[var(--accent-lens)] px-4 py-1.5 text-base font-semibold text-[var(--accent-lens-ink)]"
                  >
                    完成
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick 1-Tap Demo Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-base text-[var(--ink-secondary)]">
              想先測試手語放大與同步逐字稿效果？
            </span>
            <button
              type="button"
              onClick={onOpenDemo}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--accent-lens)]/60 bg-[var(--accent-lens)]/10 px-4 py-2 text-base font-semibold text-[var(--accent-lens)] transition-colors hover:bg-[var(--accent-lens)]/18"
            >
              <KubaiIcon name="sparkles" size={18} />
              體驗示範直播
            </button>
          </div>

          {loadingMessage && (
            <p className="mb-0 mt-3 text-base font-medium text-[var(--accent-live)]" role="status">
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

        {/* Clean Secondary Sources Grid */}
        <section
          aria-label="其他影像來源"
          className={`grid grid-cols-1 gap-3.5 ${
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

          <div
            style={{ boxShadow: 'var(--shadow-soft)' }}
            className="flex flex-col justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4.5 transition-colors hover:border-[var(--border-strong)]"
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-11 items-center gap-3 text-left text-base font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-lens)]"
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-live)]/12 text-[var(--accent-live)]">
                <KubaiIcon name="file-video" size={20} />
              </span>
              <span>選擇本機影片</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHlsBox((v) => !v)}
              className="w-fit pl-1 text-base text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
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
            style={{ boxShadow: 'var(--shadow-soft)' }}
            className="flex min-h-14 flex-col justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4.5 text-left transition-all hover:border-[var(--accent-lens)]"
          >
            <span className="flex items-center gap-3 text-base font-semibold text-[var(--ink-primary)]">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-lens)]/12 text-[var(--accent-lens)]">
                <KubaiIcon name="camera" size={20} />
              </span>
              現場鏡頭 ＋ 收音
            </span>
            <span className="pl-1 text-base text-[var(--ink-secondary)]">
              演講、上課現場即時放大手譯員
            </span>
          </button>

          {viewport.canScreenCapture && (
            <button
              type="button"
              onClick={() => void onOpenScreenCapture()}
              style={{ boxShadow: 'var(--shadow-soft)' }}
              className="flex min-h-14 flex-col justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4.5 text-left transition-all hover:border-[var(--accent-lens)]"
            >
              <span className="flex items-center gap-3 text-base font-semibold text-[var(--ink-primary)]">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-ok)]/14 text-[var(--accent-ok)]">
                  <KubaiIcon name="screen-share" size={20} />
                </span>
                擷取分頁／視窗
              </span>
              <span className="pl-1 text-base text-[var(--ink-secondary)]">
                支援 Meet、Zoom 與各直播站
              </span>
            </button>
          )}
        </section>

        {/* Saved Channel Presets */}
        {presets.length > 0 && (
          <section
            style={{ boxShadow: 'var(--shadow-soft)' }}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4.5"
          >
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
        <footer className="mt-1 pt-2 text-center">
          <p className="m-0 text-base text-[var(--ink-secondary)]/70">
            Vibe coded by 小凱 (2026)
          </p>
        </footer>
      </div>
    </div>
  );
}
