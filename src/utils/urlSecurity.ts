/**
 * Client- and server-safe URL parsing and validation helpers.
 * Prevents javascript:/data: XSS schemes and SSRF against private/loopback addresses.
 */

export function extractYoutubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  // Support share strings that include title text before/after a YouTube link
  const embeddedUrlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\/[^\s]+/i
  );
  let candidateUrl = embeddedUrlMatch ? embeddedUrlMatch[0] : trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['live', 'embed', 'shorts', 'v'].includes(parts[0])) {
        const candidate = parts[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

const PRIVATE_OR_LOOPBACK_HOST =
  /^(localhost|127\.|10\.|0\.0\.0\.0|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|\[?::1\]?|\[?fe80:|\[?fc|\[?fd|.*\.local$|.*\.internal$)/i;

/**
 * Validates outbound HTTPS API endpoints against SSRF (blocks non-HTTPS, credentials in URL,
 * loopback/link-local/RFC1918 private ranges, and cloud metadata IPs).
 */
export function validateSafeHttpsEndpoint(
  rawUrl: string,
  allowedHostSuffixes?: string[]
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('無效的網址格式');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('僅允許使用安全的 HTTPS 連線位址');
  }
  if (parsed.username || parsed.password) {
    throw new Error('網址不得包含內嵌帳號密碼');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (PRIVATE_OR_LOOPBACK_HOST.test(hostname)) {
    throw new Error('基於安全防護，禁止連線至本機或內網位址');
  }
  if (allowedHostSuffixes && allowedHostSuffixes.length > 0) {
    const matched = allowedHostSuffixes.some(
      (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
    );
    if (!matched) {
      throw new Error('不允許的外部目標網域');
    }
  }
  return parsed;
}

/**
 * Validates user-supplied media/HLS URLs on the client (blocks javascript:, data:, file:).
 */
export function isSafeMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isValidModelIdentifier(model: string): boolean {
  return /^[a-zA-Z0-9._:/-]{1,80}$/.test(model.trim());
}
