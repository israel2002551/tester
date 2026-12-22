// Vercel function: /store/<seller id> (rewritten here in vercel.json).
//
// A store link shared on WhatsApp, Facebook, X or Telegram showed the plain
// marketplace page, because previews don't run the page's JavaScript. This
// serves the marketplace page (the built index.html, fetched from "/") with
// the store's name, a short description and a picture already in the HTML.
// src/main.jsx then changes the address to /?store=<id>, which is how the
// marketplace opens a store, and clears these tags.
//
// The picture is the store's logo if it loads (some logo files went missing
// when the project moved), else its newest product photo, else the BUYSELL
// card. The old "Copy store link" button made /store/<first 8 characters of
// the id>; those links redirect to the full one.
import { SITE_URL, clipText } from '../src/lib/seo.js';
import { cloudinaryImage, productSearchImages } from '../src/lib/productData.js';
import {
  CACHE_FOUND, CACHE_SHORT, ORIGINAL_TITLE, SOCIAL_CARD, UUID_PATTERN, canonicalTag, fetchWithTimeout, loadShell,
  meta, missingHeadTags, pageWithTags, redirect, requestId, send, shellOrigin, supabaseEnv, supabaseGet, titleTag,
} from './_lib/pageTags.js';

const SHELL_PATH = '/';
const PREFIX_PATTERN = /^[0-9a-f]{8}$/i;
const PROFILE_COLUMNS = 'id,name,store_name,store_description,logo_url,role,accounts,seller_verified,kyc_status';
const MISSING_TITLE = 'Store not available | BUYSELL Nigeria';
const PLATFORM_LABEL = 'BUYSELL Platform Store';

export const storeUrl = id => `${SITE_URL}/store/${encodeURIComponent(id)}`;

const lower = value => String(value || '').trim().toLowerCase();

// The same rules app.js uses for the storefront header (isPlatformProfile,
// getPlatformStoreLabel, isKycApprovedStatus), minus the admin email check,
// which needs data the public key can't read.
export function storeFacts(profile = {}) {
  const platform = lower(profile.role) === 'admin' || lower(profile.accounts) === 'admin';
  const label = platform ? PLATFORM_LABEL : (String(profile.store_name || profile.name || '').trim() || 'Seller');
  const verified = platform || Boolean(profile.seller_verified) || ['approved', 'verified', 'accepted'].includes(lower(profile.kyc_status));
  return { platform, label, verified };
}

/** The seller's profile, count of products on sale and newest product, or null. Throws if Supabase can't answer. */
export async function loadStore(supabaseUrl, anonKey, id) {
  const [profileResponse, productResponse] = await Promise.all([
    supabaseGet(supabaseUrl, anonKey, `profiles?${new URLSearchParams({ select: PROFILE_COLUMNS, id: `eq.${id}`, limit: '1' })}`),
    supabaseGet(supabaseUrl, anonKey, `products?${new URLSearchParams({
      select: 'id,image_url,images,videos,video_url',
      seller_id: `eq.${id}`,
      status: 'eq.active',
      order: 'created_at.desc',
      limit: '1',
    })}`, { Prefer: 'count=exact' }),
  ]);
  const [profile] = await profileResponse.json();
  if (!profile) return null;
  const [newest] = await productResponse.json();
  const count = Number(String(productResponse.headers.get('content-range') || '').split('/')[1]) || 0;
  // A buyer's profile is not a store.
  if (!['seller', 'admin'].includes(lower(profile.role)) && count === 0) return null;
  return { profile, count, newest: newest || null };
}

/** The full id of the one profile whose id starts with these 8 characters, or ''. */
export async function storeIdFromPrefix(supabaseUrl, anonKey, prefix) {
  const low = `${prefix}-0000-0000-0000-000000000000`;
  const high = `${prefix}-ffff-ffff-ffff-ffffffffffff`;
  const response = await supabaseGet(supabaseUrl, anonKey, `profiles?select=id&id=gte.${low}&id=lte.${high}&limit=2`);
  const rows = await response.json();
  return rows.length === 1 ? rows[0].id : '';
}

