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
import {
  CACHE_FOUND, CACHE_SHORT, ORIGINAL_TITLE, UUID_PATTERN, canonicalTag, loadShell, meta, missingHeadTags,
  pageWithTags, redirect, requestId, send, shellOrigin, supabaseEnv, supabaseGet, titleTag,
} from './_lib/pageTags.js';

const SHELL_PATH = '/product-shell';
const PRODUCT_COLUMNS = 'id,name,description,price,category,condition,images,videos,image_url,video_url,stock_quantity,status,avg_rating,review_count';
const MISSING_TITLE = 'Product not available | BUYSELL Nigeria';

/** The active product with this id, or null if there is none. Throws if Supabase can't answer. */
export async function loadProduct(supabaseUrl, anonKey, id) {
  const path = select => `products?${new URLSearchParams({ select, id: `eq.${id}`, status: 'eq.active', limit: '1' })}`;
  let response;
  try {
    response = await supabaseGet(supabaseUrl, anonKey, path(`${PRODUCT_COLUMNS},profiles(store_name,name)`));
  } catch (error) {
    // The seller's name is a nice-to-have: without it, still describe the product.
    if (error.status !== 400) throw error;
    response = await supabaseGet(supabaseUrl, anonKey, path(PRODUCT_COLUMNS));
  }
  const [product] = await response.json();
  return product || null;
}

/** The <head> tags for a product, matching what ProductPage sets in the browser. */
export function productHeadTags(product) {
  const seller = Array.isArray(product.profiles) ? product.profiles[0] : product.profiles;
  const sellerName = seller?.store_name || seller?.name || '';
  const inStock = Number(product.stock_quantity ?? 1) !== 0;
  const page = productPageMeta(product, { sellerName, inStock });
  const price = Math.round(Number(product.price) || 0);
  const jsonLd = JSON.stringify(page.jsonLd).replace(/</g, '\\u003c');
  return titleTag(page.title)
    + meta('description', page.description, 'name')
    + canonicalTag(page.canonical)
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

export default async function handler(req, res) {
  const id = requestId(req);

  let shell;
  try {
    shell = await loadShell(shellOrigin(req.headers?.['x-forwarded-host'] || req.headers?.host), SHELL_PATH);
  } catch (error) {
    // Never leave a shopper on an error page: the marketplace opens products too.
    console.error('Product page shell failed:', error);
    redirect(res, 302, id ? `/?product=${encodeURIComponent(id)}` : '/products');
    return;
  }

  if (!id) {
    send(res, 200, shell, CACHE_FOUND);
    return;
  }
  if (!UUID_PATTERN.test(id)) {
    send(res, 404, pageWithTags(shell, missingHeadTags(MISSING_TITLE), { noindex: true }), CACHE_SHORT);
    return;
  }

  const { supabaseUrl, anonKey } = supabaseEnv();
  if (!supabaseUrl || !anonKey) {
    send(res, 200, shell, CACHE_SHORT);
    return;
  }

  try {
    const product = await loadProduct(supabaseUrl, anonKey, id);
    if (!product) {
      send(res, 404, pageWithTags(shell, missingHeadTags(MISSING_TITLE), { noindex: true }), CACHE_SHORT);
      return;
    }
    send(res, 200, pageWithTags(shell, productHeadTags(product)), CACHE_FOUND);
  } catch (error) {
    // Supabase is down or slow: the plain page still works for shoppers.
    console.error('Product page tags failed:', error);
    send(res, 200, shell, CACHE_SHORT);
  }
}
