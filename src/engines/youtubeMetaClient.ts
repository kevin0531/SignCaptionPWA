import {
  extractYoutubeVideoId,
  validateSafeHttpsEndpoint,
} from '../utils/urlSecurity';
import type { RawCaptionCue, YoutubeCaptionTrackInfo } from '../types';

export interface ResolvedYoutubeMeta {
  videoId: string;
  title: string;
  channelKey: string;
  channelName: string;
  embeddable: boolean;
  captionTracks: YoutubeCaptionTrackInfo[];
  staticHostMode: boolean;
}

function resolveApiBase(customProxyUrl?: string): string | null {
  if (customProxyUrl && customProxyUrl.trim()) {
    try {
      const safe = validateSafeHttpsEndpoint(customProxyUrl);
      return safe.toString().replace(/\/$/, '');
    } catch {
      return null;
    }
  }
  const isStaticPagesHost =
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io');
  return isStaticPagesHost ? null : '';
}

/**
 * Resolves YouTube metadata & channel identity for channel memory.
 * Works with local dev /api, optional self-hosted HTTPS proxy (Cloudflare Worker),
 * AND pure static GitHub Pages via client-side parsing + CORS oEmbed fallback.
 */
export async function resolveYoutubeMeta(
  rawUrl: string,
  fetchFn: typeof fetch = fetch,
  customProxyUrl?: string
): Promise<ResolvedYoutubeMeta> {
  const localVideoId = extractYoutubeVideoId(rawUrl);
  if (!localVideoId) {
    throw new Error('請輸入有效的 YouTube 影片或直播連結（支援 /watch、/live/、youtu.be）');
  }

  const apiBase = resolveApiBase(customProxyUrl);

  if (apiBase !== null) {
    try {
      const metaRes = await fetchFn(
        `${apiBase}/api/youtube/meta?url=${encodeURIComponent(rawUrl)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      const contentType = metaRes.headers.get('content-type') || '';
      if (metaRes.ok && contentType.includes('application/json')) {
        const meta = (await metaRes.json()) as {
          videoId?: string;
          title?: string;
          channelKey?: string;
          channelName?: string;
          embeddable?: boolean;
          captionTracks?: YoutubeCaptionTrackInfo[];
        };
        if (meta.videoId) {
          return {
            videoId: meta.videoId,
            title: meta.title || `YouTube 影片 ${meta.videoId}`,
            channelKey: meta.channelKey || `yt:${meta.videoId}`,
            channelName: meta.channelName || 'YouTube 頻道',
            embeddable: meta.embeddable !== false,
            captionTracks: meta.captionTracks || [],
            staticHostMode: false,
          };
        }
      }
    } catch {
      // Fall through to static-host client fallback
    }
  }

  // 2. Pure static hosting fallback (GitHub Pages): fast oEmbed with short 2.5s timeout so UI never feels stuck
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${localVideoId}`;
    const oembedRes = await fetchFn(
      `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as {
        title?: string;
        author_name?: string;
        author_url?: string;
      };
      const channelKey = data.author_url
        ? `yt:${data.author_url}`
        : data.author_name
        ? `yt:${data.author_name}`
        : `yt:${localVideoId}`;
      return {
        videoId: localVideoId,
        title: data.title || `YouTube 影片 ${localVideoId}`,
        channelKey,
        channelName: data.author_name || 'YouTube 頻道',
        embeddable: true,
        captionTracks: [],
        staticHostMode: true,
      };
    }
  } catch {
    // Ignore oEmbed failure and proceed cleanly with parsed videoId
  }

  return {
    videoId: localVideoId,
    title: `YouTube 影片 ${localVideoId}`,
    channelKey: `yt:${localVideoId}`,
    channelName: 'YouTube 頻道',
    embeddable: true,
    captionTracks: [],
    staticHostMode: true,
  };
}

/**
 * Fetches YouTube native captions via /api/youtube/captions when a backend proxy is active.
 * Returns null cleanly on static hosts (GitHub Pages) without throwing console errors.
 */
export async function fetchYoutubeCaptionsIfAvailable(
  videoId: string,
  fetchFn: typeof fetch = fetch,
  customProxyUrl?: string
): Promise<{ cues: RawCaptionCue[]; selectedLang: string | null } | null> {
  const apiBase = resolveApiBase(customProxyUrl);
  if (apiBase === null) return null;

  try {
    const res = await fetchFn(
      `${apiBase}/api/youtube/captions?videoId=${encodeURIComponent(videoId)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return null;
    }
    const data = (await res.json()) as {
      cues?: RawCaptionCue[];
      selectedLang?: string | null;
    };
    return {
      cues: Array.isArray(data.cues) ? data.cues : [],
      selectedLang: data.selectedLang ?? null,
    };
  } catch {
    return null;
  }
}
