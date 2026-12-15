import { handleApiRequest } from '../server/api-router';

/**
 * Optional self-hosted Cloudflare Worker proxy for SignCaption PWA on static hosting (e.g. GitHub Pages).
 * Enables automatic YouTube CC caption fetching without pasting transcripts manually.
 *
 * Deploy with:
 *   npx wrangler deploy cloudflare-worker/worker.ts --name signcaption-proxy
 * Then paste https://signcaption-proxy.<your-subdomain>.workers.dev into Settings -> 自訂 YouTube 字幕代理網址.
 */

const ALLOWED_ORIGINS = new Set([
  'https://kevin0531.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function buildCorsHeaders(origin: string | null): Headers {
  const headers = new Headers();
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set('access-control-allow-origin', origin);
    headers.set('vary', 'Origin');
  }
  headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
  headers.set('access-control-allow-headers', 'content-type');
  headers.set('access-control-max-age', '86400');
  return headers;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    const corsHeaders = buildCorsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const upstream = await handleApiRequest(request);
    const mergedHeaders = new Headers(upstream.headers);
    corsHeaders.forEach((value, key) => {
      mergedHeaders.set(key, value);
    });

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: mergedHeaders,
    });
  },
};
