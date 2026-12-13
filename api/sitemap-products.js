// Vercel function: /sitemap-products.xml (rewritten here in vercel.json).
// Lists every product on sale, with its main picture, so Google can find and
// index product pages. Vercel's CDN keeps each copy for an hour, so Supabase
// sees a handful of requests an hour however often crawlers ask.
import { productSearchImages } from '../src/lib/productData.js';

const SITE_URL = 'https://www.buysell-marketplace.com';
const PAGE_SIZE = 1000; // Supabase returns at most 1,000 rows per request.
const MAX_URLS = 45000; // One sitemap file may list up to 50,000.

const escapeXml = value => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

async function fetchProducts(supabaseUrl, anonKey) {
  const rows = [];
  for (let offset = 0; offset < MAX_URLS; offset += PAGE_SIZE) {
    const query = new URLSearchParams({
      select: 'id,created_at,image_url,images,video_url,videos',
      status: 'eq.active',
      price: 'gt.0',
      or: '(stock_quantity.is.null,stock_quantity.gt.0)',
      order: 'created_at.desc,id.desc',
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    const response = await fetch(`${supabaseUrl}/rest/v1/products?${query}`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    });
    if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const batch = await response.json();
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows.slice(0, MAX_URLS);
}

export function productSitemapXml(products) {
  const entries = products.map(product => {
    const lastmod = product.created_at ? `\n    <lastmod>${new Date(product.created_at).toISOString().slice(0, 10)}</lastmod>` : '';
    const [image] = productSearchImages(product, { limit: 1, original: true });
    const imageTag = image ? `\n    <image:image><image:loc>${escapeXml(image)}</image:loc></image:image>` : '';
    return `  <url>\n    <loc>${SITE_URL}/product?id=${escapeXml(encodeURIComponent(product.id))}</loc>${lastmod}${imageTag}\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries.join('\n')}
</urlset>
`;
}

export default async function handler(req, res) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Product sitemap unavailable: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    return;
  }
  try {
    const products = await fetchProducts(supabaseUrl, anonKey);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    res.end(productSitemapXml(products));
  } catch (error) {
    console.error('Product sitemap failed:', error);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '600');
    res.end('Product sitemap temporarily unavailable.');
  }
}
