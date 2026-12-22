// Vercel function: /city/<city> and /city/<city>/<category> (rewritten here
// in vercel.json). See src/lib/cities.js for which cities and categories get
// pages.
//
// Serves the products page (the built products.html, fetched from /products)
// with the city page's title, description, share tags and breadcrumb and
// product-list data in its <head>, and a plain list of its products and links
// inside #root, so search engines and link previews read the page without
// running JavaScript. The app (CategoryPage) replaces that list with the full
// page as soon as it starts. A page with too few listings is served with
// noindex; a city or category with no listings, or one that doesn't exist,
// with a 404.
import { cardImage, categoryConfig } from '../src/lib/categoryData.js';
import { matchesCategory } from '../src/lib/categoryMatch.js';
import {
  CITY_CATEGORIES, cityBySlug, cityCategoryBySlug, cityCategoryCounts, cityLocationFilter, cityPageCopy,
  cityPageIndexable, cityPagePath, rowsInCity,
} from '../src/lib/cities.js';
import { productSearchImages } from '../src/lib/productData.js';
import { SITE_URL } from '../src/lib/seo.js';
import {
  CACHE_SHORT, ORIGINAL_TITLE, SOCIAL_CARD, canonicalTag, escapeHtml, loadShell, meta, missingHeadTags,
  pageWithTags, redirect, send, shellOrigin, supabaseEnv, supabaseGet, titleTag,
} from './_lib/pageTags.js';

const SHELL_PATH = '/products';
// Every product in the city is fetched to count its categories, so only the
// columns that takes; photos are fetched for the listings the page shows.
const COLUMNS = 'id,name,price,location,category,audience,created_at';
const PICTURE_COLUMNS = 'id,image_url,images,videos,video_url';
const LIST_LIMIT = 48;
const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;
// A city page's server copy is for crawlers and link previews; the app
// redraws it with live listings. An hour on Vercel's CDN keeps the
// Supabase reads (thousands of rows for Benin City) rare.
const CACHE_CITY = 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400';

const naira = value => `₦${Math.round(Number(value) || 0).toLocaleString('en-NG')}`;

/** Every active, priced product placed in the city, newest first. Throws if Supabase can't answer. */
export async function loadCityRows(supabaseUrl, anonKey, city) {
  const rows = [];
  let columns = COLUMNS;
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const query = select => `products?${new URLSearchParams({
      select,
      status: 'eq.active',
      price: 'gt.0',
      or: `(${cityLocationFilter(city)})`,
      order: 'created_at.desc,id.desc',
      limit: String(PAGE_SIZE),
      offset: String(offset),
    })}`;
    let response;
    try {
      response = await supabaseGet(supabaseUrl, anonKey, query(columns));
    } catch (error) {
      // Older databases have no audience column: Men and Women then match nothing.
      if (error.status !== 400 || columns !== COLUMNS) throw error;
      columns = COLUMNS.replace(',audience', '');
      response = await supabaseGet(supabaseUrl, anonKey, query(columns));
    }
    const batch = await response.json();
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rowsInCity(rows, city);
}

/** `rows` with their photo columns, fetched for those rows only. */
export async function withPictures(supabaseUrl, anonKey, rows) {
  if (!rows.length) return rows;
  const query = new URLSearchParams({ select: PICTURE_COLUMNS, id: `in.(${rows.map(row => row.id).join(',')})` });
  const pictures = await (await supabaseGet(supabaseUrl, anonKey, `products?${query}`)).json();
  const byId = new Map(pictures.map(row => [row.id, row]));
  return rows.map(row => ({ ...row, ...byId.get(row.id) }));
}

function breadcrumb(city, category) {
  const items = [
    { name: 'Marketplace', url: `${SITE_URL}/products` },
    { name: city.name, url: `${SITE_URL}${cityPagePath(city)}` },
  ];
  if (category) items.push({ name: categoryConfig[category.key]?.title || category.label, url: `${SITE_URL}${cityPagePath(city, category.key)}` });
  return items;
}

