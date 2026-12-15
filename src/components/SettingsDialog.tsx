import { useEffect, useRef, useState } from 'react';
import {
  SUPPORTED_LANGUAGES,
  type AppSettings,
  type CaptionTheme,
  type ChannelPreset,
  type LanguageCode,
  type TranslationEngineMode,
} from '../types';
import { clearTranslationCache } from '../storage/db';
import { KubaiIcon } from './KubaiIcon';

interface SettingsDialogProps {
  open: boolean;
  settings: AppSettings;
  presets: ChannelPreset[];
  canBrowserTranslator: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onDeletePreset: (channelKey: string) => void;
  onClose: () => void;
}

type TabId = 'translation' | 'caption' | 'glossary' | 'channels';

export function SettingsDialog({
  open,
  settings,
  presets,
  canBrowserTranslator,
  onUpdateSettings,
  onDeletePreset,
  onClose,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [tab, setTab] = useState<TabId>('translation');
  const [newSourceTerm, setNewSourceTerm] = useState('');
  const [newTargetTerm, setNewTargetTerm] = useState('');
  const [cacheNotice, setCacheNotice] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  const updateTranslation = (patch: Partial<AppSettings['translation']>) => {
    onUpdateSettings({
      ...settings,
      translation: { ...settings.translation, ...patch },
    });
  };

  const updateCaption = (patch: Partial<AppSettings['captionStyle']>) => {
    onUpdateSettings({
      ...settings,
      captionStyle: { ...settings.captionStyle, ...patch },
    });
  };

  const handleAddGlossary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceTerm.trim() || !newTargetTerm.trim()) return;
    updateTranslation({
      glossary: [
        ...settings.translation.glossary,
        {
          id: `g-${Date.now()}`,
          source: newSourceTerm.trim(),
          target: newTargetTerm.trim(),
        },
      ],
    });
    setNewSourceTerm('');
    setNewTargetTerm('');
  };

  const handleClearCache = async () => {
    await clearTranslationCache();
    setCacheNotice(true);
    window.setTimeout(() => setCacheNotice(false), 2000);
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="sc-dialog"
    >
      <div className="flex max-h-[88dvh] flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <KubaiIcon name="settings" size={22} className="text-[var(--accent-lens)]" />
            <h2 className="text-xl font-bold">翻譯引擎與無障礙設定</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉設定視窗"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]"
          >
            <KubaiIcon name="x" size={20} />
          </button>
        </div>

        {/* Section tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-well)] px-5 py-3">
          {(
            [
              ['translation', '多國精準翻譯'],
              ['caption', '輔助字幕外觀'],
              ['glossary', '專有名詞詞彙表'],
              ['channels', `頻道記憶 (${presets.length})`],
            ] as Array<[TabId, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-11 rounded-lg px-4 py-2 text-base font-semibold ${
                tab === id
                  ? 'bg-[var(--accent-lens)] text-[var(--accent-lens-ink)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {tab === 'translation' && (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-base">
                  <span className="font-semibold">來源語言</span>
                  <select
                    value={settings.translation.sourceLang}
                    onChange={(e) =>
                      updateTranslation({
                        sourceLang: e.target.value as 'auto' | LanguageCode,
                      })
                    }
                    className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2"
                  >
                    <option value="auto">自動偵測來源語</option>
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-base">
                  <span className="font-semibold">翻譯目標語言</span>
                  <select
                    value={settings.translation.targetLang}
                    onChange={(e) =>
                      updateTranslation({
                        targetLang: e.target.value as LanguageCode,
                      })
                    }
                    className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}（{l.nativeLabel}）
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-base">
                <span className="font-semibold">翻譯引擎模式</span>
                <select
                  value={settings.translation.engineMode}
                  onChange={(e) =>
                    updateTranslation({
                      engineMode: e.target.value as TranslationEngineMode,
                    })
                  }
                  className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3 py-2"
                >
                  <option value="auto">
                    自動分級（優先 BYOK 高精度 AI → 瀏覽器內建 AI → 免費基礎備援）
                  </option>
                  <option value="gemini">Gemini API（上下文語境精準翻譯＋音訊直譯）</option>
                  <option value="openai">OpenAI Compatible API（GPT-4o-mini 等）</option>
                  <option value="deepl">DeepL API（專業多國翻譯）</option>
                  <option value="browser-ai">
                    Chrome 內建本機 AI（{canBrowserTranslator ? '此裝置支援' : '此裝置未偵測到'}）
                  </option>
                  <option value="free-fallback">免費基礎翻譯備援（免 API Key）</option>
                </select>
              </label>

              <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
                <p className="m-0 text-base text-[var(--ink-secondary)]">
                  選填自有 API Key 可開啟上下文滑動視窗精準語境翻譯與即時音訊直譯。金鑰僅存於此瀏覽器本機，不寫入遠端資料庫。
                </p>

                <label className="flex flex-col gap-1.5 text-base">
                  <span className="font-semibold">Gemini API Key（推薦：最準且支援音訊直譯）</span>
                  <input
                    type="password"
                    value={settings.translation.geminiApiKey}
                    onChange={(e) => updateTranslation({ geminiApiKey: e.target.value })}
                    placeholder="AIza..."
                    className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-base">
                  <span className="font-semibold">OpenAI API Key（選填）</span>
                  <input
                    type="password"
                    value={settings.translation.openaiApiKey}
                    onChange={(e) => updateTranslation({ openaiApiKey: e.target.value })}
                    placeholder="sk-..."
                    className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-base">
                  <span className="font-semibold">DeepL API Key（選填）</span>
                  <input
                    type="password"
                    value={settings.translation.deeplApiKey}
                    onChange={(e) => updateTranslation({ deeplApiKey: e.target.value })}
                    placeholder="xxxxxxxx-xxxx-...:fx"
                    className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-base">
                  <span className="font-semibold">
                    自訂 YouTube 字幕代理網址（選填，如自架 Cloudflare Worker）
                  </span>
                  <input
                    type="url"
                    value={settings.translation.captionProxyUrl || ''}
                    onChange={(e) =>
                      updateTranslation({ captionProxyUrl: e.target.value })
                    }
                    placeholder="https://your-worker.workers.dev"
                    className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-base text-[var(--ink-secondary)]">
                  本機翻譯快取可加速重播並節省 API 費用
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-base font-medium"
                >
                  {cacheNotice ? '已清除快取' : '清除翻譯快取'}
                </button>
              </div>
            </>
          )}

          {tab === 'caption' && (
            <>
              <div>
                <p className="mb-2 text-base font-semibold">全站介面佈景主題</p>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['dark', '純淨石墨深色（低眩光）'],
                      ['light', '暖色淺色系（溫潤紙白）'],
                    ] as Array<['dark' | 'light', string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, uiTheme: mode })}
                      className={`min-h-12 rounded-xl border-2 px-4 py-2.5 text-left text-base font-semibold ${
                        settings.uiTheme === mode
                          ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/15'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-well)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-well)] p-4">
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-base">
                  <div>
                    <span className="block font-semibold text-[var(--ink-primary)]">
                      開啟翻譯雙語對照（譯文 ＋ 原文）
                    </span>
                    <span className="block text-base text-[var(--ink-secondary)]">
                      關閉時預設顯示單一翻譯語言（繁體中文）
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.captionStyle.displayMode === 'bilingual'}
                    onChange={(e) =>
                      updateCaption({
                        displayMode: e.target.checked ? 'bilingual' : 'translated-only',
                      })
                    }
                    className="h-6 w-6 accent-[var(--accent-live)]"
                  />
                </label>
              </div>

              <div>
                <p className="mb-2 text-base font-semibold">高對比無障礙配色主題</p>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['high-contrast-yellow', '黑底黃字（WCAG AAA）'],
                      ['classic-dark', '經典黑底白字'],
                      ['deep-navy', '深海藍底白字'],
                      ['soft-light', '柔白底黑字'],
                    ] as Array<[CaptionTheme, string]>
                  ).map(([themeId, label]) => (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() => updateCaption({ theme: themeId })}
                      className={`min-h-12 rounded-xl border-2 px-4 py-2.5 text-left text-base font-semibold ${
                        settings.captionStyle.theme === themeId
                          ? 'border-[var(--accent-lens)] bg-[var(--accent-lens)]/15'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-well)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1.5 text-base">
                <span className="font-semibold">
                  字幕字體大小：<span className="font-mono-num">{settings.captionStyle.fontSizePx} px</span>
                </span>
                <input
                  type="range"
                  min={18}
                  max={44}
                  step={2}
                  value={settings.captionStyle.fontSizePx}
                  onChange={(e) => updateCaption({ fontSizePx: Number(e.target.value) })}
                  className="sc-range w-full"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-base">
                <span className="font-semibold">
                  背景不透明度：
                  <span className="font-mono-num">
                    {Math.round(settings.captionStyle.bgOpacity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={Math.round(settings.captionStyle.bgOpacity * 100)}
                  onChange={(e) =>
                    updateCaption({ bgOpacity: Number(e.target.value) / 100 })
                  }
                  className="sc-range w-full"
                />
              </label>

              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-base">
                  <span>自動過濾口頭禪與語助贅字（呃、嗯、um）</span>
                  <input
                    type="checkbox"
                    checked={settings.captionStyle.filterFillerWords}
                    onChange={(e) =>
                      updateCaption({ filterFillerWords: e.target.checked })
                    }
                    className="h-6 w-6 accent-[var(--accent-lens)]"
                  />
                </label>

                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-base">
                  <span>重點詞彙與時間數字高對比變色標記</span>
                  <input
                    type="checkbox"
                    checked={settings.captionStyle.highlightKeywords}
                    onChange={(e) =>
                      updateCaption({ highlightKeywords: e.target.checked })
                    }
                    className="h-6 w-6 accent-[var(--accent-lens)]"
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'glossary' && (
            <div className="space-y-4">
              <p className="m-0 text-base text-[var(--ink-secondary)]">
                輸入演講人名、專業術語或機構名稱的指定譯名，AI 精準翻譯與音訊直譯都會嚴格遵守。
              </p>

              <form onSubmit={handleAddGlossary} className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={newSourceTerm}
                  onChange={(e) => setNewSourceTerm(e.target.value)}
                  placeholder="原文詞彙（例：SignCaption）"
                  className="min-h-11 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3"
                />
                <input
                  type="text"
                  value={newTargetTerm}
                  onChange={(e) => setNewTargetTerm(e.target.value)}
                  placeholder="指定譯名（例：手語放大字幕通）"
                  className="min-h-11 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-well)] px-3"
                />
                <button
                  type="submit"
                  className="min-h-11 rounded-lg bg-[var(--accent-lens)] px-5 font-bold text-[var(--accent-lens-ink)]"
                >
                  新增
                </button>
              </form>

              {settings.translation.glossary.length === 0 ? (
                <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4 text-base text-[var(--ink-secondary)]">
                  尚未建立自訂詞彙表。
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {settings.translation.glossary.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-well)] px-4 py-2.5 text-base"
                    >
                      <span>
                        <strong>{entry.source}</strong> = {entry.target}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateTranslation({
                            glossary: settings.translation.glossary.filter(
                              (g) => g.id !== entry.id
                            ),
                          })
                        }
                        aria-label={`移除 ${entry.source}`}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--accent-danger)]"
                      >
                        <KubaiIcon name="trash" size={18} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'channels' && (
            <div className="space-y-4">
              <p className="m-0 text-base text-[var(--ink-secondary)]">
                系統會自動記住每個頻道的手語翻譯員框選座標與擺放模式，下次開啟同頻道直接套用。
              </p>

              {presets.length === 0 ? (
                <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4 text-base text-[var(--ink-secondary)]">
                  目前尚未儲存任何頻道框選記憶。
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {presets.map((p) => (
                    <li
                      key={p.channelKey}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-3.5"
                    >
                      <div>
                        <p className="m-0 text-base font-semibold">{p.channelName}</p>
                        <p className="m-0 text-base text-[var(--ink-secondary)]">
                          模式：{p.layoutMode}，框選 {Math.round(p.crop.width * 100)}% ×{' '}
                          {Math.round(p.crop.height * 100)}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(p.channelKey)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-base hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)]"
                      >
                        <KubaiIcon name="trash" size={18} />
                        移除
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4 text-base">
                <p className="mb-2 font-semibold">桌機鍵盤快捷鍵</p>
                <ul className="m-0 space-y-1 pl-5 text-[var(--ink-secondary)]">
                  <li>
                    <strong className="text-[var(--ink-primary)]">Alt + Shift + M</strong>（Mac 為 Option + Shift + M）：快速切換手語放大顯示
                  </li>
                  <li>
                    <strong className="text-[var(--ink-primary)]">S</strong>：重新框選手語翻譯員區域
                  </li>
                  <li>
                    <strong className="text-[var(--ink-primary)]">C</strong>：開啟／關閉輔助字幕
                  </li>
                  <li>
                    <strong className="text-[var(--ink-primary)]">T</strong>：開啟／關閉雙語逐字稿面板
                  </li>
                  <li>
                    <strong className="text-[var(--ink-primary)]">F</strong>：切換全螢幕觀看
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
        {/* Quiet subtle footer signature */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-well)] px-5 py-2.5 text-right">
          <span className="text-base text-[var(--ink-secondary)]/70">
            Vibe coded by 小凱 (2026)
          </span>
        </div>
      </div>
    </dialog>
  );
}
