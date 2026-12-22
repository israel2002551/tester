// City pages: /city/<city> and /city/<city>/<category>.
//
// A product's location is free text ("Ugbowo, Benin", "UNIBEN", "Ikeja,
// Lagos"), so each city lists the words that place a product in it. A page is
// only offered to Google (indexed, in /sitemap-cities.xml, linked from the
// category pages) once it has enough listings: Google treats near-empty city
// pages as spam, and buyers would find them useless. Smaller pages still open
// for anyone who follows a link, marked noindex. Shared by CategoryPage, the
// server function (api/city-page.js) and the sitemap (api/sitemap-cities.js).
import { categoryConfig, categoryLinks } from './categoryData.js';
import { matchesCategory } from './categoryMatch.js';

export const CITY_PAGE_MIN_PRODUCTS = 20;
export const CITY_CATEGORY_PAGE_MIN_PRODUCTS = 8;

// Order matters: the first city whose words appear wins ("Sapele Road" is in
// Benin City, so Benin City comes first).
export const CITIES = [
  {
    slug: 'benin-city', name: 'Benin City', region: 'Edo State',
    terms: ['benin', 'uniben', 'ugbowo', 'ekenwan', 'ekewan', 'ekehuan', 'sapele road', 'sapele rd', 'upper mission',
      'ugbor', 'aduwawa', 'amagba', 'ovbiogie', 'ekosodin', 'oluku', 'egor', 'egbaen', 'iyowa', 'uselu', 'ikpoba',
      'siluko', 'siloko', 'akpakpava', 'sakponba', 'okhoro', 'ihama', 'oregbeni', 'evbuotubu', 'isihor', 'irhirhi',
      'irihrih', 'ekenwen', 'bdpa'],
  },
  {
    slug: 'lagos', name: 'Lagos', region: 'Lagos State',
    terms: ['lagos', 'ikeja', 'lekki', 'yaba', 'surulere', 'ikorodu', 'ajah', 'victoria island', 'ikoyi', 'festac',
      'oshodi', 'gbagada', 'agege', 'apapa', 'magodo', 'ojota', 'ketu', 'mushin', 'egbeda', 'isolo', 'ogba', 'ojodu',
      'ikotun', 'iyana ipaja', 'alimosho', 'ilupeju', 'maryland', 'sangotedo', 'badagry', 'unilag'],
  },
  {
    slug: 'abuja', name: 'Abuja', region: 'FCT',
    terms: ['abuja', 'fct', 'wuse', 'garki', 'maitama', 'gwarinpa', 'kubwa', 'lugbe', 'asokoro', 'jabi', 'utako',
      'lokogoma', 'gwagwalada', 'nyanya', 'life camp'],
  },
  {
    slug: 'port-harcourt', name: 'Port Harcourt', region: 'Rivers State',
    terms: ['port harcourt', 'portharcourt', 'woji', 'rumuokoro', 'rumuola', 'rumuokwuta', 'trans amadi', 'choba',
      'rumuigbo', 'ada george', 'uniport'],
  },
  { slug: 'ibadan', name: 'Ibadan', region: 'Oyo State', terms: ['ibadan', 'bodija', 'dugbe', 'mokola', 'agodi', 'akobo', 'samonda'] },
  { slug: 'warri', name: 'Warri', region: 'Delta State', terms: ['warri', 'effurun', 'ekpan'] },
  { slug: 'asaba', name: 'Asaba', region: 'Delta State', terms: ['asaba'] },
  { slug: 'ekpoma', name: 'Ekpoma', region: 'Edo State', terms: ['ekpoma'] },
  { slug: 'auchi', name: 'Auchi', region: 'Edo State', terms: ['auchi'] },
  { slug: 'enugu', name: 'Enugu', region: 'Enugu State', terms: ['enugu'] },
  { slug: 'owerri', name: 'Owerri', region: 'Imo State', terms: ['owerri'] },
  { slug: 'onitsha', name: 'Onitsha', region: 'Anambra State', terms: ['onitsha'] },
  { slug: 'uyo', name: 'Uyo', region: 'Akwa Ibom State', terms: ['uyo'] },
  { slug: 'calabar', name: 'Calabar', region: 'Cross River State', terms: ['calabar', 'unical'] },
  { slug: 'ilorin', name: 'Ilorin', region: 'Kwara State', terms: ['ilorin', 'unilorin'] },
  { slug: 'abeokuta', name: 'Abeokuta', region: 'Ogun State', terms: ['abeokuta'] },
  { slug: 'akure', name: 'Akure', region: 'Ondo State', terms: ['akure'] },
  { slug: 'kano', name: 'Kano', region: 'Kano State', terms: ['kano'] },
  { slug: 'kaduna', name: 'Kaduna', region: 'Kaduna State', terms: ['kaduna'] },
  { slug: 'jos', name: 'Jos', region: 'Plateau State', terms: ['jos'] },
];

