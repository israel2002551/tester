// Vercel function: /sitemap-cities.xml (rewritten here in vercel.json, listed
// in robots.txt). Lists the city pages with enough listings to be indexed
// (src/lib/cities.js); smaller ones are left out until they grow. Vercel's
// CDN keeps each copy for an hour.
import { CITIES, CITY_CATEGORIES, cityCategoryCounts, cityPageIndexable, cityPagePath, rowsInCity } from '../src/lib/cities.js';
import { matchesCategory } from '../src/lib/categoryMatch.js';
import { SITE_URL } from '../src/lib/seo.js';
import { supabaseEnv, supabaseGet } from './_lib/pageTags.js';

const PAGE_SIZE = 1000;
const MAX_ROWS = 50000;

async function fetchLocatedProducts(supabaseUrl, anonKey) {
  const rows = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const query = new URLSearchParams({
      select: 'location,category,audience,created_at',
      status: 'eq.active',
      price: 'gt.0',
      location: 'not.is.null',
      order: 'created_at.desc,id.desc',
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    query.append('location', 'neq.');
    const batch = await (await supabaseGet(supabaseUrl, anonKey, `products?${query}`)).json();
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

const day = value => (value ? new Date(value).toISOString().slice(0, 10) : '');

/** The <url> entries for every indexable city page among `rows`. */
export function citySitemapEntries(rows) {
  const entries = [];
  for (const city of CITIES) {
    const cityRows = rowsInCity(rows, city);
    const counts = cityCategoryCounts(cityRows);
    if (!cityPageIndexable('all', counts.all)) continue;
    entries.push({ loc: `${SITE_URL}${cityPagePath(city)}`, lastmod: day(cityRows[0]?.created_at) });
    for (const { key } of CITY_CATEGORIES) {
      if (!cityPageIndexable(key, counts[key])) continue;
      const newest = cityRows.find(row => matchesCategory(row, key));
      entries.push({ loc: `${SITE_URL}${cityPagePath(city, key)}`, lastmod: day(newest?.created_at) });
    }
  }
  return entries;
}

export function citySitemapXml(entries) {
  const urls = entries.map(({ loc, lastmod }) => `  <url>\n    <loc>${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

export default async function handler(req, res) {
  const { supabaseUrl, anonKey } = supabaseEnv();
  if (!supabaseUrl || !anonKey) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('City sitemap unavailable: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    return;
  }
  try {
    const rows = await fetchLocatedProducts(supabaseUrl, anonKey);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    res.end(citySitemapXml(citySitemapEntries(rows)));
  } catch (error) {
    console.error('City sitemap failed:', error);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '600');
    res.end('City sitemap temporarily unavailable.');
  }
}
