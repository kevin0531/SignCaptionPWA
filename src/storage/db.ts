import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type ChannelPreset,
  type TranscriptSession,
} from '../types';

interface TranslationCacheEntry {
  cacheKey: string;
  translatedText: string;
  engineUsed: string;
  updatedAt: number;
}

interface SignCaptionDB extends DBSchema {
  channelPresets: {
    key: string;
    value: ChannelPreset;
    indexes: { 'by-updated': number };
  };
  translationCache: {
    key: string;
    value: TranslationCacheEntry;
    indexes: { 'by-updated': number };
  };
  transcriptSessions: {
    key: string;
    value: TranscriptSession;
    indexes: { 'by-updated': number };
  };
  appSettings: {
    key: string;
    value: { id: string; data: AppSettings };
  };
}

const DB_NAME = 'sign-caption-pwa-db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'singleton';
const MAX_TRANSLATION_CACHE = 5000;
const MAX_TRANSCRIPT_SESSIONS = 30;

let dbPromise: Promise<IDBPDatabase<SignCaptionDB>> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function getDb(): Promise<IDBPDatabase<SignCaptionDB> | null> {
  if (!isIndexedDbAvailable()) return null;
  if (!dbPromise) {
    dbPromise = openDB<SignCaptionDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('channelPresets')) {
          const presetStore = db.createObjectStore('channelPresets', {
            keyPath: 'channelKey',
          });
          presetStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('translationCache')) {
          const cacheStore = db.createObjectStore('translationCache', {
            keyPath: 'cacheKey',
          });
          cacheStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('transcriptSessions')) {
          const sessionStore = db.createObjectStore('transcriptSessions', {
            keyPath: 'id',
          });
          sessionStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('appSettings')) {
          db.createObjectStore('appSettings', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// Memory fallback for test environments without IndexedDB
const memoryPresets = new Map<string, ChannelPreset>();
const memoryCache = new Map<string, TranslationCacheEntry>();
const memorySessions = new Map<string, TranscriptSession>();
let memorySettings: AppSettings = structuredClone(DEFAULT_APP_SETTINGS);

export async function loadAppSettings(): Promise<AppSettings> {
  const db = await getDb();
  if (!db) return structuredClone(memorySettings);
  const record = await db.get('appSettings', SETTINGS_KEY);
  if (!record) return structuredClone(DEFAULT_APP_SETTINGS);
  const merged: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    ...record.data,
    captionStyle: {
      ...DEFAULT_APP_SETTINGS.captionStyle,
      ...(record.data.captionStyle || {}),
    },
    translation: {
      ...DEFAULT_APP_SETTINGS.translation,
      ...(record.data.translation || {}),
    },
  };
  // One-time migration from v1 to v2/v3
  const savedVersion = record.data.settingsVersion ?? 1;
  let migrated = false;
  if (savedVersion < 2) {
    merged.captionStyle.displayMode = 'translated-only';
    merged.translation.targetLang = 'zh-TW';
    merged.preferredDesktopLayout = 'studio-split';
    merged.preferredTabletLayout = 'studio-split';
    migrated = true;
  }
  if (savedVersion < 3) {
    merged.settingsVersion = 3;
    merged.uiTheme = 'light';
    migrated = true;
  }
  if (migrated) {
    await db.put('appSettings', { id: SETTINGS_KEY, data: merged });
  }
  return merged;
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  if (!db) {
    memorySettings = structuredClone(settings);
    return;
  }
  await db.put('appSettings', { id: SETTINGS_KEY, data: settings });
}

export async function getChannelPreset(
  channelKey: string
): Promise<ChannelPreset | undefined> {
  const db = await getDb();
  if (!db) return memoryPresets.get(channelKey);
  return db.get('channelPresets', channelKey);
}

export async function saveChannelPreset(preset: ChannelPreset): Promise<void> {
  const next: ChannelPreset = { ...preset, updatedAt: Date.now() };
  const db = await getDb();
  if (!db) {
    memoryPresets.set(next.channelKey, next);
    return;
  }
  await db.put('channelPresets', next);
}

export async function listChannelPresets(): Promise<ChannelPreset[]> {
  const db = await getDb();
  if (!db) {
    return Array.from(memoryPresets.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
  }
  const all = await db.getAllFromIndex('channelPresets', 'by-updated');
  return all.reverse();
}

export async function deleteChannelPreset(channelKey: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryPresets.delete(channelKey);
    return;
  }
  await db.delete('channelPresets', channelKey);
}

export async function getCachedTranslation(
  cacheKey: string
): Promise<TranslationCacheEntry | undefined> {
  const db = await getDb();
  if (!db) return memoryCache.get(cacheKey);
  return db.get('translationCache', cacheKey);
}

export async function setCachedTranslation(
  cacheKey: string,
  translatedText: string,
  engineUsed: string
): Promise<void> {
  const entry: TranslationCacheEntry = {
    cacheKey,
    translatedText,
    engineUsed,
    updatedAt: Date.now(),
  };
  const db = await getDb();
  if (!db) {
    memoryCache.set(cacheKey, entry);
    if (memoryCache.size > MAX_TRANSLATION_CACHE) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey) memoryCache.delete(oldestKey);
    }
    return;
  }
  await db.put('translationCache', entry);
  const count = await db.count('translationCache');
  if (count > MAX_TRANSLATION_CACHE) {
    const tx = db.transaction('translationCache', 'readwrite');
    let cursor = await tx.store.index('by-updated').openCursor();
    let toRemove = count - MAX_TRANSLATION_CACHE + 200;
    while (cursor && toRemove > 0) {
      await cursor.delete();
      toRemove -= 1;
      cursor = await cursor.continue();
    }
    await tx.done;
  }
}

export async function clearTranslationCache(): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryCache.clear();
    return;
  }
  await db.clear('translationCache');
}

export async function saveTranscriptSession(
  session: TranscriptSession
): Promise<void> {
  const next: TranscriptSession = { ...session, updatedAt: Date.now() };
  const db = await getDb();
  if (!db) {
    memorySessions.set(next.id, next);
    return;
  }
  await db.put('transcriptSessions', next);
  const all = await db.getAllFromIndex('transcriptSessions', 'by-updated');
  if (all.length > MAX_TRANSCRIPT_SESSIONS) {
    const excess = all.slice(0, all.length - MAX_TRANSCRIPT_SESSIONS);
    const tx = db.transaction('transcriptSessions', 'readwrite');
    for (const old of excess) {
      await tx.store.delete(old.id);
    }
    await tx.done;
  }
}

export async function listTranscriptSessions(): Promise<TranscriptSession[]> {
  const db = await getDb();
  if (!db) {
    return Array.from(memorySessions.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
  }
  const all = await db.getAllFromIndex('transcriptSessions', 'by-updated');
  return all.reverse();
}

export async function deleteTranscriptSession(id: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memorySessions.delete(id);
    return;
  }
  await db.delete('transcriptSessions', id);
}
