const USER_ID_RE = /^[a-f0-9]{24}$/i;
const FLAG_RE = /^\/api\/flag\/([A-Za-z]{2})\.svg$/;
const PIN_RE = /^pin\/[a-zA-Z0-9._-]+\.(?:png|jpg|jpeg|webp)$/i;

const UPSTREAM_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; GeoGuessrExploredExporter/1.0)',
  Accept: 'application/json',
};

function extractUserId(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (USER_ID_RE.test(trimmed)) return trimmed.toLowerCase();
  const match = trimmed.match(/geoguessr\.com\/(?:explored|user)\/([a-f0-9]{24})(?:[/?#]|$)/i);
  return match ? match[1].toLowerCase() : null;
}

function jsonResponse(body, status = 200, cacheSeconds = 0) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store',
  };
  return new Response(JSON.stringify(body), { status, headers });
}

async function handleExplored(url) {
  const userId = extractUserId(url.searchParams.get('id') || url.searchParams.get('url'));
  if (!userId) {
    return jsonResponse({ error: 'Invalid Explored link or user ID.' }, 400);
  }

  const [wrappedRes, userRes] = await Promise.all([
    fetch(`https://www.geoguessr.com/api/v4/wrapped/2026/${userId}`, { headers: UPSTREAM_HEADERS }),
    fetch(`https://www.geoguessr.com/api/v3/users/${userId}`, { headers: UPSTREAM_HEADERS }).catch(() => null),
  ]);

  if (wrappedRes.status === 404) {
    return jsonResponse(
      { error: 'Explored 2026 recap not found or set to private. Make it public on GeoGuessr, or use the Tampermonkey script.' },
      404
    );
  }
  if (!wrappedRes.ok) {
    return jsonResponse({ error: `GeoGuessr returned HTTP ${wrappedRes.status}.` }, 502);
  }

  const wrapped = await wrappedRes.json();
  let user = null;
  if (userRes && userRes.ok) {
    try {
      user = await userRes.json();
    } catch { /* non-fatal */ }
  }

  return jsonResponse({ wrapped, user }, 200, 300);
}

async function handleFlag(cc) {
  const code = cc.toUpperCase();
  const res = await fetch(`https://www.geoguessr.com/static/flags/${code}.svg`);
  if (!res.ok) return new Response('Not found', { status: 404 });
  return new Response(res.body, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

async function handleAvatar(url) {
  const pin = (url.searchParams.get('pin') || '').trim();
  if (!PIN_RE.test(pin)) return new Response('Bad request', { status: 400 });

  const res = await fetch(`https://www.geoguessr.com/images/resize:auto:144:144/gravity:ce/plain/${pin}`);
  if (!res.ok) return new Response('Not found', { status: 404 });
  return new Response(res.body, {
    status: 200,
    headers: {
      'Content-Type': res.headers.get('Content-Type') || 'image/png',
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'GET') {
      if (url.pathname === '/api/explored') {
        return handleExplored(url);
      }

      const flagMatch = url.pathname.match(FLAG_RE);
      if (flagMatch) {
        return handleFlag(flagMatch[1]);
      }

      if (url.pathname === '/api/avatar') {
        return handleAvatar(url);
      }

      if (url.pathname === '/geoguessr-explored-2026-exporter.user.js') {
        const asset = await env.ASSETS.fetch(request);
        if (!asset.ok) return asset;
        const headers = new Headers(asset.headers);
        headers.set('Content-Type', 'text/javascript; charset=utf-8');
        headers.set('Cache-Control', 'no-cache');
        return new Response(asset.body, { status: 200, headers });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