const words = text => ` ${String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const CITY_WORDS = CITIES.map(city => ({ city, terms: city.terms.map(term => words(term)) }));

export function cityBySlug(slug) {
  return CITIES.find(city => city.slug === String(slug || '').toLowerCase()) || null;
}

/** The city a product's location text places it in, or null. */
export function cityForLocation(location) {
  const text = words(location);
  if (text.length <= 2) return null;
  return CITY_WORDS.find(({ terms }) => terms.some(term => text.includes(term)))?.city || null;
}

/**
 * A PostgREST or=(...) filter that finds every product whose location might be
 * in the city (cityForLocation then decides). Wildcards are "*".
 */
export function cityLocationFilter(city) {
  return city.terms.map(term => `location.ilike.*${term.replace(/ /g, '*')}*`).join(',');
}

// The categories a city page can show: the shop categories with a
// /category/<slug> page, except Trending and Dropship.
export const CITY_CATEGORIES = categoryLinks
  .filter(([, href, key]) => href.startsWith('/category/') && key !== 'trending' && key !== 'dropship')
  .map(([label, href, key]) => ({ label, slug: href.slice('/category/'.length), key }));

export function cityCategoryBySlug(slug) {
  return CITY_CATEGORIES.find(category => category.slug === String(slug || '').toLowerCase()) || null;
}

export function cityPagePath(city, categoryKey = 'all') {
  const category = CITY_CATEGORIES.find(item => item.key === categoryKey);
  return category ? `/city/${city.slug}/${category.slug}` : `/city/${city.slug}`;
}

/** The products from `rows` whose location is in this city. */
export function rowsInCity(rows, city) {
  return (rows || []).filter(row => cityForLocation(row.location)?.slug === city.slug);
}

/** How many of a city's products each city category has, plus `all`. */
export function cityCategoryCounts(cityRows) {
  const counts = { all: cityRows.length };
  CITY_CATEGORIES.forEach(({ key }) => { counts[key] = cityRows.filter(row => matchesCategory(row, key)).length; });
  return counts;
}

export function cityPageIndexable(categoryKey, count) {
  return count >= (categoryKey === 'all' ? CITY_PAGE_MIN_PRODUCTS : CITY_CATEGORY_PAGE_MIN_PRODUCTS);
}

/** Cities with an indexable page for this category among `rows` (a whole catalogue). */
export function citiesWithPages(rows, categoryKey = 'all') {
  const tally = new Map();
  (rows || []).forEach(row => {
    const city = cityForLocation(row.location);
    if (city && matchesCategory(row, categoryKey)) tally.set(city.slug, (tally.get(city.slug) || 0) + 1);
  });
  return CITIES
    .map(city => ({ city, count: tally.get(city.slug) || 0 }))
    .filter(({ count }) => cityPageIndexable(categoryKey, count))
    .sort((a, b) => b.count - a.count);
}

const HEADINGS = {
  all: city => `Buy and sell in ${city}`,
  phones: city => `Phones & gadgets in ${city}`,
  fashion: city => `Fashion in ${city}`,
  women: city => `Women's fashion & beauty in ${city}`,
  men: city => `Men's fashion & grooming in ${city}`,
  home: city => `Home & living in ${city}`,
  electronics: city => `Electronics in ${city}`,
  beauty: city => `Beauty & care in ${city}`,
  sports: city => `Sports & fitness in ${city}`,
  arts: city => `Arts & crafts in ${city}`,
  'toys & games': city => `Toys & games in ${city}`,
  'musical instruments': city => `Musical instruments in ${city}`,
  services: city => `Services & classes in ${city}`,
  vehicles: city => `Vehicles in ${city}`,
};

const naira = value => `₦${Math.round(Number(value) || 0).toLocaleString('en-NG')}`;

function clip(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/**
 * The heading, page title, description and hero line for a city page, from
 * the products it lists (`rows`, already in the city and category). The
 * server function and CategoryPage both use this, so they say the same.
 */
export function cityPageCopy(city, categoryKey, rows = [], cityRows = rows) {
  const heading = (HEADINGS[categoryKey] || HEADINGS.all)(city.name);
  const count = rows.length;
  const prices = rows.map(row => Number(row.price)).filter(price => price > 0);
  const fromPrice = prices.length ? Math.min(...prices) : 0;
  const where = `${city.name}, ${city.region}`;
  const listings = `${count.toLocaleString('en-NG')} ${count === 1 ? 'listing' : 'listings'}`;
  const promise = 'Pay BUYSELL, not a stranger: every payment is checked before your order moves.';

  let about;
  if (categoryKey === 'all') {
    const counts = cityCategoryCounts(cityRows);
    const top = CITY_CATEGORIES
      .filter(({ key }) => key !== 'women' && key !== 'men' && counts[key] > 0)
      .sort((a, b) => counts[b.key] - counts[a.key])
      .slice(0, 3)
      .map(({ label }) => label.toLowerCase());
    about = top.length ? `${top.join(', ')} and more` : 'everyday deals';
    about = about.charAt(0).toUpperCase() + about.slice(1);
  } else {
    // "...mobile deals from Nigerian sellers." would say "from sellers" twice.
    about = String(categoryConfig[categoryKey]?.subtitle || '').replace(/\.$/, '').replace(/\s+from (?:Nigerian|BUYSELL) sellers$/i, '');
  }

  const lead = count
    ? `${listings} from sellers in ${where}${fromPrice ? `, from ${naira(fromPrice)}` : ''}.`
    : `Listings from sellers in ${where}.`;
  return {
    heading,
    title: `${heading} | BUYSELL Nigeria`,
    description: clip(`${lead} ${about}. ${promise}`, 158),
    subtitle: `${about} from sellers in ${where}.`,
    count,
    fromPrice,
    indexable: cityPageIndexable(categoryKey, count),
  };
}