// Asks for the first 1 KB: Supabase Storage answers HEAD with 200 even for a
// file that is gone, but refuses the download.
async function pictureLoads(url) {
  if (!/^https:\/\//i.test(url)) return false;
  try {
    const response = await fetchWithTimeout(url, { headers: { Range: 'bytes=0-1023' } }, 3000);
    const loads = response.ok && /^image\//i.test(response.headers.get('content-type') || '');
    await response.body?.cancel().catch(() => {});
    return loads;
  } catch {
    return false;
  }
}

/** The store's preview picture and whether it is the (square) logo. */
export async function storePicture(store, check = pictureLoads) {
  const logo = cloudinaryImage(String(store.profile.logo_url || '').trim(), 480, { square: true });
  if (logo && await check(logo)) return { image: logo, isLogo: true };
  const [photo] = store.newest ? productSearchImages(store.newest, { limit: 1 }) : [];
  if (photo && await check(photo)) return { image: photo, isLogo: false };
  return { image: SOCIAL_CARD, isLogo: false };
}

export function storeDescription(store) {
  const { platform, label, verified } = storeFacts(store.profile);
  const count = store.count === 1 ? '1 product' : `${store.count.toLocaleString('en-NG')} products`;
  const lead = store.count > 0
    ? `Shop ${count} from ${label}${verified && !platform ? ', a verified seller,' : ''} on BUYSELL Nigeria.`
    : `Visit ${label} on BUYSELL Nigeria.`;
  const about = clipText(store.profile.store_description, 300);
  return clipText(`${lead} ${about || 'Pay BUYSELL, not a stranger: every payment is checked before your order moves.'}`, 158);
}

export function storeHeadTags(store, picture) {
  const { label } = storeFacts(store.profile);
  const title = `${label} | BUYSELL Nigeria`;
  const description = storeDescription(store);
  const canonical = storeUrl(store.profile.id);
  return titleTag(title)
    + meta('description', description, 'name')
    + canonicalTag(canonical)
    + meta('og:type', 'website')
    + meta('og:site_name', ORIGINAL_TITLE)
    + meta('og:title', title)
    + meta('og:description', description)
    + meta('og:url', canonical)
    + meta('og:image', picture.image)
    + meta('og:image:alt', picture.isLogo ? `${label} logo` : `${label} on BUYSELL Nigeria`)
    + meta('twitter:card', picture.isLogo ? 'summary' : 'summary_large_image', 'name');
}

export default async function handler(req, res) {
  const id = requestId(req).toLowerCase();

  let shell;
  try {
    shell = await loadShell(shellOrigin(req.headers?.['x-forwarded-host'] || req.headers?.host), SHELL_PATH);
  } catch (error) {
    // Never leave a shopper on an error page: the marketplace opens stores too.
    console.error('Store page shell failed:', error);
    redirect(res, 302, UUID_PATTERN.test(id) ? `/?store=${id}` : '/');
    return;
  }

  const missing = () => send(res, 404, pageWithTags(shell, missingHeadTags(MISSING_TITLE), { noindex: true }), CACHE_SHORT);
  if (!UUID_PATTERN.test(id) && !PREFIX_PATTERN.test(id)) {
    missing();
    return;
  }

  const { supabaseUrl, anonKey } = supabaseEnv();
  if (!supabaseUrl || !anonKey) {
    send(res, 200, shell, CACHE_SHORT);
    return;
  }

  try {
    if (PREFIX_PATTERN.test(id)) {
      const fullId = await storeIdFromPrefix(supabaseUrl, anonKey, id);
      if (fullId) redirect(res, 308, `/store/${fullId}`, CACHE_FOUND);
      else missing();
      return;
    }
    const store = await loadStore(supabaseUrl, anonKey, id);
    if (!store) {
      missing();
      return;
    }
    send(res, 200, pageWithTags(shell, storeHeadTags(store, await storePicture(store))), CACHE_FOUND);
  } catch (error) {
    // Supabase is down or slow: the plain marketplace page still opens the store.
    console.error('Store page tags failed:', error);
    send(res, 200, shell, CACHE_SHORT);
  }
}
