// Vercel function: /product?id=... (rewritten here in vercel.json).
//
// WhatsApp, Facebook, X and Telegram build a link's preview from the page's
// HTML without running its JavaScript, and so do some search crawlers. The
// product page is filled in by JavaScript, so every product link looked like
// the same blank "BUYSELL Nigeria" page. This serves the same page with the
// product's title, description, picture, price and Product data already in
// the HTML (the tags ProductPage sets with setPageMeta once it loads). The app
// then starts as usual; src/main.jsx clears these tags so it sets its own.
//
// The page itself is the built product.html, which scripts/copy-static.cjs
// renames to product-shell.html: if it stayed at product.html, Vercel would
// serve it for /product before this rewrite. Vercel's CDN keeps each product's
// page for 10 minutes, so Supabase sees one small request per product at most
// that often.
import { productPageMeta } from '../src/lib/productSeo.js';
import { SITE_URL } from '../src/lib/seo.js';

const SHELL_PATH = '/product-shell';
const SHELL_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const PRODUCT_COLUMNS = 'id,name,description,price,category,condition,images,videos,image_url,video_url,stock_quantity,status,avg_rating,review_count';
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORIGINAL_TITLE = 'BUYSELL Nigeria';

const CACHE_FOUND = 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400';
const CACHE_SHORT = 'public, max-age=0, s-maxage=60';

const shells = new Map(); // origin -> { html, at }

export const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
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

async function loadShell(origin) {
  const cached = shells.get(origin);
  if (cached && Date.now() - cached.at < SHELL_TTL_MS) return cached.html;
  const response = await fetchWithTimeout(`${origin}${SHELL_PATH}`, { headers: { 'user-agent': 'buysell-product-page' } });
  const html = response.ok ? await response.text() : '';
  if (!html.includes('</head>')) throw new Error(`Product page shell unavailable (${response.status})`);
  shells.set(origin, { html, at: Date.now() });
  return html;
}

/** The active product with this id, or null if there is none. Throws if Supabase can't answer. */
export async function loadProduct(supabaseUrl, anonKey, id) {
  const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
  const query = select => new URLSearchParams({ select, id: `eq.${id}`, status: 'eq.active', limit: '1' });
  let response = await fetchWithTimeout(`${supabaseUrl}/rest/v1/products?${query(`${PRODUCT_COLUMNS},profiles(store_name,name)`)}`, { headers });
  // The seller's name is a nice-to-have: without it, still describe the product.
  if (response.status === 400) response = await fetchWithTimeout(`${supabaseUrl}/rest/v1/products?${query(PRODUCT_COLUMNS)}`, { headers });
  if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const [product] = await response.json();
  return product || null;
}

const meta = (key, value, keyAttribute = 'property') => (value
  ? `\n    <meta ${keyAttribute}="${key}" content="${escapeHtml(value)}" data-server-meta />`
  : '');

/** The <head> tags for a product, matching what ProductPage sets in the browser. */
export function productHeadTags(product) {
  const seller = Array.isArray(product.profiles) ? product.profiles[0] : product.profiles;
  const sellerName = seller?.store_name || seller?.name || '';
  const inStock = Number(product.stock_quantity ?? 1) !== 0;
  const page = productPageMeta(product, { sellerName, inStock });
  const price = Math.round(Number(product.price) || 0);
  const jsonLd = JSON.stringify(page.jsonLd).replace(/</g, '\\u003c');
  return `<title data-server-meta="${ORIGINAL_TITLE}">${escapeHtml(page.title)}</title>`
    + meta('description', page.description, 'name')
    + `\n    <link rel="canonical" href="${escapeHtml(page.canonical)}" data-server-meta />`
    + meta('og:type', 'product')
    + meta('og:site_name', ORIGINAL_TITLE)
    + meta('og:title', page.title)
    + meta('og:description', page.description)
    + meta('og:url', page.canonical)
    + meta('og:image', page.image)
    + meta('og:image:alt', page.image ? product.name : '')
    + meta('product:price:amount', price > 0 ? String(price) : '')
    + meta('product:price:currency', price > 0 ? 'NGN' : '')
    + meta('twitter:card', page.image ? 'summary_large_image' : 'summary', 'name')
    + `\n    <script type="application/ld+json" data-server-meta>${jsonLd}</script>`;
}

const MISSING_TITLE = 'Product not available | BUYSELL Nigeria';

export function missingHeadTags() {
  return `<title data-server-meta="${ORIGINAL_TITLE}">${MISSING_TITLE}</title>`
    + meta('og:title', MISSING_TITLE)
    + meta('og:site_name', ORIGINAL_TITLE);
}

/** The shell with its <title> swapped for `tags`; a missing product also gets noindex. */
export function pageWithTags(shell, tags, { noindex = false } = {}) {
  let html = /<title>[\s\S]*?<\/title>/i.test(shell)
    ? shell.replace(/<title>[\s\S]*?<\/title>/i, () => tags)
    : shell.replace('</head>', () => `${tags}\n  </head>`);
  if (noindex) {
    const robots = '<meta name="robots" content="noindex" data-server-meta />';
    html = /<meta name="robots"[^>]*>/i.test(html)
      ? html.replace(/<meta name="robots"[^>]*>/i, () => robots)
      : html.replace('</head>', () => `${robots}\n  </head>`);
  }
  return html;
}

function send(res, status, html, cacheControl) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(html);
}

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'https://localhost');
  const id = String(req.query?.id ?? url.searchParams.get('id') ?? '').trim();

  let shell;
  try {
    shell = await loadShell(shellOrigin(req.headers?.['x-forwarded-host'] || req.headers?.host));
  } catch (error) {
    // Never leave a shopper on an error page: the marketplace opens products too.
    console.error('Product page shell failed:', error);
    res.statusCode = 302;
    res.setHeader('Location', id ? `/?product=${encodeURIComponent(id)}` : '/products');
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }

  if (!id) {
    send(res, 200, shell, CACHE_FOUND);
    return;
  }
  if (!ID_PATTERN.test(id)) {
    send(res, 404, pageWithTags(shell, missingHeadTags(), { noindex: true }), CACHE_SHORT);
    return;
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    send(res, 200, shell, CACHE_SHORT);
    return;
  }

  try {
    const product = await loadProduct(supabaseUrl, anonKey, id);
    if (!product) {
      send(res, 404, pageWithTags(shell, missingHeadTags(), { noindex: true }), CACHE_SHORT);
      return;
    }
    send(res, 200, pageWithTags(shell, productHeadTags(product)), CACHE_FOUND);
  } catch (error) {
    // Supabase is down or slow: the plain page still works for shoppers.
    console.error('Product page tags failed:', error);
    send(res, 200, shell, CACHE_SHORT);
  }
}
