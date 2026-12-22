import { useEffect, useMemo, useRef, useState } from 'react';
import BrandHeader from '../components/BrandHeader.jsx';
import CategoryNav from '../components/CategoryNav.jsx';
import CategoryTrustBar from '../components/CategoryTrustBar.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import CartDrawer from '../components/CartDrawer.jsx';
import Pagination from '../components/Pagination.jsx';
import { CategoryProductCard, UpcomingProductCard } from '../components/CategoryProductCard.jsx';
import { createSupabaseClient } from '../lib/browserConfig.js';
import { cardImage, categoryConfig, categoryImages, categoryLinks, categoryProductColumns, upcomingColumns } from '../lib/categoryData.js';
import { matchesCategory, normalizeCategory } from '../lib/categoryMatch.js';
import { CITY_CATEGORIES, citiesWithPages, cityLocationFilter, cityPageCopy, cityPagePath, rowsInCity } from '../lib/cities.js';
import { setPageMeta } from '../lib/seo.js';
import { money } from '../lib/format.js';
import { prepareSearch, searchProducts } from '../lib/productSearch.js';
import { describePhoto, photoSearchQuery, preparePhoto } from '../lib/imageSearch.js';
import '../styles/category.css';

const categoryColumnFallbacks = [
  categoryProductColumns,
  categoryProductColumns.replace(',audience', ''),
  'id,seller_id,name,description,price,original_price,category,condition,location,images,videos,image_url,video_url,has_video,stock_quantity,status,created_at,avg_rating,review_count',
  'id,seller_id,name,description,price,category,condition,location,image_url,status,created_at',
];

const ITEMS_PER_PAGE = 24;

function sortItems(items, sort, isUpcoming) {
  const sorted = [...items];
  if (sort === 'price-asc') sorted.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
  else if (sort === 'price-desc') sorted.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
  else if (sort === 'rating') {
    sorted.sort((a, b) => {
      if (isUpcoming) return Number(b.priority || 0) - Number(a.priority || 0);
      const bScore = Number(b.review_count || 0) * 3 + Number(b.avg_rating || 0) + (b.has_video ? 2 : 0);
      const aScore = Number(a.review_count || 0) * 3 + Number(a.avg_rating || 0) + (a.has_video ? 2 : 0);
      return bScore - aScore;
    });
  } else sorted.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return sorted;
}

function categoryTitle(category = '') {
  return normalizeCategory(category)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, character => character.toUpperCase());
}

function customCategoryConfig(category) {
  const title = categoryTitle(category) || 'Products';
  return {
    title,
    subtitle: `Browse active ${title.toLowerCase()} listings from BUYSELL sellers.`,
    icon: 'fa-tags',
    searchPlaceholder: `Search ${title.toLowerCase()}...`,
  };
}

// Returns the category's rows and the whole active catalogue (used for the
// per-category counts on the category buttons). On a city page the
// "catalogue" is the city's products only, fetched with the city's location
// filter rather than the whole catalogue.
async function fetchCategoryRows(db, category, city = null) {
  let lastError = null;
  let catalogue = null;
  for (const columns of categoryColumnFallbacks) {
    for (const status of ['active', 'approved']) {
      let allRows = [];
      let batchStart = 0;
      const BATCH_SIZE = 1000;
      let hasMore = true;
      let hadError = false;

      while (hasMore) {
        let query = db
          .from('products')
          .select(columns)
          .eq('status', status);
        if (city) query = query.or(cityLocationFilter(city));
        query = query
          .order('created_at', { ascending: false })
          .range(batchStart, batchStart + BATCH_SIZE - 1);
        const { data, error } = await query;
        if (error) {
          lastError = error;
          hadError = true;
          break;
        }
        const batch = data || [];
        allRows.push(...batch);
        if (batch.length < BATCH_SIZE) {
          hasMore = false;
        } else {
          batchStart += BATCH_SIZE;
        }
      }

      if (hadError) continue;
      if (city) allRows = rowsInCity(allRows, city);
      if (!catalogue) catalogue = allRows;

      const rows = allRows.filter(product => matchesCategory(product, category));
      if (rows.length || city || category === 'all' || category === 'trending') return { rows, allRows: catalogue };
    }
  }
  if (lastError && !catalogue) throw lastError;
  return { rows: [], allRows: catalogue || [] };
}

