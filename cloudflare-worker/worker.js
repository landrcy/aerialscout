/**
 * AerialScout — Optional Cloudflare Worker CORS & Image Proxy
 *
 * Deploy as a single-file Cloudflare Worker so live MLS/RapidAPI calls and
 * cross-origin listing photo CDNs work seamlessly from static GitHub Pages.
 *
 * Endpoints:
 *   GET  /health            -> Status check
 *   GET|POST /proxy?url=... -> CORS-enabled API proxy (forwards safe auth headers)
 *   GET  /image?url=...     -> CORS-enabled image proxy for in-browser CLIP scanning
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Accept, X-RapidAPI-Key, X-RapidAPI-Host, X-API-Key',
  'Access-Control-Max-Age': '86400',
};

const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'accept',
  'content-type',
  'x-rapidapi-key',
  'x-rapidapi-host',
  'x-api-key',
];

function isBlockedHostname(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Block private IPv4 ranges and link-local metadata endpoints
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }

  return false;
}

function parseTargetUrl(rawUrl) {
  if (!rawUrl) return { error: 'Missing required "url" query parameter.' };
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { error: 'Invalid target URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { error: 'Only http:// and https:// URLs are supported.' };
  }
  if (isBlockedHostname(parsed.hostname)) {
    return { error: 'Target hostname is not allowed.' };
  }
  return { url: parsed };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);
    const pathname = reqUrl.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/' || pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'aerialscout-proxy',
        endpoints: ['/proxy?url=...', '/image?url=...'],
      });
    }

    if (pathname === '/proxy') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return jsonResponse({ error: 'Only GET and POST are supported on /proxy.' }, 405);
      }

      const { url: targetUrl, error } = parseTargetUrl(reqUrl.searchParams.get('url'));
      if (error) return jsonResponse({ error }, 400);

      const outboundHeaders = new Headers();
      for (const name of FORWARDED_REQUEST_HEADERS) {
        const value = request.headers.get(name);
        if (value) outboundHeaders.set(name, value);
      }
      if (!outboundHeaders.has('accept')) {
        outboundHeaders.set('accept', 'application/json');
      }
      outboundHeaders.set('user-agent', 'AerialScout-Proxy/1.0');

      const upstream = await fetch(targetUrl.toString(), {
        method: request.method,
        headers: outboundHeaders,
        body: request.method === 'POST' ? await request.arrayBuffer() : undefined,
        redirect: 'follow',
      });

      const responseHeaders = new Headers(CORS_HEADERS);
      const contentType = upstream.headers.get('content-type');
      if (contentType) responseHeaders.set('Content-Type', contentType);
      responseHeaders.set('Cache-Control', 'no-store');

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    }

    if (pathname === '/image') {
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'Only GET is supported on /image.' }, 405);
      }

      const { url: targetUrl, error } = parseTargetUrl(reqUrl.searchParams.get('url'));
      if (error) return jsonResponse({ error }, 400);

      const upstream = await fetch(targetUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          'User-Agent': 'AerialScout-ImageProxy/1.0',
        },
        redirect: 'follow',
      });

      if (!upstream.ok) {
        return jsonResponse(
          { error: `Upstream image returned HTTP ${upstream.status}` },
          upstream.status
        );
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      if (!contentType.toLowerCase().startsWith('image/') && !contentType.includes('octet-stream')) {
        return jsonResponse(
          { error: `Upstream URL did not return an image (${contentType})` },
          415
        );
      }

      const responseHeaders = new Headers(CORS_HEADERS);
      responseHeaders.set('Content-Type', contentType);
      responseHeaders.set('Cache-Control', 'public, max-age=86400');

      return new Response(upstream.body, {
        status: 200,
        headers: responseHeaders,
      });
    }

    return jsonResponse({ error: 'Not found. Use /proxy?url=... or /image?url=...' }, 404);
  },
};
