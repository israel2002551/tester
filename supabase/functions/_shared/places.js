// Nigerian cities, and how to read a free-text product location ("Ugbowo,
// Benin", "UNIBEN", "Ikeja, Lagos") as one of them.
//
// Shared by the city pages (src/lib/cities.js, api/city-page.js,
// api/sitemap-cities.js) and the WhatsApp importer (whatsapp-listing-action),
// so a WhatsApp listing is given a location the city pages can place. Plain
// JavaScript, so Vite, Vercel's Node functions and Deno can all import it.

// Order matters: the first city whose words appear wins ("Sapele Road" is in
// Benin City, so Benin City comes first).
export const CITIES = [
  {
    slug: 'benin-city', name: 'Benin City', region: 'Edo State',
    terms: ['benin', 'uniben', 'ugbowo', 'ekenwan', 'ekewan', 'ekehuan', 'sapele road', 'sapele rd', 'upper mission',
      'ugbor', 'aduwawa', 'amagba', 'ovbiogie', 'ekosodin', 'oluku', 'egor', 'egbaen', 'iyowa', 'uselu', 'ikpoba',
      'siluko', 'siloko', 'akpakpava', 'sakponba', 'okhoro', 'ihama', 'oregbeni', 'evbuotubu', 'isihor', 'irhirhi',
      'irihrih', 'irrhiri', 'ekenwen', 'bdpa', 'okhoromi', 'iguosa', 'okhuarobo', 'oghere', 'okabere', 'egba bypass',
      'st saviour', 'country home', 'ogida', 'uwelu', 'uwasota', 'eyaen'],
  },
  {
    slug: 'lagos', name: 'Lagos', region: 'Lagos State',
    terms: ['lagos', 'ikeja', 'lekki', 'yaba', 'surulere', 'ikorodu', 'ajah', 'victoria island', 'ikoyi', 'festac',
      'oshodi', 'gbagada', 'agege', 'apapa', 'magodo', 'ojota', 'ketu', 'mushin', 'egbeda', 'isolo', 'ogba', 'ojodu',
      'ikotun', 'iyana ipaja', 'alimosho', 'ilupeju', 'maryland', 'sangotedo', 'badagry', 'unilag', 'ikota'],
  },
  {
    slug: 'abuja', name: 'Abuja', region: 'FCT',
    terms: ['abuja', 'fct', 'wuse', 'garki', 'maitama', 'gwarinpa', 'kubwa', 'lugbe', 'asokoro', 'jabi', 'utako',
      'lokogoma', 'gwagwalada', 'nyanya', 'life camp'],
  },
  {
    slug: 'port-harcourt', name: 'Port Harcourt', region: 'Rivers State',
    terms: ['port harcourt', 'portharcourt', 'ph', 'woji', 'rumuokoro', 'rumuola', 'rumuokwuta', 'trans amadi', 'choba',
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

// ---------------------------------------------------------------------------
// Cleaning a location for display: "UGBOWO benin" -> "Ugbowo, Benin City".

const STATES = ['abia', 'adamawa', 'akwa ibom', 'anambra', 'bauchi', 'bayelsa', 'benue', 'borno', 'cross river',
  'delta', 'ebonyi', 'edo', 'ekiti', 'enugu', 'gombe', 'imo', 'jigawa', 'kaduna', 'kano', 'katsina', 'kebbi',
  'kogi', 'kwara', 'lagos', 'nasarawa', 'niger', 'ogun', 'ondo', 'osun', 'oyo', 'plateau', 'rivers', 'sokoto',
  'taraba', 'yobe', 'zamfara', 'fct'];
const STATE_MENTION = new RegExp(`\\b(${STATES.join('|')})\\s+state\\b`, 'gi');
const UPPERCASE_WORDS = new Set(['uniben', 'unilag', 'uniport', 'unical', 'unilorin', 'bdpa', 'gra', 'rcc', 'fct']);
// "New Benin" is a part of Benin City, not "New" in Benin City.
const KEEPS_CITY_NAME = new Set(['new', 'old', 'upper', 'lower']);
// Words that make an unknown name read as a street or area ("Airport Road").
const PLACE_WORDS = /\b(road|rd|street|close|crescent|avenue|estate|junction|bypass|expressway|quarters|layout|axis|campus|gra|roundabout|lane|drive|extension)\b/i;

const oneLine = text => String(text || '').replace(/\s+/g, ' ').trim();
const plain = text => words(text).trim();

function tidyWord(word) {
  if (UPPERCASE_WORDS.has(word.toLowerCase())) return word.toUpperCase();
  if (/^rd\.?$/i.test(word)) return 'Road';
  // Short all-capital names stay as written (RCC, BDPA).
  if (/^[A-Z]{2,4}$/.test(word)) return word;
  return word.toLowerCase().replace(/(^|[-'])([a-z])/g, (_, edge, letter) => edge + letter.toUpperCase());
}

const tidyWords = text => oneLine(text).split(' ').filter(Boolean).map(tidyWord).join(' ');

function cityNames(city) {
  return new Set([plain(city.name), plain(city.slug), plain(city.terms[0])]);
}

/**
 * The areas named in `text`, without the city itself or its state:
 * "Ugbowo, Benin City, Edo State" -> ["Ugbowo"].
 */
function areasIn(text, city) {
  const names = cityNames(city);
  const seen = new Set();
  const areas = [];
  for (const raw of oneLine(text).replace(STATE_MENTION, ' ').replace(/\bnigeria\b/gi, ' ').split(/[,/|;]+/)) {
    let part = raw.replace(/^[\s.\-–:]+|[\s.\-–:]+$/g, '');
    // "Ikota lagos" -> "Ikota", "Benin Edo" -> "Benin", "Abuja FCT" -> "Abuja";
    // "New Benin" stays.
    for (let trimmed = true; trimmed;) {
      trimmed = false;
      const partWords = part.split(/\s+/);
      for (const name of [...names, ...STATES]) {
        const size = name.split(' ').length;
        if (partWords.length <= size || plain(partWords.slice(-size).join(' ')) !== name) continue;
        const rest = partWords.slice(0, -size);
        if (KEEPS_CITY_NAME.has(plain(rest[rest.length - 1]))) break;
        part = rest.join(' ').replace(/[\s,.\-–]+$/, '');
        trimmed = true;
        break;
      }
    }
    const key = plain(part);
    if (!key || names.has(key) || STATES.includes(key) || seen.has(key)) continue;
    seen.add(key);
    areas.push(tidyWords(part));
  }
  return areas;
}

const clip100 = text => (text.length <= 100 ? text : text.slice(0, 100).replace(/[\s,]+\S*$/, ''));

/**
 * A location in a known city, written the same way every time
 * ("UGBOWO benin" -> "Ugbowo, Benin City"), or null if `text` names no
 * known city.
 */
export function tidyLocation(text) {
  const city = cityForLocation(text);
  if (!city) return null;
  const areas = areasIn(text, city);
  return clip100(areas.length ? `${areas.join(', ')}, ${city.name}` : city.name);
}

/**
 * The location for a listing imported from a WhatsApp group. `guess` is what
 * the collector read from the caption, which is often not a place at all
 * ("black and white", "the moment", "colours"), and is usually empty.
 * `groupCity` is where the group's sellers are.
 *
 * - A known city or area is kept, tidied: "Ugbowo" -> "Ugbowo, Benin City".
 * - A street or area the city list does not know is kept in the group's city
 *   ("Airport Road" -> "Airport Road, Benin City"), or as written if it names
 *   another state ("Akungba-Akoko, Ondo State").
 * - Anything else becomes the group's city.
 */
export function importedLocation(guess, groupCity) {
  const known = tidyLocation(guess);
  if (known) return known;
  const text = String(guess || '').trim();
  // Captions spill into the guess across lines; a place is one short line.
  if (!text || /[\n\r]/.test(text) || text.length > 60 || !/^[\p{L}\d\s,.'’&()-]+$/u.test(text)) return groupCity.name;
  const states = [...text.matchAll(STATE_MENTION)].map(match => `${match[1].toLowerCase()} state`);
  const homeState = groupCity.region.toLowerCase();
  if (states.some(state => state !== homeState)) return clip100(tidyWords(text));
  const area = oneLine(text.replace(STATE_MENTION, ' ').replace(/\bnigeria\b/gi, ' ')).replace(/^[\s,.-]+|[\s,.-]+$/g, '');
  if (area && PLACE_WORDS.test(area)) return clip100(`${tidyWords(area)}, ${groupCity.name}`);
  return groupCity.name;
}

/**
 * The location a WhatsApp seller typed on their listing's management page.
 * A known city is tidied, an empty box becomes the group's city, and
 * anything else is kept as the seller wrote it.
 */
export function sellerLocation(text, groupCity) {
  const typed = clip100(oneLine(text));
  if (!typed) return groupCity.name;
  return tidyLocation(typed) || typed;
}
