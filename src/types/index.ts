export type VideoSourceType =
  | 'youtube'
  | 'file'
  | 'hls'
  | 'camera'
  | 'screen-capture'
  | 'demo';

export type LayoutMode =
  | 'studio-split'
  | 'pip'
  | 'split-horizontal'
  | 'split-vertical'
  | 'interpreter-focus';

export type PipCorner =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'custom';

export type FitMode = 'cover' | 'contain';

export type CaptionDisplayMode = 'bilingual' | 'translated-only' | 'original-only';

export type CaptionTheme = 'classic-dark' | 'high-contrast-yellow' | 'deep-navy' | 'soft-light';

export type TranslationEngineMode =
  | 'auto'
  | 'gemini'
  | 'openai'
  | 'deepl'
  | 'browser-ai'
  | 'free-fallback';

export type LanguageCode =
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'yue'
  | 'zh-CN'
  | 'vi'
  | 'th'
  | 'id'
  | 'ms'
  | 'es'
  | 'fr'
  | 'de';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLocale: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'zh-TW', label: '繁體中文（台灣）', nativeLabel: '繁體中文', speechLocale: 'zh-TW' },
  { code: 'en', label: '英文', nativeLabel: 'English', speechLocale: 'en-US' },
  { code: 'ja', label: '日文', nativeLabel: '日本語', speechLocale: 'ja-JP' },
  { code: 'ko', label: '韓文', nativeLabel: '한국어', speechLocale: 'ko-KR' },
  { code: 'yue', label: '粵語', nativeLabel: '廣東話', speechLocale: 'zh-HK' },
  { code: 'zh-CN', label: '簡體中文', nativeLabel: '简体中文', speechLocale: 'zh-CN' },
  { code: 'vi', label: '越南文', nativeLabel: 'Tiếng Việt', speechLocale: 'vi-VN' },
  { code: 'th', label: '泰文', nativeLabel: 'ไทย', speechLocale: 'th-TH' },
  { code: 'id', label: '印尼文', nativeLabel: 'Bahasa Indonesia', speechLocale: 'id-ID' },
  { code: 'ms', label: '馬來文', nativeLabel: 'Bahasa Melayu', speechLocale: 'ms-MY' },
  { code: 'es', label: '西班牙文', nativeLabel: 'Español', speechLocale: 'es-ES' },
  { code: 'fr', label: '法文', nativeLabel: 'Français', speechLocale: 'fr-FR' },
  { code: 'de', label: '德文', nativeLabel: 'Deutsch', speechLocale: 'de-DE' },
];

export interface NormalizedCropRect {
  /** 0..1 relative to source video width */
  x: number;
  /** 0..1 relative to source video height */
  y: number;
  /** 0.08..1 relative to source video width */
  width: number;
  /** 0.08..1 relative to source video height */
  height: number;
}

export interface PipPosition {
  corner: PipCorner;
  /** Normalized 0..1 position used when corner === 'custom' */
  xRatio: number;
  yRatio: number;
  /** Width in pixels (clamped to container) */
  widthPx: number;
  heightPx: number;
}

export interface ChannelPreset {
  channelKey: string;
  channelName: string;
  sourceType: VideoSourceType;
  sampleUrl?: string;
  crop: NormalizedCropRect;
  layoutMode: LayoutMode;
  fitMode: FitMode;
  /** 0.25..0.75 primary video share in split modes */
  splitRatio: number;
  /** 0.28..0.72 top-right magnifier height share in studio-split mode */
  rightSplitRatio?: number;
  pip: PipPosition;
  updatedAt: number;
}

export interface RawCaptionCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface CaptionSegment {
  id: string;
  startSec: number;
  endSec: number;
  originalText: string;
  cleanedText: string;
  translatedText?: string;
  targetLang?: LanguageCode;
  engineUsed?: string;
  isLive?: boolean;
  highlights?: string[];
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
}

export interface CaptionStyleSettings {
  enabled: boolean;
  displayMode: CaptionDisplayMode;
  theme: CaptionTheme;
  fontSizePx: number;
  lineHeight: number;
  bgOpacity: number;
  filterFillerWords: boolean;
  highlightKeywords: boolean;
  customKeywords: string[];
}

export interface TranslationSettings {
  sourceLang: 'auto' | LanguageCode;
  targetLang: LanguageCode;
  engineMode: TranslationEngineMode;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  deeplApiKey: string;
  captionProxyUrl?: string;
  glossary: GlossaryEntry[];
}

export type UiTheme = 'dark' | 'light';

export interface AppSettings {
  settingsVersion?: number;
  uiTheme: UiTheme;
  captionStyle: CaptionStyleSettings;
  translation: TranslationSettings;
  hasCompletedOnboarding: boolean;
  preferredDesktopLayout: LayoutMode;
  preferredTabletLayout: LayoutMode;
  preferredMobileLayout: LayoutMode;
}

export interface TranscriptSession {
  id: string;
  title: string;
  channelName: string;
  sourceType: VideoSourceType;
  sourceUrl?: string;
  targetLang: LanguageCode;
  segments: CaptionSegment[];
  createdAt: number;
  updatedAt: number;
}

export interface ActiveMediaSource {
  type: VideoSourceType;
  title: string;
  channelKey: string;
  channelName: string;
  videoId?: string;
  url?: string;
  objectUrl?: string;
  mediaStream?: MediaStream;
  availableCaptionTracks?: YoutubeCaptionTrackInfo[];
  embeddable?: boolean;
}

export interface YoutubeCaptionTrackInfo {
  languageCode: string;
  name: string;
  isAuto: boolean;
  baseUrl?: string;
}

export const DEFAULT_CROP_RECT: NormalizedCropRect = {
  x: 0.72,
  y: 0.56,
  width: 0.25,
  height: 0.4,
};

export const DEFAULT_PIP_POSITION: PipPosition = {
  corner: 'bottom-right',
  xRatio: 0.68,
  yRatio: 0.54,
  widthPx: 300,
  heightPx: 260,
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  settingsVersion: 3,
  uiTheme: 'light',
  captionStyle: {
    enabled: true,
    displayMode: 'translated-only',
    theme: 'high-contrast-yellow',
    fontSizePx: 22,
    lineHeight: 1.45,
    bgOpacity: 0.9,
    filterFillerWords: true,
    highlightKeywords: true,
    customKeywords: ['注意', '重要', '截止', '時間', '地點', '提醒'],
  },
  translation: {
    sourceLang: 'auto',
    targetLang: 'zh-TW',
    engineMode: 'auto',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    deeplApiKey: '',
    captionProxyUrl: '',
    glossary: [],
  },
  hasCompletedOnboarding: false,
  preferredDesktopLayout: 'studio-split',
  preferredTabletLayout: 'studio-split',
  preferredMobileLayout: 'split-vertical',
};