export function cityHeadTags(city, category, rows, cityRows) {
  const key = category?.key || 'all';
  const copy = cityPageCopy(city, key, rows, cityRows);
  const canonical = `${SITE_URL}${cityPagePath(city, key)}`;
  // The newest listing with a real photo (never the stock placeholder).
  const image = rows.reduce((found, row) => found || productSearchImages(row, { limit: 1 })[0] || '', '');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: copy.heading,
        url: canonical,
        description: copy.description,
        about: { '@type': 'City', name: city.name, containedInPlace: { '@type': 'AdministrativeArea', name: city.region } },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumb(city, category).map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
      },
      {
        '@type': 'ItemList',
        numberOfItems: rows.length,
        itemListElement: rows.slice(0, 24).map((row, index) => ({
          '@type': 'ListItem', position: index + 1, url: `${SITE_URL}/product?id=${encodeURIComponent(row.id)}`, name: row.name,
        })),
      },
    ],
  };
  return {
    copy,
    tags: titleTag(copy.title)
      + meta('description', copy.description, 'name')
      + canonicalTag(canonical)
      + meta('og:type', 'website')
      + meta('og:site_name', ORIGINAL_TITLE)
      + meta('og:title', copy.title)
      + meta('og:description', copy.description)
      + meta('og:url', canonical)
      + meta('og:image', image || SOCIAL_CARD)
      + meta('og:image:alt', copy.heading)
      + meta('twitter:card', 'summary_large_image', 'name')
      + `\n    <script type="application/ld+json" data-server-meta>${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  };
}

const LINK = 'color:#0b6b3a;text-decoration:none';

/** The plain page inside #root: what crawlers that don't run JavaScript read. */
export function cityBodyHtml(city, category, rows, cityRows, copy) {
  const key = category?.key || 'all';
  const crumbs = breadcrumb(city, category)
    .map((item, index, all) => (index === all.length - 1
      ? `<span aria-current="page">${escapeHtml(item.name)}</span>`
      : `<a href="${escapeHtml(item.url.replace(SITE_URL, ''))}" style="${LINK}">${escapeHtml(item.name)}</a>`))
    .join(' › ');
  const cards = rows.slice(0, LIST_LIMIT).map(row => {
    const picture = cardImage(row, 480);
    const img = /^https:\/\//.test(picture)
      ? `<img src="${escapeHtml(picture)}" alt="${escapeHtml(row.name)}" width="160" height="160" loading="lazy" decoding="async" style="width:100%;height:auto;aspect-ratio:1;object-fit:cover;border-radius:10px;background:#eef1ec">`
      : '';
    return `<li><a href="/product?id=${encodeURIComponent(row.id)}" style="display:block;color:inherit;text-decoration:none">${img}<span style="display:block;margin-top:6px;font-size:14px">${escapeHtml(row.name)}</span><strong style="color:#0b6b3a">${naira(row.price)}</strong></a></li>`;
  }).join('');
  const counts = cityCategoryCounts(cityRows);
  const more = [
    ...(key !== 'all' ? [`<li><a href="${cityPagePath(city)}" style="${LINK}">Everything in ${escapeHtml(city.name)} (${counts.all.toLocaleString('en-NG')})</a></li>`] : []),
    ...CITY_CATEGORIES
      .filter(item => item.key !== key && cityPageIndexable(item.key, counts[item.key]))
      .map(item => `<li><a href="${cityPagePath(city, item.key)}" style="${LINK}">${escapeHtml(categoryConfig[item.key]?.title || item.label)} (${counts[item.key].toLocaleString('en-NG')})</a></li>`),
  ].join('');
  const nationwide = key === 'all' ? '/products' : `/category/${category.slug}`;
  return `<main class="seo-prerender" style="max-width:1100px;margin:0 auto;padding:24px 16px;font-family:'DM Sans',system-ui,sans-serif;color:#13201a">
      <nav aria-label="Breadcrumb" style="font-size:14px">${crumbs}</nav>
      <h1 style="font-size:28px;margin:12px 0 8px">${escapeHtml(copy.heading)}</h1>
      <p style="margin:0 0 6px;color:#5b6a61">${escapeHtml(copy.subtitle)}</p>
      <p style="margin:0 0 18px;color:#5b6a61">${rows.length.toLocaleString('en-NG')} ${rows.length === 1 ? 'listing' : 'listings'}${copy.fromPrice ? `, from ${naira(copy.fromPrice)}` : ''}. Pay BUYSELL, not a stranger: every payment is checked before your order moves.</p>
      <ul style="list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:16px">${cards}</ul>
      ${rows.length > LIST_LIMIT ? `<p style="margin:18px 0 0">And ${(rows.length - LIST_LIMIT).toLocaleString('en-NG')} more on this page once it loads.</p>` : ''}
      ${more ? `<h2 style="font-size:20px;margin:28px 0 8px">More in ${escapeHtml(city.name)}</h2><ul style="margin:0;padding-left:18px;line-height:1.9">${more}</ul>` : ''}
      <p style="margin:24px 0 0"><a href="${nationwide}" style="${LINK}">Shop ${key === 'all' ? 'all of BUYSELL Nigeria' : `${escapeHtml(categoryConfig[key]?.title || category.label)} across Nigeria`}</a></p>
    </main>`;
}

const withBody = (html, body) => html.replace(/<div id="root"><\/div>/, () => `<div id="root">${body}</div>`);

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'https://localhost');
  const citySlug = String(req.query?.city ?? url.searchParams.get('city') ?? '').toLowerCase();
  const categorySlug = String(req.query?.category ?? url.searchParams.get('category') ?? '').toLowerCase();
  const city = cityBySlug(citySlug);
  const category = categorySlug ? cityCategoryBySlug(categorySlug) : null;

  let shell;
  try {
    shell = await loadShell(shellOrigin(req.headers?.['x-forwarded-host'] || req.headers?.host), SHELL_PATH);
  } catch (error) {
    // The products page itself still works: send the visitor there.
    console.error('City page shell failed:', error);
    redirect(res, 302, category ? `/category/${category.slug}` : '/products');
    return;
  }

  const missing = title => send(res, 404, pageWithTags(shell, missingHeadTags(title), { noindex: true }), CACHE_SHORT);
  if (!city || (categorySlug && !category)) {
    missing('Page not found | BUYSELL Nigeria');
    return;
  }

  const { supabaseUrl, anonKey } = supabaseEnv();
  if (!supabaseUrl || !anonKey) {
    send(res, 200, shell, CACHE_SHORT);
    return;
  }

  try {
    const cityRows = await loadCityRows(supabaseUrl, anonKey, city);
    const allRows = category ? cityRows.filter(row => matchesCategory(row, category.key)) : cityRows;
    if (!allRows.length) {
      missing(`No listings in ${city.name} yet | BUYSELL Nigeria`);
      return;
    }
    // Only the first LIST_LIMIT rows are drawn, and the share picture is the
    // newest of them with a photo.
    const shown = await withPictures(supabaseUrl, anonKey, allRows.slice(0, LIST_LIMIT));
    const rows = [...shown, ...allRows.slice(LIST_LIMIT)];
    const { copy, tags } = cityHeadTags(city, category, rows, cityRows);
    const html = withBody(pageWithTags(shell, tags, { noindex: !copy.indexable }), cityBodyHtml(city, category, rows, cityRows, copy));
    send(res, 200, html, CACHE_CITY);
  } catch (error) {
    // Supabase is down or slow: the app still draws the page for shoppers.
    console.error('City page failed:', error);
    send(res, 200, shell, CACHE_SHORT);
  }
}

