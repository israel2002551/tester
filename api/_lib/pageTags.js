// Shared by the Vercel functions that put share tags into a page's HTML
// (product-page.js, store-page.js). Vercel doesn't serve files under an
// underscore folder as functions.
import { SITE_URL } from '../../src/lib/seo.js';

export const ORIGINAL_TITLE = 'BUYSELL Nigeria';
export const SOCIAL_CARD = `${SITE_URL}/brand/png/buysell_social_card.png`;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CACHE_FOUND = 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400';
export const CACHE_SHORT = 'public, max-age=0, s-maxage=60';

const FETCH_TIMEOUT_MS = 5000;
const SHELL_TTL_MS = 10 * 60 * 1000;
const shells = new Map(); // url -> { html, at }

export const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

export async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// The built page comes from this deployment's own domain; any other host
// header falls back to the live site.
export function shellOrigin(host) {
  const name = String(host || '').toLowerCase().split(',')[0].trim();
  if (/^(www\.)?buysell-marketplace\.com$/.test(name) || /^[a-z0-9-]+\.vercel\.app$/.test(name)) return `https://${name}`;
  return SITE_URL;
}

/** The built HTML page at `path` on `origin`, kept for 10 minutes. */
export async function loadShell(origin, path) {
  const url = `${origin}${path}`;
  const cached = shells.get(url);
  if (cached && Date.now() - cached.at < SHELL_TTL_MS) return cached.html;
  const response = await fetchWithTimeout(url, { headers: { 'user-agent': 'buysell-page-tags' } });
  const html = response.ok ? await response.text() : '';
  if (!html.includes('</head>')) throw new Error(`Page shell ${path} unavailable (${response.status})`);
  shells.set(url, { html, at: Date.now() });
  return html;
}

export function supabaseEnv() {
  return {
    supabaseUrl: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
    anonKey: process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY,
  };
}

/** GET a Supabase REST path with the site's public key. Throws unless Supabase answers 2xx. */
export async function supabaseGet(supabaseUrl, anonKey, path, extraHeaders = {}) {
  const response = await fetchWithTimeout(`${supabaseUrl}/rest/v1/${path}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, ...extraHeaders },
  });
  if (!response.ok) {
    const error = new Error(`Supabase answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

/** One <meta> tag, marked so src/main.jsx clears it when the app starts. */
export const meta = (key, value, keyAttribute = 'property') => (value
  ? `\n    <meta ${keyAttribute}="${key}" content="${escapeHtml(value)}" data-server-meta />`
  : '');

export const titleTag = title => `<title data-server-meta="${ORIGINAL_TITLE}">${escapeHtml(title)}</title>`;

export const canonicalTag = url => `\n    <link rel="canonical" href="${escapeHtml(url)}" data-server-meta />`;

export function missingHeadTags(title) {
  return titleTag(title) + meta('og:title', title) + meta('og:site_name', ORIGINAL_TITLE);
}

/**
 * The shell with its own title, description, canonical link and share tags
 * swapped for `tags` (so a page never carries two og:title tags); a missing
 * product or store also gets noindex.
 */
export function pageWithTags(shell, tags, { noindex = false } = {}) {
  let html = shell
    .replace(/[ \t]*<meta (?:property|name)="(?:og:[^"]*|twitter:[^"]*|description)"[^>]*>\r?\n?/gi, '')
    .replace(/[ \t]*<link rel="canonical"[^>]*>\r?\n?/gi, '');
  html = /<title>[\s\S]*?<\/title>/i.test(html)
    ? html.replace(/<title>[\s\S]*?<\/title>/i, () => tags)
    : html.replace('</head>', () => `${tags}\n  </head>`);
  if (noindex) {
    const robots = '<meta name="robots" content="noindex" data-server-meta />';
    html = /<meta name="robots"[^>]*>/i.test(html)
      ? html.replace(/<meta name="robots"[^>]*>/i, () => robots)
      : html.replace('</head>', () => `${robots}\n  </head>`);
  }
  return html;
}

export function send(res, status, html, cacheControl) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(html);
}

export function redirect(res, status, location, cacheControl = 'no-store') {
  res.statusCode = status;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', cacheControl);
  res.end();
}

export function requestId(req) {
  const url = new URL(req.url || '/', 'https://localhost');
  return String(req.query?.id ?? url.searchParams.get('id') ?? '').trim();
}