// `city` (from src/lib/cities.js) makes this a city page: /city/<city>[/<category>].
export default function CategoryPage({ category = 'all', city = null }) {
  const normalizedCategory = normalizeCategory(category) || 'all';
  const isCustomCategory = !city && !categoryConfig[normalizedCategory];
  const baseConfig = categoryConfig[normalizedCategory] || customCategoryConfig(normalizedCategory);
  const isUpcoming = normalizedCategory === 'upcoming';
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [sort, setSort] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const savedSort = params.get('sort');
    if (['newest', 'price-asc', 'price-desc', 'rating', 'relevance'].includes(savedSort)) return savedSort;
    return params.get('q') ? 'relevance' : 'newest';
  });
  const [page, setPage] = useState(() => {
    const p = parseInt(new URLSearchParams(window.location.search).get('page') || '1', 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  });
  const [status, setStatus] = useState('loading');
  const [allRows, setAllRows] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  // A search by photo: { pending, thumbnail }, { thumbnail, query } or { error }.
  const [photo, setPhoto] = useState(null);
  const photoInputRef = useRef(null);

  // A city page's heading and hero line come from its products (cities.js),
  // the same words api/city-page.js puts in the page for Google.
  const cityCopy = useMemo(
    () => (city ? cityPageCopy(city, normalizedCategory, items, allRows) : null),
    [city, normalizedCategory, items, allRows],
  );
  const config = cityCopy ? {
    ...baseConfig,
    title: cityCopy.heading,
    subtitle: cityCopy.subtitle,
    icon: normalizedCategory === 'all' ? 'fa-location-dot' : baseConfig.icon,
    searchPlaceholder: `Search ${city.name} listings...`,
  } : baseConfig;

  useEffect(() => {
    document.body.className = 'category-page';
    document.body.dataset.category = normalizedCategory;
    document.title = city ? `${config.title} | BUYSELL Nigeria` : `${config.title} - BUYSELL Nigeria`;
  }, [normalizedCategory, config.title, city]);

  // A city page's description, and noindex while it has too few listings for
  // Google (cities.js). Its canonical link comes from routeSeo (App.jsx).
  useEffect(() => {
    if (!cityCopy || status !== 'ready') return undefined;
    return setPageMeta({
      title: cityCopy.title,
      description: cityCopy.description,
      robots: cityCopy.indexable ? undefined : 'noindex, follow',
    });
  }, [cityCopy, status]);

  useEffect(() => {
    setPage(1);
  }, [normalizedCategory, search, sort]);

  useEffect(() => {
    let cancelled = false;
    async function loadProducts() {
      setStatus('loading');
      try {
        const db = await createSupabaseClient();
        if (isUpcoming) {
          const query = db.from('upcoming_products').select(upcomingColumns).eq('status', 'active').order('priority', { ascending: false }).order('created_at', { ascending: false }).limit(120);
          const { data, error } = await query;
          if (error) throw error;
          if (!cancelled) {
            setItems(data || []);
            setStatus('ready');
          }
          return;
        } else {
          const { rows: data, allRows: catalogue } = await fetchCategoryRows(db, normalizedCategory, city);
          if (!cancelled) setAllRows(catalogue);
          const rows = normalizedCategory === 'trending'
            ? [...(data || [])].sort((a, b) => {
                const bScore = Number(b.review_count || 0) * 3 + Number(b.avg_rating || 0) + (b.has_video ? 2 : 0);
                const aScore = Number(a.review_count || 0) * 3 + Number(a.avg_rating || 0) + (a.has_video ? 2 : 0);
                return bScore - aScore;
              })
            : data || [];
          if (!cancelled) {
            setItems(rows);
            setStatus('ready');
          }
          return;
        }
      } catch (error) {
        console.warn('Category page load failed:', error);
        if (!cancelled) setStatus('error');
      }
    }
    loadProducts();
    return () => { cancelled = true; };
  }, [normalizedCategory, isUpcoming, city]);

  useEffect(() => {
    if (isUpcoming && (sort === 'price-asc' || sort === 'price-desc')) {
      setSort('newest');
    }
  }, [isUpcoming, sort]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const query = search.trim();
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    if (sort !== 'newest') url.searchParams.set('sort', sort);
    else url.searchParams.delete('sort');
    if (page > 1) url.searchParams.set('page', String(page));
    else url.searchParams.delete('page');
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
  }, [search, sort, page]);

  useEffect(() => {
    prepareSearch(items);
  }, [items]);

  // "Best match" is offered while searching and chosen when a search starts.
  const isSearching = Boolean(search.trim());
  const activeSort = sort === 'relevance' && !isSearching ? 'newest' : sort;
  const applySearch = value => {
    if (value.trim() && !isSearching && sort === 'newest') setSort('relevance');
    if (!value.trim() && sort === 'relevance') setSort('newest');
    setSearch(value);
  };
  // Typing or clearing replaces a search by photo.
  const updateSearch = value => {
    setPhoto(null);
    applySearch(value);
  };
  // The photo is read by the image-search function, and what it shows
  // ("black leather handbag") is searched in this category like typed words.
  const runPhotoSearch = async file => {
    setPhoto({ pending: true });
    try {
      const prepared = await preparePhoto(file);
      setPhoto({ pending: true, thumbnail: prepared.thumbnail });
      const analysis = await describePhoto(prepared.image);
      const query = photoSearchQuery(items, analysis);
      applySearch(query);
      setPhoto({ thumbnail: prepared.thumbnail, query });
    } catch (error) {
      setPhoto({ error: error?.message || "Photo search isn't available right now. Please type your search instead." });
    }
  };

  const searchResult = useMemo(() => searchProducts(items, search), [items, search]);
  const visibleItems = useMemo(
    () => (activeSort === 'relevance' ? searchResult.items : sortItems(searchResult.items, activeSort, isUpcoming)),
    [searchResult, activeSort, isUpcoming],
  );
  const searchedFor = search.trim().split(/\s+/)
    .map(word => searchResult.fixes.find(fix => fix.from === word.toLowerCase())?.to || word)
    .join(' ');

  const totalPages = Math.ceil(visibleItems.length / ITEMS_PER_PAGE) || 1;
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, visibleItems.length);
  const paginatedItems = useMemo(() => {
    return visibleItems.slice(startIndex, endIndex);
  }, [visibleItems, startIndex, endIndex]);

  // Live counts for the category buttons, from the same catalogue the page loads.
  const counts = useMemo(() => {
    if (!allRows.length) return {};
    const result = {};
    categoryLinks.forEach(([, , key]) => {
      if (key === 'upcoming') return;
      result[key] = allRows.filter(product => matchesCategory(product, key)).length;
    });
    if (isCustomCategory) result[normalizedCategory] = items.length;
    return result;
  }, [allRows, items.length, isCustomCategory, normalizedCategory]);

  // Real figures for the hero: stores, lowest price, products with video.
  const stats = useMemo(() => {
    if (isUpcoming || !items.length) return null;
    const prices = items.map(item => Number(item.price)).filter(price => price > 0);
    return {
      stores: new Set(items.map(item => item.seller_id).filter(Boolean)).size,
      fromPrice: prices.length ? Math.min(...prices) : 0,
      withVideo: items.filter(item => item.video_url || item.has_video || (Array.isArray(item.videos) && item.videos.length)).length,
    };
  }, [items, isUpcoming]);

  // Three recent products with pictures for the hero collage.
  const collage = useMemo(() => {
    if (isUpcoming) return [];
    const hasPicture = item => item.image_url || item.video_url
      || (Array.isArray(item.images) && item.images.length) || (Array.isArray(item.videos) && item.videos.length);
    return items.filter(hasPicture).slice(0, 3).map(item => ({ id: item.id, src: cardImage(item, 520) }));
  }, [items, isUpcoming]);

  // "Shop by city" links: the cities with enough listings in this category for
  // a page of their own (cities.js). A city page links back to all of Nigeria.
  const isCityCategory = normalizedCategory === 'all' || CITY_CATEGORIES.some(item => item.key === normalizedCategory);
  const cityLinks = useMemo(
    () => (!city && isCityCategory && !isUpcoming ? citiesWithPages(allRows, normalizedCategory) : []),
    [city, isCityCategory, isUpcoming, allRows, normalizedCategory],
  );
  const nationwideHref = (categoryLinks.find(([, , key]) => key === normalizedCategory) || categoryLinks[0])[1];

  const sortOptions = [
    ...(isSearching ? [['relevance', 'Best match']] : []),
    ['newest', 'Newest'],
    ...(!isUpcoming ? [['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low']] : []),
    ['rating', isUpcoming ? 'Priority' : 'Top rated'],
  ];

  return (
    <>
      <BrandHeader className="category-page-header" onOpenCart={() => setIsCartOpen(true)} />
      <main className="category-page-main cx">
        <section className="cx-hero" aria-labelledby="category-title">
          <div className="cx-hero-copy">
            <nav className="cx-crumbs" aria-label="Breadcrumb">
              <a href="/?view=shop">Marketplace</a>
              <i className="fa-solid fa-chevron-right" aria-hidden="true" />
              {city ? (
                normalizedCategory === 'all' ? <span aria-current="page">{city.name}</span> : (
                  <>
                    <a href={cityPagePath(city)}>{city.name}</a>
                    <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                    <span aria-current="page">{baseConfig.title}</span>
                  </>
                )
              ) : (
                <>
                  <a href="/products">Categories</a>
                  {normalizedCategory !== 'all' ? (
                    <>
                      <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                      <span aria-current="page">{config.title}</span>
                    </>
                  ) : null}
                </>
              )}
            </nav>
            <span className="cx-live">
              <span className="cx-live-dot" aria-hidden="true" />
              {status === 'ready'
                ? `${items.length.toLocaleString('en-NG')} ${isUpcoming ? 'upcoming drops' : items.length === 1 ? 'product live' : 'products live'}`
                : isUpcoming ? 'Launch preview' : 'BUYSELL collection'}
            </span>
            <h1 id="category-title">
              <span className="cx-hero-icon" aria-hidden="true"><i className={`fa-solid ${config.icon}`} /></span>
              {config.title}
            </h1>
            <p id="category-subtitle">{config.subtitle}</p>
            {stats ? (
              <dl className="cx-stats">
                <div><dt>Stores</dt><dd>{stats.stores.toLocaleString('en-NG')}</dd></div>
                {stats.fromPrice ? <div><dt>Prices from</dt><dd>{money(stats.fromPrice)}</dd></div> : null}
                {stats.withVideo ? <div><dt>With video</dt><dd>{stats.withVideo.toLocaleString('en-NG')}</dd></div> : null}
              </dl>
            ) : null}
          </div>
          <div className={`cx-collage${collage.length < 3 ? ' cx-collage--photo' : ''}`} aria-hidden="true">
            {collage.length >= 3
              ? collage.map((item, index) => <img key={item.id} className={`cx-collage-${index + 1}`} src={item.src} alt="" decoding="async" />)
              : <img className="cx-collage-photo" src={categoryImages[normalizedCategory] || categoryImages.all} alt="" decoding="async" />}
          </div>
        </section>

        <CategoryNav active={normalizedCategory} customLabel={isCustomCategory ? config.title : ''} counts={counts} city={city} />

        {city || cityLinks.length ? (
          <nav className="category-nav cx-city-nav" aria-label="Shop by city">
            <span className="cx-city-nav-label">{city ? 'Area' : 'Shop by city'}</span>
            {city ? (
              <>
                <a href={nationwideHref}><i className="fa-solid fa-earth-africa" aria-hidden="true" /><span>All of Nigeria</span></a>
                <a href={cityPagePath(city, normalizedCategory)} className="active" aria-current="page">
                  <i className="fa-solid fa-location-dot" aria-hidden="true" /><span>{city.name}</span>
                </a>
              </>
            ) : cityLinks.map(({ city: place, count }) => (
              <a href={cityPagePath(place, normalizedCategory)} key={place.slug}>
                <i className="fa-solid fa-location-dot" aria-hidden="true" />
                <span>{place.name}</span>
                <small>{count.toLocaleString('en-NG')}</small>
              </a>
            ))}
          </nav>
        ) : null}

        <section className="category-toolbar cx-toolbar" aria-label="Browse and filter products">
          <label className={`category-search-field${isUpcoming ? '' : ' category-search-field--photo'}`}>
            <span className="sr-only">Search {config.title}</span>
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input
              className="form-input"
              type="search"
              placeholder={config.searchPlaceholder}
              value={search}
              onChange={event => updateSearch(event.target.value)}
              aria-controls="category-products"
            />
            {search ? <button type="button" className="category-clear-btn" onClick={() => updateSearch('')} aria-label="Clear search"><i className="fa-solid fa-xmark" /></button> : null}
            {isUpcoming ? null : (
              <button
                type="button"
                className="category-photo-btn"
                onClick={() => photoInputRef.current?.click()}
                disabled={Boolean(photo?.pending)}
                aria-label="Search with a photo"
                title="Search with a photo"
              >
                <i className="fa-solid fa-camera" />
              </button>
            )}
          </label>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={event => {
              const [file] = event.target.files || [];
              event.target.value = '';
              if (file) runPhotoSearch(file);
            }}
          />
          <div className="cx-sort" role="group" aria-label="Sort products">
            {sortOptions.map(([value, label]) => (
              <button key={value} type="button" className={activeSort === value ? 'active' : ''} aria-pressed={activeSort === value} onClick={() => setSort(value)}>
                {label}
              </button>
            ))}
          </div>
        </section>

        {photo ? (
          <div className={`cx-photo-note${photo.error ? ' is-error' : ''}`} role="status">
            {photo.thumbnail
              ? <img src={photo.thumbnail} alt="Your photo" />
              : <span className="cx-photo-note__icon"><i className={`fa-solid ${photo.error ? 'fa-circle-exclamation' : 'fa-camera'}`} aria-hidden="true" /></span>}
            <span>
              {photo.pending
                ? 'Looking at your photo…'
                : photo.error || 'Searched from your photo. Not quite right? Change the words or try another photo.'}
            </span>
            {photo.pending
              ? <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
              : <button type="button" onClick={() => setPhoto(null)} aria-label="Dismiss"><i className="fa-solid fa-xmark" /></button>}
          </div>
        ) : null}

        <p className="category-results-count cx-results" aria-live="polite">
          {status === 'loading' ? 'Loading products…' : status === 'error' ? '' : visibleItems.length > 0 ? (
            <>
              Showing <strong>{startIndex + 1}–{endIndex}</strong> of <strong>{visibleItems.length.toLocaleString('en-NG')}</strong> {visibleItems.length === 1 ? 'item' : 'items'}
              {isSearching ? <> for <strong>“{searchedFor}”</strong></> : null}
              {searchResult.fixes.length ? <> (you typed “{search.trim()}”)</> : null}
              {searchResult.partial ? <>. No exact match, so these are the closest</> : null}
            </>
          ) : (
            <><strong>0</strong> items{search ? <> for <strong>“{search.trim()}”</strong></> : null}</>
          )}
        </p>

        {status === 'loading' ? (
          <div className="category-products-grid" aria-hidden="true">
            {Array.from({ length: 10 }, (_, index) => (
              <div className="cat-product-card cx-skeleton" key={index}>
                <div className="cat-product-media" />
                <div className="cat-product-body"><span /><span /><span /></div>
              </div>
            ))}
          </div>
        ) : null}
        {status === 'error' ? (
          <div className="category-empty">
            <i className="fa-solid fa-triangle-exclamation" />
            <h2>Products could not load</h2>
            <p>Check your connection and try again.</p>
            <button className="btn btn-outline btn-sm" type="button" onClick={() => window.location.reload()}>Try again</button>
          </div>
        ) : null}
        {status === 'ready' && !visibleItems.length ? (
          <div className="category-empty">
            <i className="fa-solid fa-box-open" />
            <h2>No matches found</h2>
            <p>{search ? 'Try a shorter search term, another spelling, or clear the search to browse this category.' : 'No products here yet. Check back soon for new listings.'}</p>
            {search ? (
              <div className="category-empty-actions">
                {normalizedCategory !== 'all'
                  ? <a className="btn btn-primary btn-sm" href={`/products?q=${encodeURIComponent(search.trim())}`}>Search all products</a>
                  : null}
                <button className="btn btn-outline btn-sm" type="button" onClick={() => updateSearch('')}>Clear search</button>
              </div>
            ) : <a className="btn btn-outline btn-sm" href="/products">Browse all products</a>}
          </div>
        ) : null}
        {status === 'ready' && visibleItems.length ? (
          <>
            <div className="category-products-grid" id="category-products">
              {paginatedItems.map(item => isUpcoming ? <UpcomingProductCard product={item} key={item.id} /> : <CategoryProductCard product={item} key={item.id} />)}
            </div>
            <Pagination
              totalPages={totalPages}
              currentPage={currentPage}
              totalItems={visibleItems.length}
              startIndex={startIndex}
              endIndex={endIndex}
              onPageChange={newPage => {
                setPage(newPage);
                const el = document.getElementById('category-products') || document.querySelector('.category-toolbar');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              itemLabel={isUpcoming ? 'upcoming drops' : 'items'}
            />
          </>
        ) : null}

        <CategoryTrustBar />
      </main>
      <footer className="cx-footer">
        <div>
          <BrandLogo variant="transparent" className="cx-footer-logo" />
          <p>Shop, sell and source across Nigeria with every payment checked by BUYSELL.</p>
        </div>
        <nav aria-label="Footer navigation">
          <a href="/?view=shop">Marketplace</a>
          <a href="/products">All categories</a>
          <a href="/category/dropship">1688 Sourcing</a>
          <a href="/about">About us</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
        </nav>
      </footer>
      <CartDrawer isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />
    </>
  );
}
