
// ====================================================
// BUYSELL Nigeria - Main Application
// Config loaded from config.js (secrets are .gitignored)
// ====================================================

var db = (typeof window !== 'undefined' ? (window.BUYSELL_AUTH?.supabase || window.db || window.supabaseClient) : null) || null;
var supabase = (typeof window !== 'undefined' ? (window.BUYSELL_AUTH?.supabase || window.supabaseClient || window.supabase) : null) || null;

let chatHistory = []; 
let adminAiHistory = [];
let currentUser = null, currentRole = 'buyer', currentProd = null, currentStoreShare = null;
var adPopupAds = [], adPopupIndex = 0, adSkipTimer = null;
var sponsoredAdObserver = null;
var viewedSponsoredAdIds = new Set();
var AD_PRICE_KOBO = 500000;
const PUBLIC_SITE_URL = 'https://buysell-marketplace.com';
const SERVICE_WORKER_APP_VERSION = '2026-10-17-promo-5';
const GOOGLE_OAUTH_RETURN_KEY = 'bs_google_oauth_return';
const GOOGLE_OAUTH_RETURN_MAX_AGE_MS = 20 * 60 * 1000;
let googleSignInInFlight = false;
let googleOAuthCallbackPending = false;
function createMemoryStorage() {
 const fallback = new Map();
 return {
 getItem: key => fallback.has(key) ? fallback.get(key) : null,
 setItem: (key, value) => fallback.set(key, String(value)),
 removeItem: key => fallback.delete(key),
 clear: () => fallback.clear(),
 };
}

function createSafeStorage(storageName = 'localStorage') {
 try {
 const storage = window[storageName];
 const testKey = '__bs_storage_test__';
 storage.setItem(testKey, '1');
 storage.removeItem(testKey);
 return storage;
 } catch {
 console.info(`${storageName} is unavailable here; using temporary in-memory storage.`);
 return createMemoryStorage();
 }
}

const appStorage = createSafeStorage('localStorage');
const appSessionStorage = createSafeStorage('sessionStorage');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function readStoredJson(key, fallback) {
 try {
  return JSON.parse(appStorage.getItem(key) || JSON.stringify(fallback));
 } catch {
  return fallback;
 }
}

const CHECKOUT_CART_HANDOFF_KEY = 'bs_checkout_cart_handoff';
function readCheckoutCartHandoff() {
 try {
  const raw = appSessionStorage.getItem(CHECKOUT_CART_HANDOFF_KEY);
  const items = raw ? JSON.parse(raw) : null;
  return Array.isArray(items) && items.length ? items : null;
 } catch {
  return null;
 }
}

// Keep the classic checkout compatible with the React drawer. Both surfaces
// store the same normalized fields in `bs_cart` and the session handoff.
// A cart line is a product plus what the buyer chose, so the same product can
// be in the cart twice with different sizes (src/lib/productChoices.js).
function cartLineKeyFor(item = {}) {
 const choices = item.choices || {};
 return [item.id, choices.size || '', choices.option || '', String(choices.note || '').toLowerCase()].join('|');
}

function normalizeCartItem(item = {}) {
 const rawQuantity = Number(item.qty ?? item.quantity);
 const qty = Number.isFinite(rawQuantity) && rawQuantity > 0 ? Math.floor(rawQuantity) : 1;
 const imageCandidate = item.image_url || item.image || item.images?.[0] || '';
 const image = typeof imageCandidate === 'string' ? imageCandidate : '';
 const sellerId = item.seller_id || item.sellerId || item.store_id || item.storeId || item.profiles?.id || item.seller?.id || null;
 return {
  ...item,
  qty,
  quantity: qty,
  image_url: image,
  image,
  seller_id: sellerId,
  sellerId,
  store_id: item.store_id || sellerId,
  line_key: item.line_key || cartLineKeyFor(item),
 };
}

function normalizeCartItems(items) {
 return Array.isArray(items) ? items.filter(item => item?.id).map(normalizeCartItem) : [];
}

let pendingEntryRole = appStorage.getItem('bs_entry_role') || '';
// A product page can hand its React cart to this classic checkout runtime. The
// snapshot is scoped to the browser tab and prevents an immediate navigation
// from observing an empty/stale localStorage value.
let cart = normalizeCartItems(readCheckoutCartHandoff() || readStoredJson('bs_cart', []));
if (cart.length) appStorage.setItem('bs_cart', JSON.stringify(cart));
let products = [], filteredProducts = [], activeFilters = {};
const PRODUCT_PAGE_SIZE = 60;
const MARKETPLACE_PAGE_SIZE = 24;
let marketplaceCurrentPage = (() => {
 try {
  const p = parseInt(new URLSearchParams(window.location.search).get('page') || '1', 10);
  return Number.isFinite(p) && p > 0 ? p : 1;
 } catch {
  return 1;
 }
})();
const DASHBOARD_PAGE_SIZE = 80;
const CACHE_TTL_MS = 45000;
const PRODUCT_LIST_COLUMNS = [
 'id','seller_id','name','description','price','original_price','shipping_fee','shipping_cost',
 'category','audience','condition','location','images','videos','image_url','video_url','has_video',
 'stock_quantity','status','created_at','flash_price','flash_end','negotiable','low_stock_alert'
];
const PRODUCT_MINIMAL_COLUMNS = ['id','seller_id','name','price','category','status','created_at','image_url'];
// Seller details shown next to products. Contact, bank, and key fields are
// private (see 20261026060000_protect_profile_private_columns.sql).
const PRODUCT_PROFILE_HYDRATE_COLUMNS = ['id','name','role','accounts','store_name','store_description','logo_url','store_address'];
const PUBLIC_PROFILE_COLUMNS = ['id','name','role','accounts','store_name','store_description','logo_url','store_address','seller_verified','kyc_status','is_suspended','created_at'];
const SELLER_PRODUCT_COLUMNS = 'id,name,category,price,shipping_fee,shipping_cost,image_url,images,video_url,videos,has_video,stock_quantity,status,created_at';
const ORDER_LIST_COLUMNS = ['id','status','total_amount','created_at','delivery_name','delivery_address','items','payment_method','proof_url','seller_id','buyer_id','is_bogo_order','bogo_primary_item_id','bogo_free_item_id','platform_promo_discount_amount','bogo_extra_customer_charge','shipping_discount_amount','is_free_shipping_applied','platform_shipping_subsidy'];
const DISPUTE_LIST_COLUMNS = ['id','order_id','buyer_id','seller_id','dispute_type','reason','description','status','created_at'];
const DROPSHIP_REQUEST_COLUMNS = ['id','status','total_amount','created_at','delivery_name','delivery_address','items','payment_method','seller_id','buyer_id','name','contact','destination','request','admin_note','tracking_update','updated_at'];
const MESSAGE_LIST_COLUMNS = ['id','sender_id','receiver_id','content','message','body','order_id','is_read','created_at'];
const SELLER_ADMIN_COLUMNS = ['id','name','email','role','accounts','store_name','whatsapp','created_at','is_suspended','commission_paid','trial_end','kyc_status','last_login_at','last_seen_at','login_count'];
const PROFILE_COLUMNS = ['id','name','email','role','accounts','store_name','store_description','whatsapp','commission_paid','trial_end','is_suspended','kyc_status','verification_status','seller_verified','logo_url','store_address','login_count','last_login_at','last_seen_at','created_at'];
const KYC_LIST_COLUMNS = ['id','user_id','status','document_type','document_number','full_name','front_url','back_url','selfie_url','created_at','reviewed_at','admin_note'];
const appCache = new Map();
let carouselIndex = 0, carouselTimer = null;
let selectedRating = 0, checkoutPaymentMethod = 'buysell_bank_transfer';
const WALLET_CHECKOUT_ENABLED = false;
const BUYSELL_DELIVERY_FEE = 2500;
// BUYSELL's commission on the seller's price for one item: 8% below ₦300,000,
// 6% up to ₦999,999, 4% from ₦1,000,000. Seller-facing previews only: the
// server applies the same rule (supabase/functions/_shared/commission.ts).
const COMMISSION_TIERS = [
 { below: 300000, percent: 8 },
 { below: 1000000, percent: 6 },
 { below: Infinity, percent: 4 },
];

function commissionPercentForSellerPrice(value) {
 const amount = Math.max(0, Math.round(Number(value) || 0));
 return (COMMISSION_TIERS.find(tier => amount < tier.below) || COMMISSION_TIERS[COMMISSION_TIERS.length - 1]).percent;
}
const BUYSELL_BANK_ACCOUNT_NUMBER = '9061484256';
const BUYSELL_BANK_NAME = 'Moniepoint';
const BUYSELL_BANK_ACCOUNT_NAME = 'Israel Efe';
let deferredInstallPrompt = null, salesChart = null;
// Notification center state (see NOTIFICATION CENTER).
const notificationCenter = { available: null, loaded: false, items: [], unread: 0, filter: 'all', view: 'list', settings: { orders: true, messages: true, products: true }, channel: null, userId: null };
let sellerAnalyticsChart = null;
let carouselStartX = 0;
let notificationSyncPromise = null;
let pushServiceWorkerRegistrationPromise = null;
let presenceHeartbeatTimer = null;
let previousAppView = 'buyer';
let currentChatPartner = null;
let currentChatProductId = null;
let messageChannel = null;
// Chat lists, the open conversation and its live extras (see CHAT).
const chatState = { profiles: {}, threads: [], threadsLoaded: false, messages: [], hasOlder: false, loadingOlder: false, filter: 'all', query: '', partnerName: '', metaNote: '', partnerTypingUntil: 0, quickMode: 'general', typingChannel: null, typingTimer: null, lastTypingSent: 0, refreshTimer: null, presenceTimer: null, stick: true, uiReady: false };
// BOGO state only represents a server quote. Product prices and the promotion
// allowance are never calculated from this browser state.
let bogoCheckoutState = {
 loading: false,
 settings: null,
 quote: null,
 quoteMode: null,
 primaryItemId: null,
 freeItemId: null,
 gifts: [],
 error: '',
 requestId: 0,
};
// MOVE THESE TWO LINES HERE (TO THE TOP VARIABLES AREA):
let wishlist = readStoredJson('bs_wishlist', []);
let compareList = readStoredJson('bs_compare', []);
const analyticsSessionId = appStorage.getItem('bs_analytics_session') || ('sess_' + Date.now() + '_' + Math.random().toString(36).slice(2));
appStorage.setItem('bs_analytics_session', analyticsSessionId);

function cacheKey(name, params = {}) {
 return `${name}:${JSON.stringify(params)}`;
}

function getCachedData(key) {
 const hit = appCache.get(key);
 if (!hit || Date.now() - hit.time > CACHE_TTL_MS) return null;
 return hit.data;
}

function setCachedData(key, data) {
 appCache.set(key, { data, time: Date.now() });
 return data;
}

function writeConsentCookie(value) {
 const secure = location.protocol === 'https:' ? '; Secure' : '';
 document.cookie = `bs_cookie_consent=${encodeURIComponent(value)}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
}

function getCookieConsent() {
 return appStorage.getItem('bs_cookie_consent') || '';
}

function showCookieConsent() {
 const banner = document.getElementById('cookie-consent');
 if (!banner || getCookieConsent()) return;
 banner.classList.remove('hidden');
}

function setCookieConsent(value = 'essential') {
 const choice = value === 'accepted' ? 'accepted' : 'essential';
 appStorage.setItem('bs_cookie_consent', choice);
 appStorage.setItem('bs_cookie_consent_at', new Date().toISOString());
 writeConsentCookie(choice);
 document.getElementById('cookie-consent')?.classList.add('hidden');
 if (choice === 'accepted') toast('Cookies Accepted', 'Your marketplace preferences will be remembered.', 'success', 3500);
 else toast('Essential Cookies Only', 'Only login, cart, and security storage will be used.', 'info', 3500);
}

async function refreshStaleServiceWorkerData() {
 if (!('serviceWorker' in navigator)) return false;
 const versionKey = 'bs_sw_app_version';
 const reloadedKey = `bs_sw_reloaded_${SERVICE_WORKER_APP_VERSION}`;
 if (appStorage.getItem(versionKey) === SERVICE_WORKER_APP_VERSION) return false;

 try {
  appStorage.setItem(versionKey, SERVICE_WORKER_APP_VERSION);
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map(reg => reg.unregister().catch(() => false)));

  if ('caches' in window) {
  const cacheNames = await caches.keys();
  await Promise.all(cacheNames.map(name => caches.delete(name).catch(() => false)));
  }

  if (!appSessionStorage.getItem(reloadedKey) && document.visibilityState !== 'hidden') {
  appSessionStorage.setItem(reloadedKey, '1');
  location.reload();
  return true;
  }
  } catch (error) {
   console.warn('[PUSH ENGINE] Automatic service worker cleanup failed:', error.message || error);
  }
 return false;
}

function clearCacheByPrefix(prefix) {
 [...appCache.keys()].forEach(key => {
  if (key.startsWith(prefix)) appCache.delete(key);
 });
}

async function runSelectWithColumnFallback(table, columns, configure) {
 initSupabaseClient();
 if (!db || typeof db.from !== 'function') {
  throw new Error('Database connection unavailable. Please check Supabase configuration.');
 }
 let remaining = [...columns];
 let lastError = null;
 while (remaining.length) {
  const relation = remaining.join(',');
  const builder = configure(db.from(table).select(relation), relation);
  const { data, error, count } = await builder;
  if (!error) return { data, count };
  lastError = error;
  const col = missingColumn(error);
  if (!col || !remaining.includes(col)) break;
  remaining = remaining.filter(item => item !== col);
 }
 throw lastError || new Error(`Could not load ${table}`);
}

/**
 * Loads a profile. Other users' profiles use public columns only; the signed-in
 * user's own profile (includePrivate) also merges their payout details.
 */
async function fetchProfileById(id, method = 'maybeSingle', { includePrivate = false } = {}) {
 const columns = includePrivate ? PROFILE_COLUMNS : PUBLIC_PROFILE_COLUMNS;
 const result = await runSelectWithColumnFallback('profiles', columns, q => q.eq('id', id)[method]());
 const profile = result.data || null;
 if (profile && includePrivate) Object.assign(profile, await fetchOwnPrivateProfile(id));
 return profile;
}

const OWN_PRIVATE_PROFILE_FIELDS = ['bank_name', 'account_number', 'account_name', 'paystack_key', 'notif_email'];

/** The signed-in user's payout details. Only the owner can read these. */
async function fetchOwnPrivateProfile(id) {
 try {
  const { data, error } = await db.rpc('get_my_private_profile');
  if (!error) return data && typeof data === 'object' ? data : {};
  // Before the privacy migration is applied the function does not exist yet,
  // and the columns are still readable directly.
  if (!/get_my_private_profile|PGRST202|function/i.test(`${error.code || ''} ${error.message || ''}`)) throw error;
  const legacy = await runSelectWithColumnFallback('profiles', OWN_PRIVATE_PROFILE_FIELDS, q => q.eq('id', id).maybeSingle());
  return legacy.data || {};
 } catch (error) {
  console.warn('Private profile details unavailable:', error?.message || error);
  return {};
 }
}

async function fetchProductRows(configure) {
 try {
  return await runSelectWithColumnFallback('products', PRODUCT_LIST_COLUMNS, configure);
 } catch (fullError) {
  console.warn('Product list fell back to minimal columns:', fullError);
  return runSelectWithColumnFallback('products', PRODUCT_MINIMAL_COLUMNS, configure);
 }
}

async function hydrateProductProfiles(rows = []) {
 if (!rows.length || rows.some(row => row?.profiles)) return rows;
 const sellerIds = [...new Set(rows.map(row => row?.seller_id).filter(Boolean))];
 if (!sellerIds.length) return rows;
 try {
  const { data: profiles = [] } = await runSelectWithColumnFallback('profiles', PRODUCT_PROFILE_HYDRATE_COLUMNS, q => q.in('id', sellerIds));
  const profilesById = new Map(profiles.map(profile => [profile.id, profile]));
  return rows.map(row => ({ ...row, profiles: profilesById.get(row.seller_id) || null }));
 } catch (error) {
  console.warn('Seller profile hydration skipped:', error);
  return rows;
 }
}

function revealView(el, display = 'block') {
 if (!el) return;
 window.bsAppViewActive = true;
 el.classList.remove('hidden', 'page-enter');
 el.style.setProperty('display', display, 'important');
 void el.offsetWidth;
 el.classList.add('page-enter');
}

async function postAiRequest(body, endpoints = []) {
 const session = (await db.auth.getSession()).data.session;
 const token = session?.access_token || SB_KEY;
 const headers = {
 'Content-Type': 'application/json',
 apikey: SB_KEY,
 Authorization: `Bearer ${token}`,
 };

 const uniqueEndpoints = [...new Set(endpoints.filter(Boolean))];
 let lastError = null;
 for (const endpoint of uniqueEndpoints) {
 try {
 const res = await fetch(endpoint, {
 method: 'POST',
 headers,
 body: JSON.stringify(body),
 });
 const data = await res.json().catch(() => ({}));
 if (!res.ok) throw new Error(data.error || `AI endpoint failed (${res.status})`);
 if (data.reply) return data;
 lastError = new Error('AI endpoint returned an empty reply');
 } catch (error) {
 lastError = error;
 console.warn('AI endpoint failed:', endpoint, error);
 }
 }
 throw lastError || new Error('AI endpoint unavailable');
}

function getAiEndpoints(primaryName = 'smooth-handler') {
 const configured = typeof CLAUDE_EDGE_URL !== 'undefined' ? CLAUDE_EDGE_URL : '';
 return [
 configured,
 `${EDGE_URL}/${primaryName}`,
 `${EDGE_URL}/smooth-handler`,
 `${EDGE_URL}/chat-bot-handler`,
 ];
}

/** Call a deployed Edge Function securely with the user's JWT */
async function callEdge(fnName, body) {
 const session = (await db.auth.getSession()).data.session;
 const token = session?.access_token;
 if (!token) throw new Error('Not authenticated');

 const res = await fetch(`${EDGE_URL}/${fnName}`, {
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 'Authorization': `Bearer ${token}`,
 'apikey': SB_KEY
 },
 body: JSON.stringify(withTeamStore(fnName, body))
 });

 const data = await res.json();
 if (!res.ok) throw new Error(data.error || `${fnName} failed (${res.status})`);
 return data;
}

// Team members work on the store they picked; these functions get its id.
function withTeamStore(fnName, body) {
 if (!sellerStoreContext || !TEAM_STORE_FUNCTIONS.has(fnName) || !body || typeof body !== 'object' || body.store_id !== undefined) return body;
 return { ...body, store_id: sellerStoreContext.id };
}

function getAdminEmails() {
 const configured = typeof ADMIN_EMAILS !== 'undefined' && Array.isArray(ADMIN_EMAILS)
 ? ADMIN_EMAILS
 : (typeof ADMIN_EMAIL !== 'undefined' ? [ADMIN_EMAIL] : []);
 return configured.map(email => String(email || '').trim().toLowerCase()).filter(Boolean);
}

function isAdminEmail(email = currentUser?.email) {
 return getAdminEmails().includes(String(email || '').trim().toLowerCase());
}

function isPlatformProfile(profile = {}) {
 const role = String(profile?.role || '').toLowerCase();
 const email = String(profile?.email || profile?.user_email || '').trim().toLowerCase();
 const accountType = String(profile?.accounts || '').toLowerCase();
 return role === 'admin'
 || accountType === 'admin'
 || profile?.is_platform_store === true
 || profile?.store_type === 'platform'
 || isAdminEmail(email);
}

function isPlatformProduct(product = {}) {
 return product?.is_platform_store === true
 || product?.store_type === 'platform'
 || isPlatformProfile(product?.profiles || product?.seller || {});
}

function getPlatformStoreLabel(profile = {}) {
 if (isPlatformProfile(profile)) return 'BUYSELL Platform Store';
 return profile?.store_name || profile?.name || 'Seller';
}

function updatePlatformSellerDashboardChrome() {
 const isPlatform = isPlatformProfile(currentUser?.profile || {});
 document.body.classList.toggle('platform-seller-mode', isPlatform);

 const sidebarSub = document.querySelector('.dash-sidebar-head .sub');
 const title = document.getElementById('dash-overview-title');
 const sub = document.getElementById('dash-overview-sub');
 const notice = document.getElementById('platform-store-notice');
 const addTitle = document.getElementById('dash-add-product-title');
 const adPrice = document.getElementById('ad-price-label');
 const adCopy = document.getElementById('ad-pricing-copy');
 const adPlacement = document.getElementById('ad-placement-copy');
 const adButton = document.getElementById('ad-pay-btn');

 if (sidebarSub) sidebarSub.textContent = isPlatform ? 'Platform Store' : 'Seller Dashboard';
 if (title) title.textContent = isPlatform ? 'Platform Store Dashboard' : 'Dashboard Overview';
 if (sub) sub.textContent = isPlatform
 ? 'Manage official BUYSELL listings buyers will recognize as Platform Store products.'
 : "Welcome back! Here's your store at a glance.";
 if (notice) notice.classList.toggle('hidden', !isPlatform);
 if (addTitle) addTitle.textContent = isPlatform ? 'Add Platform Product' : 'Add New Product';
 if (adPrice) adPrice.textContent = isPlatform ? 'Free' : '₦5,000';
 if (adCopy) adCopy.textContent = isPlatform ? 'Admin advertisements are free and can go live immediately for 30 days.' : 'Upload a 30-second video or an image. ₦5,000 for 30 days of premium visibility.';
 if (adPlacement) adPlacement.textContent = isPlatform ? '30 days placement, no payment needed for admin' : '30 days placement after admin approval';
 if (adButton) adButton.innerHTML = isPlatform ? '<i class="fa-solid fa-shield-halved"></i> Publish Free Admin Ad' : '<i class="fa-solid fa-credit-card"></i> Pay & Submit Ad';
}

async function trackAnalytics(event) {
 try {
 const session = (await db.auth.getSession()).data.session;
 await fetch(`${EDGE_URL}/track-analytics`, {
 method: 'POST',
 headers: {
 'Content-Type': 'application/json',
 apikey: SB_KEY,
 Authorization: `Bearer ${session?.access_token || SB_KEY}`,
 },
 body: JSON.stringify({ ...event, session_id: analyticsSessionId }),
 });
 } catch (error) {
 console.warn('Analytics tracking failed:', error);
 }
}

// SAFE SUPABASE INITIALIZATION & VARIABLES
function getSupabaseConfig() {
 const cfg = (typeof window !== 'undefined' && window.BUYSELL_CONFIG) || {};
 const url = (typeof window !== 'undefined' && window.SB_URL) || (typeof SB_URL !== 'undefined' ? SB_URL : '') || cfg.SB_URL || '';
 const key = (typeof window !== 'undefined' && window.SB_KEY) || (typeof SB_KEY !== 'undefined' ? SB_KEY : '') || cfg.SB_KEY || '';
 return { url: String(url || '').trim(), key: String(key || '').trim() };
}

function initSupabaseClient() {
 if (typeof window === 'undefined') return null;
 if (window.supabaseClient && window.supabaseClient.auth) {
  db = window.supabaseClient;
  supabase = window.supabaseClient;
  window.db = window.supabaseClient;
  window.supabaseAppClient = window.supabaseClient;
  return window.supabaseClient;
 }

 const { url, key } = getSupabaseConfig();
 if (window.supabase && typeof window.supabase.createClient === 'function' && url && key) {
  try {
   window.supabaseClient = window.supabase.createClient(url, key, {
    auth: {
     persistSession: true,
     autoRefreshToken: true,
     detectSessionInUrl: true,
     storage: appStorage
    }
   });
   db = window.supabaseClient;
   supabase = window.supabaseClient;
   window.db = window.supabaseClient;
   window.supabaseAppClient = window.supabaseClient;
   return window.supabaseClient;
  } catch (err) {
   console.error('Supabase client initialization failed:', err);
  }
 }

 db = window.supabaseClient || window.db || null;
 supabase = window.supabaseClient || window.supabase || null;
 return db;
}

initSupabaseClient();

// There is one source of truth for authentication.  A page can safely ask for the
// current user while Supabase restores its persisted session, without briefly
// treating an already signed-in visitor as a guest.
let ensureCurrentUserPromise = null;
let authBootstrapComplete = false;
let authHydrationPromise = null;
let authHydratingUserId = '';
let authEventQueue = Promise.resolve();
let authStateSubscription = null;
let authModalDeferred = false;

async function hydrateAuthenticatedUser(user, options = {}) {
 if (!user) return null;

 if (currentUser?.id === user.id && currentUser.profile && !options.force) {
  currentUser = { ...currentUser, ...user, profile: currentUser.profile };
  if (typeof updateNavForUser === 'function') updateNavForUser();
  return currentUser;
 }

 if (authHydrationPromise && authHydratingUserId === user.id) return authHydrationPromise;

 authHydratingUserId = user.id;
 authHydrationPromise = Promise.resolve(onAuthSuccess(user, options)).finally(() => {
  authHydrationPromise = null;
  authHydratingUserId = '';
 });
 return authHydrationPromise;
}

function syncAuthenticationNavigation() {
 const signedIn = Boolean(currentUser);
 document.body?.classList.toggle('is-authenticated', signedIn);
 const navAuthButtons = document.getElementById('nav-auth-btns');
 const navUserButtons = document.getElementById('nav-user-btns');

 if (signedIn) {
  navAuthButtons?.classList.add('hidden');
  navUserButtons?.classList.remove('hidden');
  ensureNavLogoutButton();
 } else {
  navAuthButtons?.classList.remove('hidden');
  navUserButtons?.classList.add('hidden');
 }
}
window.syncAuthenticationNavigation = syncAuthenticationNavigation;

function clearAuthenticatedSessionUi() {
 teardownNotificationCenter();
 resetChatState();
 if (messageChannel && db?.removeChannel) {
  db.removeChannel(messageChannel);
  messageChannel = null;
 }
 if (presenceHeartbeatTimer) {
  clearInterval(presenceHeartbeatTimer);
  presenceHeartbeatTimer = null;
 }
 currentUser = null;
 currentRole = 'buyer';
 currentChatPartner = null;
 currentChatProductId = null;
 sellerStoreContext = null;
 teamStores = [];
 teamInviteNoted = false;
 syncAuthenticationNavigation();
 if (typeof updateInboxCount === 'function') updateInboxCount();
}

async function restoreAuthSession() {
 if (currentUser?.id && currentUser.profile) return currentUser;
 if (ensureCurrentUserPromise) return ensureCurrentUserPromise;
 const isGoogleOAuthCallback = hasPendingGoogleOAuthCallback();
 if (isGoogleOAuthCallback) googleOAuthCallbackPending = true;

 ensureCurrentUserPromise = (async () => {
  try {
    // The React shell creates BUYSELL_AUTH before this classic runtime loads.
    // Never treat a synchronous/null client read as a sign-out while the SDK is
    // still restoring persisted storage.
    const auth = window.BUYSELL_AUTH;
    const session = auth?.getSession
     ? await auth.getSession()
     : (await (initSupabaseClient() || supabase || window.supabaseClient || window.supabase || db)?.auth?.getSession?.())?.data?.session;
    if (session?.user) await hydrateAuthenticatedUser(session.user);
  } catch (err) {
   console.warn('Unable to restore the saved session:', err);
  } finally {
   authBootstrapComplete = true;
  }
  return currentUser;
 })().finally(() => {
  ensureCurrentUserPromise = null;
 });
 return ensureCurrentUserPromise;
}

async function ensureCurrentUser() {
 if (currentUser?.id && currentUser.profile) return currentUser;
 return restoreAuthSession();
}
window.ensureCurrentUser = ensureCurrentUser;

async function routeAfterAuthRestore({ resumeGoogleReturn = false } = {}) {
 // The legacy runtime remains loaded while React is showing a product page.
 // Do not let background auth events try to repaint marketplace-only elements.
 if (!document.getElementById('buyer-view') && !document.getElementById('seller-dashboard')) return;
 // Supabase can briefly report an empty initial session while it exchanges an
 // OAuth code. Keep the saved destination intact until the real session arrives.
 if (!currentUser && hasPendingGoogleOAuthCallback()) return;
 if (resumeGoogleReturn || googleOAuthCallbackPending) {
  const savedRoute = consumeGoogleOAuthReturnRoute();
  googleOAuthCallbackPending = false;
  if (savedRoute) {
   const currentRoute = `${window.location.pathname}${window.location.search}${window.location.hash}`;
   if (savedRoute !== currentRoute && window.history?.replaceState) {
    window.history.replaceState({ view: 'shop', oauth: 'google' }, document.title, savedRoute);
   }
  }
 }
 if (typeof processInboundChatRedirects === 'function') processInboundChatRedirects();
 if (hasAppRouteParams()) {
  await continueUrlRoute();
  return;
 }
 if (appStorage.getItem('bs_manual_navigation_pass') || hasAuthRedirectParams()) {
  continuePendingEntry();
  return;
 }
 showBuyerView();
}

async function installAuthStateListener() {
 const client = initSupabaseClient() || supabase || db;
 if (authStateSubscription) return;

 const syncAuthState = (event, session) => {
  authEventQueue = authEventQueue.catch(() => {}).then(async () => {
   const isGoogleOAuthCallback = googleOAuthCallbackPending || hasPendingGoogleOAuthCallback();
   if (isGoogleOAuthCallback) googleOAuthCallbackPending = true;
   const oauthCallbackError = getOAuthCallbackError();
   if (!session?.user && isGoogleOAuthCallback && oauthCallbackError) {
    authBootstrapComplete = true;
    clearGoogleOAuthAttempt();
    clearAuthenticatedSessionUi();
    if (document.getElementById('buyer-view') || document.getElementById('seller-dashboard')) {
     cleanAuthUrlParams();
     showBuyerView();
     toast('Google Sign In Failed', oauthCallbackError, 'warn', 7000);
    }
    return;
   }
   if (session?.user) {
    if ((event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && currentUser?.id === session.user.id) {
     currentUser = { ...currentUser, ...session.user, profile: currentUser.profile };
     authBootstrapComplete = true;
     return;
    }
    await hydrateAuthenticatedUser(session.user, { countLogin: event === 'SIGNED_IN' });
    authBootstrapComplete = true;
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') {
     await routeAfterAuthRestore({ resumeGoogleReturn: isGoogleOAuthCallback });
    }
    return;
   }

   authBootstrapComplete = true;
   if (event === 'SIGNED_OUT') {
    clearAuthenticatedSessionUi();
    await routeAfterAuthRestore();
   } else if (event === 'INITIAL_SESSION') {
    await routeAfterAuthRestore();
   }
  }).catch((error) => console.warn('Auth state sync failed:', error));
 };

 const auth = window.BUYSELL_AUTH;
 if (auth?.onAuthStateChange) {
  authStateSubscription = 'installing';
  authStateSubscription = await auth.onAuthStateChange(syncAuthState) || true;
  return;
 }
 if (!client?.auth || typeof client.auth.onAuthStateChange !== 'function') return;
 const registration = client.auth.onAuthStateChange(syncAuthState);
 authStateSubscription = registration?.data?.subscription || true;
}

installAuthStateListener().catch(error => console.warn('Could not install auth state listener:', error));
function processInboundChatRedirects() {
 const urlParameters = new URLSearchParams(window.location.search);
 const targetChatPartnerId = urlParameters.get('chat');
 const targetProductId = urlParameters.get('product'); // ' Captures optional product context
 
 // Make sure we have a valid chat parameter and a logged-in user
 if (targetChatPartnerId && currentUser) {
 console.log('[INBOUND ROUTER] Direct chat intercept parameter caught. Partner ID:', targetChatPartnerId);
 
 // Clear URL parameters cleanly so reloading the window doesn't keep opening the popup loop
 const cleanUrl = new URL(window.location.href);
 cleanUrl.searchParams.delete('chat');
 if (!cleanUrl.searchParams.get('view')) cleanUrl.searchParams.set('view', 'shop');
 window.history.replaceState({}, document.title, `${cleanUrl.pathname}${cleanUrl.search}`);
 
 // Fetch user profile properties asynchronously out of database and toggle UI focus layout panels
 db.from('profiles')
 .select('name')
 .eq('id', targetChatPartnerId)
 .maybeSingle()
 .then(({ data: partner }) => {
 const companionName = partner ? partner.name : 'Verified Merchant';
 
 // Invoke your app's native messaging modal handler with the optional product context passed along!
 openConversation(targetChatPartnerId, companionName, targetProductId); 
 });
 }
}
// ====================================================
// STATE
// ====================================================

// ====================================================
// PWA PUSH NOTIFICATION ENGINE INITIALIZATION
// ====================================================


// ====================================================
// TOAST
// ====================================================
const TOAST_MAX_VISIBLE = 3;
const TOAST_MAX_TITLE_LENGTH = 72;
const TOAST_MAX_MESSAGE_LENGTH = 180;

function compactToastText(value, maxLength) {
 const text = String(value ?? '').replace(/\s+/g, ' ').trim();
 if (text.length <= maxLength) return text;
 return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function toast(title, msg='', type='success', dur=3500) {
 let tc = document.getElementById('toast-container');
 
 // AUTOMATIC FALLBACK GUARD: If the HTML div isn't parsed yet, build it dynamically!
 if (!tc) {
 tc = document.createElement('div');
 tc.id = 'toast-container';
 document.body.appendChild(tc);
 }

 const el = document.createElement('div');
 el.className = `toast-item ${type}`;
 const compactTitle = compactToastText(title, TOAST_MAX_TITLE_LENGTH);
 const compactMessage = compactToastText(msg, TOAST_MAX_MESSAGE_LENGTH);
 const duration = Math.min(Math.max(Number(dur) || 3500, 1600), 6000);
 
 const icons = {
 success: 'fa-check-circle',
 error: 'fa-exclamation-triangle',
 info: 'fa-info-circle',
 warn: 'fa-exclamation-circle'
 };
 
 const cols = {
 success: 'var(--green)',
 error: 'var(--danger)',
 info: 'var(--blue)',
 warn: 'var(--gold)'
 };
 
 el.innerHTML = `
  <i class="fa-solid ${icons[type] || icons.info}" style="color:${cols[type] || cols.info};font-size:1.1rem;flex-shrink:0"></i>
  <div class="ti">
  <div class="ti-title">${escHtml(compactTitle)}</div>
  ${compactMessage ? `<div class="ti-msg">${escHtml(compactMessage)}</div>` : ''}
  </div>
  <button type="button" aria-label="Dismiss notification" onclick="this.parentElement.remove()" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:.85rem;flex-shrink:0">
  <i class="fa-solid fa-times"></i>
  </button>
  `;
 while (tc.children.length >= TOAST_MAX_VISIBLE) tc.firstElementChild?.remove();
 tc.appendChild(el);
 setTimeout(() => {
  el.classList.add('exiting');
  setTimeout(() => el.remove(), 300);
 }, duration);
}

// ====================================================
// MODAL HELPERS
// ====================================================
const PAGE_SURFACE_IDS = new Set(['cart-modal', 'checkout-modal', 'inbox-modal', 'message-modal']);
let activePageSurface = '';

function setSurfaceRoute(page, historyMode = 'auto') {
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'shop');
  if (page) url.searchParams.set('page', page);
  else url.searchParams.delete('page');
  url.searchParams.delete('cart');
  url.searchParams.delete('checkout');
  const current = new URL(window.location.href);
  const routeAlreadyMatches =
   current.searchParams.get('view') === 'shop' &&
   current.searchParams.get('page') === (page || null) &&
   !current.searchParams.has('cart') &&
   !current.searchParams.has('checkout');
  const replace = historyMode === 'replace' || routeAlreadyMatches;
  if (window.history?.[replace ? 'replaceState' : 'pushState']) {
   history[replace ? 'replaceState' : 'pushState'](
    { page: page || 'shop', view: 'shop' },
    document.title,
    `${url.pathname}${url.search}${url.hash}`
   );
  }
}

function clearPageSurfaceRoute() {
 const url = new URL(window.location.href);
 url.searchParams.delete('page');
 url.searchParams.delete('cart');
 url.searchParams.delete('checkout');
 if (!url.searchParams.get('view')) url.searchParams.set('view', 'shop');
 if (window.history?.replaceState) {
  history.replaceState({ view: url.searchParams.get('view') || 'shop' }, '', `${url.pathname}${url.search}${url.hash}`);
 }
}

function preparePageSurface(id, page, historyMode = 'auto') {
 PAGE_SURFACE_IDS.forEach(surfaceId => {
  if (surfaceId !== id) document.getElementById(surfaceId)?.classList.remove('app-page-surface', 'cart-page-surface', 'checkout-page-surface', 'messages-page-surface', 'conversation-page-surface', 'open');
 });
 const surface = document.getElementById(id);
 if (!surface) return;
 surface.classList.add('app-page-surface');
 surface.classList.toggle('cart-page-surface', page === 'cart');
 surface.classList.toggle('checkout-page-surface', page === 'checkout');
 surface.classList.toggle('messages-page-surface', page === 'messages');
 surface.classList.toggle('conversation-page-surface', page === 'conversation');
 activePageSurface = id;
 document.body.classList.add('surface-page-open');
  setSurfaceRoute(page === 'conversation' ? 'messages' : page, historyMode);
}

function showModal(id, options = {}) {
 if (id === 'auth-modal' && !currentUser && !authBootstrapComplete) {
  // Do not let a route transition flash the sign-in modal while Supabase is
  // still reading a persisted session from storage.
  if (!authModalDeferred) {
   authModalDeferred = true;
   ensureCurrentUser().catch(() => null).finally(() => {
    authModalDeferred = false;
    if (!currentUser) showModal('auth-modal', options);
   });
  }
  return;
 }
 const m = document.getElementById(id);
 if(m){
  if (id === 'auth-modal') {
   if (currentUser) {
    console.log('User already signed in. Suppressing auth-modal.');
    return;
   }
   const coM = document.getElementById('checkout-modal');
   if (coM) {
    coM.classList.remove('open', 'app-page-surface', 'checkout-page-surface');
   }
  }
  if (id === 'checkout-modal') {
   const authM = document.getElementById('auth-modal');
   if (authM) {
    authM.classList.remove('open');
   }
  }
  if (options.page) preparePageSurface(id, options.page, options.historyMode);
  m.classList.add('open');
  document.body.classList.add('modal-open');
 }
}

function cleanAuthUrlParams() {
 if (!window.history?.replaceState) return;
 try {
  const url = new URL(window.location.href);
  let changed = false;
  ['entry', 'mode', 'code', 'state', 'error', 'error_code', 'error_description'].forEach(param => {
   if (url.searchParams.has(param)) {
    url.searchParams.delete(param);
    changed = true;
   }
  });
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  if (['access_token', 'refresh_token', 'provider_token'].some(param => hashParams.has(param))) {
   url.hash = '';
   changed = true;
  }
  if (!url.searchParams.get('view') && (url.pathname === '/' || url.pathname.endsWith('index.html'))) {
   url.searchParams.set('view', 'shop');
   changed = true;
  }
  if (changed) {
   window.history.replaceState({ view: url.searchParams.get('view') || 'shop' }, document.title, `${url.pathname}${url.search}${url.hash}`);
  }
 } catch (err) {
  console.warn('Could not clean auth URL params:', err);
 }
}

function closeModal(id) {
 const m = document.getElementById(id);
 if (id === 'message-modal') leaveTypingChannel();
 if(m){
  const wasPageSurface = m.classList.contains('app-page-surface');
  m.classList.remove('open', 'app-page-surface', 'cart-page-surface', 'checkout-page-surface', 'messages-page-surface', 'conversation-page-surface');
  if (wasPageSurface && activePageSurface === id) {
   activePageSurface = '';
   document.body.classList.remove('surface-page-open');
   clearPageSurfaceRoute();
  }
  if (id === 'auth-modal') {
   cleanAuthUrlParams();
  }
  if (!document.querySelector('.modal-overlay.open')) document.body.classList.remove('modal-open');
 }
}
document.querySelectorAll('.modal-overlay').forEach(m => m.addEventListener('click', e => { if(e.target===m) closeModal(m.id); }));

window.addEventListener('popstate', () => {
  const params = new URLSearchParams(window.location.search);
  const page = params.get('page');
  const isCart = params.get('cart') === 'open';
  const isCheckout = params.get('checkout') === 'open';
  // Keep the visible surface in sync with browser navigation.  In particular,
  // do not leave checkout visible after Back has returned to the marketplace.
  if (page === 'checkout' || isCheckout) {
   startCheckout({ restoring: true, historyMode: 'replace' }).catch(error => console.warn('Could not restore checkout:', error));
  } else if (page === 'cart' || isCart) {
   openCart({ page: true, historyMode: 'replace' });
  }
  if (!page && !isCart && !isCheckout && activePageSurface) {
  const currentSurface = activePageSurface;
  activePageSurface = '';
  document.body.classList.remove('surface-page-open');
  const m = document.getElementById(currentSurface);
  if (m) {
   m.classList.remove('open', 'app-page-surface', 'cart-page-surface', 'checkout-page-surface', 'messages-page-surface', 'conversation-page-surface');
  }
  if (!document.querySelector('.modal-overlay.open')) document.body.classList.remove('modal-open');
 }
 const authModal = document.getElementById('auth-modal');
 if (authModal && authModal.classList.contains('open')) {
  closeModal('auth-modal');
 }
});

function hideAccountPage() {
 const accountView = document.getElementById('account-view');
 if (accountView) {
 accountView.classList.add('hidden');
 accountView.style.setProperty('display', 'none', 'important');
 }
}

function showAccountPage() {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 previousAppView = currentRole === 'seller' ? 'seller' : 'buyer';
 const accountView = document.getElementById('account-view');
 const buyerView = document.getElementById('buyer-view');
 const sellerDash = document.getElementById('seller-dashboard');
 const storefrontView = document.getElementById('storefront-view');
 const adminPortal = document.getElementById('admin-portal-view');
 const mainNav = document.getElementById('main-nav');

 if (mainNav) mainNav.style.setProperty('display', 'block', 'important');
 [buyerView, sellerDash, storefrontView, adminPortal].forEach(el => {
 if (!el) return;
 el.classList.add('hidden');
 el.style.setProperty('display', 'none', 'important');
 });
 revealView(accountView);
 document.body.classList.remove('in-seller');
 document.getElementById('account-page-name').textContent = currentUser.profile?.name || currentUser.email || 'BUYSELL User';
 document.getElementById('account-page-email').textContent = currentUser.email || 'Manage your BUYSELL profile and privacy choices.';
 document.getElementById('account-page-role').textContent = profileEntryRole(currentUser.profile).replace('_', ' ');
}

function returnToPreviousAppView() {
 hideAccountPage();
 if (previousAppView === 'seller') showSellerDashboard();
 else showBuyerView();
}

// ====================================================
// AUTH
// ====================================================
function normalizeEntryRole(role) {
 return ['buyer', 'seller', 'both', 'service_provider'].includes(role) ? role : 'buyer';
}

function setPendingEntryRole(role) {
 pendingEntryRole = normalizeEntryRole(role);
 appStorage.setItem('bs_entry_role', pendingEntryRole);
 return pendingEntryRole;
}

function getPendingEntryRole() {
 return normalizeEntryRole(pendingEntryRole || appStorage.getItem('bs_entry_role') || 'buyer');
}

function clearPendingEntryRole() {
 pendingEntryRole = '';
 appStorage.removeItem('bs_entry_role');
}

function updateAuthPanelCopy(mode) {
 const role = getPendingEntryRole();
 const title = document.getElementById('auth-panel-title');
 const subtitle = document.getElementById('auth-panel-subtitle');
 if (!title || !subtitle) return;

 const isSignup = mode === 'signup';
 const copy = {
 buyer: {
 title: isSignup ? 'Create your buyer account' : 'Buyer sign in',
 subtitle: isSignup ? 'Join BUYSELL Nigeria to save carts, track orders, and message sellers.' : 'Sign in to continue shopping the marketplace.',
 },
 seller: {
 title: isSignup ? 'Open your seller store' : 'Seller sign in',
 subtitle: isSignup ? 'Create your store account and start your free first month.' : 'Sign in to continue to your seller dashboard.',
 },
 both: {
 title: isSignup ? 'Create buyer and seller access' : 'Sign in to your account',
 subtitle: isSignup ? 'Shop products and manage your own store from one BUYSELL account.' : 'Sign in to continue to your marketplace account.',
 },
 service_provider: {
 title: isSignup ? 'Create service provider access' : 'Service provider sign in',
 subtitle: isSignup ? 'Create an account to offer services and connect with local clients.' : 'Sign in to continue to your service dashboard.',
 },
 };

 title.textContent = copy[role]?.title || copy.buyer.title;
 subtitle.textContent = copy[role]?.subtitle || copy.buyer.subtitle;
}

function openEntryAuth(role = 'buyer', mode = 'login') {
 setPendingEntryRole(role);
 showModal('auth-modal');
 toggleAuth(mode);
}

function profileHasSellerAccess(profile = currentUser?.profile) {
 const role = profile?.role;
 const accounts = profile?.accounts;
 return role === 'seller' || role === 'admin' || role === 'both' || role === 'service_provider' || accounts === 'seller' || accounts === 'both' || accounts === 'service_provider' || !!profile?.seller_access_category;
}

// Team Access: stores the signed-in user was added to by their owners
// (public.buysell_my_stores). The seller dashboard works on one store at a
// time: the user's own, or the team store they picked. The server checks the
// role on every request (public.buysell_store_role), so this only decides what
// to show.
let teamStores = [];
let sellerStoreContext = null; // { id, name, logo, role } while working on a team store
let teamInviteNoted = false;
const TEAM_STORE_KEY = 'bs_team_store';
// Seller functions that work on the store sent as store_id.
const TEAM_STORE_FUNCTIONS = new Set(['manage-product', 'manage-coupon', 'seller-analytics']);

async function loadTeamStores() {
 try {
  const { data, error } = await db.rpc('buysell_my_stores');
  if (error) throw error;
  teamStores = (data || []).map(row => ({
   id: row.store_id,
   name: row.store_name || 'Store',
   logo: row.logo_url || '',
   role: normalizeTeamRole(row.role),
   invitedEmail: row.invited_email || '',
   verified: row.google_verified === true,
  }));
 } catch (error) {
  console.info('Team stores unavailable:', error.message || error);
  teamStores = [];
 }
 return teamStores;
}

function sellerStoreId() {
 return sellerStoreContext?.id || currentUser?.id || null;
}

function isTeamStore() {
 return Boolean(sellerStoreContext);
}

// Opens the store picked last time, else the user's own store, else the first
// team store they can work on.
function chooseSellerStore() {
 const usable = teamStores.filter(store => store.verified);
 const saved = appStorage.getItem(TEAM_STORE_KEY);
 const pick = usable.find(store => store.id === saved) || (currentUser?.ownsStore ? null : usable[0]) || null;
 sellerStoreContext = pick ? { id: pick.id, name: pick.name, logo: pick.logo, role: pick.role } : null;
 if (sellerStoreContext && !currentUser.ownsStore) {
  // Lets someone with no store of their own open the seller dashboard.
  currentUser.profile = { ...(currentUser.profile || {}), role: 'seller', accounts: 'seller', seller_access_category: sellerStoreContext.role };
 }
 return sellerStoreContext;
}

async function setupTeamStores() {
 if (!currentUser) return null;
 if (currentUser.ownsStore === undefined) currentUser.ownsStore = profileHasSellerAccess(currentUser.profile);
 await loadTeamStores();
 const store = chooseSellerStore();
 const waiting = teamStores.find(team => !team.verified);
 if (waiting && !teamInviteNoted) {
  teamInviteNoted = true;
  toast(`${waiting.name} added you to their team`, `To work on it, sign out and sign in with Google using ${waiting.invitedEmail}.`, 'info', 12000);
 }
 return store;
}

function switchSellerStore(storeId) {
 appStorage.setItem(TEAM_STORE_KEY, storeId || '');
 chooseSellerStore();
 if (!sellerStoreContext && !currentUser?.ownsStore) return;
 sellerProductRows = [];
 sellerProductRowsOwner = null;
 showSellerDashboard();
 showDash('overview');
}

async function ensureSellerProfileRole() {
 if (!currentUser?.id) throw new Error('Not authenticated');

 let profile = currentUser.profile || {};
 if (!profile.role && !profile.accounts) {
  const data = await fetchProfileById(currentUser.id, 'maybeSingle', { includePrivate: true });
 if (data) {
 currentUser.profile = data;
 profile = data;
 }
 }

 // A team member works on the owner's store; their own profile is left alone.
 if (isTeamStore()) {
  currentRole = 'seller';
  return true;
 }
 if (!profileHasSellerAccess(profile)) {
  if (await setupTeamStores()) {
   currentRole = 'seller';
   return true;
  }
  throw new Error('Seller account required. Please sign in with a seller account.');
 }
 const legacyAccessPatch = {
  commission_paid: true,
  trial_end: null
 };

 if (profile.is_suspended === true) {
  throw new Error('Seller account suspended. Please contact support.');
 }

 if (profile.role === 'seller' || profile.role === 'admin') {
  if (profile.commission_paid !== true || profile.trial_end) {
  const { data } = await db
  .from('profiles')
  .update(legacyAccessPatch)
  .eq('id', currentUser.id)
  .select(PROFILE_COLUMNS.join(','))
  .maybeSingle();
  currentUser.profile = { ...profile, ...(data || legacyAccessPatch) };
  }
  return true;
 }

 const { data, error } = await db
 .from('profiles')
 .update({ role: 'seller', accounts: profile.accounts || 'seller', ...legacyAccessPatch })
 .eq('id', currentUser.id)
  .select(PROFILE_COLUMNS.join(','))
 .single();

 if (error) throw new Error(error.message || 'Could not confirm seller access');
 currentUser.profile = { ...profile, ...(data || { role: 'seller', accounts: profile.accounts || 'seller', ...legacyAccessPatch }) };
 currentRole = 'seller';
 return true;
}

function profileEntryRole(profile = currentUser?.profile) {
 const role = profile?.role;
 const accounts = profile?.accounts;
 if (role === 'service_provider' || accounts === 'service_provider') return 'service_provider';
 if (role === 'seller' || role === 'admin' || role === 'both' || accounts === 'seller' || accounts === 'both') return 'seller';
 return 'buyer';
}

function hasAuthRedirectParams() {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
  return params.has('code') ||
   params.has('state') ||
   params.has('error') ||
   params.has('error_code') ||
   params.has('error_description') ||
   hashParams.has('access_token') ||
   hashParams.has('refresh_token') ||
   hashParams.has('provider_token');
}

function getOAuthCallbackError() {
 const params = new URLSearchParams(window.location.search);
 const error = params.get('error') || params.get('error_code') || '';
 const description = params.get('error_description') || '';
 if (!error && !description) return '';
 if (/access_denied|cancel/i.test(`${error} ${description}`)) return 'Google sign-in was cancelled. You can try again whenever you are ready.';
 return description || error || 'Google could not complete sign-in. Please try again.';
}

function createGoogleOAuthReturnRoute() {
 try {
  const current = new URL(window.location.href);
  const target = new URL('/', window.location.origin);
  target.searchParams.set('view', 'shop');

  // Carry only application state that belongs to the post-auth route. Auth
  // codes/state are deliberately excluded and are handled by Supabase.
  const returnKeys = ['entry', 'mode', 'dashboard', 'order', 'page', 'checkout', 'cart', 'product', 'store', 'category', 'q', 'sort', 'chat'];
  returnKeys.forEach(key => {
   const value = current.searchParams.get(key);
   if (value) target.searchParams.set(key, value);
  });
  return `${target.pathname}${target.search}${target.hash}`;
 } catch {
  return '/?view=shop';
 }
}

function rememberGoogleOAuthReturnRoute() {
 const route = createGoogleOAuthReturnRoute();
 appSessionStorage.setItem(GOOGLE_OAUTH_RETURN_KEY, JSON.stringify({ route, createdAt: Date.now() }));
 return route;
}

function readGoogleOAuthReturnRoute({ consume = false } = {}) {
 const raw = appSessionStorage.getItem(GOOGLE_OAUTH_RETURN_KEY);
 if (!raw) return '';
 if (consume) appSessionStorage.removeItem(GOOGLE_OAUTH_RETURN_KEY);
 try {
  const saved = JSON.parse(raw);
  if (!saved?.route || Date.now() - Number(saved.createdAt || 0) > GOOGLE_OAUTH_RETURN_MAX_AGE_MS) return '';
  const target = new URL(saved.route, window.location.origin);
  if (target.origin !== window.location.origin || target.pathname !== '/') return '';
  if (!target.searchParams.get('view')) target.searchParams.set('view', 'shop');
  return `${target.pathname}${target.search}${target.hash}`;
 } catch {
  return '';
 }
}

function consumeGoogleOAuthReturnRoute() {
 return readGoogleOAuthReturnRoute({ consume: true });
}

function clearGoogleOAuthAttempt() {
 appSessionStorage.removeItem(GOOGLE_OAUTH_RETURN_KEY);
 appStorage.removeItem('bs_google_profile_hint');
 appStorage.removeItem('bs_manual_navigation_pass');
 googleOAuthCallbackPending = false;
 googleSignInInFlight = false;
}

function hasPendingGoogleOAuthCallback() {
 return Boolean(getOAuthCallbackError() || hasAuthRedirectParams()) && Boolean(readGoogleOAuthReturnRoute());
}

function setGoogleSignInBusy(isBusy) {
 document.querySelectorAll('.auth-google-btn').forEach(button => {
  button.disabled = isBusy;
  button.setAttribute('aria-busy', String(isBusy));
  if (isBusy) {
   button.dataset.originalHtml = button.dataset.originalHtml || button.innerHTML;
  button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Opening Google...';
  } else if (button.dataset.originalHtml) {
   button.innerHTML = button.dataset.originalHtml;
  }
 });
}

function googleAuthErrorMessage(error) {
 const message = String(error?.message || error || '').trim();
 if (/provider.+(not enabled|disabled)|unsupported provider/i.test(message)) {
  return 'Google sign-in is not enabled in Supabase yet. Enable Google under Authentication > Providers.';
 }
 if (/redirect|redirect_to|url.*allow|not allowed/i.test(message)) {
  return `Add ${window.location.origin}/ to Supabase Authentication > URL Configuration, then try again.`;
 }
 return message || 'Google could not start sign-in. Please try again.';
}

function hasAppRouteParams() {
 const params = new URLSearchParams(window.location.search);
 return params.get('view') === 'shop' ||
 params.has('entry') ||
 params.has('mode') ||
 params.get('dashboard') === 'seller' ||
 params.has('product') ||
  params.has('store') ||
  params.has('category') ||
  params.has('chat') ||
  params.has('page') ||
  params.has('checkout') ||
  params.has('cart') ||
  params.has('account');
}

async function continueUrlRoute() {
 const params = new URLSearchParams(window.location.search);
 appStorage.removeItem('bs_manual_navigation_pass');

 const entryRole = params.get('entry');
 const entryMode = params.get('mode') === 'signup' ? 'signup' : 'login';
 if (entryRole) {
  cleanAuthUrlParams();
  if (currentUser) {
   if ((entryRole === 'seller' || entryRole === 'both') && profileHasSellerAccess()) {
    showSellerDashboard();
   } else {
    showBuyerView();
   }
   return;
  }
  showBuyerView();
  openEntryAuth(entryRole, entryMode);
  return;
 }

 if (params.get('dashboard') === 'seller') {
  if (!currentUser) {
   cleanAuthUrlParams();
   showBuyerView();
   openEntryAuth('seller', 'login');
   return;
  }
  if (profileHasSellerAccess()) {
   await showSellerDashboard();
   if (params.has('order')) showDash('orders');
  } else {
   showBuyerView();
   toast('Seller account required', 'Sign in with a seller account to open seller notifications.', 'warn', 6000);
  }
  return;
 }

 showBuyerView();
 if (params.get('account') === 'open') {
  showAccountPage();
  return;
 }
 if (params.get('view') === 'shop') switchBuyerTab?.('shop');
 if (params.has('product') || params.has('store') || params.has('category') || params.has('q') || params.has('chat') || params.has('page') || params.has('checkout') || params.has('cart')) {
  await handleDeepLink();
 }
}

function cleanAuthRedirectUrl() {
  cleanAuthUrlParams();
}

function continuePendingEntry() {
 if (!currentUser) return;
 const requestedRole = getPendingEntryRole();
 const role = requestedRole === 'buyer' ? profileEntryRole() : requestedRole;
 appStorage.removeItem('bs_manual_navigation_pass');
 clearPendingEntryRole();
 cleanAuthRedirectUrl();

 if (role === 'seller' || role === 'both') {
 if (profileHasSellerAccess()) {
 showSellerDashboard();
 } else {
 showBuyerView();
 toast('Seller account required', 'Create or sign in with a seller account to open the seller dashboard.', 'warn', 6000);
 }
 return;
 }

 if (role === 'service_provider' && typeof showServiceDashboard === 'function') {
 showServiceDashboard();
 return;
 }

 showBuyerView();
}

function toggleAuth(mode) {
 const isLogin = mode === 'login';
 const isSignup = mode === 'signup';
 const isForgot = mode === 'forgot';

 // Tab highlights
 document.getElementById('auth-tab-login').classList.toggle('active', isLogin);
 document.getElementById('auth-tab-signup').classList.toggle('active', isSignup);

 // Show/hide panels
 document.getElementById('auth-form').classList.toggle('hidden', isForgot);
 document.getElementById('auth-forgot-panel').classList.toggle('hidden', !isForgot);
 document.getElementById('forgot-link-row').classList.toggle('hidden', !isLogin || isForgot);
 document.getElementById('auth-oauth-panel')?.classList.toggle('hidden', isForgot);

 if (isForgot) {
 // Reset forgot panel to step 1
 document.getElementById('forgot-step-1').classList.remove('hidden');
 document.getElementById('forgot-step-2').classList.add('hidden');
 document.getElementById('forgot-email').value = '';
 return;
 }

 document.getElementById('auth-name-group').classList.toggle('hidden', isLogin);
 document.getElementById('auth-role-group').classList.toggle('hidden', isLogin);
 const selRole = document.querySelector('input[name="auth-role-radio"]:checked')?.value || 'buyer';
 document.getElementById('auth-wa-group').classList.toggle('hidden', isLogin || selRole === 'buyer');
 document.getElementById('auth-terms-group').classList.toggle('hidden', isLogin);
 document.getElementById('auth-btn-text').textContent = isLogin ? 'Sign In' : 'Create Account';
 document.getElementById('auth-password').setAttribute('autocomplete', isLogin ? 'current-password' : 'new-password');
 if (isSignup) selectRole(pendingEntryRole || appStorage.getItem('bs_entry_role') || 'buyer');
 updateAuthPanelCopy(mode);
}

async function uploadToFirstAvailableBucket(buckets, path, file, options = {}, client = db) {
 if (!client?.storage?.from) throw new Error('Upload service is not ready. Please refresh and sign in again.');
 let lastError = null;
 for (const bucket of buckets) {
 const { data, error } = await client.storage.from(bucket).upload(path, file, options);
 if (!error) {
 const { data: urlData } = client.storage.from(bucket).getPublicUrl(data.path);
 return { bucket, path: data.path, publicUrl: sanitizeUrl(urlData?.publicUrl || '') };
 }
 lastError = error;
 }
 throw lastError || new Error('Upload failed');
}

const PAYMENT_PROOF_BUCKET = 'payment-proofs';
// ID photos for seller verification: private, at <user id>/<file>.
const KYC_DOCUMENT_BUCKET = 'kyc-documents';

/** The non-public URL stored for a file in a private bucket (opened through signed URLs). */
function privateStorageObjectUrl(bucket, path) {
 return `${String(window.SB_URL || '').replace(/\/+$/, '')}/storage/v1/object/${bucket}/${path}`;
}

/**
 * Receipts contain bank details, so they go to a private bucket and are stored
 * as a non-public object URL (still HTTPS for server validation). They are
 * opened through short-lived signed URLs. Falls back to the legacy public
 * bucket only if the private bucket has not been created yet.
 */
async function uploadPaymentProof(client, file, ext) {
 const options = { contentType: file.type || undefined, upsert: false };
 const privatePath = `${currentUser.id}/${Date.now()}.${ext}`;
 const { data, error } = await client.storage.from(PAYMENT_PROOF_BUCKET).upload(privatePath, file, options);
 if (!error) return privateStorageObjectUrl(PAYMENT_PROOF_BUCKET, data.path);
 if (!/bucket not found/i.test(error.message || '')) throw error;
 console.warn('Private payment-proofs bucket missing; using the legacy public bucket.');
 const legacy = await uploadToFirstAvailableBucket(['uploads', 'products'], `proofs/${currentUser.id}/${Date.now()}.${ext}`, file, options, client);
 return legacy.publicUrl;
}

function privateStoragePath(bucket, url) {
 const match = String(url || '').match(new RegExp(`/storage/v1/object/${bucket}/(.+)$`));
 return match ? decodeURIComponent(match[1].split('?')[0]) : '';
}

function safeHttpsUrl(url) {
 try {
 const parsed = new URL(String(url || ''));
 return parsed.protocol === 'https:' ? parsed.toString() : '';
 } catch (_) {
 return '';
 }
}

/** Opens a file from a private bucket through a 5-minute signed URL; older public links open as they are. */
async function openPrivateStorageFile(bucket, url, failureTitle) {
 // Open the tab synchronously so popup blockers allow it, then navigate.
 const tab = window.open('', '_blank');
 if (tab) tab.opener = null;
 try {
 const path = privateStoragePath(bucket, url);
 let target = '';
 if (path) {
 const client = await getAuthenticatedMessageClient();
 const { data, error } = await client.storage.from(bucket).createSignedUrl(path, 300);
 if (error) throw error;
 target = data?.signedUrl || '';
 } else {
 target = safeHttpsUrl(url);
 }
 if (!target) throw new Error('This link is not valid.');
 if (tab) tab.location.href = target;
 else window.location.href = target;
 } catch (error) {
 tab?.close();
 toast(failureTitle, error.message || 'Could not open this file.', 'error');
 }
}

function openPaymentProof(url) {
 return openPrivateStorageFile(PAYMENT_PROOF_BUCKET, url, 'Receipt unavailable');
}

function openKycDocument(url) {
 return openPrivateStorageFile(KYC_DOCUMENT_BUCKET, url, 'Document unavailable');
}

/** Upload product or ad media directly to Cloudinary using a short-lived server signature. */
async function uploadProductMediaToCloudinary(file, kind) {
 const signed = await callEdge('cloudinary-sign-upload', { kind });
 const form = new FormData();
 form.append('file', file);
 form.append('api_key', signed.api_key);
 form.append('timestamp', String(signed.timestamp));
 form.append('folder', signed.folder);
 form.append('signature', signed.signature);

 const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloud_name)}/${signed.resource_type}/upload`;
 const response = await fetch(endpoint, { method: 'POST', body: form });
 const data = await response.json().catch(() => ({}));
 if (!response.ok || !data.secure_url) {
  throw new Error(data?.error?.message || 'Cloudinary upload failed.');
 }
 return { url: sanitizeUrl(data.secure_url), publicId: data.public_id || '' };
}

const PRODUCT_IMAGE_LIMIT = 8;
const PRODUCT_VIDEO_LIMIT = 3;
const PRODUCT_MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const PRODUCT_MAX_VIDEO_SIZE = 80 * 1024 * 1024;
const PRODUCT_ALLOWED_IMG_TYPES = ['image/jpeg','image/png','image/webp','image/gif'];
const PRODUCT_ALLOWED_VID_TYPES = ['video/mp4','video/webm','video/ogg','video/quicktime'];

function safeFileExt(fileName = '', fallback = 'bin') {
 return (String(fileName).split('.').pop() || fallback).toLowerCase().replace(/[^a-z0-9]/g, '') || fallback;
}

function fileListToArray(inputId) {
 return Array.from(document.getElementById(inputId)?.files || []);
}

async function uploadProductMediaFiles(files, kind, limitOverride = null) {
 const isVideo = kind === 'video';
 const defaultMaxCount = isVideo ? PRODUCT_VIDEO_LIMIT : PRODUCT_IMAGE_LIMIT;
 const maxCount = Number.isFinite(limitOverride)
  ? Math.min(defaultMaxCount, Math.max(0, limitOverride))
  : defaultMaxCount;
 const maxSize = isVideo ? PRODUCT_MAX_VIDEO_SIZE : PRODUCT_MAX_IMAGE_SIZE;
 const allowedTypes = isVideo ? PRODUCT_ALLOWED_VID_TYPES : PRODUCT_ALLOWED_IMG_TYPES;
 const label = isVideo ? 'video' : 'image';
 const selected = files.slice(0, maxCount);

 if (files.length > maxCount) {
 toast(`Too many ${label}s`, `Only the first ${maxCount} ${label}${maxCount > 1 ? 's' : ''} will be uploaded.`, 'warn');
 }

 const urls = [];
 for (const file of selected) {
  if (!allowedTypes.includes(file.type)) throw new Error(`Unsupported ${label} type: ${file.name}`);
  if (file.size > maxSize) throw new Error(`${file.name} is too large. ${isVideo ? 'Videos' : 'Images'} must be under ${Math.round(maxSize / 1024 / 1024)}MB.`);
   const uploaded = await uploadProductMediaToCloudinary(file, kind);
   if (uploaded.url) urls.push(uploaded.url);
 }
 return urls;
}

async function signInWithGoogle() {
 if (googleSignInInFlight) return;
 initSupabaseClient();
 if (!db || !db.auth) {
  toast('Setup Required', 'Supabase credentials are not configured. Please add your Supabase URL and Anon Key to config.js or .env.local.', 'error', 7000);
  return;
 }

 const rawRole = pendingEntryRole || appStorage.getItem('bs_entry_role') || document.querySelector('input[name="auth-role-radio"]:checked')?.value || 'buyer';
 const role = rawRole === 'both' ? 'seller' : rawRole;
 setPendingEntryRole(rawRole);
 appStorage.setItem('bs_manual_navigation_pass', 'true');
 appStorage.setItem('bs_google_profile_hint', JSON.stringify({
 role,
 accounts: rawRole,
 whatsapp: document.getElementById('auth-wa')?.value.trim() || '',
 }));
 rememberGoogleOAuthReturnRoute();
 googleSignInInFlight = true;
 setGoogleSignInBusy(true);

 try {
 // Keep the callback at the configured site root. App.jsx recognises the
 // temporary OAuth parameters there and loads the marketplace auth runtime.
 // That avoids needing a second callback page or a separately bundled login app.
 const redirectOrigin = (typeof window !== 'undefined' && window.location?.origin) ? window.location.origin : PUBLIC_SITE_URL;
 const { data, error } = await db.auth.signInWithOAuth({
 provider: 'google',
 options: {
 redirectTo: `${redirectOrigin}/`,
 queryParams: {
 access_type: 'offline',
 prompt: 'select_account',
 },
 },
 });
 if (error) throw error;
 if (!data?.url) throw new Error('Google sign-in could not create a redirect URL.');
 } catch (err) {
 clearGoogleOAuthAttempt();
 setGoogleSignInBusy(false);
 toast('Google Sign In Failed', googleAuthErrorMessage(err), 'error', 7000);
 }
}

// Role card selector
function selectRole(role) {
 setPendingEntryRole(role);
 document.querySelectorAll('.role-card').forEach(c => c.classList.remove('active'));
 document.getElementById('role-card-' + role)?.classList.add('active');
 const roleInput = document.querySelector(`input[name="auth-role-radio"][value="${role}"]`);
 if (roleInput) roleInput.checked = true;
 // Show/hide WhatsApp for seller/both/service_provider
 const needsWa = role === 'seller' || role === 'both' || role === 'service_provider';
 document.getElementById('auth-wa-group').classList.toggle('hidden', !needsWa);
 document.getElementById('role-both-note').classList.toggle('hidden', role !== 'both');
 document.getElementById('role-sp-note')?.classList.toggle('hidden', role !== 'service_provider');
}

function togglePasswordVisibility(inputId, btn) {
 const input = document.getElementById(inputId);
 if (!input) return;
 const isPassword = input.type === 'password';
 input.type = isPassword ? 'text' : 'password';
 btn.innerHTML = isPassword ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
}

function withTimeout(promise, ms, timeoutMessage) {
 let timeoutId;
 const timeout = new Promise((_, reject) => {
 timeoutId = setTimeout(() => reject(new Error(timeoutMessage)), ms);
 });
 return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

async function handleAuth(e) {
 e.preventDefault();
 // A normal password attempt supersedes any abandoned Google redirect state.
 clearGoogleOAuthAttempt();
 initSupabaseClient();
 if (!db || !db.auth) {
  toast('Setup Required', 'Supabase credentials are not configured. Please add your Supabase URL and Anon Key to config.js or .env.local.', 'error', 7000);
  return;
 }

 const isLogin = document.getElementById('auth-tab-login').classList.contains('active');
 const email = document.getElementById('auth-email').value.trim();
 const password = document.getElementById('auth-password').value;

 if (!email || !password) { toast('Missing fields', 'Enter your email and password', 'warn'); return; }

 const btnText = document.getElementById('auth-btn-text');
 const spinner = document.getElementById('auth-spinner');
 const btn = document.getElementById('auth-btn');
 btnText.textContent = ''; spinner.classList.remove('hidden'); btn.disabled = true;

 try {
 if (isLogin) {
 // -- SIGN IN ---
 appStorage.setItem('bs_manual_navigation_pass', 'true');
 const { data, error } = await withTimeout(
 db.auth.signInWithPassword({ email, password }),
 15000,
 'Sign in timed out. Please refresh and try again.'
 );

 if (error) {
 // Give a clear, actionable message for every common error
 const msg = error.message?.toLowerCase() || '';
 if (msg.includes('email not confirmed')) {
 toast('Email Not Confirmed',
 'Supabase Dashboard -> Auth -> Providers -> Email -> turn OFF "Confirm email"',
 'error', 9000);
 } else if (msg.includes('invalid login') || msg.includes('invalid credentials')) {
 toast('Wrong Email or Password', 'Check your details and try again', 'error');
 } else if (msg.includes('too many') || msg.includes('rate limit')) {
 toast('Too Many Attempts', 'Wait a few minutes then try again', 'warn', 7000);
 } else {
 toast('Sign In Failed', error.message, 'error');
 }
 return;
 }

  // Use session.user (more reliable than data.user after token refresh)
  const user = data.session?.user || data.user;
  await withTimeout(onAuthSuccess(user, { countLogin: true }), 10000, 'Profile loading timed out. Please refresh and try again.');
  closeModal('auth-modal');
  if (redirectAfterLoginIfNeeded()) return;
 const coParams = new URLSearchParams(window.location.search);
 if (coParams.get('page') === 'checkout' || coParams.get('checkout') === 'open') {
  await startCheckout();
  return;
 }
 continuePendingEntry();

 } else {
 // -- SIGN UP ---
 const name = validateInput(document.getElementById('auth-name').value.trim());
 const rawRole = validateInput(document.querySelector('input[name="auth-role-radio"]:checked')?.value || 'buyer');
 const wa = document.getElementById('auth-wa').value.trim();

 if (!name) { toast('Name required', 'Please enter your full name', 'warn'); return; }
 if (password.length < 6) { toast('Password too short', 'Minimum 6 characters', 'warn'); return; }
 if (!document.getElementById('auth-terms-check')?.checked) {
 toast('Terms Required', 'Please agree to the Terms of Service and Privacy Policy', 'warn', 5000);
 return;
 }

 const role = rawRole === 'both' ? 'seller' : rawRole;
 const accounts = rawRole;

 // Step 1: Create the account
 const { data: signUpData, error: signUpError } = await db.auth.signUp({
 email, password,
 options: { data: { name, role, accounts, whatsapp: wa } }
 });

 if (signUpError) {
 const msg = signUpError.message?.toLowerCase() || '';
 if (msg.includes('already registered') || msg.includes('already exists') || msg.includes('user already')) {
 // Account exists - just sign them in directly
 toast('Account exists - signing you in...', '', 'info', 3000);
 appStorage.setItem('bs_manual_navigation_pass', 'true');
 const { data: loginData, error: loginError } = await withTimeout(
 db.auth.signInWithPassword({ email, password }),
 15000,
 'Sign in timed out. Please refresh and try again.'
 );
 if (loginError) {
 toast('Sign In Failed', 'Account exists but password is wrong. Try signing in.', 'error', 7000);
 return;
 }
  const user = loginData.session?.user || loginData.user;
  await withTimeout(onAuthSuccess(user, { countLogin: true }), 10000, 'Profile loading timed out. Please refresh and try again.');
  closeModal('auth-modal');
  if (redirectAfterLoginIfNeeded()) return;
 const suParams = new URLSearchParams(window.location.search);
 if (suParams.get('page') === 'checkout' || suParams.get('checkout') === 'open') {
  await startCheckout();
  return;
 }
 continuePendingEntry();
 return;
 } else if (msg.includes('rate limit') || msg.includes('too many')) {
 toast('Too Many Attempts', 'Wait a few minutes and try again', 'warn', 7000);
 } else {
 toast('Sign Up Failed', signUpError.message, 'error');
 }
 return;
 }

 // Step 2: Always immediately sign in after signup - guarantees a live session
 // regardless of whether email confirmation setting is truly off
 appStorage.setItem('bs_manual_navigation_pass', 'true');
 const { data: loginData, error: loginError } = await withTimeout(
 db.auth.signInWithPassword({ email, password }),
 15000,
 'Sign in timed out. Please refresh and try again.'
 );

 if (loginError) {
 // Signup worked but auto-login failed - tell them to sign in manually
 toast('Account Created!', 'Now sign in with your email and password', 'success', 6000);
 toggleAuth('login');
 document.getElementById('auth-email').value = email;
 return;
 }

  const user = loginData.session?.user || loginData.user;
  await upsertProfile(user, { name, role, accounts, whatsapp: wa });
  await withTimeout(onAuthSuccess(user, { countLogin: true }), 10000, 'Profile loading timed out. Please refresh and try again.');
  closeModal('auth-modal');
  if (redirectAfterLoginIfNeeded()) return;
 const suDirectParams = new URLSearchParams(window.location.search);
 if (suDirectParams.get('page') === 'checkout' || suDirectParams.get('checkout') === 'open') {
  await startCheckout();
  return;
 }
 continuePendingEntry();

 const msgs = {
 buyer: 'Welcome! Browse thousands of products.',
 seller: 'Welcome Seller! Your store access is free.',
 both: 'Welcome! You can shop and sell on BUYSELL.',
 service_provider: 'Welcome Service Pro! Set up your portfolio and start getting hired.'
 };
 setTimeout(() => toast('Account Created!', msgs[rawRole] || '', 'success', 5000), 400);
 }

 } catch(err) {
 console.error('Auth error:', err);
 toast('Authentication Failed', err.message || 'Please try again', 'error');
 } finally {
 spinner.classList.add('hidden');
 btnText.textContent = document.getElementById('auth-tab-login').classList.contains('active')
 ? 'Sign In' : 'Create Account';
 btn.disabled = false;
 }
}

function redirectAfterLoginIfNeeded() {
 try {
  const savedPath = window.sessionStorage.getItem('redirect_after_login');
  const savedRoute = window.sessionStorage.getItem('redirect_after_login_route');
  window.sessionStorage.removeItem('redirect_after_login');
  window.sessionStorage.removeItem('redirect_after_login_route');
  if (!savedPath) return false;
  const target = new URL(savedRoute || savedPath, window.location.origin);
  if (target.origin !== window.location.origin) return false;
  window.location.replace(`${target.pathname}${target.search}${target.hash}`);
  return true;
 } catch (_) {
  return false;
 }
}

async function upsertProfile(user, meta) {
 initSupabaseClient();
 if (!user?.id || !db || typeof db.from !== 'function') return;
 const referredBy = meta.referred_by || appStorage.getItem('bs_ref') || user.user_metadata?.referred_by || '';
 const { error } = await db.from('profiles').upsert({
 id: user.id,
 name: meta.name || user.user_metadata?.name || 'User',
 email: user.email,
 role: meta.role || user.user_metadata?.role || 'buyer',
 accounts: meta.accounts || user.user_metadata?.accounts || meta.role || 'buyer',
 whatsapp: meta.whatsapp || user.user_metadata?.whatsapp || '',
 trial_end: null,
 commission_paid: true,
 is_suspended: false,
 referral_code: user.user_metadata?.referral_code || 'ref_' + Math.random().toString(36).substr(2, 8),
 referred_by: referredBy
 }, { onConflict: 'id', ignoreDuplicates: false });
 if (error) console.warn('upsertProfile error:', error.message);
}

async function recordProfilePresence({ countLogin = false } = {}) {
 if (!currentUser?.id) return;
 const now = new Date().toISOString();
 const profile = currentUser.profile || {};
 const nextLoginCount = countLogin ? Number(profile.login_count || 0) + 1 : Number(profile.login_count || 0);
 const patch = {
 last_seen_at: now,
 ...(countLogin ? { last_login_at: now, login_count: nextLoginCount } : {})
 };
 try {
 await updateWithMissingColumnRetry('profiles', patch, { id: currentUser.id });
 currentUser.profile = {
 ...profile,
 ...patch,
 ...(countLogin ? { login_count: nextLoginCount } : {})
 };
 } catch (error) {
 console.warn('Profile presence update skipped:', error.message || error);
 }
}

function startPresenceHeartbeat() {
 if (presenceHeartbeatTimer) clearInterval(presenceHeartbeatTimer);
 presenceHeartbeatTimer = setInterval(() => {
 if (currentUser) recordProfilePresence().catch(() => {});
 }, 60000);
}

document.addEventListener('visibilitychange', () => {
 if (!document.hidden && currentUser) recordProfilePresence().catch(() => {});
});

async function onAuthSuccess(user, options = {}) {
 if (!user) return;
 currentUser = user;
 let googleProfileHint = {};
 try {
 googleProfileHint = JSON.parse(appStorage.getItem('bs_google_profile_hint') || '{}');
 } catch {
 googleProfileHint = {};
 }

 // Load profile from DB
 let profile = null;
 let error = null;
 try {
  profile = await fetchProfileById(user.id, 'single', { includePrivate: true });
 } catch (profileError) {
  error = profileError;
 }

 if (error || !profile) {
  // Profile not yet created (trigger may still be running) - create it now
  await upsertProfile(user, { ...(user.user_metadata || {}), ...googleProfileHint });
  const retryProfile = await fetchProfileById(user.id, 'single', { includePrivate: true }).catch(() => null);
 currentUser.profile = retryProfile || {
 role: googleProfileHint.role || user.user_metadata?.role || 'buyer',
 name: user.user_metadata?.name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
 email: user.email
 };
  } else {
  currentUser.profile = profile;
  }
  currentUser.ownsStore = profileHasSellerAccess(currentUser.profile);
  await setupTeamStores();
  appStorage.removeItem('bs_google_profile_hint');

 currentRole = currentUser.profile?.role || 'buyer';
 await recordProfilePresence({ countLogin: options.countLogin === true });
 startPresenceHeartbeat();
 updateNavForUser();
 updateInboxCount();
 setupMessageRealtime();
 setupNotificationCenter();
 refreshDevicePushSubscription();
 if (typeof closeModal === 'function') closeModal('auth-modal');
}

async function checkSession() {
 // Kept as a compatibility entry point for older code.  The shared listener
 // above owns subscriptions, so calling this no longer creates a second one.
 return ensureCurrentUser();
}

function updateNavForUser() {
 if (!currentUser) {
  syncAuthenticationNavigation();
  return;
 }
 syncAuthenticationNavigation();
 const initial = (currentUser.profile?.name || currentUser.email || 'U')[0].toUpperCase();
 const avatar = document.getElementById('nav-avatar-inner');
 if (avatar) {
  avatar.textContent = initial;
  avatar.style.fontSize = '.9rem';
 }
  updateNotificationButtonState();
  // Keep push setup user-triggered. Some mobile browsers abort service worker
  // registration when background and manual notification setup overlap.
 const dashboardName = document.getElementById('dash-user-name');
 const dashboardEmail = document.getElementById('dash-user-email');
 if (dashboardName) dashboardName.textContent = currentUser.profile?.name || 'Seller';
 if (dashboardEmail) dashboardEmail.textContent = currentUser.email || '';
 // Admin check
 // DB-backed admin check - email alone is not sufficient
 const isAdmin = isAdminEmail();
 if (isAdmin) {
 document.getElementById('admin-nav-item')?.classList.remove('hidden');
 }
 // Referral link
 const referralLink = document.getElementById('referral-link');
 if (referralLink) referralLink.value = myReferralLink();
 updateBuyerSidebarUser();
}

async function sendPasswordReset() {
 const email = document.getElementById('forgot-email').value.trim();
 if (!email) { toast('Enter your email', '', 'warn'); return; }

 initSupabaseClient();
 if (!db || !db.auth) {
  toast('Setup Required', 'Supabase credentials are not configured.', 'error', 6000);
  return;
 }

 const btn = document.getElementById('forgot-btn');
 const btnText = document.getElementById('forgot-btn-text');
 const spinner = document.getElementById('forgot-spinner');
 btn.disabled = true; btnText.textContent = ''; spinner.classList.remove('hidden');

 try {
 const redirectOrigin = (typeof window !== 'undefined' && window.location?.origin) ? window.location.origin : PUBLIC_SITE_URL;
 const { error } = await db.auth.resetPasswordForEmail(email, {
 redirectTo: `${redirectOrigin}/`
 });

 if (error) {
 const msg = error.message?.toLowerCase() || '';
 if (msg.includes('rate limit') || msg.includes('too many')) {
 toast('Too many attempts', 'Wait a few minutes and try again', 'warn', 7000);
 } else {
 toast('Failed to send reset link', error.message, 'error');
 }
 return;
 }

 // Show success step
 document.getElementById('forgot-step-1').classList.add('hidden');
 document.getElementById('forgot-step-2').classList.remove('hidden');
 document.getElementById('forgot-sent-to').textContent = 'Reset link sent to ' + email;
 toast('Reset link sent! "', 'Check your email inbox', 'success', 6000);

 } catch(e) {
 toast('Error', e.message || 'Please try again', 'error');
 } finally {
 spinner.classList.add('hidden');
 btnText.textContent = 'Send Reset Link';
 btn.disabled = false;
 }
}

async function logoutUser() {
  clearAuthenticatedSessionUi();
  PAGE_SURFACE_IDS.forEach(id => document.getElementById(id)?.classList.remove('open', 'app-page-surface', 'cart-page-surface', 'checkout-page-surface', 'messages-page-surface', 'conversation-page-surface'));
  document.body.classList.remove('surface-page-open', 'modal-open');

  // Central auth.js owns sign-out and always uses replace() to keep users from
  // returning to a protected surface with the browser Back button.
  if (window.BUYSELL_AUTH?.logoutUser) {
   await window.BUYSELL_AUTH.logoutUser('/?entry=buyer&mode=login');
   return;
  }
  await db?.auth?.signOut?.().catch(() => {});
  window.location.replace('/?entry=buyer&mode=login');
}

async function deleteMyAccount() {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 const typed = prompt('This permanently deletes your BUYSELL account. Type DELETE to continue.');
 if (typed !== 'DELETE') {
 toast('Account deletion cancelled', 'No changes were made.', 'info');
 return;
 }

 const btn = document.getElementById('delete-account-btn');
 const oldHtml = btn?.innerHTML;
 if (btn) {
 btn.disabled = true;
 btn.innerHTML = '<span class="spinner"></span> Deleting account...';
 }

 try {
 await callEdge('delete-account', { confirm: 'DELETE' });
 appStorage.clear();
 appSessionStorage.clear();
 await db.auth.signOut().catch(() => {});
 currentUser = null;
 currentChatPartner = null;
 currentChatProductId = null;
 toast('Account Deleted', 'Your BUYSELL account has been removed.', 'success', 7000);
 setTimeout(() => window.location.assign('/'), 1200);
 } catch (err) {
 toast('Delete Failed', err.message || 'Could not delete your account right now.', 'error', 7000);
 if (btn) {
 btn.disabled = false;
 btn.innerHTML = oldHtml || '<i class="fa-solid fa-user-slash"></i> Delete My Account';
 }
 }
}


async function generateDescription() {
 const name = document.getElementById('p-name').value.trim();
 const price = document.getElementById('p-price').value;
 const category = document.getElementById('p-category').value;
 const condition = document.getElementById('p-condition').value;

 if (!name) { toast('Enter product name first', '', 'warn'); return; }

 const btn = event.target.closest('button');
 btn.disabled = true;
 btn.innerHTML = '<span class="spinner-dark"></span> Writing...';

 try {
 const res = await fetch(CLAUDE_EDGE_URL, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
 body: JSON.stringify({
 messages: [{
 role: 'user',
 content: `Write a compelling product description for a Nigerian marketplace listing.
 Product: ${name}
 Category: ${category}
 Condition: ${condition}
 Price: \u20A6${price}
 
 Requirements:
 - 2 - 3 sentences max
 - Highlight key benefits
 - Mention it's available in Nigeria
 - No bullet points, plain text only
 - Sound authentic and trustworthy`
 }],
 context: { task: 'product_description' }
 }),
 });

 const data = await res.json();
 if (data.reply) {
 document.getElementById('p-desc').value = data.reply;
 toast('Description Generated! Done', 'Edit it to your liking', 'success');
 }
 } catch(e) {
 toast('AI unavailable', 'Write description manually', 'warn');
 } finally {
 btn.disabled = false;
 btn.innerHTML = '<i class="fa-solid fa-magic"></i> Generate with AI';
 }
}



function showProfile() { showAccountPage(); }

// ==========================================
// 1. Paste the Helper Function (Top Level or near your other UI functions)
// ==========================================


// ==========================================
// 2. Add it directly inside your existing Auth Listener
// ==========================================


function showBuyerView() {
 const buyerView = document.getElementById('buyer-view');
 const sellerDash = document.getElementById('seller-dashboard');
 const storefrontView = document.getElementById('storefront-view');
 const mainNav = document.getElementById('main-nav');
 const adminPortal = document.getElementById('admin-portal-view');
 const accountView = document.getElementById('account-view');

 // Direct Inline Override: Force reveal using style properties to bypass stylesheet conflicts
 revealView(buyerView);
 if (mainNav) {
 mainNav.classList.remove('hidden');
 mainNav.style.setProperty('display', 'block', 'important');
 }

 // Force hide alternative system elements completely
 if (sellerDash) { sellerDash.classList.add('hidden'); sellerDash.style.setProperty('display', 'none', 'important'); }
 if (storefrontView) { storefrontView.classList.add('hidden'); storefrontView.style.setProperty('display', 'none', 'important'); }
 if (adminPortal) { adminPortal.classList.add('hidden'); adminPortal.style.setProperty('display', 'none', 'important'); }
 if (accountView) { accountView.classList.add('hidden'); accountView.style.setProperty('display', 'none', 'important'); }

 const toggleIcon = document.getElementById('toggle-view-icon');
 const toggleText = document.getElementById('toggle-view-text');
 if (toggleIcon) toggleIcon.className = 'fa-solid fa-store';
 if (toggleText) toggleText.textContent = 'Seller Dashboard';
 
 const mobHamBtn = document.getElementById('mob-ham-btn');
 if (mobHamBtn) mobHamBtn.style.setProperty('display', 'none', 'important');
 
  document.body.classList.remove('in-seller', 'platform-seller-mode');
   closeMobSidebar();
   organizeBuyerMarketplace();
   setupMarketplaceSearchInput();
   currentRole = 'buyer';
   // React can recreate this legacy markup after a product-page Back action.
   // Apply the live session state to the newly mounted header and drawer.
   if (currentUser) updateNavForUser();
   else syncAuthenticationNavigation();

  if (typeof startCarousel === 'function') startCarousel();
  if (typeof loadProducts === 'function') loadProducts({ preferCache: true });
 if (typeof loadActiveAds === 'function') loadActiveAds();
 if (typeof loadActivePromotions === 'function') loadActivePromotions();
  if (typeof updateCartCount === 'function') updateCartCount();
}

// The mobile menu owns global navigation. Keep the buyer home focused on
// discovery and shopping, instead of repeating menu-only shortcuts on the page.
function organizeBuyerMarketplace() {
 const duplicateNavigation = document.querySelectorAll('.buyer-command-strip, .buyer-deal-board');
 duplicateNavigation.forEach(section => {
  section.classList.add('buyer-menu-duplicate', 'hidden');
  section.setAttribute('aria-hidden', 'true');
 });
}

async function showSellerDashboard() {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 if (isSellerAccessExpired()) { showSellerAccessBlocked(); return; }
 if (!(await requireSellerKyc())) return;

 const buyerView = document.getElementById('buyer-view');
 const sellerDash = document.getElementById('seller-dashboard');
 const storefrontView = document.getElementById('storefront-view');
 const mainNav = document.getElementById('main-nav');
 const adminPortal = document.getElementById('admin-portal-view');
 const accountView = document.getElementById('account-view');

 // Direct Inline Override: Force layout display block for the merchant workspace panel
 if (sellerDash) {
  revealView(sellerDash);
 
 // Failsafe: Ensure its inner direct child layout wrapper isn't set to display none by CSS
 const innerLayout = sellerDash.querySelector('.dash-layout');
 if (innerLayout) innerLayout.style.setProperty('display', 'flex', 'important');
 }
 if (mainNav) {
 mainNav.classList.remove('hidden');
 mainNav.style.setProperty('display', 'block', 'important');
 }

 // Force hide buyer marketplace feeds and pre-login options entirely
 if (buyerView) { buyerView.classList.add('hidden'); buyerView.style.setProperty('display', 'none', 'important'); }
 if (storefrontView) { storefrontView.classList.add('hidden'); storefrontView.style.setProperty('display', 'none', 'important'); }
 if (adminPortal) { adminPortal.classList.add('hidden'); adminPortal.style.setProperty('display', 'none', 'important'); }
 if (accountView) { accountView.classList.add('hidden'); accountView.style.setProperty('display', 'none', 'important'); }

 const toggleIcon = document.getElementById('toggle-view-icon');
 const toggleText = document.getElementById('toggle-view-text');
 if (toggleIcon) toggleIcon.className = 'fa-solid fa-store';
 if (toggleText) toggleText.textContent = 'Back to Shopping';
 
 const mobHamBtn = document.getElementById('mob-ham-btn');
 if (mobHamBtn) mobHamBtn.style.setProperty('display', 'flex', 'important');

 const adminNavItem = document.getElementById('admin-nav-item');
 if (adminNavItem) adminNavItem.style.setProperty('display', (isAdminEmail() ? 'flex' : 'none'), 'important');
 
   document.body.classList.add('in-seller');
   currentRole = 'seller';
   updatePlatformSellerDashboardChrome();
   updateSellerAccessChrome();
   enhanceSellerSidebar();
 
 if (typeof stopCarousel === 'function') stopCarousel();
 if (typeof checkSellerCommission === 'function') checkSellerCommission();
 if (typeof loadSellerStats === 'function') loadSellerStats();
 // Team members load only the sections their role opens.
 if (typeof loadSellerProds === 'function' && canAccessSellerSection('products')) loadSellerProds();
 if (typeof loadSellerOrders === 'function' && canAccessSellerSection('orders')) loadSellerOrders();
 if (typeof renderChart === 'function') renderChart();
 if (typeof loadWithdrawalData === 'function' && canAccessSellerSection('withdrawals')) loadWithdrawalData();
 if (typeof loadDropshipData === 'function' && canAccessSellerSection('dropshipping')) loadDropshipData();
 if (typeof loadAffiliateData === 'function' && canAccessSellerSection('affiliate')) loadAffiliateData();
 if (typeof loadSellerAds === 'function' && canAccessSellerSection('advertise')) loadSellerAds();
}
function isSellerAccessExpired(profile = currentUser?.profile) {
 return false;
}

function isKycApprovedStatus(status) {
 return ['approved', 'verified', 'accepted'].includes(String(status || '').toLowerCase());
}

function isKycSubmittedStatus(status) {
 return ['pending', 'submitted', 'in_review', 'review', 'rejected'].includes(String(status || '').toLowerCase());
}

async function getSellerKycStatus(userId = currentUser?.id) {
 if (!userId) return { status: 'missing', row: null };
 if (currentUser?.profile && (currentUser.profile.seller_verified || isKycApprovedStatus(currentUser.profile.kyc_status || currentUser.profile.verification_status))) {
  return { status: 'approved', row: null };
  }
 const profileKycStatus = currentUser?.profile?.kyc_status || currentUser?.profile?.verification_status || '';
 try {
  const { data, error } = await db.from('kyc_verifications')
 .select('id,status,created_at,admin_note')
  .eq('user_id', userId)
  .order('created_at', { ascending: false })
  .limit(1);
  if (error) throw error;
  const row = data?.[0] || null;
  const status = row?.status || profileKycStatus || 'missing';
  if (row && currentUser?.profile && currentUser.profile.kyc_status !== status) {
  currentUser.profile = { ...(currentUser.profile || {}), kyc_status: status };
  }
  return { status, row };
  } catch (e) {
  console.warn('KYC status check failed:', e);
  return { status: profileKycStatus || 'missing', row: null };
  }
}

async function requireSellerKyc() {
 // Team members work on the owner's store, which the owner's KYC covers.
 if (!currentUser || isAdminEmail() || isTeamStore()) return true;
 const { status, row } = await getSellerKycStatus(currentUser.id);
 if (isKycApprovedStatus(status) || isKycSubmittedStatus(status)) return true;
 if (row?.id) return true;
 showBuyerView();
 const msg = 'Complete KYC once before using your seller dashboard.';
 toast('KYC Required', msg, 'warn', 7000);
 showModal('kyc-modal');
 return false;
}

function showSellerAccessBlocked() {
 showBuyerView();
 document.getElementById('suspended-modal')?.classList.add('open');
}



function toggleView() {
 if (currentRole === 'seller') showBuyerView();
 else { if (!currentUser) { showModal('auth-modal'); return; } showSellerDashboard(); }
}

function handleNavBrand(e) {
 e.preventDefault();
 if (currentRole === 'seller') showBuyerView();
 else loadProducts();
}

// "Back to shopping" in the seller workspace header and sidebar.
function leaveSellerWorkspace() {
 closeMobSidebar();
 showBuyerView();
 window.scrollTo({ top: 0 });
}

// What each role can open. The owner has everything; team roles see only what
// the server lets them do (public.buysell_store_role and the seller edge
// functions). Payouts, bank details, the team, the selling plan, ads,
// affiliate and 1688 sourcing stay with the owner.
const SELLER_ACCESS_CATEGORIES = {
 owner: {
  label: 'Store Owner',
  sections: ['overview','products','add-product','orders','dropshipping','affiliate','advertise','reviews','analytics','coupons','flash','withdrawals','commission','settings','permissions','support','admin']
 },
 product_manager: {
  label: 'Product Manager',
  sections: ['overview','products','add-product','reviews','analytics','support']
 },
 store_manager: {
  label: 'Store Manager',
  sections: ['overview','orders','reviews','analytics','coupons','settings','support']
 },
 full_admin: {
  label: 'Full Admin',
  sections: ['overview','products','add-product','orders','reviews','analytics','coupons','settings','withdrawals','support']
 }
};
const TEAM_ROLES = ['product_manager', 'store_manager', 'full_admin'];

function normalizeTeamRole(value = '') {
 const key = String(value || '').toLowerCase().replace(/[\s-]+/g, '_');
 return TEAM_ROLES.includes(key) ? key : 'store_manager';
}

function currentSellerAccessCategory() {
 return sellerStoreContext?.role || 'owner';
}

function canAccessSellerSection(section) {
 return (SELLER_ACCESS_CATEGORIES[currentSellerAccessCategory()] || SELLER_ACCESS_CATEGORIES.owner).sections.includes(section);
}

function updateSellerAccessChrome() {
 const category = currentSellerAccessCategory();
 document.querySelectorAll('.dash-nav-item[data-dash-section]').forEach(item => {
  const section = item.dataset.dashSection;
  const allowed = (!section || canAccessSellerSection(section)) && (section !== 'admin' || isAdminEmail() || isPlatformProfile(currentUser?.profile || {}));
  item.classList.toggle('hidden', !allowed);
  item.style.display = allowed ? '' : 'none';
 });
 const nameEl = document.getElementById('dash-user-name');
 if (nameEl && currentUser) {
  nameEl.title = SELLER_ACCESS_CATEGORIES[category]?.label || 'Store Owner';
 }
 renderTeamStoreBanner();
}

// Shown on the seller dashboard while working on someone else's store, with a
// switcher when there is more than one store to work on.
function renderTeamStoreBanner() {
 const main = document.querySelector('#seller-dashboard .dash-main');
 if (!main) return;
 let banner = document.getElementById('team-store-banner');
 const choices = [
  ...(currentUser?.ownsStore ? [{ id: '', name: 'My own store' }] : []),
  ...teamStores.filter(store => store.verified).map(store => ({ id: store.id, name: `${store.name} (${SELLER_ACCESS_CATEGORIES[store.role].label})` })),
 ];
 if (!isTeamStore() && choices.length < 2) {
  banner?.remove();
  return;
 }
 if (!banner) {
  banner = document.createElement('div');
  banner.id = 'team-store-banner';
  banner.className = 'team-store-banner';
  main.prepend(banner);
 }
 const text = isTeamStore()
  ? `You're working on <strong>${escHtml(sellerStoreContext.name)}</strong> as ${escHtml(SELLER_ACCESS_CATEGORIES[sellerStoreContext.role].label)}. Payouts, bank details and the team stay with the store owner.`
  : "You're working on your own store.";
 const current = sellerStoreContext?.id || '';
 const switcher = choices.length > 1
  ? `<label class="team-store-switch"><span>Switch store</span><select onchange="switchSellerStore(this.value)">${choices.map(choice => `<option value="${escAttr(choice.id)}"${choice.id === current ? ' selected' : ''}>${escHtml(choice.name)}</option>`).join('')}</select></label>`
  : '';
 banner.innerHTML = `<i class="fa-solid fa-people-group" aria-hidden="true"></i><p>${text}</p>${switcher}`;
}

// The owner's Team Access list, straight from the database.
let sellerTeamRows = [];

function renderSellerPermissions() {
 const list = document.getElementById('seller-permissions-list');
 if (!list) return;
 if (!sellerTeamRows.length) {
  list.innerHTML = '<p class="text-xs color-text3">No team members yet. Add someone above to share the work of running your store.</p>';
  return;
 }
 list.innerHTML = sellerTeamRows.map(row => {
  const role = normalizeTeamRole(row.category);
  const options = TEAM_ROLES.map(key => `<option value="${key}"${key === role ? ' selected' : ''}>${escHtml(SELLER_ACCESS_CATEGORIES[key].label)}</option>`).join('');
  return `<div class="seller-permission-row">
   <div><strong>${escHtml(row.email)}</strong><span>Added ${escHtml(fmtDate(row.created_at))}${row.note ? ` · ${escHtml(row.note)}` : ''}</span></div>
   <div class="seller-permission-actions">
    <select class="form-select" aria-label="Role for ${escAttr(row.email)}" onchange="changeSellerPermissionRole(${jsArg(row.id)}, this.value)">${options}</select>
    <button type="button" class="btn btn-outline btn-sm" onclick="revokeSellerPermission(${jsArg(row.id)})"><i class="fa-solid fa-user-slash"></i> Remove</button>
   </div>
  </div>`;
 }).join('');
}

async function loadSellerPermissions() {
 if (!currentUser || isTeamStore()) return;
 const list = document.getElementById('seller-permissions-list');
 try {
  const { data, error } = await db.from('seller_staff_permissions')
   .select('id,email,category,note,status,created_at')
   .eq('seller_id', currentUser.id)
   .eq('status', 'active')
   .order('created_at', { ascending: false });
  if (error) throw error;
  sellerTeamRows = data || [];
  renderSellerPermissions();
 } catch (error) {
  if (list) list.innerHTML = `<p class="text-xs color-text3">Could not load your team. ${escHtml(error.message || '')}</p>`;
 }
}

async function saveSellerPermission(event) {
 event.preventDefault();
 const form = event.currentTarget;
 if (!currentUser) { showModal('auth-modal'); return; }
 const email = document.getElementById('perm-email')?.value.trim().toLowerCase() || '';
 const category = normalizeTeamRole(document.getElementById('perm-role')?.value);
 const note = document.getElementById('perm-note')?.value.trim() || '';
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Check the email', 'Enter the email address your team member signs in with.', 'warn'); return; }
 if (email === String(currentUser.email || '').toLowerCase()) { toast("That's your own email", "Add the email address of the person you're giving access to.", 'warn'); return; }
 const { error } = await db.from('seller_staff_permissions').upsert({
  seller_id: currentUser.id,
  email,
  category,
  note: note || null,
  status: 'active'
 }, { onConflict: 'seller_id,email' });
 if (error) { toast('Could not add team member', error.message || 'Please try again.', 'error'); return; }
 form.reset();
 await loadSellerPermissions();
 toast('Team member added', `${email} can work on your store as ${SELLER_ACCESS_CATEGORIES[category].label}. They sign in to BUYSELL with Google using this email, then open Seller Dashboard.`, 'success', 9000);
}

async function changeSellerPermissionRole(id, role) {
 if (!currentUser) return;
 const category = normalizeTeamRole(role);
 const row = sellerTeamRows.find(item => item.id === id);
 const { error } = await db.from('seller_staff_permissions').update({ category }).eq('id', id).eq('seller_id', currentUser.id);
 if (error) { toast('Could not change role', error.message || 'Please try again.', 'error'); loadSellerPermissions(); return; }
 if (row) row.category = category;
 toast('Role changed', `${row?.email || 'Your team member'} is now ${SELLER_ACCESS_CATEGORIES[category].label}.`, 'success');
}

async function revokeSellerPermission(id) {
 if (!currentUser) return;
 const row = sellerTeamRows.find(item => item.id === id);
 if (!confirm(`Remove ${row?.email || 'this person'} from your team? They lose access straight away.`)) return;
 const { error } = await db.from('seller_staff_permissions').update({ status: 'revoked' }).eq('id', id).eq('seller_id', currentUser.id);
 if (error) { toast('Could not remove', error.message || 'Please try again.', 'error'); return; }
 sellerTeamRows = sellerTeamRows.filter(item => item.id !== id);
 renderSellerPermissions();
 toast('Removed from your team', `${row?.email || 'They'} can no longer work on your store.`, 'info');
}

function setupProductCategoryField() {
 const select = document.getElementById('p-category');
 if (!select) return;
 if (!select.querySelector('option[value="__custom__"]')) {
  const option = document.createElement('option');
  option.value = '__custom__';
  option.textContent = 'Custom category…';
  select.appendChild(option);
 }
 let group = document.getElementById('p-custom-category-group');
 if (!group) {
  group = document.createElement('div');
  group.id = 'p-custom-category-group';
  group.className = 'form-group hidden';
 group.innerHTML = '<label class="form-label">Custom category <span class="req">*</span></label><input id="p-custom-category" class="form-input" maxlength="60" placeholder="e.g. Baby Products, Auto Parts">';
  select.closest('.form-group')?.insertAdjacentElement('afterend', group);
 }
 let audienceGroup = document.getElementById('p-audience-group');
 if (!audienceGroup) {
  audienceGroup = document.createElement('div');
  audienceGroup.id = 'p-audience-group';
  audienceGroup.className = 'form-group';
  audienceGroup.innerHTML = '<label class="form-label" for="p-audience">Who is it for?</label><select id="p-audience" class="form-select"><option value="">Pick from the name</option><option value="women">Women</option><option value="men">Men</option><option value="unisex">Men and women</option><option value="kids">Kids</option></select>';
  select.closest('.form-grid')?.insertAdjacentElement('afterend', audienceGroup);
 }
 const sync = () => {
  const isCustom = isCustomProductCategoryValue(select.value);
  group.classList.toggle('hidden', !isCustom);
  const input = document.getElementById('p-custom-category');
  if (input) input.required = isCustom;
  audienceGroup.classList.toggle('hidden', !isCustom && !productCategoryHasAudience(select.value));
 };
 select.onchange = sync;
 sync();
 setupProductCategorySuggestion(select);
}

// Fashion, beauty and sellers' own categories say who a product is for, which
// lists it on the Men or Women page. Left on "Pick from the name", the database
// reads it from the name and description (public.buysell_audience_from_text).
const CATEGORIES_WITHOUT_AUDIENCE = new Set(['electronics', 'home', 'phones', 'sports', 'arts', 'toys & games', 'musical instruments', 'services', 'vehicles', 'dropship', 'other']);
// Categories the database keeps as the seller chose them, whatever the name
// suggests (see buysell_products_assign_category).
const CATEGORIES_KEPT_AS_CHOSEN = new Set(['dropship', 'arts', 'toys & games', 'musical instruments', 'services', 'vehicles']);

function productCategoryHasAudience(category) {
 return !CATEGORIES_WITHOUT_AUDIENCE.has(normalizeProductCategory(category));
}

// The category is picked from the product name as the seller types, until they
// choose one. New products are placed by the same rules in the database
// (public.buysell_category_from_text), so a choice the name contradicts is
// pointed out before publishing.
let productCategoryChosen = false;
let productCategorySuggestTimer;
let productCategorySuggestRun = 0;

function setupProductCategorySuggestion(select) {
 const nameInput = document.getElementById('p-name');
 if (!nameInput || nameInput.dataset.categorySuggest === 'true') return;
 nameInput.dataset.categorySuggest = 'true';
 nameInput.addEventListener('input', () => {
  window.clearTimeout(productCategorySuggestTimer);
  productCategorySuggestTimer = window.setTimeout(suggestProductCategory, 350);
 });
 select.addEventListener('change', () => {
  productCategoryChosen = true;
  suggestProductCategory();
 });
 document.getElementById('add-prod-form')?.addEventListener('reset', () => {
  productCategoryChosen = false;
  showProductCategoryHint('');
  // The reset event comes before the fields are cleared.
  window.setTimeout(() => select.onchange?.(), 0);
 });
}

function showProductCategoryHint(text) {
 const select = document.getElementById('p-category');
 let hint = document.getElementById('p-category-hint');
 if (!hint && select && text) {
  hint = document.createElement('p');
  hint.id = 'p-category-hint';
  hint.className = 'text-xs color-text3';
  hint.style.margin = '.4rem .2rem 0';
  hint.setAttribute('aria-live', 'polite');
  select.insertAdjacentElement('afterend', hint);
 }
 if (!hint) return;
 hint.textContent = text;
 hint.classList.toggle('hidden', !text);
}

async function suggestProductCategory() {
 const select = document.getElementById('p-category');
 const name = document.getElementById('p-name')?.value.trim() || '';
 // Edits keep the seller's category; custom categories are theirs to name.
 if (!select || editingProductId || isCustomProductCategoryValue(select.value) || name.length < 3) {
  showProductCategoryHint('');
  return;
 }
 const run = ++productCategorySuggestRun;
 let suggested = null;
 try {
  const { data, error } = await db.rpc('buysell_category_from_text', { p_text: name });
  if (error) return;
  suggested = data;
 } catch (_) {
  return;
 }
 if (run !== productCategorySuggestRun) return;
 const label = suggested ? select.querySelector(`option[value="${suggested}"]`)?.textContent : '';
 if (!label) {
  showProductCategoryHint('');
 } else if (!productCategoryChosen) {
  select.value = suggested;
  select.onchange?.();
  showProductCategoryHint(`Category picked from the name: ${label}. Change it if that's wrong.`);
 } else if (select.value !== suggested && !CATEGORIES_KEPT_AS_CHOSEN.has(select.value)) {
  showProductCategoryHint(`From its name this is ${label}, so it will be listed there. You can change it after publishing.`);
 } else {
  showProductCategoryHint('');
 }
}

function enhanceSellerSidebar() {
 const sidebar = document.getElementById('dash-sidebar');
 const nav = sidebar?.querySelector('.dash-nav');
 if (!sidebar || !nav || sidebar.dataset.enhanced === 'true') return;
 sidebar.dataset.enhanced = 'true';

 const subtitle = sidebar.querySelector('.dash-sidebar-head .sub');
 if (subtitle) subtitle.textContent = 'Seller workspace';

 const labels = {
  dropshipping: '1688 Sourcing',
  advertise: 'Promote Store',
  commission: 'Plan & Access',
 };
 Object.entries(labels).forEach(([section, label]) => {
  const item = nav.querySelector(`[data-dash-section="${section}"]`);
  if (!item) return;
  const icon = item.querySelector('i')?.outerHTML || '';
  const badge = item.querySelector('.nav-badge, .nav-new')?.outerHTML || '';
  item.innerHTML = `${icon} ${label}${badge ? ` ${badge}` : ''}`;
  item.setAttribute('aria-label', label);
 });

 const shortcuts = document.createElement('div');
 shortcuts.className = 'seller-nav-shortcuts';
 shortcuts.innerHTML = '<span>Quick actions</span><div><button type="button" data-seller-shortcut="add-product"><i class="fa-solid fa-plus"></i> Add product</button><button type="button" data-seller-shortcut="orders"><i class="fa-solid fa-receipt"></i> Orders</button></div>';
 shortcuts.querySelectorAll('[data-seller-shortcut]').forEach(button => {
  button.addEventListener('click', () => {
   showDash(button.dataset.sellerShortcut);
   closeMobSidebar();
  });
 });
 nav.insertAdjacentElement('beforebegin', shortcuts);

 // Sellers in the dashboard reach the notification center from here.
 const ordersItem = nav.querySelector('[data-dash-section="orders"]');
 if (ordersItem) {
  const item = document.createElement('a');
  item.className = 'dash-nav-item hidden';
  item.dataset.notifyNav = 'true';
  item.setAttribute('role', 'button');
  item.tabIndex = 0;
  item.innerHTML = '<i class="fa-solid fa-bell"></i> Notifications <span class="nav-badge hidden" id="notify-nav-badge">0</span>';
  const open = () => {
   closeMobSidebar();
   openNotificationPanel();
  };
  item.addEventListener('click', open);
  item.addEventListener('keydown', event => {
   if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    open();
   }
  });
  ordersItem.insertAdjacentElement('afterend', item);
  renderNotificationBadge();
 }
}

function showDash(section) {
  if (!canAccessSellerSection(section)) {
  const label = SELLER_ACCESS_CATEGORIES[currentSellerAccessCategory()]?.label || 'Seller Access';
  toast('Access Restricted', `${label} cannot open this seller section.`, 'warn', 6500);
  section = 'overview';
 }
  document.querySelectorAll('.dash-section').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(`ds-${section}`);
  if (el) el.classList.add('active');
 const navItems = document.querySelectorAll('.dash-nav-item[data-dash-section]');
 navItems.forEach(item => {
  const isActive = item.dataset.dashSection === section;
  item.classList.toggle('active', isActive);
  if (isActive) item.setAttribute('aria-current', 'page');
  else item.removeAttribute('aria-current');
 });
 document.querySelector('.dash-main')?.scrollTo({ top: 0, behavior: 'smooth' });
 if (section === 'products') loadSellerProds();
 if (section === 'orders') loadSellerOrders();
 if (section === 'reviews') loadSellerReviews();
 if (section === 'admin') { if (!guardAdminPanel()) return; ensureWhatsAppListingsAdminPanel(); ensureBogoPromoAdminPanel(); loadAdminOverview(); }
 if (section === 'settings') loadSettings();
 if (section === 'withdrawals') { loadWithdrawalData(); loadWithdrawalHistory(); }
 if (section === 'dropshipping') loadDropshipData();
 if (section === 'affiliate') loadAffiliateData();
  if (section === 'advertise') loadSellerAds();
  if (section === 'add-product') {
  setupProductCategoryField();
  ensureSellerPriceCommissionUI();
  const shippingInput = document.getElementById('p-shipping-fee');
  const shippingGroup = shippingInput?.closest('.form-group');
  if (shippingGroup) shippingGroup.innerHTML = `<label class="form-label">BUYSELL delivery fee</label><div class="form-input" style="display:flex;align-items:center;background:var(--cream);color:var(--green);font-weight:700">${fmtN(BUYSELL_DELIVERY_FEE)} flat fee per order — set by BUYSELL</div>`;
  }
 if (section === 'coupons') { 
 loadSellerCoupons(); 
 loadFlashSaleProducts();
}
 if (section === 'analytics') loadSellerAnalytics();
  if (section === 'support') loadBroadcastMessages('seller-broadcast-list');
  if (section === 'permissions') loadSellerPermissions();
  updatePlatformSellerDashboardChrome();
  updateSellerAccessChrome();
}

function setMobActive(btn) {
 document.querySelectorAll('.mob-bot-item').forEach(b => b.classList.remove('active'));
 btn.classList.add('active');
}

function renderWithdrawalHistory(withdrawals) {
 const tbody = document.getElementById('wd-history');
 if (!tbody) return;
 
 if (!withdrawals || withdrawals.length === 0) {
 tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:1rem;color:var(--text3)">No withdrawal history yet</td></tr>';
 return;
 }
 
 tbody.innerHTML = withdrawals.map(w => `
 <tr>
 <td>${fmtDate(w.created_at)}</td>
 <td class="font-bold">${fmtN(w.amount)}</td>
 <td><span class="badge ${w.status === 'paid' ? 'badge-green' : 'badge-gold'}">${w.status}</span></td>
 <td class="text-xs color-text3">${w.id?.substr(0,8) || ' - '}</td>
 </tr>
 `).join('');
}

// ====================================================
// BUYER MOBILE SIDEBAR & NAVIGATION DRAWER
// ====================================================
function openBuyerSidebar() {
 const sidebar = document.getElementById('buyer-sidebar');
 const overlay = document.getElementById('buyer-mob-overlay');
 if (!sidebar) return;
 updateBuyerSidebarUser();
 sidebar.classList.add('open');
 overlay?.classList.add('open');
 document.body.classList.add('buyer-sidebar-open');
}

function closeBuyerSidebar() {
 document.getElementById('buyer-sidebar')?.classList.remove('open');
 document.getElementById('buyer-mob-overlay')?.classList.remove('open');
 document.body.classList.remove('buyer-sidebar-open');
}

function updateBuyerSidebarUser() {
 const loggedEl = document.getElementById('buyer-sidebar-user-logged');
 const guestEl = document.getElementById('buyer-sidebar-user-guest');
 const shortcutsEl = document.getElementById('buyer-sidebar-shortcuts');
 const accountSection = document.getElementById('buyer-sidebar-account-section');
 const logoutBtn = document.getElementById('buyer-sidebar-logout-btn');
 const cartBadge = document.getElementById('buyer-sidebar-cart-badge');
 const wishlistBadge = document.getElementById('buyer-sidebar-wishlist-badge');
 const inboxBadge = document.getElementById('buyer-sidebar-inbox-badge');
 const sellerActionContainer = document.getElementById('buyer-sidebar-seller-actions');

 const currentCartCount = (cart || []).reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
 if (cartBadge) cartBadge.textContent = currentCartCount;
 const currentWishlistCount = (wishlist || []).length;
 if (wishlistBadge) wishlistBadge.textContent = currentWishlistCount;
 const currentInboxCount = document.getElementById('inbox-count')?.textContent || '0';
 if (inboxBadge) inboxBadge.textContent = currentInboxCount;

 if (currentUser) {
  if (loggedEl) loggedEl.style.display = 'flex';
  if (guestEl) guestEl.style.display = 'none';
  if (shortcutsEl) shortcutsEl.style.display = 'grid';
  if (accountSection) accountSection.style.display = 'block';
  if (logoutBtn) logoutBtn.style.display = 'flex';

  const name = currentUser.profile?.name || currentUser.user_metadata?.name || currentUser.email?.split('@')[0] || 'User';
  const email = currentUser.email || '';
  const initial = (name || 'U')[0].toUpperCase();
  const role = (currentUser.profile?.role || currentRole || 'buyer').replace('_', ' ');

  const nameEl = document.getElementById('buyer-sidebar-name');
  if (nameEl) nameEl.textContent = name;
  const emailEl = document.getElementById('buyer-sidebar-email');
  if (emailEl) emailEl.textContent = email;
  const avatarEl = document.getElementById('buyer-sidebar-avatar');
  if (avatarEl) avatarEl.textContent = initial;
  const roleBadge = document.getElementById('buyer-sidebar-role-badge');
  if (roleBadge) {
   roleBadge.textContent = role.charAt(0).toUpperCase() + role.slice(1);
   roleBadge.className = `badge ${role === 'seller' || role === 'admin' ? 'badge-green' : 'badge-gold'}`;
  }

  if (sellerActionContainer) {
   if (profileHasSellerAccess()) {
    sellerActionContainer.innerHTML = `<button class="buyer-sidebar-item buyer-sidebar-seller-btn" onclick="closeBuyerSidebar();showSellerDashboard()"><i class="fa-solid fa-store" style="color:var(--gold)"></i> Switch to Seller Dashboard</button>`;
   } else {
    sellerActionContainer.innerHTML = `<button class="buyer-sidebar-item buyer-sidebar-seller-btn" onclick="closeBuyerSidebar();openEntryAuth('seller','signup')"><i class="fa-solid fa-rocket" style="color:var(--green)"></i> Start Selling on BUYSELL (Free)</button>`;
   }
  }
 } else {
  if (loggedEl) loggedEl.style.display = 'none';
  if (guestEl) guestEl.style.display = 'flex';
  if (shortcutsEl) shortcutsEl.style.display = 'none';
  if (accountSection) accountSection.style.display = 'none';
  if (logoutBtn) logoutBtn.style.display = 'none';
  if (sellerActionContainer) {
   sellerActionContainer.innerHTML = `<button class="buyer-sidebar-item buyer-sidebar-seller-btn" onclick="closeBuyerSidebar();openEntryAuth('seller','signup')"><i class="fa-solid fa-store" style="color:var(--gold)"></i> Open a Seller Store</button>`;
  }
 }
}

window.openBuyerSidebar = openBuyerSidebar;
window.closeBuyerSidebar = closeBuyerSidebar;
window.updateBuyerSidebarUser = updateBuyerSidebarUser;

document.addEventListener('click', function handleBuyerMenuClick(event) {
  const ham = event.target.closest?.('#buyer-ham-btn');
  if (ham) {
    event.preventDefault();
    event.stopPropagation();
    openBuyerSidebar();
    return;
  }
  const closeBtn = event.target.closest?.('.buyer-sidebar-close-btn');
  if (closeBtn) {
    event.preventDefault();
    event.stopPropagation();
    closeBuyerSidebar();
    return;
  }
  const overlay = event.target.closest?.('#buyer-mob-overlay');
  if (overlay) {
    event.preventDefault();
    event.stopPropagation();
    closeBuyerSidebar();
    return;
  }
}, true);

// ====================================================
// SIDEBAR (MOBILE)
// ====================================================
function openMobSidebar() {
 const sidebar = document.getElementById('dash-sidebar');
 const overlay = document.getElementById('mob-overlay');
 const closeBtn = document.getElementById('mob-sidebar-close');
 sidebar?.classList.add('open');
 overlay?.classList.add('open');
 document.body.classList.add('sidebar-open');
 if (closeBtn) closeBtn.style.display = 'block';
}
function closeMobSidebar() {
 document.getElementById('dash-sidebar')?.classList.remove('open');
 document.getElementById('mob-overlay')?.classList.remove('open');
 document.body.classList.remove('sidebar-open');
}

function handleSellerSidebarTap(event) {
 const item = event.target.closest?.('#dash-sidebar [data-dash-section]');
 if (!item) return;
 const section = item.dataset.dashSection;
 if (!section) return;
 event.preventDefault();
 event.stopPropagation();
 showDash(section);
 closeMobSidebar();
}

document.addEventListener('click', handleSellerSidebarTap, true);

// ====================================================
// CAROUSEL
// ====================================================
function slideCarousel(dir) {
 const slides = document.querySelectorAll('.carousel-slide').length;
 if (!slides) return;
 carouselIndex = (carouselIndex + dir + slides) % slides;
 updateCarousel();
}
function goSlide(i) { carouselIndex = i; updateCarousel(); }
function updateCarousel() {
 const track = document.getElementById('carousel-track');
 if (!track) return;
 track.style.transform = `translateX(-${carouselIndex * 100}%)`;
 document.querySelectorAll('.carousel-dot').forEach((d,i) => d.classList.toggle('active', i === carouselIndex));
}
function rebuildCarouselDots() {
 const dotsContainer = document.querySelector('.carousel-dots');
 if (!dotsContainer) return;
 const totalSlides = document.querySelectorAll('.carousel-slide').length;
 dotsContainer.innerHTML = Array.from({ length: totalSlides }, (_, i) => 
  `<button class="carousel-dot ${i === carouselIndex ? 'active' : ''}" onclick="goSlide(${i})" aria-label="Slide ${i + 1}"></button>`
 ).join('');
}

function updateHeroCarouselPromos() {
 const track = document.getElementById('carousel-track');
 if (!track) return;
 const promos = typeof getActiveOngoingPromos === 'function' ? getActiveOngoingPromos() : [];
 
 const existingPromoSlides = track.querySelectorAll('.carousel-slide-promo');

 if (!promos.length) {
  existingPromoSlides.forEach(el => el.remove());
  rebuildCarouselDots();
  if (carouselIndex >= document.querySelectorAll('.carousel-slide').length) {
   carouselIndex = 0;
  }
  updateCarousel();
  return;
 }

 const existingTypes = Array.from(existingPromoSlides).map(el => el.dataset.promoSlide);
 const promoTypes = promos.map(p => p.type);
 const matches = existingTypes.length === promoTypes.length && existingTypes.every((t, i) => t === promoTypes[i]);
 
 if (!matches) {
  existingPromoSlides.forEach(el => el.remove());
  const promoSlidesHtml = promos.map(promo => {
   const isShip = promo.isShipping;
   const tagBg = isShip ? '#0284c7' : '#f59e0b';
   const tagColor = isShip ? '#ffffff' : '#0b1f14';
   const btnClass = isShip ? 'btn btn-primary btn-sm' : 'btn btn-gold btn-sm';
   const imgUrl = promo.imageUrl || (isShip 
     ? 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&h=620&fit=crop&q=82'
     : 'https://images.unsplash.com/photo-1513151233558-d860c5398176?w=1600&h=620&fit=crop&q=82');
   
   return `<div class="carousel-slide carousel-slide-promo" data-promo-slide="${escAttr(promo.type)}">
    <img src="${imgUrl}" alt="${escAttr(promo.title)}" loading="lazy">
    <div class="slide-overlay"></div>
    <div class="slide-content">
     <span class="slide-tag" style="background:${tagBg};color:${tagColor}">
      <i class="fa-solid ${escAttr(promo.badgeIcon)}"></i> ACTIVE PROMOTION
     </span>
     <h2>${escHtml(promo.title)}</h2>
     <p>${escHtml(promo.description)}</p>
     <button type="button" class="${btnClass}" onclick="openPromoInfoModal(${jsArg(promo.type)})">
      ${escHtml(promo.ctaText)} <i class="fa-solid fa-arrow-right"></i>
     </button>
    </div>
   </div>`;
  }).join('');
  track.insertAdjacentHTML('afterbegin', promoSlidesHtml);
 }

 rebuildCarouselDots();
 const total = document.querySelectorAll('.carousel-slide').length;
 if (carouselIndex >= total) {
  carouselIndex = 0;
 }
 updateCarousel();
}

function startCarousel() {
 stopCarousel();
 updateHeroCarouselPromos();
 carouselTimer = setInterval(() => slideCarousel(1), 5000);
 // Touch swipe
 const el = document.getElementById('hero-carousel');
 if (el && !el.dataset.swipeBound) {
  el.dataset.swipeBound = '1';
  el.addEventListener('touchstart', e => { carouselStartX = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - carouselStartX; if (Math.abs(dx) > 40) slideCarousel(dx < 0 ? 1 : -1); }, { passive: true });
 }
}
function stopCarousel() { if (carouselTimer) clearInterval(carouselTimer); }

// ====================================================
// PRODUCTS
// ====================================================
async function loadProducts(options = {}) {
 const { preferCache = true } = options;
 const skeleton = document.getElementById('prods-skeleton');
 const grid = document.getElementById('prods-grid');
 const empty = document.getElementById('prods-empty');
 const errorEl = document.getElementById('prods-error');
 const paginationEl = document.getElementById('prods-pagination');
 const key = cacheKey('products', { all: true });
 const cached = preferCache ? getCachedData(key) : null;
 if (cached?.length) {
  products = cached;
  filteredProducts = [...products];
  applyCurrentFilters();
 } else {
  skeleton?.classList.remove('hidden');
  grid?.classList.add('hidden');
  paginationEl?.classList.add('hidden');
 }
 empty?.classList.add('hidden');
 errorEl?.classList.add('hidden');
 try {
  let allActive = [];
  let batchStart = 0;
  const BATCH_SIZE = 1000;
  while (true) {
   const { data } = await fetchProductRows(q => q
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .range(batchStart, batchStart + BATCH_SIZE - 1));
   const batch = data || [];
   allActive.push(...batch);
   if (batch.length < BATCH_SIZE) break;
   batchStart += BATCH_SIZE;
  }
  products = setCachedData(key, await hydrateProductProfiles(allActive));
  filteredProducts = [...products];
  applyCurrentFilters();
  window.BuysellSearch?.prepareSearch(products);
 } catch(e) {
  skeleton?.classList.add('hidden');
  errorEl?.classList.remove('hidden');
  paginationEl?.classList.add('hidden');
 }
}

async function loadUpcomingProducts() {
 const section = document.getElementById('buyer-upcoming-section');
 const grid = document.getElementById('buyer-upcoming-grid');
 if (!section || !grid) return;
 try {
  const { data, error } = await db
  .from('upcoming_products')
  .select('id,title,description,image_url,video_url,images,videos,launch_date,priority,status,created_at')
  .eq('status', 'active')
  .order('priority', { ascending: false })
  .order('created_at', { ascending: false })
  .limit(8);
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) {
  section.classList.add('hidden');
  grid.innerHTML = '';
  return;
  }
  section.classList.remove('hidden');
  grid.innerHTML = rows.map(upcomingProductCard).join('');
 } catch (e) {
  console.warn('Upcoming products unavailable:', e.message || e);
  section.classList.add('hidden');
 }
}

function upcomingMediaList(row = {}) {
 const images = Array.isArray(row.images) ? row.images.filter(Boolean) : [];
 const videos = Array.isArray(row.videos) ? row.videos.filter(Boolean) : [];
 if (!images.length && row.image_url) images.push(row.image_url);
 if (!videos.length && row.video_url) videos.push(row.video_url);
 return { images, videos };
}

function upcomingProductCard(row) {
 const { images, videos } = upcomingMediaList(row);
 const cover = videos[0] || images[0] || 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=600&h=600&fit=crop';
 const isVideo = !!videos[0];
 const launchText = row.launch_date ? `Launching ${fmtDate(row.launch_date)}` : 'Coming soon';
 return `
 <article class="upcoming-card">
 <div class="upcoming-media">
 ${isVideo
 ? `<video src="${escAttr(cover)}" controls playsinline preload="metadata"></video>`
 : `<img src="${escAttr(cover)}" alt="${escAttr(row.title || 'Upcoming product')}" loading="lazy">`}
 <span class="upcoming-badge"><i class="fa-solid fa-shield-halved"></i> Platform Store</span>
 </div>
 <div class="upcoming-body">
 <span>${escHtml(launchText)}</span>
 <h3>${escHtml(row.title || 'Upcoming Product')}</h3>
 <p>${escHtml(row.description || 'A new official BUYSELL product preview is coming soon.')}</p>
  <button class="btn btn-outline btn-sm" onclick="saveUpcomingProductInterest(${jsArg(row.id)},${jsArg(row.title || 'Upcoming product')})"><i class="fa-solid fa-bell"></i> Notify Me</button>
  </div>
  </article>`;
}

function saveUpcomingProductInterest(productId, title = 'Upcoming product') {
 const saved = readStoredJson('bs_upcoming_interest', []);
 const email = currentUser?.email || '';
 const exists = saved.some(item => item.product_id === productId && (!email || item.email === email));
 if (!exists) {
  saved.push({
  product_id: productId,
  title,
  email,
  user_id: currentUser?.id || '',
  created_at: new Date().toISOString()
  });
  appStorage.setItem('bs_upcoming_interest', JSON.stringify(saved));
 }
 if (!currentUser) {
  toast('Saved on this device', 'Sign in so we can connect this reminder to your account.', 'info');
  showModal('auth-modal');
  toggleAuth('login');
  return;
 }
 toast('Reminder Saved', `We will notify you when ${title} is available.`, 'success');
}

function renderProducts(prods) {
 document.getElementById('prods-skeleton').classList.add('hidden');
 renderCustomCategoryChips();
 renderMarketplaceSearchStatus();
 const grid = document.getElementById('prods-grid');
 const paginationEl = document.getElementById('prods-pagination');
 if (!prods.length) {
  grid.classList.add('hidden');
  document.getElementById('prods-empty').classList.remove('hidden');
  if (paginationEl) paginationEl.classList.add('hidden');
  return;
 }
 document.getElementById('prods-empty').classList.add('hidden');
 grid.classList.remove('hidden');

 const totalPages = Math.ceil(prods.length / MARKETPLACE_PAGE_SIZE) || 1;
 if (marketplaceCurrentPage > totalPages) marketplaceCurrentPage = totalPages;
 if (marketplaceCurrentPage < 1) marketplaceCurrentPage = 1;

 const startIndex = (marketplaceCurrentPage - 1) * MARKETPLACE_PAGE_SIZE;
 const endIndex = Math.min(startIndex + MARKETPLACE_PAGE_SIZE, prods.length);
 const pageProds = prods.slice(startIndex, endIndex);

 grid.innerHTML = renderMarketplaceFeedWithSponsoredAds(pageProds);
 observeSponsoredAdViews(grid);
 renderRecentlyViewed();
 renderBuyerDealShelf();
 renderMarketplacePagination(totalPages, marketplaceCurrentPage, prods.length, startIndex, endIndex);
}

function renderMarketplacePagination(totalPages, currentPage, totalCount, startIdx, endIdx) {
 const container = document.getElementById('prods-pagination');
 if (!container) return;
 if (totalPages <= 1) {
  container.classList.add('hidden');
  container.innerHTML = '';
  return;
 }

 const pages = [];
 if (totalPages <= 7) {
  for (let i = 1; i <= totalPages; i++) pages.push(i);
 } else {
  pages.push(1);
  if (currentPage > 3) pages.push('ellipsis-start');
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  for (let i = start; i <= end; i++) pages.push(i);
  if (currentPage < totalPages - 2) pages.push('ellipsis-end');
  pages.push(totalPages);
 }

 const pageButtonsHtml = pages.map((p, idx) => {
  if (typeof p === 'string') {
   return '<span class="bs-page-ellipsis" aria-hidden="true">…</span>';
  }
  const isActive = p === currentPage;
  return `<button type="button" class="bs-page-btn ${isActive ? 'active' : ''}" ${isActive ? 'aria-current="page"' : ''} onclick="changeMarketplacePage(${p})">${p}</button>`;
 }).join('');

 container.innerHTML = `
  <div class="bs-pagination-info">
   Showing <strong>${startIdx + 1}–${endIdx}</strong> of <strong>${totalCount}</strong> products (Page ${currentPage} of ${totalPages})
  </div>
  <div class="bs-pagination-controls">
   <button type="button" class="bs-page-btn bs-page-prev" ${currentPage <= 1 ? 'disabled' : ''} onclick="changeMarketplacePage(${currentPage - 1})" aria-label="Previous page">
    <i class="fa-solid fa-chevron-left" aria-hidden="true"></i> Prev
   </button>
   ${pageButtonsHtml}
   <button type="button" class="bs-page-btn bs-page-next" ${currentPage >= totalPages ? 'disabled' : ''} onclick="changeMarketplacePage(${currentPage + 1})" aria-label="Next page">
    Next <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
   </button>
  </div>
 `;
 container.classList.remove('hidden');
}

function changeMarketplacePage(newPage) {
 const totalPages = Math.ceil(filteredProducts.length / MARKETPLACE_PAGE_SIZE) || 1;
 if (newPage < 1 || newPage > totalPages) return;
 marketplaceCurrentPage = newPage;
 try {
  const url = new URL(window.location.href);
  if (newPage > 1) url.searchParams.set('page', String(newPage));
  else url.searchParams.delete('page');
  window.history.replaceState({ page: newPage }, '', `${url.pathname}${url.search}${url.hash}`);
 } catch (_) {}
 renderProducts(filteredProducts);
 const scrollTarget = document.querySelector('.products-section') || document.getElementById('prods-grid');
 if (scrollTarget) {
  scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
 }
}
window.changeMarketplacePage = changeMarketplacePage;


let activePromotionsState = {
 loading: false,
 settings: null,
};

function getActiveOngoingPromos() {
 const settings = activePromotionsState?.settings || bogoCheckoutState?.settings || null;
 const bogoEnabled = settings ? settings.bogo_promo_enabled === true : true;
 const shipEnabled = settings ? settings.free_shipping_promo_enabled === true : false;
 const share = settings ? bogoNumber(settings.bogo_profit_share_percent, 10) : 10;
 if (!bogoEnabled && !shipEnabled) return [];
 const list = [];
 if (bogoEnabled) {
  list.push({
   type: 'bogo',
   label: 'Ongoing Promotion',
   badgeIcon: 'fa-gift',
   title: 'Free Gift With Every Order',
   description: 'Every order unlocks a complimentary gift reward. Pick your free bonus items at checkout!',
   ctaText: 'Claim Free Gift',
   imageUrl: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=800&fit=crop&q=80',
   isShipping: false,
  });
 }
 if (shipEnabled) {
  const minVal = settings ? bogoNumber(settings.free_shipping_min_order_value, 0) : 0;
  const minDesc = minVal > 0 ? ` on orders from ₦${minVal.toLocaleString()}` : '';
  list.push({
   type: 'shipping',
   label: 'Ongoing Promotion',
   badgeIcon: 'fa-truck-fast',
   title: 'Platform-Funded Free Shipping',
   description: `Enjoy free or subsidized courier delivery${minDesc}. BUYSELL pays your shipping subsidy!`,
   ctaText: 'Shop Eligible Deals',
   imageUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&fit=crop&q=80',
   isShipping: true,
  });
 }
 return list;
}

function renderOngoingPromoCard(promo) {
 return `<article class="native-sponsored-card native-promo-card ${promo.isShipping ? 'promo-shipping' : ''}" data-promo-card="${escAttr(promo.type)}">
  <div class="native-ad-media">
   <img src="${escAttr(promo.imageUrl)}" alt="${escAttr(promo.title)}" loading="lazy">
  </div>
  <div class="native-ad-body">
   <span class="native-promo-label"><i class="fa-solid ${escAttr(promo.badgeIcon)}"></i> ${escHtml(promo.label)}</span>
   <h3>${escHtml(promo.title)}</h3>
   <p>${escHtml(promo.description)}</p>
   <button type="button" class="native-promo-cta" onclick="openPromoInfoModal(${jsArg(promo.type)})">${escHtml(promo.ctaText)} <i class="fa-solid fa-arrow-right"></i></button>
  </div>
 </article>`;
}

function updateDealBoardPromos() {
 const board = document.querySelector('.buyer-deal-board');
 if (!board) return;
 const promos = getActiveOngoingPromos();
 let promoCard = board.querySelector('.deal-board-card-promo');
 if (!promos.length) {
  promoCard?.remove();
  return;
 }
 const primary = promos[0];
 if (!promoCard) {
  promoCard = document.createElement('button');
  promoCard.className = 'deal-board-card deal-board-card-promo';
  const flashPicks = board.querySelector('.deal-board-card-orange');
  if (flashPicks) {
   board.insertBefore(promoCard, flashPicks);
  } else {
   board.appendChild(promoCard);
  }
 }
 promoCard.onclick = () => openPromoInfoModal(primary.type);
 promoCard.innerHTML = `
  <i class="fa-solid ${escAttr(primary.badgeIcon)}"></i>
  <span>Active Promo</span>
  <strong>${primary.isShipping ? 'Free Shipping' : 'Free Gift Offer'}</strong>
`;
}

function renderOngoingPromosBanner() {
 const prodsGrid = document.getElementById('prods-grid') || document.getElementById('prods-skeleton');
 if (!prodsGrid) return;
 const promos = getActiveOngoingPromos();
 let banner = document.getElementById('ongoing-promos-banner');
 if (!promos.length) {
  banner?.remove();
  return;
 }
 if (!banner) {
  banner = document.createElement('div');
  banner.id = 'ongoing-promos-banner';
  banner.className = 'buyer-inner ongoing-promos-strip';
  prodsGrid.parentNode.insertBefore(banner, prodsGrid);
 }
 banner.innerHTML = promos.map(promo => `
  <div class="promo-strip-card ${promo.isShipping ? 'promo-shipping' : ''}" onclick="openPromoInfoModal(${jsArg(promo.type)})">
   <div class="promo-strip-icon"><i class="fa-solid ${escAttr(promo.badgeIcon)}"></i></div>
   <div class="promo-strip-text">
    <strong>${escHtml(promo.title)}</strong>
    <span>${escHtml(promo.description)}</span>
   </div>
   <span class="promo-strip-badge">Live Offer <i class="fa-solid fa-arrow-right"></i></span>
  </div>
 `).join('');
}

function updateAnnouncementPromos() {
 const promos = getActiveOngoingPromos();
 if (!promos.length) return;
 const promoItems = promos.map(p => `<span><i class="fa-solid ${escAttr(p.badgeIcon)}" style="color:${p.isShipping ? '#38bdf8' : 'var(--gold)'}"></i> <strong>${escHtml(p.title)}:</strong> ${escHtml(p.description)}</span>`).join('');
 document.querySelectorAll('.nav-announcement').forEach(bar => {
  if (!bar.dataset.originalAnnouncement) bar.dataset.originalAnnouncement = bar.innerHTML;
  bar.innerHTML = `${promoItems}${bar.dataset.originalAnnouncement}`;
 });
}

async function loadActivePromotions() {
 try {
  activePromotionsState.loading = true;
  // bogo-promo checks for a token, so send the shopper's, or the public
  // (anon) key for visitors. With the apikey header alone every request was
  // refused (401) and the promotions never loaded.
  let token = SB_KEY;
  try {
   token = (await db.auth.getSession()).data.session?.access_token || SB_KEY;
  } catch (_) {}
  const res = await fetch(`${EDGE_URL}/bogo-promo`, {
   method: 'POST',
   headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
    'apikey': SB_KEY
   },
   body: JSON.stringify({ action: 'active_promos' })
  });
  const data = await res.json();
  if (data?.settings) {
   activePromotionsState.settings = data.settings;
   if (bogoCheckoutState && !bogoCheckoutState.settings) {
    bogoCheckoutState.settings = data.settings;
   }
   renderOngoingPromosBanner();
   updateAnnouncementPromos();
   updateHeroCarouselPromos();
   updateDealBoardPromos();
   if (products && products.length) renderProducts(filteredProducts);
  }
 } catch (e) {
  console.warn('Could not load active promotions:', e);
 } finally {
  activePromotionsState.loading = false;
 }
}

function openPromoInfoModal(type = 'bogo') {
 let modal = document.getElementById('promo-info-modal');
 if (!modal) {
  modal = document.createElement('div');
  modal.id = 'promo-info-modal';
  modal.className = 'modal-overlay';
  document.body.appendChild(modal);
 }

 const isShipping = type === 'shipping';
 const settings = activePromotionsState?.settings || bogoCheckoutState?.settings || {};
 const sharePercent = bogoNumber(settings.bogo_profit_share_percent, 10);
 const minOrder = bogoNumber(settings.bogo_min_order_value, 0);
 const shippingMin = bogoNumber(settings.free_shipping_min_order_value, 0);

 modal.innerHTML = `
  <div class="modal-box" style="max-width:540px;padding:1.5rem">
   <button class="modal-close" onclick="closeModal('promo-info-modal')" aria-label="Close"><i class="fa-solid fa-times"></i></button>
   <div style="text-align:center;margin-bottom:1.25rem">
    <div style="width:58px;height:58px;margin:0 auto .75rem;border-radius:16px;background:${isShipping ? '#e0f2fe' : '#fef3c7'};color:${isShipping ? '#0284c7' : '#b45309'};display:flex;align-items:center;justify-content:center;font-size:1.75rem">
     <i class="fa-solid ${isShipping ? 'fa-truck-fast' : 'fa-gift'}"></i>
    </div>
    <span class="badge ${isShipping ? 'badge-blue' : 'badge-gold'}" style="margin-bottom:.5rem">${isShipping ? 'Free Delivery Promo' : 'Free Gift Promo'}</span>
    <h2 style="font-size:1.35rem;margin:0 0 .4rem">${isShipping ? 'Platform-Funded Free Shipping' : 'Free Gift with Every Purchase'}</h2>
    <p class="text-xs color-text3" style="max-width:420px;margin:0 auto">${isShipping ? 'BUYSELL pays the courier delivery subsidy on qualifying orders.' : 'Enjoy a complimentary gift reward on qualifying marketplace orders.'}</p>
   </div>

   <div style="background:var(--cream);border:1px solid var(--border);border-radius:14px;padding:1rem;margin-bottom:1.25rem">
    <h4 style="font-size:.85rem;margin:0 0 .75rem;display:flex;align-items:center;gap:.4rem;color:var(--text)"><i class="fa-solid fa-circle-check color-green"></i> How It Works:</h4>
    <div style="display:flex;flex-direction:column;gap:.65rem;font-size:.8rem;color:var(--text2)">
     ${isShipping ? `
      <div style="display:flex;gap:.65rem;align-items:flex-start">
       <span style="width:20px;height:20px;border-radius:50%;background:#0284c7;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;flex-shrink:0">1</span>
       <span>Browse marketplace products and add items to your cart.</span>
      </div>
      <div style="display:flex;gap:.65rem;align-items:flex-start">
       <span style="width:20px;height:20px;border-radius:50%;background:#0284c7;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;flex-shrink:0">2</span>
       <span>${shippingMin > 0 ? `Orders with merchandise total of <strong>₦${shippingMin.toLocaleString()}</strong> or more qualify for platform delivery subsidy.` : 'Qualifying checkouts receive automatic platform delivery subsidy.'}</span>
      </div>
      <div style="display:flex;gap:.65rem;align-items:flex-start">
       <span style="width:20px;height:20px;border-radius:50%;background:#0284c7;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;flex-shrink:0">3</span>
       <span>Discount is applied automatically at checkout — no coupon code needed!</span>
      </div>
     ` : `
      <div style="display:flex;gap:.65rem;align-items:flex-start">
       <span style="width:20px;height:20px;border-radius:50%;background:#b45309;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;flex-shrink:0">1</span>
       <span>Add any items from verified sellers to your cart.</span>
      </div>
      <div style="display:flex;gap:.65rem;align-items:flex-start">
       <span style="width:20px;height:20px;border-radius:50%;background:#b45309;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;flex-shrink:0">2</span>
       <span><strong>Every qualifying order unlocks</strong> a complimentary gift reward allowance.</span>
      </div>
      <div style="display:flex;gap:.65rem;align-items:flex-start">
       <span style="width:20px;height:20px;border-radius:50%;background:#b45309;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;flex-shrink:0">3</span>
       <span>At checkout, choose your free gift from the eligible catalogue. If covered by your allowance, it is 100% free!</span>
      </div>
     `}
    </div>
   </div>

   <button type="button" class="btn btn-primary btn-full" onclick="closeModal('promo-info-modal');scrollToMarketplaceProducts()"><i class="fa-solid fa-bag-shopping"></i> Start Shopping &amp; Qualify</button>
  </div>
 `;
 showModal('promo-info-modal');
}

function scrollToMarketplaceProducts() {
 const el = document.getElementById('prods-grid') || document.querySelector('.products-section');
 if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderMarketplaceFeedWithSponsoredAds(prods) {
 try {
  const promoCards = typeof getActiveOngoingPromos === 'function' ? getActiveOngoingPromos().map(renderOngoingPromoCard) : [];
  const ads = (typeof adPopupAds !== 'undefined' && Array.isArray(adPopupAds)) ? adPopupAds : [];
  const hasAds = Boolean(ads.length);
  const hasPromos = Boolean(promoCards.length);

  if (!hasAds && !hasPromos) return prods.map(product => prodCard(product)).join('');

  const feed = [];
  let adIndex = 0;
  let promoIndex = 0;
  const firstPlacement = Math.min(4, prods.length);

  prods.forEach((product, index) => {
   feed.push(prodCard(product));
   const productPosition = index + 1;
   const shouldPlace = productPosition === firstPlacement
    || (productPosition > firstPlacement && (productPosition - firstPlacement) % 10 === 0);
   if (shouldPlace) {
    if (hasPromos && (!hasAds || (productPosition === firstPlacement) || (promoIndex < promoCards.length))) {
     feed.push(promoCards[promoIndex % promoCards.length]);
     promoIndex++;
    } else if (hasAds) {
     feed.push(renderSponsoredAdCard(ads[adIndex % ads.length]));
     adIndex++;
    }
   }
  });

  return feed.join('');
 } catch (err) {
  console.warn('Feed rendering fallback to regular products:', err);
  return prods.map(product => prodCard(product)).join('');
 }
}

// Ad media used to live on Supabase Storage, whose free plan allows 5 GB of
// downloads a month. Autoplaying ad videos in the feed (about 7 MB a visitor)
// used that up in December 2026, and Supabase then blocked the whole project,
// taking the site offline. So ads now upload to Cloudinary like product media,
// and a video card shows a still with a play button: the video downloads only
// when someone taps it.
/** The still for a Cloudinary ad video, or '' for older ads kept on Supabase (they show a plain background). */
function adVideoPosterUrl(mediaUrl) {
 return productThumbnail({ video_url: mediaUrl }, 480);
}

function renderSponsoredAdCard(ad) {
 const title = ad.title || 'Sponsored offer';
 const description = ad.description || 'Discover an offer selected for BUYSELL shoppers.';
 const sellerId = getAdSellerId(ad);
 const destination = sellerId ? '#' : getAdLink(ad);
 const poster = ad.media_type === 'video' ? adVideoPosterUrl(ad.media_url) : '';
 const media = ad.media_url
  ? (ad.media_type === 'video'
   ? `<button type="button" class="native-ad-play" data-ad-video="${escAttr(ad.media_url)}" onclick="event.preventDefault();event.stopPropagation();playSponsoredAdVideo(this)" aria-label="Play video: ${escAttr(title)}">
       ${poster ? `<img class="native-ad-poster" src="${escAttr(poster)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
       <span class="native-ad-play-icon"><i class="fa-solid fa-play"></i></span>
       <span class="native-ad-play-label">Tap to play</span>
      </button>`
   : `<img src="${escAttr(ad.media_url)}" alt="${escAttr(title)}" loading="lazy">`)
  : `<div class="native-ad-media-fallback"><i class="fa-solid fa-bullhorn"></i></div>`;

 return `<article class="native-sponsored-card" data-sponsored-ad data-ad-id="${escAttr(ad.id)}">
  <div class="native-ad-media">${media}</div>
  <div class="native-ad-body">
   <span class="native-ad-label"><i class="fa-solid fa-bullhorn"></i> Sponsored</span>
   <h3>${escHtml(title)}</h3>
   <p>${escHtml(description)}</p>
   <a class="native-ad-cta" href="${escAttr(destination)}" onclick="openAdDestination(${jsArg(ad.id)}, event)">${escHtml(ad.cta_text || 'Explore offer')} <i class="fa-solid fa-arrow-up-right-from-square"></i></a>
  </div>
 </article>`;
}

function playSponsoredAdVideo(button) {
 const src = button?.dataset.adVideo;
 if (!src) return;
 const video = document.createElement('video');
 video.src = src;
 video.controls = true;
 video.playsInline = true;
 video.preload = 'auto';
 const poster = button.querySelector('img.native-ad-poster');
 if (poster?.complete && poster.naturalWidth) video.poster = poster.src;
 button.replaceWith(video);
 video.play().catch(() => {});
}

function observeSponsoredAdViews(scope = document) {
 sponsoredAdObserver?.disconnect();
 const cards = [...scope.querySelectorAll('[data-sponsored-ad]')];
 if (!cards.length) return;

 const registerView = card => {
  const adId = card.dataset.adId;
  if (!adId || viewedSponsoredAdIds.has(adId)) return;
  viewedSponsoredAdIds.add(adId);
  trackAdStat(adId, 'view');
 };

 if (!('IntersectionObserver' in window)) {
  cards.forEach(registerView);
  return;
 }

 sponsoredAdObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
   if (!entry.isIntersecting) return;
   registerView(entry.target);
   sponsoredAdObserver?.unobserve(entry.target);
  });
 }, { threshold: 0.55 });
 cards.forEach(card => sponsoredAdObserver.observe(card));
}

function isFocusedMarketplaceBrowse() {
 return Boolean(activeFilters.category && activeFilters.category !== 'all') || Boolean(activeFilters.search);
}

function readRecentlyViewedIds() {
 return readStoredJson('bs_recently_viewed', []);
}

function rememberRecentlyViewed(id) {
 if (!id) return;
 const next = [id, ...readRecentlyViewedIds().filter(item => item !== id)].slice(0, 12);
 appStorage.setItem('bs_recently_viewed', JSON.stringify(next));
 renderRecentlyViewed();
}

function clearRecentlyViewed() {
 appStorage.removeItem('bs_recently_viewed');
 renderRecentlyViewed();
}

function renderRecentlyViewed() {
 const section = document.getElementById('recently-viewed-section');
 const grid = document.getElementById('recently-viewed-grid');
 if (!section || !grid || !products?.length) return;
 if (isFocusedMarketplaceBrowse()) {
  section.classList.add('hidden');
  return;
 }
 const recentProducts = readRecentlyViewedIds()
 .map(id => products.find(product => product.id === id))
 .filter(Boolean)
 .slice(0, 8);
 section.classList.toggle('hidden', recentProducts.length === 0);
 grid.innerHTML = recentProducts.map(product => compactProductButton(product)).join('');
}

function renderBuyerDealShelf() {
 const section = document.getElementById('buyer-deals-section');
 const grid = document.getElementById('buyer-deals-grid');
 if (!section || !grid || !products?.length) return;
 if (isFocusedMarketplaceBrowse()) {
  section.classList.add('hidden');
  return;
 }
 const deals = products
 .filter(product => Number(product.price || 0) > 0 && Number(product.price || 0) <= 10000 && Number(product.stock_quantity ?? 1) !== 0)
 .sort((a, b) => Number(a.price || 0) - Number(b.price || 0))
 .slice(0, 10);
 section.classList.toggle('hidden', deals.length === 0);
 grid.innerHTML = deals.map(product => compactProductButton(product)).join('');
}

const PRODUCT_PLACEHOLDER_IMAGE = 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=400&h=400&fit=crop';

/**
 * Best still picture for a product. Many WhatsApp imports have a video but no
 * photo, so Cloudinary renders a frame from the video (so_auto picks one)
 * instead of showing a stock picture.
 */
function productThumbnail(product = {}, size = 600) {
 const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
 const photo = product.image_url || images[0];
 if (photo) return photo;
 const videos = Array.isArray(product.videos) ? product.videos.filter(Boolean) : [];
 const video = String(product.video_url || videos[0] || '');
 if (!video.includes('res.cloudinary.com/') || !video.includes('/video/upload/')) return '';
 // Two sizes only (Cloudinary bills each resized copy), in the format the
 // React pages use, so both share one copy.
 const width = Number(size) <= 200 ? 160 : 480;
 const still = video.replace('/video/upload/', `/video/upload/so_auto,q_auto,c_fill,w_${width},h_${width}/`).split('?')[0];
 return /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(still) ? still.replace(/\.[a-z0-9]+$/i, '.jpg') : `${still}.jpg`;
}

function compactProductButton(product) {
 const thumb = productThumbnail(product, 300) || PRODUCT_PLACEHOLDER_IMAGE;
 const now = new Date();
 const displayPrice = product.flash_price && product.flash_end && new Date(product.flash_end) > now ? product.flash_price : product.price;
 return `<button class="recent-item" onclick="openProduct(${jsArg(product.id)})"><img src="${escAttr(thumb)}" alt="${escAttr(product.name || 'Product')}" loading="lazy"><div><strong>${escHtml(product.name || 'Product')}</strong><span>${fmtN(displayPrice)}</span></div></button>`;
}

function prodCard(p) {
 const now = new Date();
 const isFlashActive = p.flash_price && p.flash_end && new Date(p.flash_end) > now;
 const displayPrice = isFlashActive ? p.flash_price : p.price;
 const platformProduct = isPlatformProduct(p);
 const sellerLabel = platformProduct ? 'BUYSELL Platform Store' : getPlatformStoreLabel(p.profiles || {});
 
 const discount = p.original_price > displayPrice 
 ? Math.round((1 - displayPrice / p.original_price) * 100) 
 : 0;

 const imageList = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
 // Photo first, then a still from the product's video, then a placeholder.
 const resolvedCardThumbnail = productThumbnail(p) || PRODUCT_PLACEHOLDER_IMAGE;

 const cartItem = {
 id: p.id,
 name: p.name,
 price: displayPrice,
 shipping_fee: itemShippingFee(p),
 shipping_cost: itemShippingFee(p),
 image_url: resolvedCardThumbnail, 
 seller_id: p.seller_id,
 profiles: p.profiles,
 is_flash: isFlashActive
 };

 const stockPct = p.stock_quantity !== undefined ? p.stock_quantity : 999;
 const isSoldOut = stockPct === 0;
 const stockLabel = isSoldOut ? 'Sold out' : stockPct <= 5 ? `Only ${stockPct} left` : 'In stock';

 const imageCount = imageList.length > 0 ? imageList.length : (p.image_url ? 1 : 0);
 const videoCount = Array.isArray(p.videos) ? p.videos.length : (p.video_url || p.has_video ? 1 : 0);
 const isSaved = wishlist.includes(p.id);

 const badges = [
 isFlashActive ? `<span class="prod-badge" style="background:var(--red); color:#fff;"><i class="fa-solid fa-bolt"></i> Flash</span>` : '',
 discount && !isFlashActive ? `<span class="prod-badge prod-badge-discount">-${discount}%</span>` : '',
 videoCount > 0 ? `<span class="prod-badge prod-badge-video"><i class="fa-solid fa-video"></i> Video (${videoCount})</span>` : '',
 imageCount > 1 ? `<span class="prod-badge" style="background:var(--blue); color:#fff;"><i class="fa-solid fa-camera"></i> Photos (${imageCount})</span>` : '',
 platformProduct ? `<span class="prod-badge prod-badge-platform"><i class="fa-solid fa-shield-halved"></i> Platform Store</span>` : '',
 p.category === 'dropship' ? `<span class="prod-badge prod-badge-drop">Dropship</span>` : '',
 p.seller_verified ? `<span class="prod-badge prod-badge-verified"><i class="fa-solid fa-check"></i> Verified</span>` : ''
 ].filter(Boolean).join('');

 // Stars only for real reviews; a product with none says so instead of showing 5.0.
 const reviewCount = Number(p.review_count || 0);
 const ratingHtml = reviewCount > 0
  ? `<span class="stars sm">${starIcons(Number(p.avg_rating) || 0)}</span><span class="text-xs color-text3">${(Number(p.avg_rating) || 0).toFixed(1)} (${reviewCount})</span>`
  : '<span class="prod-new-listing"><i class="fa-solid fa-seedling"></i> New listing</span>';

 const serializedCartData = JSON.stringify(cartItem)
 .replace(/&/g, '&amp;')
 .replace(/"/g, '&quot;')
 .replace(/'/g, '&#x27;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;');

 return `
 <div class="prod-card ${platformProduct ? 'platform-product' : ''}" onclick="openProduct(${jsArg(p.id)})">
 <div class="prod-img-wrap">
 <img src="${resolvedCardThumbnail}" alt="${escHtml(p.name)}" loading="lazy">
 ${badges ? `<div class="prod-flags">${badges}</div>` : ''}
 <button type="button" class="prod-wish${isSaved ? ' is-saved' : ''}" data-wish-id="${escAttr(String(p.id))}" onclick="toggleWishlist(${jsArg(p.id)}, event)" aria-pressed="${isSaved}" aria-label="Save ${escAttr(p.name)} to wishlist" title="${isSaved ? 'Saved to your wishlist' : 'Save to wishlist'}"><i class="fa-${isSaved ? 'solid' : 'regular'} fa-heart" aria-hidden="true"></i></button>
 ${isSoldOut 
 ? `<div class="prod-sold-overlay"><span class="prod-sold-label">SOLD OUT</span></div>` 
 : `<button class="prod-quick-add" onclick="event.stopPropagation();addToCart(${serializedCartData})" aria-label="Add to cart"><i class="fa-solid fa-cart-plus"></i></button>`
 }
 </div>
 <div class="prod-body">
 <div class="prod-name">${escHtml(p.name)}</div>
 <div class="prod-price-row">
 <span class="prod-price">${fmtN(displayPrice)}</span>
 ${p.original_price > displayPrice ? `<span class="prod-orig">${fmtN(p.original_price)}</span>` : ''}
 </div>
 <div class="prod-rating-row">${ratingHtml}<span class="prod-stock-label">${escHtml(stockLabel)}</span></div>
 <div class="prod-location"><i class="fa-solid fa-map-marker-alt" style="font-size:.6rem"></i>${escHtml(p.location||'Nigeria')}</div>
 <a class="prod-store-link ${platformProduct ? 'platform-store-link' : ''}" onclick="event.stopPropagation();viewStorefront(${jsArg(p.seller_id)})"><i class="fa-solid ${platformProduct ? 'fa-shield-halved' : 'fa-store'}" style="font-size:.6rem"></i>${escHtml(sellerLabel)}</a>
 ${!isSoldOut ? `<button class="prod-mobile-add" onclick="event.stopPropagation();addToCart(${serializedCartData})"><i class="fa-solid fa-cart-plus"></i> Add to Cart</button>` : ''}
 </div>
 </div>`;
}

// ====================================================
// FILTERS & SEARCH
// ====================================================

const CATEGORY_PAGE_LABELS = {
 all: 'All Products',
 trending: 'Trending Products',
 electronics: 'Electronics',
 phones: 'Phones & Tablets',
 fashion: 'Fashion',
 women: 'Women',
 men: 'Men',
 home: 'Home & Kitchen',
 beauty: 'Beauty & Health',
 sports: 'Sports',
 arts: 'Arts & Crafts',
 'toys & games': 'Toys & Games',
 'musical instruments': 'Musical Instruments',
 'services': 'Services & Classes',
 'vehicles': 'Vehicles',
 dropship: 'Dropshipping Products',
 upcoming: 'Upcoming Products',
};

const CATEGORY_PAGE_URLS = {
 all: '/products',
 trending: '/category/trending',
 electronics: '/category/electronics',
 phones: '/category/phones',
 fashion: '/category/fashion',
 women: '/category/women',
 men: '/category/men',
 home: '/category/home',
 beauty: '/category/beauty',
 sports: '/category/sports',
 arts: '/category/arts',
 'toys & games': '/category/toys-games',
 'musical instruments': '/category/musical-instruments',
 'services': '/category/services',
 'vehicles': '/category/vehicles',
 dropship: '/category/dropship',
 upcoming: '/upcoming',
};

const MARKETPLACE_BUILTIN_CATEGORIES = new Set([
 'all', 'trending', 'electronics', 'phones', 'fashion', 'women', 'men', 'home', 'beauty', 'sports', 'arts',
 'toys & games', 'musical instruments', 'services', 'vehicles', 'dropship', 'upcoming'
]);

function normalizeProductCategory(value = '') {
 return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function categoryLabel(cat) {
 const category = normalizeProductCategory(cat);
 return CATEGORY_PAGE_LABELS[category] || String(category || 'Products').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function productMatchesMarketplaceCategory(product, category) {
 const selected = normalizeProductCategory(category);
 const value = normalizeProductCategory(product?.category);
 if (!selected || selected === 'all') return true;
 if (selected === 'trending') return Number(product?.review_count || 0) > 0 || Number(product?.avg_rating || 0) >= 4;
 // Men and Women list products made for them, and unisex ones on both.
 if (selected === 'men' || selected === 'women') {
  const audience = normalizeProductCategory(product?.audience);
  return audience === selected || audience === 'unisex';
 }
 const matchingTerms = {
  phones: ['phone', 'mobile', 'tablet', 'gadget', 'accessor'],
  electronics: ['electronics', 'electronic', 'laptop', 'computer', 'audio', 'television', 'tv', 'tech'],
  fashion: ['fashion', 'clothing', 'apparel', 'shoe', 'bag', 'watch'],
  home: ['home', 'furniture', 'kitchen', 'appliance', 'decor'],
  beauty: ['beauty', 'skincare', 'cosmetic', 'fragrance', 'perfume', 'personal care'],
  sports: ['sport', 'fitness', 'gym', 'activewear', 'outdoor'],
  // Not "arts" or "art" as a word part: "auto parts" and "party" contain them.
  arts: ['craft', 'handmade', 'artwork', 'painting'],
  dropship: ['dropship', '1688', 'sourcing'],
 };
 if (matchingTerms[selected]) {
  return value === selected || matchingTerms[selected].some(term => value === term || value.includes(term));
 }
 // Custom seller categories are exact matches so unrelated listings do not leak
 // into a category page just because their labels happen to share a word.
 return value === selected;
}

function renderCustomCategoryChips() {
 const anchor = document.querySelector('.cats-section .cats-strip');
 if (!anchor) return;
 let section = document.getElementById('custom-category-section');
 if (!section) {
  section = document.createElement('section');
  section.id = 'custom-category-section';
  section.className = 'custom-category-section hidden';
  anchor.insertAdjacentElement('afterend', section);
 }

 const categories = new Map();
 (products || []).forEach(product => {
  const key = normalizeProductCategory(product?.category);
  if (!key || MARKETPLACE_BUILTIN_CATEGORIES.has(key)) return;
  const saved = categories.get(key) || { key, label: categoryLabel(key), count: 0 };
  saved.count += 1;
  categories.set(key, saved);
 });
 const rows = [...categories.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
 if (!rows.length) {
  section.classList.add('hidden');
  section.innerHTML = '';
  return;
 }

 section.classList.remove('hidden');
 section.innerHTML = '<div class="custom-category-heading"><i class="fa-solid fa-tags"></i><span>More categories</span></div><div class="custom-category-chips"></div>';
 const chips = section.querySelector('.custom-category-chips');
 rows.forEach(row => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `cat-chip custom-category-chip${normalizeProductCategory(activeFilters.category) === row.key ? ' active' : ''}`;
  button.dataset.cat = row.key;
  button.innerHTML = `<span>${escHtml(row.label)}</span><small>${row.count}</small>`;
  button.addEventListener('click', () => filterCat(row.key, { updateUrl: true, scroll: true }));
  chips.appendChild(button);
 });
}

function setCategoryUrl(cat) {
 const url = new URL(window.location.href);
 url.searchParams.set('view', 'shop');
 if (!cat || cat === 'all') url.searchParams.delete('category');
 else url.searchParams.set('category', cat);
 url.searchParams.delete('product');
 url.searchParams.delete('store');
 url.searchParams.delete('page');
 if (window.history?.replaceState) {
  history.replaceState({ category: cat || 'all', view: 'shop', page: 1 }, '', `${url.pathname}${url.search}${url.hash}`);
 }
}

function filterCat(cat, options = {}) {
 marketplaceCurrentPage = 1;
 const selected = normalizeProductCategory(cat) || 'all';
 document.querySelectorAll('.cat-chip').forEach(c => c.classList.toggle('active', c.dataset.cat === selected));
 document.querySelectorAll('[data-category-link]').forEach(btn => btn.classList.toggle('active', btn.dataset.categoryLink === selected));
 const sectionTitle = document.getElementById('section-title-text');
 if (selected === 'all') {
  delete activeFilters.category;
  if (sectionTitle) sectionTitle.textContent = 'Latest Products';
 } else {
  activeFilters.category = selected;
  if (sectionTitle) sectionTitle.textContent = categoryLabel(selected);
 }
 applyCurrentFilters();
 renderCustomCategoryChips();
 if (options.updateUrl) setCategoryUrl(selected);
 if (options.scroll) {
  switchBuyerTab?.('shop');
  document.querySelector('.products-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
 }
}

function openCategoryPage(cat) {
 const selected = normalizeProductCategory(cat) || 'all';
 appStorage.setItem('bs_last_market_route', 'index.html?view=shop');
 if (window.history?.replaceState) {
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'shop');
  url.searchParams.delete('product');
  url.searchParams.delete('store');
  window.history.replaceState({ view: 'shop' }, '', `${url.pathname}${url.search}${url.hash}`);
 }
 window.location.href = CATEGORY_PAGE_URLS[selected] || `/products?category=${encodeURIComponent(selected)}`;
}

let searchTimeout;
// Typo fixes and ranking from the latest search, for the status line and the "Best match" sort.
let marketplaceSearchResult = { fixes: [], partial: false };
let marketplaceSearchRank = new Map();
// While results come from a photo: { thumbnail, query }, or { pending: true } while it is read.
let marketplacePhotoSearch = null;
// The highlighted suggestion under the search box (-1: none).
let marketplaceSuggestIndex = -1;
const RECENT_SEARCHES_KEY = 'bs_recent_searches';

// Marketplace search is intentionally local and deterministic: results are
// instant, work on weak connections, and are easy to share through `?q=`.
// The matching lives in src/lib/productSearch.js (window.BuysellSearch), which
// the category pages share.
function normalizeMarketplaceSearch(query = '') {
 return String(query || '').trim().replace(/\s+/g, ' ').slice(0, 100);
}

function marketplaceSearchProducts(rows, query) {
 if (!window.BuysellSearch) {
  const term = normalizeMarketplaceSearch(query).toLowerCase();
  return rows.filter(product => [product.name, product.description, product.category].join(' ').toLowerCase().includes(term));
 }
 marketplaceSearchResult = window.BuysellSearch.searchProducts(rows, query);
 return marketplaceSearchResult.items;
}

function marketplaceSearchSuggestions(query) {
 return window.BuysellSearch?.searchSuggestions(products, query) || [];
}

// "Best match" is offered while searching and chosen when a search starts.
function syncMarketplaceSearchSort(hasQuery, startedSearch) {
 const select = document.getElementById('sort-select');
 if (!select) return;
 let option = select.querySelector('option[value="relevance"]');
 if (!option) {
  option = new Option('Best match', 'relevance');
  select.insertBefore(option, select.firstChild);
 }
 option.hidden = !hasQuery;
 if (startedSearch && select.value === 'newest') select.value = 'relevance';
 if (!hasQuery && select.value === 'relevance') select.value = 'newest';
}

function syncMarketplaceSearchUrl(query) {
 const url = new URL(window.location.href);
 const normalizedQuery = normalizeMarketplaceSearch(query);
 if (!url.searchParams.get('view')) url.searchParams.set('view', 'shop');
 if (normalizedQuery) url.searchParams.set('q', normalizedQuery);
 else url.searchParams.delete('q');
 history.replaceState({ view: 'shop', search: normalizedQuery }, '', `${url.pathname}${url.search}${url.hash}`);
}

// Recent searches are kept on this device only.
function readRecentSearches() {
 try {
  const saved = JSON.parse(appStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
  return Array.isArray(saved) ? saved.filter(value => typeof value === 'string' && value.trim()).slice(0, 6) : [];
 } catch (_) {
  return [];
 }
}

function writeRecentSearches(list) {
 try { appStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, 6))); } catch (_) {}
}

function rememberMarketplaceSearch(query) {
 const normalized = normalizeMarketplaceSearch(query);
 if (normalized.length < 2) return;
 writeRecentSearches([normalized, ...readRecentSearches().filter(value => value.toLowerCase() !== normalized.toLowerCase())]);
}

function marketplacePhotoRow(thumbnail, message, pending = false) {
 const row = document.createElement('div');
 row.className = `market-photo-row${pending ? ' is-pending' : ''}`;
 if (thumbnail) {
  const image = document.createElement('img');
  image.src = thumbnail;
  image.alt = 'Your photo';
  row.appendChild(image);
 } else {
  row.insertAdjacentHTML('beforeend', '<span class="market-photo-row__icon"><i class="fa-solid fa-camera"></i></span>');
 }
 const text = document.createElement('span');
 text.textContent = message;
 row.appendChild(text);
 if (pending) row.insertAdjacentHTML('beforeend', '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>');
 return row;
}

function renderMarketplaceSearchStatus() {
 const input = document.getElementById('search-input');
 if (!input) return;
 const shell = input.closest('.nav-search');
 if (!shell) return;
 let panel = document.getElementById('market-search-status');
 if (!panel) {
  panel = document.createElement('div');
  panel.id = 'market-search-status';
  panel.className = 'market-search-status hidden';
  panel.setAttribute('aria-live', 'polite');
  shell.appendChild(panel);
 }
 let clearButton = document.getElementById('market-search-clear');
 if (!clearButton) {
  clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.id = 'market-search-clear';
  clearButton.className = 'market-search-clear hidden';
  clearButton.setAttribute('aria-label', 'Clear marketplace search');
  clearButton.innerHTML = '<i class="fa-solid fa-xmark"></i>';
  clearButton.addEventListener('click', () => clearMarketplaceSearch({ focus: true }));
  shell.appendChild(clearButton);
 }
 const query = normalizeMarketplaceSearch(input.value);
 const photo = marketplacePhotoSearch;
 shell.classList.toggle('has-query', Boolean(query));
 clearButton.classList.toggle('hidden', !query);
 panel.replaceChildren();
 if (photo?.pending) {
  panel.classList.remove('hidden');
  panel.appendChild(marketplacePhotoRow(photo.thumbnail, 'Looking at your photo…', true));
  return;
 }
 panel.classList.toggle('hidden', !query);
 if (!query) return;
 if (photo?.query && photo.query === query) {
  panel.appendChild(marketplacePhotoRow(photo.thumbnail, 'Searched from your photo. Not quite right? Change the words or try another photo.'));
 }
 const summary = document.createElement('span');
 summary.className = 'market-search-status__summary';
 const count = filteredProducts.length;
 const results = `${count} ${count === 1 ? 'result' : 'results'}`;
 const { fixes, partial } = marketplaceSearchResult;
 const corrected = query.split(' ').map(word => fixes.find(fix => fix.from === word.toLowerCase())?.to || word).join(' ');
 if (!count) summary.textContent = `No matches for “${query}”`;
 else if (partial) summary.textContent = `No exact match for “${query}”. Showing ${count} close ${count === 1 ? 'match' : 'matches'}`;
 else if (fixes.length) summary.textContent = `Showing ${results} for “${corrected}”`;
 else summary.textContent = `${results} for “${query}”`;
 panel.appendChild(summary);
 const suggestions = marketplaceSearchSuggestions(query);
 if (!suggestions.length || filteredProducts.length > 2) return;
 const suggestionRow = document.createElement('div');
 suggestionRow.className = 'market-search-status__suggestions';
 const label = document.createElement('span');
 label.textContent = 'Try';
 suggestionRow.appendChild(label);
 suggestions.forEach(suggestion => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = suggestion;
  button.addEventListener('click', () => runMarketplaceSearch(suggestion, { updateUrl: true, scroll: true, focus: true }));
  suggestionRow.appendChild(button);
 });
 panel.appendChild(suggestionRow);
}

function runMarketplaceSearch(query, options = {}) {
 const { updateUrl = true, scroll = false, focus = false } = options;
 marketplaceCurrentPage = 1;
 const input = document.getElementById('search-input');
 const normalizedQuery = normalizeMarketplaceSearch(query);
 if (input && input.value !== normalizedQuery) input.value = normalizedQuery;
 syncMarketplaceSearchSort(Boolean(normalizedQuery), Boolean(normalizedQuery) && !activeFilters.search);
 if (normalizedQuery) activeFilters.search = normalizedQuery.toLowerCase();
 else delete activeFilters.search;
 applyCurrentFilters();
 if (updateUrl) syncMarketplaceSearchUrl(normalizedQuery);
 renderMarketplaceSearchStatus();
 renderMarketplaceSuggest();
 if (scroll) {
  switchBuyerTab?.('shop');
  document.querySelector('.products-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
 }
 if (focus) input?.focus();
}

function clearMarketplaceSearch(options = {}) {
 marketplacePhotoSearch = null;
 runMarketplaceSearch('', { updateUrl: true, scroll: false, focus: options.focus });
}

function setupMarketplaceSearchInput() {
 const input = document.getElementById('search-input');
 if (!input || input.dataset.marketSearchReady === 'true') return;
 input.dataset.marketSearchReady = 'true';
 input.setAttribute('type', 'search');
 input.setAttribute('autocomplete', 'off');
 input.setAttribute('aria-label', 'Search marketplace products');
 input.setAttribute('role', 'combobox');
 input.setAttribute('aria-autocomplete', 'list');
 input.setAttribute('aria-expanded', 'false');
 input.setAttribute('aria-controls', 'market-search-suggest');
 // Enter is handled on keydown below, so it can also pick a highlighted suggestion.
 input.onkeyup = null;
 input.removeAttribute('onkeyup');
 const initialQuery = new URLSearchParams(window.location.search).get('q');
 if (initialQuery) {
  input.value = normalizeMarketplaceSearch(initialQuery);
  // A photo search started on the landing page.
  const handedOver = window.BuysellImageSearch?.takeRememberedPhotoSearch?.(initialQuery);
  if (handedOver) marketplacePhotoSearch = { thumbnail: handedOver.thumbnail, query: normalizeMarketplaceSearch(handedOver.query) };
 }
 setupMarketplacePhotoSearch(input);
 input.addEventListener('input', () => {
  marketplacePhotoSearch = null;
  window.clearTimeout(searchTimeout);
  searchTimeout = window.setTimeout(() => runMarketplaceSearch(input.value, { updateUrl: true }), 180);
 });
 input.addEventListener('focus', () => renderMarketplaceSuggest());
 input.addEventListener('blur', () => {
  window.setTimeout(() => { if (document.activeElement !== input) closeMarketplaceSuggest(); }, 120);
  const query = normalizeMarketplaceSearch(input.value);
  if (query && filteredProducts.length) rememberMarketplaceSearch(query);
 });
 input.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
   if (!input.closest('.nav-search')?.classList.contains('suggest-open')) renderMarketplaceSuggest();
   if (moveMarketplaceSuggest(event.key === 'ArrowDown' ? 1 : -1)) event.preventDefault();
   return;
  }
  if (event.key === 'Enter') {
   event.preventDefault();
   const active = marketplaceSuggestIndex >= 0 ? document.getElementById(`market-suggest-${marketplaceSuggestIndex}`) : null;
   if (active) {
    pickMarketplaceSuggestion(active);
   } else {
    closeMarketplaceSuggest();
    doSearch();
    // Puts the phone keyboard away so the results can be seen.
    input.blur();
   }
   return;
  }
  if (event.key === 'Escape') {
   if (input.closest('.nav-search')?.classList.contains('suggest-open')) {
    event.preventDefault();
    closeMarketplaceSuggest();
   } else if (input.value) {
    event.preventDefault();
    clearMarketplaceSearch({ focus: true });
   }
  }
 });
 renderMarketplaceSearchStatus();
}

function doSearch() {
 const input = document.getElementById('search-input');
 rememberMarketplaceSearch(input?.value || '');
 runMarketplaceSearch(input?.value || '', { updateUrl: true, scroll: true });
}

// ---- Suggestions under the search box ----
// While the box has focus: recent searches and photo search when it is empty,
// otherwise the best matching products, their categories and "See all".

function closeMarketplaceSuggest() {
 const input = document.getElementById('search-input');
 const shell = input?.closest('.nav-search');
 marketplaceSuggestIndex = -1;
 shell?.classList.remove('suggest-open');
 const box = document.getElementById('market-search-suggest');
 if (box) {
  box.classList.add('hidden');
  box.replaceChildren();
 }
 input?.setAttribute('aria-expanded', 'false');
 input?.removeAttribute('aria-activedescendant');
}

// A small square rendition for the suggestion thumbnails, not the full photo.
function marketplaceSuggestThumb(product) {
 const source = productThumbnail(product, 96) || PRODUCT_PLACEHOLDER_IMAGE;
 if (!source.includes('res.cloudinary.com/') || !source.includes('/image/upload/')) return source;
 // The product page's 160 px thumbnail, so no extra copy is made.
 return source.replace('/image/upload/', '/image/upload/f_auto,q_auto:good,dpr_auto,c_fill,g_auto,w_160,h_160/');
}

function marketplaceDisplayPrice(product) {
 const flashLive = product.flash_price && product.flash_end && new Date(product.flash_end) > new Date();
 return flashLive ? product.flash_price : product.price;
}

function renderMarketplaceSuggest() {
 const input = document.getElementById('search-input');
 const shell = input?.closest('.nav-search');
 if (!input || !shell) return;
 if (document.activeElement !== input || marketplacePhotoSearch?.pending) {
  closeMarketplaceSuggest();
  return;
 }
 let box = document.getElementById('market-search-suggest');
 if (!box) {
  box = document.createElement('div');
  box.id = 'market-search-suggest';
  box.className = 'market-search-suggest hidden';
  box.setAttribute('role', 'listbox');
  box.setAttribute('aria-label', 'Search suggestions');
  // Keeps the focus in the search box while a suggestion is clicked.
  box.addEventListener('pointerdown', event => event.preventDefault());
  box.addEventListener('click', event => {
   const option = event.target.closest('[data-suggest]');
   if (option) pickMarketplaceSuggestion(option);
  });
  shell.appendChild(box);
 }

 const query = normalizeMarketplaceSearch(input.value);
 const photoOption = { kind: 'photo', icon: 'fa-camera', label: 'Search with a photo', hint: 'Find products like the one in your picture' };
 const sections = [];
 if (!query) {
  const recent = readRecentSearches();
  if (recent.length) {
   sections.push({ title: 'Recent searches', clear: true, options: recent.map(value => ({ kind: 'search', value, icon: 'fa-clock-rotate-left', label: value })) });
  }
  sections.push({ options: [photoOption] });
 } else if (!filteredProducts.length) {
  sections.push({ title: `No matches for “${query}”`, options: [photoOption] });
 } else {
  const rank = marketplaceSearchRank;
  const top = [...filteredProducts]
   .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
   .slice(0, 5);
  sections.push({
   title: 'Products',
   options: top.map(product => ({
    kind: 'product',
    value: product.id,
    image: marketplaceSuggestThumb(product),
    label: product.name || 'Product',
    hint: `${fmtN(marketplaceDisplayPrice(product))} · ${categoryLabel(product.category)}`,
   })),
  });
  if (!activeFilters.category) {
   const counts = new Map();
   filteredProducts.forEach(product => {
    const key = normalizeProductCategory(product.category);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
   });
   const categories = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
   if (categories.length > 1) {
    sections.push({
     title: 'In a category',
     options: categories.map(([key, count]) => ({ kind: 'category', value: key, icon: 'fa-tags', label: `${query} in ${categoryLabel(key)}`, hint: `${count} ${count === 1 ? 'item' : 'items'}` })),
    });
   }
  }
  const count = filteredProducts.length;
  sections.push({ options: [{ kind: 'all', value: query, icon: 'fa-magnifying-glass', label: `See all ${count} ${count === 1 ? 'result' : 'results'}` }] });
 }

 let index = 0;
 box.innerHTML = sections.map(section => {
  const head = section.title
   ? `<div class="market-suggest-head"><span>${escHtml(section.title)}</span>${section.clear ? '<button type="button" data-suggest="clear-recent">Clear</button>' : ''}</div>`
   : '<div class="market-suggest-sep" aria-hidden="true"></div>';
  const options = section.options.map(option => {
   const media = option.image
    ? `<img src="${escAttr(option.image)}" alt="" loading="lazy">`
    : `<span class="market-suggest-icon"><i class="fa-solid ${option.icon}"></i></span>`;
   return `<button type="button" class="market-suggest-item" role="option" id="market-suggest-${index++}" aria-selected="false" data-suggest="${escAttr(option.kind)}" data-value="${escAttr(option.value ?? '')}">${media}<span class="market-suggest-text"><strong>${escHtml(option.label)}</strong>${option.hint ? `<small>${escHtml(option.hint)}</small>` : ''}</span></button>`;
  }).join('');
  return head + options;
 }).join('');
 marketplaceSuggestIndex = -1;
 box.classList.remove('hidden');
 shell.classList.add('suggest-open');
 input.setAttribute('aria-expanded', 'true');
 input.removeAttribute('aria-activedescendant');
}

function moveMarketplaceSuggest(step) {
 const input = document.getElementById('search-input');
 const box = document.getElementById('market-search-suggest');
 const options = box && !box.classList.contains('hidden') ? [...box.querySelectorAll('[role="option"]')] : [];
 if (!options.length) return false;
 let next = marketplaceSuggestIndex + step;
 if (next >= options.length) next = -1;
 if (next < -1) next = options.length - 1;
 marketplaceSuggestIndex = next;
 options.forEach((option, index) => option.setAttribute('aria-selected', String(index === next)));
 if (next >= 0) {
  input?.setAttribute('aria-activedescendant', options[next].id);
  options[next].scrollIntoView({ block: 'nearest' });
 } else {
  input?.removeAttribute('aria-activedescendant');
 }
 return true;
}

function pickMarketplaceSuggestion(option) {
 const kind = option.dataset.suggest;
 const value = option.dataset.value || '';
 const input = document.getElementById('search-input');
 const query = normalizeMarketplaceSearch(input?.value || '');
 if (kind === 'clear-recent') {
  writeRecentSearches([]);
  renderMarketplaceSuggest();
  return;
 }
 if (kind === 'photo') {
  openMarketplacePhotoPicker();
  return;
 }
 closeMarketplaceSuggest();
 input?.blur();
 if (kind === 'product') {
  rememberMarketplaceSearch(query);
  openProduct(value);
  return;
 }
 if (kind === 'category') {
  rememberMarketplaceSearch(query);
  filterCat(value, { updateUrl: true });
  runMarketplaceSearch(query, { updateUrl: true, scroll: true });
  return;
 }
 // A recent search, or "See all results".
 if (normalizeMarketplaceSearch(value) !== query) marketplacePhotoSearch = null;
 rememberMarketplaceSearch(value);
 runMarketplaceSearch(value, { updateUrl: true, scroll: true });
}

// ---- Search with a photo ----
// The photo is read by the image-search edge function (src/lib/imageSearch.js),
// and what it shows ("black leather handbag") is searched like typed words.

function setupMarketplacePhotoSearch(input) {
 const shell = input.closest('.nav-search');
 if (!shell || document.getElementById('market-photo-btn')) return;
 const fileInput = document.createElement('input');
 fileInput.type = 'file';
 fileInput.accept = 'image/*';
 fileInput.id = 'market-photo-input';
 fileInput.hidden = true;
 fileInput.addEventListener('change', () => {
  const [file] = fileInput.files || [];
  fileInput.value = '';
  if (file) runMarketplacePhotoSearch(file);
 });
 const button = document.createElement('button');
 button.type = 'button';
 button.id = 'market-photo-btn';
 button.className = 'market-photo-btn';
 button.title = 'Search with a photo';
 button.setAttribute('aria-label', 'Search with a photo');
 button.innerHTML = '<i class="fa-solid fa-camera"></i>';
 button.addEventListener('click', openMarketplacePhotoPicker);
 shell.append(fileInput, button);
}

function openMarketplacePhotoPicker() {
 closeMarketplaceSuggest();
 document.getElementById('market-photo-input')?.click();
}

async function runMarketplacePhotoSearch(file) {
 const api = window.BuysellImageSearch;
 if (!api) {
  toast('Photo search', 'Photo search is still loading. Please try again in a moment.', 'warn');
  return;
 }
 const button = document.getElementById('market-photo-btn');
 if (button) button.disabled = true;
 document.getElementById('search-input')?.blur();
 marketplacePhotoSearch = { pending: true };
 renderMarketplaceSearchStatus();
 try {
  const photo = await api.preparePhoto(file);
  marketplacePhotoSearch = { pending: true, thumbnail: photo.thumbnail };
  renderMarketplaceSearchStatus();
  const analysis = await api.describePhoto(photo.image);
  const query = api.photoSearchQuery(products, analysis);
  marketplacePhotoSearch = { thumbnail: photo.thumbnail, query: normalizeMarketplaceSearch(query) };
  rememberMarketplaceSearch(query);
  runMarketplaceSearch(query, { updateUrl: true, scroll: true });
 } catch (error) {
  marketplacePhotoSearch = null;
  renderMarketplaceSearchStatus();
  toast('Photo search', error?.message || "Photo search isn't available right now. Please type your search instead.", 'warn');
 } finally {
  if (button) button.disabled = false;
 }
}

function applyFilters() {
 const min = parseFloat(document.getElementById('flt-min').value) || 0;
 const max = parseFloat(document.getElementById('flt-max').value) || Infinity;
 const rating = parseFloat(document.getElementById('flt-rating').value) || 0;
 const cond = document.querySelector('input[name="cond"]:checked')?.value || '';
 if (min > 0) activeFilters.priceMin = min;
 if (max < Infinity) activeFilters.priceMax = max;
 if (rating) activeFilters.minRating = rating;
 if (cond) activeFilters.condition = cond;
 const count = Object.keys(activeFilters).filter(k=>!['category','search'].includes(k)).length;
 const fc = document.getElementById('filter-count');
 fc.textContent = count; fc.style.display = count ? 'flex' : 'none';
 applyCurrentFilters();
 closeModal('filters-modal');
 renderActiveFilters();
}

function toggleQuickFilter(key) {
 marketplaceCurrentPage = 1;
 if (activeFilters[key]) delete activeFilters[key];
 else activeFilters[key] = true;
 syncQuickFilterChips();
 applyCurrentFilters();
 renderActiveFilters();
 updateFilterCount();
}

function applyDealFilter() {
 marketplaceCurrentPage = 1;
 activeFilters.priceMax = 10000;
 syncQuickFilterChips();
 applyCurrentFilters();
 renderActiveFilters();
 updateFilterCount();
 document.querySelector('.products-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateFilterCount() {
 const count = Object.keys(activeFilters).filter(k=>!['category','search'].includes(k)).length;
 const fc = document.getElementById('filter-count');
 if (!fc) return;
 fc.textContent = count;
 fc.style.display = count ? 'flex' : 'none';
}

function syncQuickFilterChips() {
 document.querySelectorAll('[data-quick-filter]').forEach(btn => {
  btn.classList.toggle('active', !!activeFilters[btn.dataset.quickFilter]);
 });
}

function renderActiveFilters() {
 const container = document.getElementById('active-filters');
 const pills = [];
 if (activeFilters.priceMin||activeFilters.priceMax) pills.push({key:'price',label:`${fmtN(activeFilters.priceMin||0)} - ${activeFilters.priceMax ? fmtN(activeFilters.priceMax) : 'Any'}`});
 if (activeFilters.minRating) pills.push({key:'minRating',label:`${activeFilters.minRating}+ ${starText(1)}`});
 if (activeFilters.condition) pills.push({key:'condition',label:activeFilters.condition});
 if (activeFilters.verified) pills.push({key:'verified',label:'Trusted stores'});
 if (activeFilters.freeDelivery) pills.push({key:'freeDelivery',label:'Free delivery'});
 if (activeFilters.video) pills.push({key:'video',label:'Video products'});
 if (activeFilters.inStock) pills.push({key:'inStock',label:'In stock'});
 container.innerHTML = pills.map(p => `<span class="active-filter-pill">${p.label}<button onclick="removeFilter(${jsArg(p.key)})"><i class="fa-solid fa-times"></i></button></span>`).join('');
}

function removeFilter(key) {
 marketplaceCurrentPage = 1;
 if(key==='price'){delete activeFilters.priceMin;delete activeFilters.priceMax;}
 else delete activeFilters[key];
 syncQuickFilterChips();
 applyCurrentFilters();
 renderActiveFilters();
 updateFilterCount();
}

function clearFilters() {
 marketplaceCurrentPage = 1;
 activeFilters = {};
 marketplacePhotoSearch = null;
 const searchInput = document.getElementById('search-input');
 if (searchInput) searchInput.value = '';
 syncMarketplaceSearchUrl('');
 syncMarketplaceSearchSort(false, false);
 document.querySelectorAll('.cat-chip').forEach(c => c.classList.toggle('active', c.dataset.cat === 'all'));
 syncQuickFilterChips();
 updateFilterCount();
 document.getElementById('active-filters').innerHTML = '';
 applyCurrentFilters();
 renderMarketplaceSearchStatus();
}

function applyCurrentFilters() {
 let result = [...products];

 // 1. SEARCH, best match first
 if (activeFilters.search) {
  result = marketplaceSearchProducts(products, activeFilters.search);
  marketplaceSearchRank = new Map(result.map((product, index) => [product.id, index]));
 }

 // 2. CATEGORY FILTER
 if (activeFilters.category && activeFilters.category !== 'all') {
 result = result.filter(product => productMatchesMarketplaceCategory(product, activeFilters.category));
 }

 // 3. RANGE FILTERS
 if (activeFilters.priceMin) result = result.filter(p => p.price >= activeFilters.priceMin);
 if (activeFilters.priceMax) result = result.filter(p => p.price <= activeFilters.priceMax);
 if (activeFilters.minRating) result = result.filter(p => (p.avg_rating || 5) >= activeFilters.minRating);
 if (activeFilters.condition) result = result.filter(p => String(p.condition || '').toLowerCase() === String(activeFilters.condition).toLowerCase());
 if (activeFilters.verified) result = result.filter(p => p.seller_verified || isPlatformProduct(p) || p.profiles?.seller_verified || p.profiles?.kyc_status === 'approved' || p.profiles?.verification_status === 'verified');
 if (activeFilters.freeDelivery) result = result.filter(p => itemShippingFee(p) === 0);
 if (activeFilters.video) result = result.filter(p => p.has_video || p.video_url || (Array.isArray(p.videos) && p.videos.length));
 if (activeFilters.inStock) result = result.filter(p => Number(p.stock_quantity ?? 1) !== 0);

 filteredProducts = result;
 sortProds();
}

function sortProds() {
 const v = document.getElementById('sort-select').value;
 if (v==='price-asc') filteredProducts.sort((a,b)=>a.price-b.price);
 else if (v==='price-desc') filteredProducts.sort((a,b)=>b.price-a.price);
 else if (v==='rating') filteredProducts.sort((a,b)=>(b.avg_rating||5)-(a.avg_rating||5));
 else if (v==='delivery') filteredProducts.sort((a,b)=>itemShippingFee(a)-itemShippingFee(b));
 else if (v==='relevance' && activeFilters.search) filteredProducts.sort((a,b)=>(marketplaceSearchRank.get(a.id) ?? 0)-(marketplaceSearchRank.get(b.id) ?? 0));
 else filteredProducts.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
 renderProducts(filteredProducts);
}

function updatePriceDisplay() {
 const min = document.getElementById('flt-min').value || 0;
 const max = document.getElementById('flt-max').value || '500,000';
 document.getElementById('price-range-display').textContent = `${fmtN(min)} - ${fmtN(max)}`;
}

// ====================================================
// PRODUCT DETAIL
// ====================================================
// ====================================================
// PRODUCT DETAIL - MULTI-MEDIA GALLERY ENHANCED
// ====================================================
// ====================================================
// PRODUCT DETAIL - FLUID MULTI-MEDIA GALLERY UNIFIED
// ====================================================
function productDetailPageUrl(productId) {
 return `/product.html?id=${encodeURIComponent(productId)}`;
}

function navigateWithinBuySell(destination, { replace = false } = {}) {
 try {
  const target = new URL(destination, window.location.origin);
  if (target.origin !== window.location.origin) {
   window.location.assign(target.href);
   return;
  }

  const nextUrl = `${target.pathname}${target.search}${target.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;

  if (window.history && typeof window.history.pushState === 'function') {
   window.history[replace ? 'replaceState' : 'pushState']({ buysellRoute: true }, document.title, nextUrl);
   window.dispatchEvent(new CustomEvent('bs:navigate', { detail: { url: nextUrl, replace } }));
   return;
  }
  window.location.assign(nextUrl);
 } catch (error) {
  console.warn('In-app navigation fallback used:', error);
  window.location.assign(destination);
 }
}
window.bsNavigate = navigateWithinBuySell;

async function openProduct(id) {
 if (id) {
  // Keeping the React shell alive means the authenticated session and cart do
  // not get reset while a shopper opens a product and then uses Back.
  navigateWithinBuySell(productDetailPageUrl(id));
  return;
 }
 currentProd = products.find(p => p.id === id);
 if (!currentProd) return;
 const p = currentProd;
 rememberRecentlyViewed(id);
  
 // --- FLASH SALE LOGIC ---
 const now = new Date();
 const isFlashActive = p.flash_price && p.flash_end && new Date(p.flash_end) > now;
 const displayPrice = isFlashActive ? p.flash_price : p.price;
 // ---

 showModal('product-modal');
 
 // Clean up and prepare raw media lists safely, ignoring empty values
 const imgArray = (Array.isArray(p.images) ? p.images : (p.image_url ? [p.image_url] : [])).filter(Boolean);
 const vidArray = (Array.isArray(p.videos) ? p.videos : (p.video_url ? [p.video_url] : [])).filter(Boolean);
 
 // Combine all interactive media assets into a single clean list for scrolling
 const structuralMediaList = [];
 vidArray.forEach(v => structuralMediaList.push({ type: 'video', url: v }));
 imgArray.forEach(i => structuralMediaList.push({ type: 'image', url: i }));
 
 // Fallback string security logic if both lists came back completely empty
 if (structuralMediaList.length === 0) {
 structuralMediaList.push({ 
 type: 'image', 
 url: p.image_url || 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=600' 
 });
 }

 // Gallery view containers inside product-modal
 const mainContainer = document.getElementById('gallery-main');
 if (mainContainer) {
 // FORCE STRUCTURAL BOUNDS: Prevent custom videos from squashing modal grid systems
 mainContainer.style.width = '100%';
 mainContainer.style.height = '320px';
 mainContainer.style.maxHeight = '350px';
 mainContainer.style.position = 'relative';
 mainContainer.style.background = '#000';
 mainContainer.style.borderRadius = '12px';
 mainContainer.style.overflow = 'hidden';
 mainContainer.style.display = 'flex';
 mainContainer.style.alignItems = 'center';
 mainContainer.style.justifyContent = 'center';
  let currentModalMediaIdx = 0;
  window.switchProductModalMediaView = function(index) {
  currentModalMediaIdx = Math.max(0, Math.min(index, structuralMediaList.length - 1));
  const asset = structuralMediaList[currentModalMediaIdx];
  if (!asset || !mainContainer) return;
  
  const counterHtml = structuralMediaList.length > 1 ? `
  <div style="position:absolute; top:10px; right:10px; background:rgba(7,21,14,0.76); backdrop-filter:blur(6px); color:#fff; font-size:0.72rem; font-weight:700; padding:3px 9px; border-radius:999px; z-index:5; pointer-events:none; display:flex; align-items:center; gap:4px;">
    ${asset.type === 'video' ? '<i class="fa-solid fa-circle-play" style="color:var(--gold);font-size:0.8rem;"></i>' : '<i class="fa-regular fa-image" style="color:var(--gold);font-size:0.8rem;"></i>'}
    <span>${currentModalMediaIdx + 1} / ${structuralMediaList.length}</span>
  </div>` : '';

  const arrowsHtml = structuralMediaList.length > 1 ? `
  <button type="button" onclick="event.stopPropagation(); switchProductModalMediaView(${currentModalMediaIdx - 1})" style="position:absolute; top:50%; left:8px; transform:translateY(-50%); width:32px; height:32px; border-radius:50%; background:rgba(255,255,255,0.85); border:none; color:#000; display:${currentModalMediaIdx === 0 ? 'none' : 'flex'}; align-items:center; justify-content:center; cursor:pointer; z-index:6; box-shadow:0 2px 8px rgba(0,0,0,0.2);"><i class="fa-solid fa-chevron-left" style="font-size:0.75rem;"></i></button>
  <button type="button" onclick="event.stopPropagation(); switchProductModalMediaView(${currentModalMediaIdx + 1})" style="position:absolute; top:50%; right:8px; transform:translateY(-50%); width:32px; height:32px; border-radius:50%; background:rgba(255,255,255,0.85); border:none; color:#000; display:${currentModalMediaIdx === structuralMediaList.length - 1 ? 'none' : 'flex'}; align-items:center; justify-content:center; cursor:pointer; z-index:6; box-shadow:0 2px 8px rgba(0,0,0,0.2);"><i class="fa-solid fa-chevron-right" style="font-size:0.75rem;"></i></button>` : '';

  if (asset.type === 'video') {
  mainContainer.innerHTML = `
  <div style="position:relative; width:100%; height:100%; display:flex; align-items:center; justify-content:center;">
  <video src="${escAttr(asset.url)}" controls autoplay muted playsinline 
  style="width:100%; height:100%; object-fit:contain; background:#000;">
  </video>
  ${counterHtml}
  ${arrowsHtml}
  </div>`;
  } else {
  mainContainer.innerHTML = `
  <div style="position:relative; width:100%; height:100%; display:flex; align-items:center; justify-content:center;">
  <img src="${escAttr(asset.url)}" alt="${escAttr(p.name)}" 
  style="width:100%; height:100%; object-fit:contain; background:#fafafa;">
  ${counterHtml}
  ${arrowsHtml}
  </div>`;
  }
  
  // Highlight matching active thumbnail preview container border dynamically
  document.querySelectorAll('.modal-thumb-nav-btn').forEach((btn, btnIdx) => {
  btn.style.borderColor = btnIdx === currentModalMediaIdx ? 'var(--green)' : 'var(--border)';
  btn.style.boxShadow = btnIdx === currentModalMediaIdx ? '0 0 0 2px var(--green-xlt)' : 'none';
  if (btnIdx === currentModalMediaIdx && btn.scrollIntoView) {
    btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
  });
  };

  // Add swipe gesture listener to mainContainer
  let modalTouchStartX = 0;
  mainContainer.ontouchstart = function(e) {
    if (e.touches && e.touches[0]) modalTouchStartX = e.touches[0].clientX;
  };
  mainContainer.ontouchend = function(e) {
    if (!e.changedTouches || !e.changedTouches[0]) return;
    const diff = e.changedTouches[0].clientX - modalTouchStartX;
    if (diff > 40) switchProductModalMediaView(currentModalMediaIdx - 1);
    else if (diff < -40) switchProductModalMediaView(currentModalMediaIdx + 1);
  };
 }
 
 // Force clean up old navigation nodes from prior modal instances before calculating HTML Injections
 const existingThumbs = document.querySelector('.modal-media-thumbnails');
 if (existingThumbs) existingThumbs.remove();

 // Add slider preview thumbnails if multiple media files are available
 let thumbListHtml = '';
 if (structuralMediaList.length > 1) {
 thumbListHtml = `<div class="modal-media-thumbnails" style="display:flex; gap:8px; margin-top:12px; overflow-x:auto; padding-bottom:6px; width:100%; scrollbar-width:thin;">`;
 structuralMediaList.forEach((asset, idx) => {
 if (asset.type === 'video') {
 thumbListHtml += `
 <button class="modal-thumb-nav-btn" onclick="switchProductModalMediaView(${idx})" style="width:54px; height:54px; border:2px solid var(--border); border-radius:8px; overflow:hidden; background:#000; position:relative; flex-shrink:0; cursor:pointer; padding:0; transition:all 0.15s ease;">
 <i class="fa-solid fa-circle-play" style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); color:#fff; font-size:1.1rem; z-index:2; filter:drop-shadow(0 2px 4px rgba(0,0,0,0.5));"></i>
 <video src="${escAttr(asset.url)}" style="width:100%; height:100%; object-fit:cover; opacity:0.55;"></video>
 </button>`;
 } else {
 thumbListHtml += `
 <button class="modal-thumb-nav-btn" onclick="switchProductModalMediaView(${idx})" style="width:54px; height:54px; border:2px solid var(--border); border-radius:8px; overflow:hidden; background:#fff; flex-shrink:0; cursor:pointer; padding:0; transition:all 0.15s ease;">
 <img src="${escAttr(asset.url)}" style="width:100%; height:100%; object-fit:cover;">
 </button>`;
 }
 });
 thumbListHtml += `</div>`;
 }
 
 if (thumbListHtml && mainContainer) {
 mainContainer.insertAdjacentHTML('afterend', thumbListHtml);
 }

 // Render the initial primary media layout (and apply thumbnail highlight styles now that nodes exist)
 switchProductModalMediaView(0);

 // Info mapping
 document.getElementById('modal-prod-name').textContent = p.name;
 document.getElementById('modal-price').textContent = fmtN(displayPrice);
 document.getElementById('modal-desc').textContent = p.description || '';
 
 const origEl = document.getElementById('modal-orig-price');
 const discEl = document.getElementById('modal-discount');
 
 if (p.original_price > displayPrice) {
 origEl.textContent = fmtN(p.original_price);
 discEl.textContent = `-${Math.round((1 - displayPrice / p.original_price) * 100)}%`;
 discEl.classList.remove('hidden');
 } else { 
 origEl.textContent = ''; 
 discEl.classList.add('hidden'); 
 }

 const pCond = String(p.condition || '').toLowerCase();
 document.getElementById('modal-condition').textContent = (pCond === 'new' || pCond === 'brand_new') ? 'Brand New' : (p.condition || 'Brand New');
 document.getElementById('modal-location').textContent = p.location || 'Nigeria';
 const modalShippingEl = document.getElementById('modal-shipping-fee');
 if (modalShippingEl) modalShippingEl.textContent = `BUYSELL delivery: ${fmtN(BUYSELL_DELIVERY_FEE)} flat fee per order`;
 
 const stock = p.stock_quantity;
 const sb = document.getElementById('modal-stock-badge');
 sb.textContent = stock === 0 ? 'Sold Out' : stock <= 5 ? `Only ${stock} left!` : 'In Stock';
 sb.className = `badge ${stock===0?'badge-red':stock<=5?'badge-gold':'badge-green'}`;
 
 document.getElementById('modal-cart-btn').disabled = stock === 0;
 
 // Ensure structured metadata mapping matches product configuration parameters correctly
 document.getElementById('modal-cart-btn').onclick = () => {
 addToCart({ 
 ...p, 
 price: displayPrice, 
 is_flash: isFlashActive 
 });
 closeModal('product-modal');
 };
 
 document.getElementById('modal-negotiable-note').classList.toggle('hidden', !p.negotiable);
 
 // Seller Profile Mapping
// Seller Profile Mapping
 const seller = p.profiles || {};
 const platformProduct = isPlatformProduct(p);
 const sellerLabel = platformProduct ? 'BUYSELL Platform Store' : getPlatformStoreLabel(seller);
 document.getElementById('modal-seller-name').textContent = sellerLabel;
 document.getElementById('modal-seller-email').textContent = platformProduct ? 'Official marketplace store' : 'Contact via In-App Chat Secure System';
 document.getElementById('modal-seller-avatar').textContent = platformProduct ? 'B' : (seller.name||'S')[0].toUpperCase();

 // SECURED FORCE: Ensure any direct WhatsApp shortcut button on the product modal is completely hidden or repurposed
 const modalWaBtn = document.getElementById('modal-whatsapp-btn') || document.querySelector('.modal-wa-btn');
 if (modalWaBtn) {
 modalWaBtn.style.display = 'none'; // Completely strip it from the user display tree
 }

 // Bind the in-app chat trigger securely to the action button
 const contactSellerBtn = document.getElementById('modal-contact-btn') || document.getElementById('modal-chat-btn');
 if (contactSellerBtn) {
 const productId = p.id;
 contactSellerBtn.onclick = () => {
  openMessageModal(p.seller_id, sellerLabel, productId);
 closeModal('product-modal');
 };
 }
 
 // Flags Layout Array Injections
 const flags = [];
 if (isFlashActive) flags.push('<span class="prod-badge" style="background:var(--red);color:#fff">Flash Sale</span>');
 if (vidArray.length > 0) flags.push('<span class="prod-badge prod-badge-video"> Video Available</span>');
 if (platformProduct) flags.push('<span class="prod-badge prod-badge-platform"><i class="fa-solid fa-shield-halved"></i> Platform Store</span>');
 if (p.seller_verified) flags.push('<span class="prod-badge prod-badge-verified"><i class="fa-solid fa-circle-check"></i> Verified</span>');
 document.getElementById('modal-flags').innerHTML = flags.join('');
 
 updateModalWishBtn();
 loadProductReviews(id);
 trackAnalytics({ event_type: 'product_view', product_id: p.id, seller_id: p.seller_id });
}
 
async function loadProductReviews(productId) {
 let { data, error } = await db.from('reviews').select('*,profiles!reviewer_id(name)').eq('product_id', productId).order('created_at', { ascending: false }).limit(20);
 if (error) {
 ({ data } = await db.from('reviews').select('*,profiles!buyer_id(name)').eq('product_id', productId).order('created_at', { ascending: false }).limit(20));
 }
 const reviews = data || [];
 latestProductReviews = reviews;
 const count = reviews.length;
 document.getElementById('modal-review-count').textContent = `${count} review${count!==1?'s':''}`;
 document.getElementById('modal-verified-count').textContent = reviews.filter(r => r.verified_purchase !== false).length;
 const avg = count ? (reviews.reduce((s,r)=>s+Number(r.rating || 0),0)/count) : 0;
 document.getElementById('modal-avg-rating').textContent = avg.toFixed(1);
 document.getElementById('modal-stars').textContent = starText(avg);
 const barsEl = document.getElementById('modal-rating-bars');
 barsEl.innerHTML = [5,4,3,2,1].map(star => {
 const starCount = reviews.filter(r => Number(r.rating) === star).length;
 const pct = count ? Math.round((starCount / count) * 100) : 0;
 return `<div style="display:flex;align-items:center;gap:.4rem"><span style="font-size:.62rem;color:var(--text3);width:12px;text-align:right">${star}</span><div style="flex:1;height:6px;background:var(--border);border-radius:3px;overflow:hidden"><div style="width:${pct}%;height:100%;background:${star>=4?'var(--green)':star>=3?'var(--gold)':'var(--red)'};border-radius:3px"></div></div><span style="font-size:.58rem;color:var(--text3);width:18px">${starCount}</span></div>`;
 }).join('');
 const list = document.getElementById('modal-reviews-list');
 if (!count) { list.innerHTML = '<p class="color-text3 text-sm" style="padding:.5rem 0">No reviews yet. Be the first to share your experience!</p>'; return; }
 list.innerHTML = reviews.map(r => {
 const imgs = getReviewImageUrls(r);
 const isMine = isReviewOwnedByCurrentUser(r);
 const reviewId = escAttr(r.id);
 const actions = isMine && r.id ? `<div class="review-actions"><button class="btn btn-ghost btn-sm" onclick="openEditReviewModal(${jsArg(reviewId)})" title="Edit review"><i class="fa-solid fa-pen"></i></button><button class="btn btn-ghost btn-sm text-red" onclick="deleteProductReview(${jsArg(reviewId)})" title="Delete review"><i class="fa-solid fa-trash"></i></button></div>` : '';
 return `<div class="review-card"><div class="flex justify-between items-center"><div style="display:flex;align-items:center;gap:.4rem"><div style="width:26px;height:26px;border-radius:50%;background:var(--green-xlt);display:flex;align-items:center;justify-content:center;font-size:.65rem;font-weight:700;color:var(--green)">${escHtml((r.profiles?.name||'B')[0].toUpperCase())}</div><span class="reviewer-name">${escHtml(r.profiles?.name||'Verified Buyer')}</span></div><div style="display:flex;align-items:center;gap:.45rem"><div class="stars sm">${starIcons(r.rating)}</div>${actions}</div></div><p class="review-text">${escHtml(getReviewText(r))}</p>${imgs.length ? `<div class="review-images-gallery">${imgs.map(url => `<img src="${escAttr(url)}" alt="Review photo" onclick="openReviewImage(${jsArg(url)})">`).join('')}</div>` : ''}<span class="text-xs color-text3"><i class="fa-solid fa-check-circle" style="color:var(--green)"></i> ${r.verified_purchase === false ? 'Buyer Review' : 'Verified Purchase'} - ${fmtDate(r.created_at)}</span></div>`;
  }).join('');
}

// ====================================================
// STOREFRONT
// ====================================================


function goBackFromStorefront() {
 const storefrontView = document.getElementById('storefront-view');
 const buyerView = document.getElementById('buyer-view');
 if (storefrontView) {
  storefrontView.classList.add('hidden');
  storefrontView.style.display = 'none';
 }
 if (buyerView) {
  buyerView.classList.remove('hidden');
  buyerView.style.display = 'block';
 }
 if (window.history?.replaceState) {
  const url = new URL(window.location.href);
  url.searchParams.delete('store');
  if (!url.searchParams.get('view')) url.searchParams.set('view', 'shop');
  window.history.replaceState({ view: 'shop' }, document.title, `${url.pathname}${url.search}${url.hash}`);
 }
}

async function shareLinkWithImage({ title, text = '', url, imageUrl = '', imageName = 'buysell-share.jpg' }) {
 const shareData = { title, text, url };
 if (navigator.share) {
  const safeImageUrl = sanitizeUrl(imageUrl);
  if (safeImageUrl && typeof File !== 'undefined') {
   try {
    const response = await fetch(safeImageUrl);
    if (response.ok) {
     const imageBlob = await response.blob();
     const imageFile = new File([imageBlob], imageName, { type: imageBlob.type || 'image/jpeg' });
     if (!navigator.canShare || navigator.canShare({ files: [imageFile] })) {
      await navigator.share({ ...shareData, files: [imageFile] });
      return true;
     }
    }
   } catch (error) {
    console.warn('Share image could not be attached:', error);
   }
  }
  await navigator.share(shareData);
  return true;
 }
 await navigator.clipboard.writeText([url, text].filter(Boolean).join('\n'));
 return false;
}

async function shareStore() {
 const store = currentStoreShare || {};
 const url = store.url || window.location.href;
 try {
  const shared = await shareLinkWithImage({
   title: store.title || 'BUYSELL Store',
   text: store.text || 'Visit this store on BUYSELL Nigeria.',
   url,
   imageUrl: store.logoUrl || '',
   imageName: 'buysell-store-logo.jpg',
  });
  if (!shared) toast('Store Link Copied!', 'Share with customers', 'success');
 } catch (error) {
  if (error?.name !== 'AbortError') toast('Share unavailable', 'Please try again.', 'error');
 }
}

// Store links open /store/<id>, which api/store-page.js serves with the store's
// name and picture for WhatsApp and other link previews.
function storeShareUrl(sellerId) {
 const origin = /(^|\.)buysell-marketplace\.com$/.test(window.location.hostname) ? 'https://www.buysell-marketplace.com' : window.location.origin;
 return `${origin}/store/${encodeURIComponent(sellerId)}`;
}

function copyStoreLink() {
 if (!currentUser?.id) return;
 navigator.clipboard.writeText(storeShareUrl(currentUser.id)).then(()=>toast('Store Link Copied!','Share with customers','success'));
}

// Product links open /product?id=, which api/product-page.js serves with the
// product's photo and price for link previews.
function productShareUrl(productId) {
 const origin = /(^|\.)buysell-marketplace\.com$/.test(window.location.hostname) ? 'https://www.buysell-marketplace.com' : window.location.origin;
 return `${origin}/product?id=${encodeURIComponent(productId)}`;
}

// "Post to WhatsApp Status": a ready-made picture of a product or store with
// its link as the caption (src/lib/statusCard.js, which the React app puts on
// window.BuysellStatusCard).
function statusCard() {
 const card = window.BuysellStatusCard;
 if (!card) toast('Status picture unavailable', 'Please refresh the page and try again.', 'error');
 return card;
}

const withPhoto = rows => (rows || []).filter(row => row?.image_url || (Array.isArray(row?.images) && row.images.length));

function shareProductStatus(product) {
 if (product?.id) statusCard()?.shareProductStatus(product);
}

function shareCurrentProductStatus() {
 shareProductStatus(currentProd);
}

function shareSellerProductStatus(id) {
 shareProductStatus(sellerProductRows.find(row => String(row.id) === String(id)));
}

function shareStorefrontStatus() {
 const state = storefrontState;
 if (!state?.sellerId) return;
 statusCard()?.shareStoreStatus({
  sellerId: state.sellerId,
  name: state.label,
  logoUrl: state.seller?.logo_url || '',
  productCount: state.rows.length,
  products: withPhoto(state.rows),
 });
}

// The seller's own store, from the dashboard.
async function shareMyStoreStatus() {
 const sellerId = sellerStoreId();
 if (!sellerId || !statusCard()) return;
 if (sellerProductRowsOwner !== sellerId) await loadSellerProds();
 const live = sellerProductRows.filter(row => row.status === 'active');
 statusCard().shareStoreStatus({
  sellerId,
  name: sellerStoreContext?.name || getPlatformStoreLabel(currentUser?.profile || {}),
  logoUrl: sellerStoreContext?.logo || currentUser?.profile?.logo_url || '',
  productCount: live.length,
  products: withPhoto(live),
 });
}

// ====================================================
// CART
// ====================================================
function saveCart() {
 cart = normalizeCartItems(cart);
 appStorage.setItem('bs_cart', JSON.stringify(cart));
  // Keep the one-tab checkout handoff aligned. Once payment clears the cart,
  // remove it so a later refresh cannot restore purchased items.
  if (cart.length) appSessionStorage.setItem(CHECKOUT_CART_HANDOFF_KEY, JSON.stringify(cart));
  else appSessionStorage.removeItem(CHECKOUT_CART_HANDOFF_KEY);
  updateCartCount();
 window.dispatchEvent(new Event('bs:cart-change'));
}

// React owns the product-detail cart drawer, while this legacy runtime owns
// checkout. When the shell uses History API navigation there is no page reload,
// so keep this module's lexical `cart` state synchronized with React storage.
function syncCartFromStorage(nextCart = null) {
 const stored = Array.isArray(nextCart)
  ? nextCart
  : (readCheckoutCartHandoff() || readStoredJson('bs_cart', []));
 cart = normalizeCartItems(stored);
 if (cart.length) appStorage.setItem('bs_cart', JSON.stringify(cart));
 updateCartCount();
 return cart;
}
window.syncCartFromStorage = syncCartFromStorage;
window.addEventListener('bs:cart-change', () => syncCartFromStorage());

function itemShippingFee(item = {}) {
 return currentMode === 'pickup' ? 0 : BUYSELL_DELIVERY_FEE;
}

function cartProductTotal() {
 return cart.reduce((sum, item) => sum + (Number(item.price || 0) * (item.qty || 1)), 0);
}

// BUYSELL charges one flat delivery fee per order, however many stores supply it.
function cartShippingGroups() {
 if (!cart.length) return [];
 const count = cart.reduce((sum, item) => sum + (item.qty || 1), 0);
 return [{ sellerKey: 'buysell', sellerName: 'BUYSELL delivery', fee: itemShippingFee(), count }];
}

function cartShippingTotal() {
 return cartShippingGroups().reduce((sum, group) => sum + group.fee, 0);
}

function checkoutCartItems(includeDetails = false) {
 return cart.map((item, index) => {
 // The flat order fee is carried by the first line only.
 const chargedShipping = index === 0 ? itemShippingFee(item) : 0;
 const base = {
 id: item.id,
 seller_id: item.seller_id || item.sellerId || item.profiles?.id || item.store_id || item.storeId || null,
 qty: item.qty || item.quantity || 1,
 shipping_fee: chargedShipping,
 shipping_cost: chargedShipping,
 // The server turns the option number into the product's photo.
 choices: {
  size: item.choices?.size || '',
  option: item.choices?.option || null,
  note: item.choices?.note || '',
 },
 };
 if (!includeDetails) return base;
 return {
 ...base,
 name: item.name,
 price: item.price,
 image_url: item.image_url || '',
 };
 });
}

function cartPayableSubtotal() {
 return cartProductTotal() + cartShippingTotal();
}

function checkoutDeliveryMode() {
 return currentMode === 'pickup' ? 'pickup' : 'delivery';
}

function checkoutBogoPayload() {
 return {
  cart: checkoutCartItems(),
  bogo_primary_item_id: bogoCheckoutState.primaryItemId || (cart[0]?.id ? String(cart[0].id) : null),
  bogo_free_item_id: bogoCheckoutState.freeItemId || null,
  delivery_mode: checkoutDeliveryMode(),
  // The referral link the buyer opened: N500 off a first order (bogo-promo).
  referral_code: appStorage.getItem('bs_ref') || '',
 };
}

function bogoNumber(value, fallback = 0) {
 const amount = Number(value);
 return Number.isFinite(amount) ? amount : fallback;
}

function resetBogoCheckoutState() {
 bogoCheckoutState = {
  loading: false,
  settings: null,
  quote: null,
  quoteMode: null,
  primaryItemId: null,
  freeItemId: null,
  gifts: [],
  error: '',
  requestId: bogoCheckoutState.requestId + 1,
 };
}

function bogoQuoteTotal() {
 // A quote priced for the other delivery option must never be displayed.
 if (bogoCheckoutState.quoteMode && bogoCheckoutState.quoteMode !== checkoutDeliveryMode()) return null;
 const total = bogoNumber(bogoCheckoutState.quote?.total_amount, NaN);
 return Number.isFinite(total) && total > 0 ? total : null;
}

function bogoSettingsFromQuote(quote = {}) {
  const settings = quote?.settings || {};
  const bogo = quote?.bogo || quote?.promotion || {};
  const freeShipping = quote?.free_shipping || quote?.shipping_promo || {};
  return {
   bogo_promo_enabled: settings.bogo_promo_enabled === true || bogo.enabled === true,
   bogo_profit_share_percent: bogoNumber(settings.bogo_profit_share_percent, 10),
   bogo_min_order_value: bogoNumber(settings.bogo_min_order_value ?? bogo.min_order_value, 0),
   free_shipping_promo_enabled: settings.free_shipping_promo_enabled === true || freeShipping.enabled === true,
   free_shipping_mode: String(settings.free_shipping_mode || freeShipping.mode || 'HYBRID').toUpperCase(),
   free_shipping_profit_share_percent: bogoNumber(settings.free_shipping_profit_share_percent ?? freeShipping.profit_share_percent, 10),
   free_shipping_min_order_value: bogoNumber(settings.free_shipping_min_order_value ?? freeShipping.min_order_value, 100),
   allow_promo_stacking: settings.allow_promo_stacking === true || freeShipping.allow_promo_stacking === true,
  };
}

function renderCheckoutQuotedItems(quote) {
 const host = document.getElementById('co-items');
 if (!host || !Array.isArray(quote?.items) || !quote.items.length) return;
 host.innerHTML = quote.items.map(item => {
  const quantity = Math.max(1, Number(item.qty || item.quantity || 1));
  const lineTotal = bogoNumber(item.total, bogoNumber(item.price, 0) * quantity);
  const isGift = item.is_bogo_gift === true;
  const detail = isGift
   ? (lineTotal > 0 ? 'BOGO gift — top-up shown, no delivery fee' : 'BOGO gift — fully covered, no delivery fee')
   : `Qty: ${quantity}`;
  const cartImage = cart.find(c => String(c.id) === String(item.id || item.product_id))?.image_url;
  const image = sanitizeUrl(item.image_url || cartImage || '') || PRODUCT_PLACEHOLDER_IMAGE;
  return `<div class="order-item${isGift ? ' bogo-order-gift' : ''}"><img src="${escAttr(image)}" alt="" loading="lazy"><div style="flex:1;min-width:0"><div class="font-600 text-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px">${escHtml(item.name || 'Marketplace item')}</div><div class="color-text3 text-xs">${escHtml(detail)}</div></div><div class="font-bold text-sm">${isGift && lineTotal === 0 ? 'FREE' : fmtN(lineTotal)}</div></div>`;
 }).join('');
}

function renderCheckoutFreeShippingPromo() {
 const itemsHost = document.getElementById('co-items');
 if (!itemsHost) return;
 const quote = bogoCheckoutState.quote || {};
 const settings = bogoCheckoutState.settings || bogoSettingsFromQuote(quote);
 const shipping = quote.free_shipping || quote.shipping_promo || {};
 const enabled = settings.free_shipping_promo_enabled === true || shipping.enabled === true;
 let host = document.getElementById('co-free-shipping-promo');
 if (!enabled && !bogoCheckoutState.loading) { host?.remove(); return; }
 if (!host) {
  host = document.createElement('section');
  host.id = 'co-free-shipping-promo';
  host.className = 'bogo-checkout-card';
  const bogoHost = document.getElementById('co-bogo-promo');
  (bogoHost || itemsHost).insertAdjacentElement('afterend', host);
 }
 if (bogoCheckoutState.loading && !bogoCheckoutState.quote) {
  host.innerHTML = '<div class="bogo-checkout-head"><div><span class="admin-command-kicker"><i class="fa-solid fa-truck-fast"></i> Delivery promotion</span><h3>Checking your shipping offer...</h3></div><span class="spinner" aria-label="Loading"></span></div>';
  return;
 }
 const shippingTotal = bogoNumber(shipping.shipping_total ?? quote.shipping_total, 0);
 const customerCharge = bogoNumber(shipping.customer_shipping_charge ?? quote.customer_shipping_charge, shippingTotal);
 const subsidy = bogoNumber(shipping.shipping_discount_amount ?? quote.shipping_discount_amount, 0);
 const applied = shipping.is_applied === true || quote.is_free_shipping_applied === true || subsidy > 0;
 const mode = String(shipping.mode || settings.free_shipping_mode || 'HYBRID').replace(/_/g, ' ').toLowerCase();
 const reason = shipping.qualification_reason || (enabled ? 'Your delivery subsidy will be calculated from the platform commission.' : 'This promotion is not available for this checkout.');
 host.innerHTML = `<div class="bogo-checkout-head"><div><span class="admin-command-kicker"><i class="fa-solid fa-truck-fast"></i> Delivery promotion</span><h3>Platform-funded shipping</h3><p class="text-xs color-text3">${enabled ? `Mode: ${escHtml(mode)}. The courier receives the full shipping fee; BUYSELL covers any subsidy.` : escHtml(reason)}</p></div><span class="badge ${applied ? 'badge-green' : 'badge-gray'}">${applied ? 'Applied' : 'Not applied'}</span></div>${shippingTotal > 0 ? `<div class="bogo-price-summary"><span>Delivery fee</span><strong>${fmtN(shippingTotal)}</strong></div>${subsidy > 0 ? `<div class="bogo-price-summary"><span><i class="fa-solid fa-circle-check"></i> BUYSELL shipping subsidy</span><strong>-${fmtN(subsidy)}</strong></div>` : ''}<div class="bogo-price-summary"><span>Customer delivery charge</span><strong>${customerCharge === 0 ? 'FREE' : fmtN(customerCharge)}</strong></div>` : ''}${!applied && reason ? `<p class="bogo-qualification-note"><i class="fa-solid fa-circle-info"></i> ${escHtml(reason)}</p>` : ''}`;
}

function renderCheckoutBogoPromo() {
 const itemsHost = document.getElementById('co-items');
 if (!itemsHost) return;
 let host = document.getElementById('co-bogo-promo');
 if (!host) {
  host = document.createElement('section');
  host.id = 'co-bogo-promo';
  host.className = 'bogo-checkout-card';
  itemsHost.insertAdjacentElement('afterend', host);
 }
 renderCheckoutFreeShippingPromo();

 const settings = bogoCheckoutState.settings || {};
 const promoEnabled = settings.bogo_promo_enabled === true;
 if (!bogoCheckoutState.loading && !promoEnabled && !bogoCheckoutState.error) {
  host.remove();
  return;
 }

 if (bogoCheckoutState.loading && !bogoCheckoutState.quote) {
  host.innerHTML = '<div class="bogo-checkout-head"><div><span class="admin-command-kicker"><i class="fa-solid fa-gift"></i> Promotion</span><h3>Checking your Free Gift offer…</h3></div><span class="spinner" aria-label="Loading"></span></div>';
  return;
 }

 if (!promoEnabled) {
  host.innerHTML = `<div class="bogo-checkout-head"><div><span class="admin-command-kicker"><i class="fa-solid fa-gift"></i> Promotion</span><h3>Free Gift Offer</h3><p class="text-xs color-text3">${escHtml(bogoCheckoutState.error || 'This promotion is not available for this checkout.')}</p></div></div>`;
  return;
 }

 const quote = bogoCheckoutState.quote || {};
 const bogo = quote.bogo || quote.promotion || quote;
 const canChooseGift = Boolean(bogo.eligible);
 const allowance = bogoNumber(bogo.max_free_customer_price, 0);
 const contribution = bogoNumber(bogo.platform_promo_contribution ?? bogo.platform_promo_discount_amount, 0);
 const extra = bogoNumber(bogo.extra_customer_charge, 0);
 const qualificationMessage = bogo.qualification_reason || 'Add items to your cart to qualify for a free gift.';
 const selectedGiftSummary = bogo.is_bogo_order
  ? `<div class="bogo-price-summary"><span><i class="fa-solid fa-circle-check"></i> Platform gift contribution</span><strong>-${fmtN(contribution)}</strong></div>${extra > 0 ? `<div class="bogo-price-summary"><span>Extra for selected gift</span><strong>+${fmtN(extra)}</strong></div>` : '<p class="bogo-free-note"><i class="fa-solid fa-gift"></i> Your selected gift is fully covered, with no delivery fee!</p>'}`
  : '';

 const selectedGiftId = String(bogoCheckoutState.freeItemId || bogo.free_item_id || '');
 const chosenGift = selectedGiftId
  ? ((bogoCheckoutState.gifts || []).find(g => String(g.id) === selectedGiftId)
     || (quote?.items || []).find(i => String(i.id) === selectedGiftId && i.is_bogo_gift))
  : null;

 let giftSelectorHtml = '';
 if (canChooseGift) {
  if (chosenGift) {
   const giftImg = sanitizeUrl(chosenGift.image_url || '') || 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=120';
   const giftPrice = bogoNumber(chosenGift.customer_price ?? chosenGift.display_price ?? chosenGift.price ?? chosenGift.total, allowance);
   giftSelectorHtml = `
    <div class="bogo-chosen-gift-preview">
     <img src="${escAttr(giftImg)}" class="bogo-chosen-gift-img" alt="${escAttr(chosenGift.name || '')}">
     <div class="bogo-chosen-gift-details">
      <div class="bogo-chosen-gift-badge"><i class="fa-solid fa-gift"></i> 100% FREE GIFT</div>
      <div class="bogo-chosen-gift-title">${escHtml(chosenGift.name || 'Selected Free Gift')}</div>
      <div class="bogo-chosen-gift-price">
       <span class="orig-price">${fmtN(giftPrice)}</span>
       <span class="free-pill">FREE</span>
      </div>
     </div>
     <div class="bogo-chosen-gift-actions">
      <button type="button" class="btn btn-outline btn-xs bogo-change-btn" onclick="openBogoGiftModal()"><i class="fa-solid fa-pen-to-square"></i> Change</button>
      <button type="button" class="bogo-remove-btn" onclick="selectBogoFreeGift('')" title="Remove free gift"><i class="fa-solid fa-trash-can"></i></button>
     </div>
    </div>`;
  } else {
   giftSelectorHtml = `
    <div class="bogo-gift-cta-card" onclick="openBogoGiftModal()">
     <div class="bogo-gift-cta-left">
      <div class="bogo-gift-cta-icon"><i class="fa-solid fa-gift"></i></div>
      <div class="bogo-gift-cta-text">
       <div class="bogo-gift-cta-title">Choose Your Free Gift</div>
       <div class="bogo-gift-cta-sub">${allowance > 0 ? `Up to ${fmtN(allowance)} allowance • Tap to browse gifts` : 'Tap to browse free gifts'}</div>
      </div>
     </div>
     <button type="button" class="bogo-gift-browse-btn">
      Browse <i class="fa-solid fa-chevron-right"></i>
     </button>
    </div>`;
  }
  if (bogoCheckoutState.loading) {
   giftSelectorHtml += '<p class="text-xs color-text3 mt-1"><span class="spinner"></span> Finding eligible gifts…</p>';
  }
 } else {
  giftSelectorHtml = `<p class="bogo-qualification-note"><i class="fa-solid fa-circle-info"></i> ${escHtml(qualificationMessage)}</p>`;
 }

 host.innerHTML = `
  <div class="bogo-checkout-head">
   <div>
    <span class="admin-command-kicker"><i class="fa-solid fa-gift"></i> Platform Gift Promotion</span>
    <h3>Free Gift With Purchase</h3>
    <p class="text-xs color-text3">Enjoy a complimentary gift reward on your order! Pick your free gift below before completing checkout.</p>
   </div>
   <span class="badge ${bogo.eligible ? 'badge-green' : 'badge-gray'}">${bogo.eligible ? 'Available' : 'Unavailable'}</span>
  </div>
  ${bogo.eligible && allowance > 0 ? `<p class="bogo-allowance"><i class="fa-solid fa-gift"></i> <strong>Free Gift Allowance: ${fmtN(allowance)}</strong> (Complimentary bonus for your order)</p>` : ''}
  ${giftSelectorHtml}
  ${selectedGiftSummary}
  ${bogoCheckoutState.error ? `<p class="bogo-qualification-note bogo-error"><i class="fa-solid fa-triangle-exclamation"></i> ${escHtml(bogoCheckoutState.error)}</p>` : ''}`;
}

// Public checkout helper for the promotion endpoint. It deliberately sends
// only IDs and quantities; eligible gift pricing is determined on the server.
async function getEligibleFreeGifts(options = {}) {
 const mainItemId = typeof options === 'string' ? options : (options?.mainItemId || bogoCheckoutState.primaryItemId);
 const search = typeof options === 'object' ? options?.search : undefined;
 const category = typeof options === 'object' ? options?.category : undefined;
 const sort = typeof options === 'object' ? (options?.sort || 'closest') : 'closest';
 return callEdge('bogo-promo', {
  action: 'eligible_gifts',
  ...checkoutBogoPayload(),
  bogo_primary_item_id: mainItemId || (cart[0]?.id ? String(cart[0].id) : null),
  bogo_free_item_id: null,
  search: search || undefined,
  category: category || undefined,
  sort: sort,
 });
}

window.bogoGiftModalState = {
 search: '',
 category: 'all',
 sort: 'closest',
};

const BOGO_GIFT_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=300';

function bogoGiftPrice(gift) {
 return bogoNumber(gift?.customer_price ?? gift?.display_price ?? gift?.price, 0);
}

function bogoGiftImage(gift) {
 return sanitizeUrl(gift?.image_url || '') || BOGO_GIFT_FALLBACK_IMAGE;
}

function ensureBogoGiftModal() {
 let modal = document.getElementById('bogo-gift-modal');
 if (modal) return modal;
 modal = document.createElement('div');
 modal.id = 'bogo-gift-modal';
 modal.className = 'modal-overlay';
 modal.innerHTML = `
  <div class="modal-box bogo-modal-box" role="dialog" aria-modal="true" aria-labelledby="bogo-modal-title">
   <div class="gp-head">
    <div class="gp-title-row">
     <span class="gp-icon" aria-hidden="true"><i class="fa-solid fa-gift"></i></span>
     <div>
      <h2 class="gp-title" id="bogo-modal-title">Pick your free gift</h2>
      <p class="gp-sub" id="bogo-modal-sub"></p>
     </div>
     <button type="button" class="gp-close" onclick="closeModal('bogo-gift-modal')" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="gp-tools">
     <div class="gp-search">
      <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
      <input type="search" id="bogo-modal-search" placeholder="Search gifts" aria-label="Search gifts" autocomplete="off" oninput="handleBogoSearchInput(this.value)">
      <button type="button" id="bogo-modal-search-clear" class="gp-search-clear hidden" onclick="clearBogoModalSearch()" aria-label="Clear search"><i class="fa-solid fa-xmark"></i></button>
     </div>
     <label class="gp-sort"><span class="sr-only">Sort gifts</span>
      <select id="bogo-modal-sort" onchange="setBogoSort(this.value)">
       <option value="closest">Best value first</option>
       <option value="price_asc">Lowest price first</option>
      </select>
     </label>
    </div>
    <div class="gp-chips" id="bogo-category-chips" role="group" aria-label="Gift categories"></div>
   </div>
   <div class="gp-body" id="bogo-modal-body">
    <div class="gp-grid" id="bogo-gifts-grid"></div>
   </div>
   <div class="gp-foot">
    <div class="gp-current" id="bogo-modal-current"></div>
    <div class="gp-actions">
     <button type="button" class="gp-btn gp-btn--ghost" id="bogo-modal-skip" onclick="selectBogoFreeGiftAndClose('')"><i class="fa-solid fa-ban"></i> No gift</button>
     <button type="button" class="gp-btn gp-btn--dark" onclick="closeModal('bogo-gift-modal')">Done</button>
    </div>
   </div>
  </div>`;
 document.body.appendChild(modal);
 modal.addEventListener('click', e => { if (e.target === modal) closeModal('bogo-gift-modal'); });
 return modal;
}

function openBogoGiftModal() {
 ensureBogoGiftModal();
 const quote = bogoCheckoutState.quote || {};
 const bogo = quote.bogo || quote.promotion || quote;
 const allowance = bogoNumber(bogo.max_free_customer_price, 0);

 const sub = document.getElementById('bogo-modal-sub');
 if (sub) {
  sub.innerHTML = `${allowance > 0 ? `Free with this order: any gift up to <strong>${fmtN(allowance)}</strong>.` : 'Free with this order.'} Tap <i class="fa-regular fa-heart" aria-hidden="true"></i> to save one to your wishlist.`;
 }

 window.bogoGiftModalState = {
  search: '',
  category: 'all',
  sort: 'closest',
 };

 const searchInput = document.getElementById('bogo-modal-search');
 if (searchInput) searchInput.value = '';
 document.getElementById('bogo-modal-search-clear')?.classList.add('hidden');
 const sortSelect = document.getElementById('bogo-modal-sort');
 if (sortSelect) sortSelect.value = 'closest';

 renderBogoCategoryChips();
 renderBogoModalGifts();

 showModal('bogo-gift-modal');

 if (!bogoCheckoutState.gifts || !bogoCheckoutState.gifts.length) {
  refreshBogoModalGifts();
 }
}

async function refreshBogoModalGifts() {
 const grid = document.getElementById('bogo-gifts-grid');
 if (grid) {
  grid.innerHTML = Array.from({ length: 8 }, () => '<div class="gp-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>').join('');
 }
 try {
  const result = await getEligibleFreeGifts();
  bogoCheckoutState.gifts = result?.gifts || result?.products || [];
  renderBogoCategoryChips();
  renderBogoModalGifts();
 } catch (err) {
  if (grid) {
   grid.innerHTML = bogoGiftEmptyState('fa-solid fa-triangle-exclamation', 'Could not load the gifts', 'Check your connection and try again.',
    '<button type="button" class="gp-btn gp-btn--dark" onclick="refreshBogoModalGifts()"><i class="fa-solid fa-rotate-right"></i> Try again</button>', true);
  }
 }
}

function renderBogoCategoryChips() {
 const host = document.getElementById('bogo-category-chips');
 if (!host) return;
 const gifts = bogoCheckoutState.gifts || [];
 const current = window.bogoGiftModalState.category;
 const categories = new Map();
 gifts.forEach(gift => {
  const label = String(gift.category || '').trim();
  if (!label) return;
  const key = label.toLowerCase();
  categories.set(key, { label: categories.get(key)?.label || label, count: (categories.get(key)?.count || 0) + 1 });
 });
 const saved = gifts.filter(gift => wishlist.includes(String(gift.id))).length;
 const chip = (value, label, count, icon = '') => `<button type="button" class="gp-chip${current === value ? ' active' : ''}" aria-pressed="${current === value}" onclick="setBogoCategory(${jsArg(value)})">${icon}${escHtml(label)} <span class="gp-chip-count">${count}</span></button>`;

 host.innerHTML = [
  chip('all', 'All gifts', gifts.length),
  saved ? chip('saved', 'Saved', saved, '<i class="fa-solid fa-heart" aria-hidden="true"></i>') : '',
  ...[...categories].map(([key, entry]) => chip(key, entry.label, entry.count)),
 ].join('');
}

function setBogoCategory(cat) {
 window.bogoGiftModalState.category = String(cat || 'all').toLowerCase();
 renderBogoCategoryChips();
 renderBogoModalGifts();
}

function setBogoSort(sort) {
 window.bogoGiftModalState.sort = sort === 'price_asc' ? 'price_asc' : 'closest';
 renderBogoModalGifts();
}

function handleBogoSearchInput(val) {
 const clearBtn = document.getElementById('bogo-modal-search-clear');
 if (clearBtn) clearBtn.classList.toggle('hidden', !val);
 window.bogoGiftModalState.search = String(val || '').trim();
 renderBogoModalGifts();
}

function clearBogoModalSearch() {
 const searchInput = document.getElementById('bogo-modal-search');
 if (searchInput) searchInput.value = '';
 const clearBtn = document.getElementById('bogo-modal-search-clear');
 if (clearBtn) clearBtn.classList.add('hidden');
 window.bogoGiftModalState.search = '';
 renderBogoModalGifts();
}

function bogoGiftEmptyState(icon, title, text, action = '', isError = false) {
 return `<div class="gp-empty${isError ? ' is-error' : ''}"><i class="${icon}" aria-hidden="true"></i><h4>${title}</h4><p>${text}</p>${action}</div>`;
}

// The footer shows the gift already chosen, so "No gift" only appears when there is one to remove.
function renderBogoModalCurrent() {
 const host = document.getElementById('bogo-modal-current');
 if (!host) return;
 const selectedId = String(bogoCheckoutState.freeItemId || '');
 const gift = selectedId ? (bogoCheckoutState.gifts || []).find(g => String(g.id) === selectedId) : null;
 host.innerHTML = gift
  ? `<img src="${escAttr(bogoGiftImage(gift))}" alt=""><span><small>Your free gift</small><strong>${escHtml(gift.name || 'Selected gift')}</strong></span>`
  : '<i class="fa-solid fa-gift" aria-hidden="true"></i><span><small>No gift chosen yet</small><strong>Tap a gift to choose it</strong></span>';
 document.getElementById('bogo-modal-skip')?.classList.toggle('hidden', !gift);
}

function renderBogoModalGifts() {
 const grid = document.getElementById('bogo-gifts-grid');
 if (!grid) return;
 renderBogoModalCurrent();
 const allGifts = bogoCheckoutState.gifts || [];
 const state = window.bogoGiftModalState;
 const words = state.search.toLowerCase().split(/\s+/).filter(Boolean);
 let gifts = [...allGifts];

 if (state.category === 'saved') {
  gifts = gifts.filter(g => wishlist.includes(String(g.id)));
 } else if (state.category !== 'all') {
  gifts = gifts.filter(g => (g.category || '').toLowerCase() === state.category);
 }
 if (words.length) {
  gifts = gifts.filter(g => {
   const text = `${g.name || ''} ${g.category || ''}`.toLowerCase();
   return words.every(word => text.includes(word));
  });
 }
 // Best value: the gifts worth the most first (none is above the allowance).
 gifts.sort((a, b) => state.sort === 'price_asc' ? bogoGiftPrice(a) - bogoGiftPrice(b) : bogoGiftPrice(b) - bogoGiftPrice(a));

 if (!allGifts.length) {
  grid.innerHTML = bogoGiftEmptyState('fa-solid fa-gift', 'No gifts available yet', 'There are no gifts within your allowance right now. Please check again soon.');
  return;
 }
 if (!gifts.length) {
  grid.innerHTML = bogoGiftEmptyState('fa-solid fa-magnifying-glass', 'No gifts found',
   words.length ? `Nothing matches “${escHtml(state.search)}”.` : 'There are no gifts in this group.',
   '<button type="button" class="gp-btn gp-btn--ghost" onclick="clearBogoModalSearch(); setBogoCategory(\'all\')">Show all gifts</button>');
  return;
 }

 const selectedId = String(bogoCheckoutState.freeItemId || '');
 grid.innerHTML = gifts.map(gift => {
  const id = String(gift.id);
  const isSelected = id === selectedId;
  const saved = wishlist.includes(id);
  const name = gift.name || 'Gift';
  return `
   <article class="gp-card${isSelected ? ' is-selected' : ''}" data-gift-id="${escAttr(id)}">
    <button type="button" class="gp-pick" aria-pressed="${isSelected}" onclick="selectBogoFreeGiftAndClose(${jsArg(id)})">
     <span class="gp-media">
      <img src="${escAttr(bogoGiftImage(gift))}" alt="" loading="lazy">
      ${isSelected ? '<span class="gp-chosen-tag"><i class="fa-solid fa-check"></i> Your gift</span>' : ''}
     </span>
     <span class="gp-info">
      ${gift.category ? `<span class="gp-cat">${escHtml(gift.category)}</span>` : ''}
      <span class="gp-name" title="${escAttr(name)}">${escHtml(name)}</span>
      <span class="gp-price"><strong>Free</strong><s><span class="sr-only">usually </span>${fmtN(bogoGiftPrice(gift))}</s></span>
      <span class="gp-cta">${isSelected ? '<i class="fa-solid fa-check"></i> Chosen' : 'Choose this gift'}</span>
     </span>
    </button>
    <button type="button" class="gp-wish${saved ? ' is-saved' : ''}" aria-pressed="${saved}" aria-label="Save ${escAttr(name)} to wishlist" title="${saved ? 'Saved to your wishlist' : 'Save to wishlist'}" onclick="toggleBogoGiftWishlist(${jsArg(id)}, event)"><i class="fa-${saved ? 'solid' : 'regular'} fa-heart" aria-hidden="true"></i></button>
   </article>`;
 }).join('');
}

// Saves a gift to the same wishlist as the shop (the heart in the menu bar).
function toggleBogoGiftWishlist(productId, event) {
 const id = String(productId);
 toggleWishlist(id, event);
 const saved = wishlist.includes(id);
 const state = window.bogoGiftModalState;
 const inSavedView = state.category === 'saved';
 if (inSavedView && !(bogoCheckoutState.gifts || []).some(g => wishlist.includes(String(g.id)))) state.category = 'all';
 renderBogoCategoryChips();
 if (inSavedView) {
  renderBogoModalGifts();
  return;
 }
 const btn = document.querySelector(`#bogo-gifts-grid [data-gift-id="${CSS.escape(id)}"] .gp-wish`);
 if (!btn) return;
 btn.classList.toggle('is-saved', saved);
 btn.setAttribute('aria-pressed', String(saved));
 btn.title = saved ? 'Saved to your wishlist' : 'Save to wishlist';
 btn.innerHTML = `<i class="fa-${saved ? 'solid' : 'regular'} fa-heart${saved ? ' gp-pop' : ''}" aria-hidden="true"></i>`;
}

function selectBogoFreeGiftAndClose(productId) {
 const id = productId ? String(productId) : null;
 selectBogoFreeGift(id);
 closeModal('bogo-gift-modal');
 if (id) {
  const gift = (bogoCheckoutState.gifts || []).find(g => String(g.id) === id);
  if (gift?.name) {
   toast('Free gift added 🎁', `${gift.name} comes free with this order.`, 'success', 2500);
  }
 } else {
  toast('Free gift removed', 'You can choose a gift any time before you pay.', 'info', 2000);
 }
}

async function refreshBogoCheckout({ loadGifts = false } = {}) {
 if (!currentUser || !cart.length) return null;
 const requestId = ++bogoCheckoutState.requestId;
 bogoCheckoutState.loading = true;
 bogoCheckoutState.error = '';
 renderCheckoutBogoPromo();
 updateCheckoutTotals();
 try {
  const payload = checkoutBogoPayload();
  const result = await callEdge('bogo-promo', { action: 'quote', ...payload });
  if (requestId !== bogoCheckoutState.requestId) return bogoCheckoutState.quote;
  const quote = result?.quote || result || {};
  bogoCheckoutState.settings = result?.settings || quote.settings || bogoSettingsFromQuote(quote);
  bogoCheckoutState.quote = quote;
  bogoCheckoutState.quoteMode = payload.delivery_mode;
  renderCheckoutQuotedItems(quote);

  const shouldLoadGifts = bogoCheckoutState.settings?.bogo_promo_enabled === true
   && (quote?.bogo?.eligible === true || quote?.eligible === true)
   && (loadGifts || !bogoCheckoutState.gifts.length);
  if (shouldLoadGifts) {
   const giftsResult = await getEligibleFreeGifts();
   if (requestId !== bogoCheckoutState.requestId) return bogoCheckoutState.quote;
   bogoCheckoutState.gifts = giftsResult?.gifts || giftsResult?.products || [];
  }
  bogoCheckoutState.loading = false;
  renderCheckoutBogoPromo();
  updateCheckoutTotals();
  return quote;
 } catch (error) {
  if (requestId !== bogoCheckoutState.requestId) return bogoCheckoutState.quote;
  bogoCheckoutState.loading = false;
  bogoCheckoutState.error = error?.message || 'Promotion pricing could not be loaded.';
  renderCheckoutBogoPromo();
  updateCheckoutTotals();
  return null;
 }
}

function selectBogoPrimary(productId) {
 bogoCheckoutState.primaryItemId = productId ? String(productId) : null;
 bogoCheckoutState.freeItemId = null;
 bogoCheckoutState.gifts = [];
 refreshBogoCheckout({ loadGifts: true });
}

function selectBogoFreeGift(productId) {
 bogoCheckoutState.freeItemId = productId ? String(productId) : null;
 refreshBogoCheckout();
}

function isCustomProductCategoryValue(value) {
 return ['__custom__', 'custom', 'custom-category', 'custom_category'].includes(String(value || '').trim().toLowerCase());
}

function checkoutDeliveryNote(quoted) {
 if (checkoutDeliveryMode() === 'pickup') return 'Safe Pickup: no delivery fee';
 const quote = bogoCheckoutState.quote || {};
 const charge = quoted ? bogoNumber(quote.customer_shipping_charge ?? quote.shipping_total, 0) : cartShippingTotal();
 // The delivery fee is part of the total but not listed on its own.
 return charge > 0 ? '' : 'Free delivery';
}

function updateCheckoutTotals() {
 const quoted = bogoQuoteTotal();
 // While the server re-prices a changed delivery option, show no amount
 // rather than one the buyer might transfer by mistake.
 const calculating = quoted === null && bogoCheckoutState.loading;
 const text = calculating ? 'Calculating...' : fmtN(quoted ?? cartPayableSubtotal());
 const totalEl = document.getElementById('co-total');
 const payAmountEl = document.getElementById('co-pay-amount');
 if (totalEl) totalEl.textContent = text;
 if (payAmountEl) payAmountEl.textContent = text;

 // Lives inside the "Total" label: the checkout panel is a grid, so a new
 // row there would shift the layout.
 const label = totalEl?.previousElementSibling;
 if (label) {
  let note = document.getElementById('co-delivery-note');
  if (!note) {
   note = document.createElement('small');
   note.id = 'co-delivery-note';
   note.className = 'text-xs color-text3';
   note.style.cssText = 'display:block;font-weight:500';
   label.appendChild(note);
  }
  note.textContent = calculating ? '' : checkoutDeliveryNote(quoted !== null);
  // The server's referral discount (already taken off the total), or a hint.
  let referralNote = document.getElementById('co-referral-note');
  if (!referralNote) {
   referralNote = document.createElement('small');
   referralNote.id = 'co-referral-note';
   referralNote.className = 'text-xs';
   referralNote.style.cssText = 'display:block;font-weight:600;color:var(--green)';
   label.appendChild(referralNote);
  }
  const referral = quoted !== null ? bogoCheckoutState.quote?.referral : null;
  const discount = bogoNumber(referral?.discount_amount, 0);
  referralNote.textContent = calculating || !referral ? '' : (discount > 0 ? `Includes ${fmtN(discount)} referral discount` : (referral.note || ''));
 }
}

// A product that needs a size or a photo choice (src/lib/productChoices.js),
// looked up with its full details when the caller only has a few fields.
function productNeedingChoices(prod) {
 const choicesApi = window.BuysellChoices;
 if (!choicesApi || !prod?.id) return null;
 const full = (Array.isArray(products) && products.find(item => item.id === prod.id)) || prod;
 return choicesApi.needsChoices(full) ? full : null;
}

// Cart lines that still need a size or photo choice, including lines added
// before choices existed (judged from the product's details).
function cartLinesMissingChoices() {
 const choicesApi = window.BuysellChoices;
 if (!choicesApi) return [];
 return cart.filter(line => {
  let required = line.required_choices;
  if (!required) {
   const full = Array.isArray(products) ? products.find(item => item.id === line.id) : null;
   required = full ? choicesApi.requiredChoices(full) : null;
  }
  return required ? choicesApi.missingChoices({ ...line, required_choices: required }).length > 0 : false;
 });
}

// An order item and what the buyer chose: "Sandals x2 (Size 40 · Option 2)".
function orderItemLabel(item = {}) {
 const summary = item.choice_summary || '';
 return `${item.name || 'Item'} x${item.qty || 1}${summary ? ` (${summary})` : ''}`;
}

// The photos buyers chose, so sellers and admins see exactly which one to send.
function orderItemChoicePhotos(items = []) {
 const photos = [];
 (Array.isArray(items) ? items : []).forEach(item => {
  (Array.isArray(item?.choices) ? item.choices : []).forEach(choice => {
   if (!choice?.option_image) return;
   const label = `${item.name || 'Item'}: option ${choice.option}${choice.size ? `, size ${choice.size}` : ''}`;
   photos.push({ url: sanitizeUrl(choice.option_image), label });
  });
 });
 if (!photos.length) return '';
 return `<div class="order-choice-photos">${photos.map(photo => `<a href="${escAttr(photo.url)}" target="_blank" rel="noopener" title="${escAttr(photo.label)}"><img src="${escAttr(photo.url)}" alt="${escAttr(photo.label)}" loading="lazy"><span>${escHtml(photo.label)}</span></a>`).join('')}</div>`;
}

// options.quiet skips the toast, for callers that add several items and say so once.
// A product needing a size or photo choice opens its page instead, where the
// buyer picks them; lines from there arrive with `choices`.
function addToCart(prod, options = {}) {
 if (!prod?.id) return false;
 if (!prod.choices && productNeedingChoices(prod)) {
  if (!options.quiet) toast('Choose your size or option', 'Pick it on the product page, then add it to your cart.', 'info', 3500);
  openProduct(prod.id);
  return false;
 }
 cart = normalizeCartItems(cart);
 const shippingFee = itemShippingFee(prod);
 const line = normalizeCartItem({ ...prod, shipping_fee: shippingFee, shipping_cost: shippingFee, qty: 1 });

 const existing = cart.find(c => c.line_key === line.line_key);

 if (existing) {
 // Increment quantity
 existing.qty = (existing.qty || existing.quantity || 1) + 1;
 existing.quantity = existing.qty;

 // IMPORTANT: Update the price to the current one passed in (in case it changed)
 // This ensures if a user adds a flash sale item, the price is locked correctly.
 existing.price = prod.price;
 existing.shipping_fee = shippingFee;
 existing.shipping_cost = shippingFee;
 existing.is_flash = prod.is_flash;
 } else {
 // Add new item with the provided price (which is the flash price if active)
 cart.push(line);
 }

 saveCart();

 trackAnalytics({
 event_type: 'add_to_cart',
 product_id: prod.id,
 seller_id: prod.seller_id,
 amount: prod.price || 0
 });

 if (!options.quiet) toast('Added to Cart!', prod.name, 'success', 2000);
 return true;
}

function removeFromCart(lineKey) { cart = cart.filter(c => c.line_key !== lineKey); saveCart(); renderCartItems(); }

function changeCartQty(lineKey, delta) {
 const item = cart.find(c => c.line_key === lineKey);
 if (!item) return;
 item.qty = Math.max(1, (item.qty || item.quantity || 1) + delta);
 item.quantity = item.qty;
 saveCart();
 renderCartItems();
}

function updateCartCount() {
  const count = cart.reduce((s,c)=>s+(c.qty||1),0);
  const cartEl = document.getElementById('cart-count');
  if (cartEl) {
    cartEl.textContent = count;
    cartEl.style.display = count ? 'flex' : 'none';
  }
  const buyerSidebarCartBadge = document.getElementById('buyer-sidebar-cart-badge');
  if (buyerSidebarCartBadge) buyerSidebarCartBadge.textContent = count;
}

function ensureNavLogoutButton() {
 const navUserBtns = document.getElementById('nav-user-btns');
 if (!navUserBtns || document.getElementById('nav-logout-btn')) return;
 const btn = document.createElement('button');
 btn.type = 'button';
 btn.id = 'nav-logout-btn';
 btn.className = 'cart-btn nav-logout-btn';
 btn.title = 'Log out';
 btn.setAttribute('aria-label', 'Log out');
 btn.innerHTML = '<i class="fa-solid fa-right-from-bracket"></i>';
 btn.addEventListener('click', logoutUser);
 navUserBtns.appendChild(btn);
}

function openCart(options = {}) {
  renderCartItems();
  const pageMode = options.page !== false;
  const params = new URLSearchParams(window.location.search);
  const historyMode = options.historyMode ||
   ((params.get('page') === 'cart' || params.get('cart') === 'open') ? 'replace' : 'auto');
  showModal('cart-modal', pageMode ? { page: 'cart', historyMode } : {});
}

function renderCartItems() {
 const list = document.getElementById('cart-items-list');
 const empty = document.getElementById('cart-empty');
 const summary = document.getElementById('cart-summary');
 if (!cart.length) { list.innerHTML=''; empty.classList.remove('hidden'); summary.classList.add('hidden'); return; }
 empty.classList.add('hidden'); summary.classList.remove('hidden');
 // The cart shows the items' subtotal only; checkout shows the amount to pay.
 const productTotal = cartProductTotal();
 const incomplete = new Set(cartLinesMissingChoices().map(line => line.line_key));
 list.innerHTML = cart.map(c => {
  const summary = window.BuysellChoices?.choiceSummary(c.choices) || '';
  return `
 <div class="cart-item">
 <img src="${c.image_url||'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=200'}" alt="${escHtml(c.name)}" loading="lazy">
 <div style="flex:1;min-width:0">
 <div class="font-600 text-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px">${escHtml(c.name)}</div>
 <div class="color-green font-bold">${fmtN(c.price)}</div>
 ${summary ? `<div class="cart-item-choices">${escHtml(summary)}</div>` : ''}
 ${incomplete.has(c.line_key) ? `<a class="cart-item-choose" href="/product.html?id=${encodeURIComponent(c.id)}"><i class="fa-solid fa-circle-exclamation"></i> Choose your size or option</a>` : ''}
 <div class="flex items-center gap-2 mt-1">
 <button onclick="changeCartQty(${jsArg(c.line_key)},-1)" class="btn btn-outline btn-sm" style="padding:.2rem .5rem">-</button>
 <span class="text-sm font-bold">${c.qty||1}</span>
 <button onclick="changeCartQty(${jsArg(c.line_key)},1)" class="btn btn-outline btn-sm" style="padding:.2rem .5rem">+</button>
 </div>
 </div>
 <div style="display:flex;flex-direction:column;align-items:flex-end;gap:.4rem">
 <span class="font-bold text-sm">${fmtN(c.price*(c.qty||1))}</span>
 <button onclick="removeFromCart(${jsArg(c.line_key)})" class="btn btn-sm" style="background:#fee2e2;color:var(--danger);padding:.28rem .62rem"><i class="fa-solid fa-trash"></i></button>
 </div>
 </div>`;
 }).join('');
 document.getElementById('cart-subtotal').textContent = fmtN(productTotal);
}

// ====================================================
// CHECKOUT
// ====================================================
function buyNow(prod) {
 cart = [{ ...prod, qty: 1 }];
 saveCart();
 closeModal('product-modal');
 startCheckout();
}

function isSellerAccount(profile = currentUser?.profile || {}) {
 const role = profile.role || 'buyer';
 const accounts = profile.accounts || '';
 return role === 'seller' || role === 'admin' || role === 'both' || accounts === 'seller' || accounts === 'both';
}

async function getSellerAvailableRevenue(sellerId = currentUser?.id) {
 if (!sellerId) return { available: 0, revenue: 0, pending: 0, paid: 0, walletDebits: 0 };

 // The store's own payout ledger, for its owner or a full admin on its team.
 const sellerLedger = sellerId === sellerStoreId()
  ? callEdge('bogo-promo', { action: 'seller_payout_summary', ...(isTeamStore() ? { store_id: sellerId } : {}) }).catch(() => null)
  : Promise.resolve(null);
 const [{ data: orders }, { data: withdrawals }, { data: walletTransactions }, ledgerResult] = await Promise.all([
 db.from('orders').select('total_amount,status').eq('seller_id', sellerId),
 db.from('withdrawals').select('amount,status').eq('seller_id', sellerId),
 db.from('wallet_transactions').select('amount,type').eq('seller_id', sellerId),
 sellerLedger,
 ]);

 const legacyRevenue = (orders || [])
 .filter(o => o.status === 'delivered')
 .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
 // New orders have a private, per-seller allocation ledger. The server
 // combines those with pre-ledger legacy orders without exposing any seller
 // price or another seller's data to the browser.
 const serverRevenue = bogoNumber(ledgerResult?.summary?.total_delivered_revenue, NaN);
 const revenue = Number.isFinite(serverRevenue) ? serverRevenue : legacyRevenue;
 const pending = (withdrawals || [])
 .filter(w => ['pending', 'processing', 'in_review'].includes(String(w.status || '')))
 .reduce((sum, w) => sum + Number(w.amount || 0), 0);
 const paid = (withdrawals || [])
 .filter(w => ['paid', 'completed'].includes(String(w.status || '')))
 .reduce((sum, w) => sum + Number(w.amount || 0), 0);
 const walletDebits = (walletTransactions || [])
 .filter(t => String(t.type || '').startsWith('debit'))
 .reduce((sum, t) => sum + Number(t.amount || 0), 0);
 const available = Math.max(0, revenue - pending - paid - walletDebits);

 return { available, revenue, pending, paid, walletDebits };
}

async function startCheckout(options = {}) {
 // Lines still needing a size or photo choice go back to the cart first,
 // before sign-in.
 const incompleteLines = cartLinesMissingChoices();
 if (incompleteLines.length) {
  toast('Choose your size or option', `${incompleteLines[0].name || 'An item'} needs a size or option before checkout.`, 'warn', 4500);
  openCart();
  return;
 }
 if (!currentUser) {
  await ensureCurrentUser();
 }
 if (!currentUser) {
  const coM = document.getElementById('checkout-modal');
  if (coM) coM.classList.remove('open', 'app-page-surface', 'checkout-page-surface');
  showModal('auth-modal');
  return;
 }
 if (typeof closeModal === 'function') closeModal('auth-modal');
 const authM = document.getElementById('auth-modal');
 if (authM) authM.classList.remove('open');
 if (!cart.length) { toast('Cart is empty','','warn'); return; }
 // Keep the delivery option the buyer can see. Resetting only the variable
 // left "Safe Pickup" highlighted while orders were priced for home delivery.
 syncDeliveryModeUi();
 resetBogoCheckoutState();

 let availableBalance = Number(currentUser?.profile?.wallet_balance || 0);
 const isSeller = isSellerAccount();
 if (isSeller) {
 try {
 const wallet = await getSellerAvailableRevenue(currentUser.id);
 availableBalance = wallet.available;
 if (currentUser.profile) currentUser.profile.wallet_balance = availableBalance;
 const wdAvailable = document.getElementById('wd-available');
 if (wdAvailable) wdAvailable.textContent = fmtN(availableBalance);
 } catch (err) {
 console.warn('Could not refresh wallet revenue before checkout:', err);
 loadWithdrawalData();
 }
 }
 
 const rawProductTotal = cartPayableSubtotal();
 
  if (!options.restoring) {
   trackAnalytics({
   event_type: 'checkout_started',
   seller_id: cart[0]?.seller_id,
   quantity: cart.reduce((sum,c)=>sum+(c.qty||1),0),
   amount: rawProductTotal,
   metadata: { item_count: cart.length, shipping_total: cartShippingTotal() },
   });
  }
 
 goCheckoutStep(1);
  // Checkout replaces the cart history entry, so Back returns to the marketplace
  // instead of replaying an old cart/auth-modal state.
  const params = new URLSearchParams(window.location.search);
  const historyMode = options.historyMode ||
   (activePageSurface === 'cart-modal' || params.get('page') === 'checkout' || params.get('checkout') === 'open'
    ? 'replace'
    : 'auto');
  showModal('checkout-modal', { page: 'checkout', historyMode });
 
 // Pre-fill user profile info
 const p = currentUser.profile || {};
 const coNameEl = document.getElementById('co-name');
 if (coNameEl && p.name) coNameEl.value = p.name;
 const coPayEmailEl = document.getElementById('co-pay-email');
 if (coPayEmailEl && currentUser?.email) coPayEmailEl.textContent = currentUser.email;
 
 const coPayAmtEl = document.getElementById('co-pay-amount');
 if (coPayAmtEl) coPayAmtEl.textContent = fmtN(rawProductTotal);
 const coTotEl = document.getElementById('co-total');
 if (coTotEl) coTotEl.textContent = fmtN(rawProductTotal);
 
 // Mask the old commission UI layout block and slide it out of display tree
 const commEl = document.getElementById('co-commission');
 if (commEl) {
 commEl.textContent = fmtN(0);
 commEl.closest('.pay-row')?.classList.add('hidden');
 }
 
 // Every marketplace order is paid into the BUYSELL account and reviewed by an admin.
 checkoutPaymentMethod = 'buysell_bank_transfer';
 const methodGrid = document.getElementById('co-p2');
 if (methodGrid) {
 methodGrid.innerHTML = `
 <h3 class="mb-3">Pay by Bank Transfer</h3>
 <div class="pay-info-box">
  <h4><i class="fa-solid fa-building-columns"></i> Transfer to BUYSELL</h4>
  <div class="pay-row"><span class="label">Bank</span><span class="value">${BUYSELL_BANK_NAME}</span></div>
  <div class="pay-row"><span class="label">Account number</span><span class="value highlight">${BUYSELL_BANK_ACCOUNT_NUMBER}</span></div>
  <div class="pay-row"><span class="label">Account name</span><span class="value">${BUYSELL_BANK_ACCOUNT_NAME}</span></div>
  <div class="pay-row"><span class="label">Amount to transfer</span><span class="value highlight" id="co-pay-amount"></span></div>
  <div class="pay-row"><span class="label">Account email</span><span class="value" id="co-pay-email">${escHtml(currentUser.email || '')}</span></div>
 </div>
 <p class="text-xs color-text3 mb-2">Transfer the exact amount to BUYSELL, then upload a clear receipt. Your order will be processed only after an admin verifies the payment.</p>
 <div class="form-group"><label class="form-label">Transfer reference <span class="text-xs color-text3">(optional)</span></label><input id="co-transfer-ref" class="form-input" maxlength="100" placeholder="Bank transaction reference"></div>
 <div class="form-group"><label class="form-label">Payment receipt <span class="req">*</span></label><input id="co-proof" type="file" class="form-input" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif" onchange="handleProofUpload(this)"><div id="proof-upload-zone" class="text-xs color-text3 mt-1"><span class="upload-label">JPG, PNG, WebP or HEIC, up to 10MB</span></div></div>
 <button id="co-transfer-btn" class="btn btn-primary btn-full btn-lg" onclick="submitTransferOrder()"><i class="fa-solid fa-receipt"></i> Submit Receipt for Verification</button>
 <button class="btn btn-outline btn-sm mt-2" onclick="goCheckoutStep(1)"><i class="fa-solid fa-arrow-left"></i> Back</button>`;
 }
 
 // Order items rendering engine 
 const coItemsEl = document.getElementById('co-items');
 if (coItemsEl) {
 coItemsEl.innerHTML = cart.map(c=>`
 <div class="order-item">
 <img src="${c.image_url||'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=100'}" alt="" loading="lazy">
   <div style="flex:1;min-width:0"><div class="font-600 text-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px">${escHtml(c.name)}</div><div class="color-text3 text-xs">Qty: ${c.qty||1}</div></div>
 <div class="font-bold text-sm">${fmtN(c.price*(c.qty||1))}</div>
 </div>`).join('');
 }
 
 updateCheckoutTotals();
 // The server re-reads seller prices and config before it displays the offer.
 // A temporary quote failure is shown in the checkout, and payment creation
 // still repeats this validation before a pending order is written.
 refreshBogoCheckout().catch(() => {});
 setupCheckoutScrollAssist();
}

let checkoutScrollAssistInitialized = false;
function setupCheckoutScrollAssist() {
 const modal = document.getElementById('checkout-modal');
 const coAddress = document.getElementById('co-address');
 if (!modal || !coAddress || checkoutScrollAssistInitialized) return;
 checkoutScrollAssistInitialized = true;

 const autoResize = () => {
  coAddress.style.height = 'auto';
  const scrollH = coAddress.scrollHeight;
  coAddress.style.height = Math.min(Math.max(scrollH, 84), 180) + 'px';
  if (scrollH > 180 && document.activeElement === coAddress) {
   coAddress.style.overflowY = 'auto';
  } else {
   coAddress.style.overflowY = 'hidden';
  }
 };

 coAddress.addEventListener('input', autoResize);
 coAddress.addEventListener('focus', autoResize);
 coAddress.addEventListener('blur', () => {
  if (coAddress.scrollHeight <= 180) {
   coAddress.style.overflowY = 'hidden';
  }
 });

 // Touch drag assist on textarea:
 // On mobile browsers (especially Android Chrome), dragging over a native textarea traps
 // vertical touch gestures without scrolling the parent modal container.
 // This assist ensures dragging over the textarea smoothly scrolls #checkout-modal.
 let startY = 0;
 let startScrollTop = 0;
 let isTouching = false;

 coAddress.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) return;
  startY = e.touches[0].clientY;
  startScrollTop = modal.scrollTop;
  isTouching = true;
 }, { passive: true });

 coAddress.addEventListener('touchmove', (e) => {
  if (!isTouching || e.touches.length !== 1) return;
  if (document.activeElement === coAddress && coAddress.scrollHeight > coAddress.clientHeight + 4) {
   return;
  }
  const currentY = e.touches[0].clientY;
  const deltaY = startY - currentY;
  if (Math.abs(deltaY) > 5) {
   modal.scrollTop = startScrollTop + deltaY;
  }
 }, { passive: true });

 const endTouch = () => { isTouching = false; };
 coAddress.addEventListener('touchend', endTouch, { passive: true });
 coAddress.addEventListener('touchcancel', endTouch, { passive: true });
}

function goCheckoutStep(step) {
 document.querySelectorAll('.checkout-panel').forEach(p => p.classList.remove('active'));
 document.getElementById(`co-p${step}`).classList.add('active');
 for (let i=1;i<=3;i++) {
 const dot = document.getElementById(`cp${i}`);
 dot.classList.toggle('done', i < step);
 dot.classList.toggle('active', i === step);
 if (i<3) document.getElementById(`cl${i}`).classList.toggle('done', i < step);
 }
 if (step===2) {
 const name = document.getElementById('co-name').value.trim();
 const phone = document.getElementById('co-phone').value.trim();
 const addr = document.getElementById('co-address').value.trim();
 if (!name||!phone||!addr) { toast('Please fill delivery info','','warn'); goCheckoutStep(1); }
 }
}

function selectPM(method) {
 selectCheckoutPaymentMethod(method);
}

function isFlutterwaveReady() {
 if (typeof FlutterwaveCheckout === 'undefined') {
 toast('Payment unavailable', 'Flutterwave checkout could not load. Please try again.', 'error');
 return false;
 }
 if (!FLUTTERWAVE_PUBLIC_KEY || !/^FLWPUBK(?:_(?:TEST|LIVE))?-[A-Za-z0-9]+-X$/i.test(FLUTTERWAVE_PUBLIC_KEY) || FLUTTERWAVE_PUBLIC_KEY.includes('REPLACE_WITH')) {
 toast('Payment not configured', 'Set a valid Flutterwave public key in config.js.', 'error');
 return false;
 }
 return true;
}

function openFlutterwaveTransaction(options) {
 if (!isFlutterwaveReady()) return;
 FlutterwaveCheckout({
 public_key: FLUTTERWAVE_PUBLIC_KEY,
 tx_ref: options.tx_ref || options.reference,
 amount: options.amount,
 currency: options.currency || 'NGN',
 payment_options: options.payment_options || 'card,banktransfer,ussd',
 customer: options.customer,
 customizations: {
 title: 'BUYSELL Nigeria',
 description: 'Marketplace checkout with BUYSELL delivery tracking',
 logo: `${PUBLIC_SITE_URL || location.origin}/brand/png/buysell_icon_green.png`,
 ...(options.customizations || {})
 },
 callback: options.callback,
 onclose: options.onclose,
 meta: options.meta || options.metadata || {}
 });
}

async function resolveFlutterwaveReference(response, fallback = '') {
 return response?.tx_ref ||
 response?.reference ||
 response?.data?.tx_ref ||
 response?.data?.reference ||
 fallback;
}

async function payWithFlutterwave() {
 // Marketplace checkout is intentionally bank-transfer only. Keep this guard
 // even for stale cached markup that still calls the old payment handler.
 checkoutPaymentMethod = 'buysell_bank_transfer';
 toast('Bank transfer only', 'Transfer to the BUYSELL account shown here, then upload your receipt for verification.', 'info');
 return;

 if (cart.length === 0) { toast('Cart is empty', '', 'warn'); return; }
 if (!currentUser) { showModal('auth-modal'); return; }
 if (!isFlutterwaveReady()) return;

 const btn = document.querySelector('#pm-flutterwave-panel .btn-flutterwave');
 const oldHtml = btn?.innerHTML;
 if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Initializing Flutterwave...'; }

 try {
 const checkoutPayload = {
 ...checkoutBogoPayload(),
 delivery_name: document.getElementById('co-name').value.trim(),
 delivery_phone: document.getElementById('co-phone').value.trim(),
 delivery_address: document.getElementById('co-address').value.trim(),
 };
 if (!checkoutPayload.delivery_name || !checkoutPayload.delivery_phone || !checkoutPayload.delivery_address) {
 toast('Delivery info needed', 'Enter your name, phone, and address before paying.', 'warn');
 goCheckoutStep(1);
 if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
 return;
 }

 // Ask the server for an authoritative quote immediately before opening the
 // payment sheet. This includes the commission-inclusive price and any BOGO top-up.
 const quote = await refreshBogoCheckout();
 const quotedTotal = bogoNumber(quote?.total_amount, 0);
 if (quotedTotal <= 0) throw new Error('Could not calculate the checkout total. Please refresh and try again.');
 
  const reference = 'bs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const pendingOrder = await callEdge('bogo-promo', {
  action: 'create_flutterwave_pending',
  tx_ref: reference,
  payment_ref: reference,
  expected_amount: quotedTotal,
  currency: 'NGN',
  ...checkoutPayload,
  payment_method: 'flutterwave',
  });
  if (!pendingOrder?.order_id) throw new Error('Could not prepare your order for payment');
  const paymentAmount = bogoNumber(pendingOrder.total_amount ?? pendingOrder.total, 0);
  if (paymentAmount <= 0) throw new Error('Could not calculate the payment amount. Please refresh and try again.');
  let verificationStarted = false;
  let paymentConfirmed = false;
  openFlutterwaveTransaction({
 tx_ref: reference,
 amount: paymentAmount,
 currency: 'NGN',
 payment_options: 'card,banktransfer,ussd',
 customer: {
 email: currentUser.email,
 phone_number: checkoutPayload.delivery_phone,
 name: checkoutPayload.delivery_name,
 },
  // Flutterwave meta accepts simple values only. The complete cart is stored
  // in the pending order before checkout opens.
  metadata: { user_id: currentUser.id, order_id: pendingOrder.order_id },
  callback: async function(response) {
  verificationStarted = true;
  toast('Verifying Payment...', 'Please do not close the window', 'info');

 try {
 const result = await callEdge('verify-flutterwave-payment', {
 transaction_id: response.transaction_id || response.id,
 tx_ref: response.tx_ref || reference,
  expected_amount: paymentAmount,
  currency: 'NGN',
  order_id: pendingOrder.order_id,
 ...checkoutPayload,
 payment_method: 'flutterwave',
 });
  if (result.success) {
  paymentConfirmed = true;
 const seller = cart[0]?.profiles;
 if (seller?.whatsapp) sendWhatsAppOrderNotification({ id: result.order_id, total_amount: result.total_paid }, seller.whatsapp);
 
 trackAnalytics({
 event_type: 'order_created',
 seller_id: cart[0]?.seller_id,
 order_id: result.order_id,
 quantity: cart.reduce((sum,c)=>sum+(c.qty||1),0),
 amount: result.total_paid || paymentAmount,
 metadata: { payment_method: 'flutterwave', is_bogo_order: Boolean(bogoCheckoutState.freeItemId) },
 });
 
 cart = []; saveCart();
 document.getElementById('co-order-id').textContent = result.order_id || '';
 document.getElementById('co-order-total').textContent = fmtN(result.total_paid || paymentAmount);
 goCheckoutStep(3);
 toast('Payment Verified!', 'Your order is confirmed. BUYSELL delivery team will manage pickup and tracking.', 'success');
 }
 } catch (err) {
 toast('Verification Error', (err.message || 'Contact support') + ' Ref: ' + (response.tx_ref || reference), 'error');
 } finally {
 if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
 }
 },
  onclose: (incomplete) => {
  if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
  if (!verificationStarted && !paymentConfirmed && incomplete !== false) {
  toast('Payment cancelled', '', 'warn');
  }
  }
 });
 } catch (err) {
 if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
 toast('Payment Error', err.message || 'Could not initialize Flutterwave', 'error');
 }
}

function isPaystackReady() { return isFlutterwaveReady(); }
function openPaystackTransaction(options) {
 return openFlutterwaveTransaction({
 ...options,
 tx_ref: options.tx_ref || options.reference || options.ref,
 amount: options.amount ? options.amount / 100 : options.amount,
 callback: options.onSuccess || options.callback,
 onclose: options.onCancel || options.onClose,
 });
}
async function resolvePaystackReference(response, fallback = '') { return resolveFlutterwaveReference(response, fallback); }
async function payWithPaystack() { return payWithFlutterwave(); }

// --- NEW WALLET SELECTION METHOD AND ENGINE CORES ---
function selectCheckoutPaymentMethod(method) {
 // There is one supported marketplace checkout method: a bank transfer to
 // BUYSELL followed by receipt verification. This guard also protects stale
 // cached checkout markup that may still call selectPM('flutterwave').
 checkoutPaymentMethod = 'buysell_bank_transfer';
 const flutterwaveCard = document.getElementById('pm-flutterwave');
 const transferCard = document.getElementById('pm-transfer');
 const walletCard = document.getElementById('pm-wallet');
 const flutterwavePanel = document.getElementById('pm-flutterwave-panel');
 const transferPanel = document.getElementById('pm-transfer-panel');

 if (flutterwaveCard) flutterwaveCard.classList.remove('selected');
 if (walletCard) walletCard.classList.remove('selected');
 if (transferCard) transferCard.classList.add('selected');
 if (flutterwavePanel) flutterwavePanel.classList.add('hidden');
 if (transferPanel) transferPanel.classList.remove('hidden');
}

async function insertWithMissingColumnRetry(tableName, row, selectCols = '*') {
 const payload = { ...row };

 for (let attempt = 0; attempt < 10; attempt++) {
 const query = db.from(tableName).insert(payload);
 const { data, error } = selectCols
 ? await query.select(selectCols).maybeSingle()
 : await query;

 if (!error) return data;

 const col = missingColumn(error);
 if (col && Object.prototype.hasOwnProperty.call(payload, col)) {
 delete payload[col];
 continue;
 }

 throw error;
 }

 throw new Error(`Could not insert into ${tableName}`);
}

async function updateWithMissingColumnRetry(tableName, row, match) {
 const payload = { ...row };

 for (let attempt = 0; attempt < 10; attempt++) {
 let query = db.from(tableName).update(payload);
 Object.entries(match || {}).forEach(([key, value]) => {
 query = query.eq(key, value);
 });
 const { error } = await query;

 if (!error) return;

 const col = missingColumn(error);
 if (col && Object.prototype.hasOwnProperty.call(payload, col)) {
 delete payload[col];
 continue;
 }

 throw error;
 }

 throw new Error(`Could not update ${tableName}`);
}

async function createWalletRevenueOrder(checkoutPayload, totalAmount, walletRef) {
 const productSellerId = cart[0]?.seller_id;
 if (!productSellerId) throw new Error('Seller information missing from cart.');

 try {
 const result = await callEdge('wallet-revenue-order', {
 ...checkoutPayload,
 buyer_id: currentUser.id,
 seller_id: productSellerId,
 total_amount: totalAmount,
 payment_ref: walletRef,
 payment_method: 'wallet_revenue',
 });
 if (!result?.success) throw new Error(result?.error || 'Wallet checkout failed.');
 return result;
 } catch (err) {
 throw new Error(err.message?.includes('404') || err.message?.includes('not found')
 ? 'Wallet checkout is being upgraded. Please use Flutterwave checkout for now.'
 : (err.message || 'Wallet debit could not be recorded.'));
 }
}

async function payWithWalletRevenue() {
 checkoutPaymentMethod = 'buysell_bank_transfer';
 toast('Bank transfer only', 'Wallet payments are unavailable. Transfer to BUYSELL and submit your receipt instead.', 'info');
 return;

 if (cart.length === 0) { toast('Cart is empty', '', 'warn'); return; }
 const rawProductTotal = cartPayableSubtotal();
 if (!currentUser) { showModal('auth-modal'); return; }
 if (!WALLET_CHECKOUT_ENABLED) {
 toast('Wallet Checkout Paused', 'Use Flutterwave checkout while wallet payments are secured through the server.', 'info', 7000);
 selectCheckoutPaymentMethod('flutterwave');
 return;
 }
 if (!isSellerAccount()) {
 toast('Seller wallet required', 'Only sellers can pay from available revenue.', 'warn');
 return;
 }

 const btn = document.querySelector('#pm-flutterwave-panel .btn-flutterwave') || document.querySelector('#pm-flutterwave-panel .btn-primary');
 const oldHtml = btn?.innerHTML;
 if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Processing Wallet Debit...'; }

 try {
 const checkoutPayload = {
 cart: checkoutCartItems(),
 shipping_total: cartShippingTotal(),
 shipping_groups: cartShippingGroups(),
 delivery_name: document.getElementById('co-name').value.trim(),
 delivery_phone: document.getElementById('co-phone').value.trim(),
 delivery_address: document.getElementById('co-address').value.trim(),
 };
 if (!checkoutPayload.delivery_name || !checkoutPayload.delivery_phone || !checkoutPayload.delivery_address) {
 toast('Delivery info needed', 'Enter your name, phone, and address before paying.', 'warn');
 goCheckoutStep(1);
 return;
 }

 const secretComm = Math.round(rawProductTotal * PLATFORM_FEE_PCT);
 const hiddenTotalBillAmount = rawProductTotal + secretComm;
 const wallet = await getSellerAvailableRevenue(currentUser.id);
 if (wallet.available < hiddenTotalBillAmount) {
 toast('Insufficient Funds', `Available revenue is ${fmtN(wallet.available)}.`, 'warn');
 if (currentUser.profile) currentUser.profile.wallet_balance = wallet.available;
 const wdAvailable = document.getElementById('wd-available');
 if (wdAvailable) wdAvailable.textContent = fmtN(wallet.available);
 return;
 }

 const walletRef = 'wal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
 const result = await createWalletRevenueOrder(checkoutPayload, hiddenTotalBillAmount, walletRef);

 if (result.success) {
 const seller = cart[0]?.profiles;
 if (seller?.whatsapp) sendWhatsAppOrderNotification({ id: result.order_id, total_amount: hiddenTotalBillAmount }, seller.whatsapp);
 
 trackAnalytics({
 event_type: 'order_created',
 seller_id: cart[0]?.seller_id,
 order_id: result.order_id,
 quantity: cart.reduce((sum,c)=>sum+(c.qty||1),0),
 amount: hiddenTotalBillAmount,
 metadata: { payment_method: 'wallet_revenue' },
 });
 
 cart = []; saveCart();
 document.getElementById('co-order-id').textContent = result.order_id || '';
 document.getElementById('co-order-total').textContent = fmtN(hiddenTotalBillAmount);
 goCheckoutStep(3);
 toast('Payment Successful!', 'Order settled via Wallet Revenue balance', 'success');
 loadWithdrawalData();
 loadSellerStats();
 }
 } catch (err) {
 toast('Transaction Declined', err.message || 'Deduction failed.', 'error');
 } finally {
 if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
 }
}

function handleProofUpload(input) {
 if (input.files?.[0]) {
 const zone = document.getElementById('proof-upload-zone');
 zone.classList.add('has-file');
 zone.querySelector('.upload-label').textContent = input.files[0].name;
 }
}

async function submitTransferOrder() {
 const fileInput = document.getElementById('co-proof');
 const deliveryName = document.getElementById('co-name').value.trim();
 const deliveryPhone = document.getElementById('co-phone').value.trim();
 const deliveryAddress = document.getElementById('co-address').value.trim();
 if (!deliveryName || !deliveryPhone || !deliveryAddress) {
 toast('Delivery info needed', 'Enter your name, phone, and address before submitting.', 'warn');
 goCheckoutStep(1);
 return;
 }
 if (!fileInput.files?.[0]) { toast('Please upload payment proof','','warn'); return; }
 const proofFile = fileInput.files[0];
 const ALLOWED_PROOF = ['image/jpeg','image/jpg','image/pjpeg','image/png','image/webp','image/heic','image/heif','image/jfif','image/avif'];
 const ALLOWED_PROOF_EXT = ['jpg','jpeg','png','webp','heic','heif','jfif','avif'];
 const MAX_PROOF_SIZE = 10 * 1024 * 1024; // 10MB
 const rawName = proofFile.name || '';
 const hasExt = rawName.includes('.') && rawName.split('.').pop().length <= 5;
 const rawExt = hasExt ? rawName.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
 const typeExt = proofFile.type?.startsWith('image/') ? proofFile.type.split('/').pop().replace('jpeg', 'jpg').replace('pjpeg', 'jpg') : '';
 const proofExt = ALLOWED_PROOF_EXT.includes(rawExt) ? rawExt : (ALLOWED_PROOF_EXT.includes(typeExt) ? typeExt : 'jpg');
 const looksLikeImage = proofFile.type?.startsWith('image/') || ALLOWED_PROOF.includes(proofFile.type) || ALLOWED_PROOF_EXT.includes(rawExt) || (!proofFile.type && !rawExt);
 if (!looksLikeImage) { toast('Invalid file','Please upload an image receipt: JPG, PNG, WebP, HEIC, JFIF, or AVIF','warn'); return; }
 if (proofFile.size > MAX_PROOF_SIZE) { toast('File too large','Maximum proof image size is 10MB','warn'); return; }
 const btn = document.getElementById('co-transfer-btn');
 btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Submitting...';
 try {
 const file = fileInput.files[0];
 // Upload with the client that holds the current session so storage RLS sees
 // auth.uid(); a stale client would insert as the anonymous role.
 const uploadClient = await getAuthenticatedMessageClient();
 let proofUrl;
 try {
 proofUrl = await uploadPaymentProof(uploadClient, file, proofExt);
 } catch (uploadError) {
 throw new Error(`Receipt upload failed: ${uploadError.message || 'check Supabase storage policies'}`);
 }
 try {
 const transferRef = document.getElementById('co-transfer-ref')?.value.trim() || '';
 await saveOrderToDb(transferRef, 'buysell_bank_transfer', null, proofUrl);
 } catch (orderError) {
 throw new Error(`Order creation failed: ${orderError.message || 'check create-order function'}`);
 }
 } catch(e) { toast('Order Failed', e.message || 'Could not submit order','error'); }
 btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Order';
}



// ====================================================
// REVIEWS
// ====================================================
let reviewProductId = null;
let reviewEditingId = null;
let reviewEditingRow = null;
let latestProductReviews = [];
function openReviewModal(productId = null, productName = '', sellerId = null) {
 if (!currentUser) { showModal('auth-modal'); return; }
 const target = productId
 ? { id: productId, name: productName || 'Purchased item', seller_id: sellerId || null }
 : currentProd;
 if (!target?.id) return;
 reviewProductId = target.id;
 currentProd = currentProd?.id === target.id ? currentProd : { ...(currentProd || {}), ...target };
 document.getElementById('review-product-name').textContent = target.name || 'Purchased item';
 resetReviewModalForm();
 showModal('review-modal');
}

function resetReviewModalForm() {
 reviewEditingId = null;
 reviewEditingRow = null;
 selectedRating = 0;
 setRating(0);
 const title = document.getElementById('review-modal-title');
 const editInput = document.getElementById('review-edit-id');
 const textInput = document.getElementById('review-text');
 const imageInput = document.getElementById('review-images-input');
 const previews = document.getElementById('review-img-previews');
 const submitBtn = document.getElementById('review-submit-btn');
 const cancelBtn = document.getElementById('review-cancel-edit-btn');
 if (title) title.textContent = 'Write a Review';
 if (editInput) editInput.value = '';
 if (textInput) textInput.value = '';
 if (imageInput) imageInput.value = '';
 if (previews) previews.innerHTML = '';
 if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-star"></i> Submit Review';
 cancelBtn?.classList.add('hidden');
}

function setRating(val) {
 selectedRating = val;
 document.querySelectorAll('#star-row .star-btn').forEach((b,i)=>{
 b.classList.toggle('active', i < val);
 b.style.color = i < val ? '#f59e0b' : '#d1d5db';
 });
}

async function submitReview() {
 if (!currentUser) return;
 if (!selectedRating) { toast('Please select a rating','','warn'); return; }
 const text = document.getElementById('review-text').value.trim();
 if (!text) { toast('Please write a review','','warn'); return; }
 const btn = document.getElementById('review-submit-btn');
 const isEditing = !!reviewEditingId;
 btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> ${isEditing ? 'Saving...' : 'Submitting...'}`;

 try {
 // Upload review images if any
 let imageUrls = [];
 const imgInput = document.getElementById('review-images-input');
 if (imgInput?.files?.length) {
 for (let i = 0; i < Math.min(imgInput.files.length, 3); i++) {
 const file = imgInput.files[i];
 const ext = file.name.split('.').pop();
 const path = `reviews/${currentUser.id}/${Date.now()}_${i}.${ext}`;
 const { error } = await db.storage.from('uploads').upload(path, file);
 if (!error) {
 const { data } = db.storage.from('uploads').getPublicUrl(path);
 imageUrls.push(data.publicUrl);
 }
 }
 }

  const verifiedPurchase = await hasDeliveredPurchase(reviewProductId);
  const reviewPayload = {
  product_id: reviewProductId,
  rating: selectedRating,
  review_text: text,
  image_urls: imageUrls.length ? imageUrls : (reviewEditingRow?.image_urls || []),
  verified_purchase: verifiedPurchase
  };
  if (isEditing) {
  await updateProductReview(reviewEditingId, reviewPayload);
  toast('Review Updated', 'Your review has been saved.', 'success');
  } else {
  await submitProductReview(reviewPayload);
  toast('Review Submitted! ', 'Thanks for your feedback!', 'success');
  }
  closeModal('review-modal');
  resetReviewModalForm();
  loadProductReviews(reviewProductId);
  loadProducts();
  } catch(e) { toast('Error', e.message || 'Could not submit review', 'error'); }
 btn.disabled = false; btn.innerHTML = isEditing ? '<i class="fa-solid fa-floppy-disk"></i> Save Changes' : '<i class="fa-solid fa-star"></i> Submit Review';
}

async function submitProductReview(payload) {
 try {
 return await callEdge('submit-review', payload);
 } catch (edgeErr) {
 console.warn('submit-review edge failed, trying direct insert:', edgeErr);
 }

 const base = {
 product_id: payload.product_id,
 reviewer_id: currentUser.id,
 buyer_id: currentUser.id,
 seller_id: currentProd?.seller_id || null,
 rating: payload.rating,
 };
 const variants = [
 { ...base, review_text: payload.review_text, image_urls: payload.image_urls || [], verified_purchase: !!payload.verified_purchase },
 { ...base, review_text: payload.review_text, verified_purchase: !!payload.verified_purchase },
 { ...base, comment: payload.review_text, verified_purchase: !!payload.verified_purchase },
 { product_id: payload.product_id, reviewer_id: currentUser.id, rating: payload.rating, comment: payload.review_text },
 { product_id: payload.product_id, buyer_id: currentUser.id, rating: payload.rating, comment: payload.review_text },
 { product_id: payload.product_id, user_id: currentUser.id, rating: payload.rating, comment: payload.review_text },
 ];

 let lastError = null;
 for (const row of variants) {
 const { error } = await db.from('reviews').insert(row);
 if (!error) return { success: true };
 lastError = error;
 const msg = (error.message || '').toLowerCase();
 if (!msg.includes('column') && !msg.includes('schema cache')) break;
 }
 throw lastError || new Error('Could not submit review');
}

function getReviewOwnerColumn(review = {}) {
 if (!currentUser?.id) return null;
 if (review.reviewer_id === currentUser.id) return 'reviewer_id';
 if (review.buyer_id === currentUser.id) return 'buyer_id';
 if (review.user_id === currentUser.id) return 'user_id';
 return null;
}

function isReviewOwnedByCurrentUser(review = {}) {
 return !!getReviewOwnerColumn(review);
}

function getReviewText(review = {}) {
 return review.review_text || review.comment || '';
}

function getReviewImageUrls(review = {}) {
 return Array.isArray(review.image_urls) ? review.image_urls : [];
}

function showExistingReviewImages(urls = []) {
 const container = document.getElementById('review-img-previews');
 if (!container) return;
 container.innerHTML = urls.map(url => `<div class="review-img-preview"><img src="${escAttr(url)}" alt="Review photo"></div>`).join('');
}

function openEditReviewModal(reviewId) {
 if (!currentUser) { showModal('auth-modal'); return; }
 const review = latestProductReviews.find(r => String(r.id) === String(reviewId));
 if (!review || !isReviewOwnedByCurrentUser(review)) {
 toast('Cannot edit review', 'You can only edit reviews you wrote.', 'warn');
 return;
 }
 reviewEditingId = review.id;
 reviewEditingRow = review;
 reviewProductId = review.product_id || reviewProductId;
 const title = document.getElementById('review-modal-title');
 const editInput = document.getElementById('review-edit-id');
 const textInput = document.getElementById('review-text');
 const imageInput = document.getElementById('review-images-input');
 const submitBtn = document.getElementById('review-submit-btn');
 const cancelBtn = document.getElementById('review-cancel-edit-btn');
 if (title) title.textContent = 'Edit Review';
 if (editInput) editInput.value = review.id;
 if (textInput) textInput.value = getReviewText(review);
 if (imageInput) imageInput.value = '';
 setRating(Number(review.rating || 0));
 showExistingReviewImages(getReviewImageUrls(review));
 if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes';
 cancelBtn?.classList.remove('hidden');
 showModal('review-modal');
}

async function updateProductReview(reviewId, payload) {
 const review = reviewEditingRow || latestProductReviews.find(r => String(r.id) === String(reviewId));
 const ownerColumn = getReviewOwnerColumn(review || {});
 if (!ownerColumn) throw new Error('You can only edit reviews you wrote.');
 const base = { rating: payload.rating };
 const variants = [
 { ...base, review_text: payload.review_text, image_urls: payload.image_urls || [], verified_purchase: !!payload.verified_purchase },
 { ...base, review_text: payload.review_text, verified_purchase: !!payload.verified_purchase },
 { ...base, comment: payload.review_text, verified_purchase: !!payload.verified_purchase },
 { ...base, comment: payload.review_text },
 ];
 let lastError = null;
 for (const patch of variants) {
 const { error } = await db.from('reviews').update(patch).eq('id', reviewId).eq(ownerColumn, currentUser.id);
 if (!error) return { success: true };
 lastError = error;
 const msg = (error.message || '').toLowerCase();
 if (!msg.includes('column') && !msg.includes('schema cache')) break;
 }
 throw lastError || new Error('Could not update review');
}

async function deleteProductReview(reviewId) {
 if (!currentUser) { showModal('auth-modal'); return; }
 const review = latestProductReviews.find(r => String(r.id) === String(reviewId));
 const ownerColumn = getReviewOwnerColumn(review || {});
 if (!ownerColumn) { toast('Cannot delete review', 'You can only delete reviews you wrote.', 'warn'); return; }
 if (!confirm('Delete this review?')) return;
 try {
 const { error } = await db.from('reviews').delete().eq('id', reviewId).eq(ownerColumn, currentUser.id);
 if (error) throw error;
 toast('Review Deleted', 'Your review has been removed.', 'success');
 loadProductReviews(review.product_id || reviewProductId);
 loadProducts();
 } catch (e) {
 toast('Error', e.message || 'Could not delete review', 'error');
 }
}

function previewReviewImages(input) {
 const container = document.getElementById('review-img-previews');
 if (!container) return;
 container.innerHTML = '';
 const files = Array.from(input.files || []).slice(0, 3);
 const allowed = ['image/jpeg', 'image/png', 'image/webp'];
 files.forEach(file => {
 if (!allowed.includes(file.type) || file.size > 5 * 1024 * 1024) {
 toast('Invalid photo', 'Use JPG, PNG, or WebP under 5MB.', 'warn');
 return;
 }
 const reader = new FileReader();
 reader.onload = (e) => {
 container.innerHTML += `<div class="review-img-preview"><img src="${e.target.result}" alt="Review preview"></div>`;
 };
 reader.readAsDataURL(file);
 });
}

async function hasDeliveredPurchase(productId) {
 if (!currentUser || !productId) return false;
 try {
 const { data: orders } = await db.from('orders').select('items,status').eq('buyer_id', currentUser.id).in('status', ['delivered', 'confirmed', 'shipped']);
 return (orders || []).some(o => Array.isArray(o.items) && o.items.some(i => i.id === productId));
 } catch (_) {
 return false;
 }
}

function openReviewImage(url) {
 const box = document.createElement('div');
 box.className = 'review-lightbox';
 box.onclick = () => box.remove();
 box.innerHTML = `<img src="${escAttr(url)}" alt="Review photo">`;
 document.body.appendChild(box);
}

function previewAdMedia(input) {
 const file = input.files?.[0];
 const container = document.getElementById('ad-media-preview-container');
 const el = document.getElementById('ad-preview-el');
 if (!file || !container || !el) return;

 // 1. Validation: Allow all image and all video types
 const isImage = file.type.startsWith('image/');
 const isVideo = file.type.startsWith('video/');

 if (!isImage && !isVideo) {
 input.value = '';
 toast('Unsupported file', 'Upload a valid image or video file.', 'warn');
 return;
 }

 // 2. Validation: Apply 50MB limit to all media
 const MAX_SIZE = 50 * 1024 * 1024;
 if (file.size > MAX_SIZE) {
 input.value = '';
 toast('File too large', 'Media must be 50MB or less.', 'warn');
 return;
 }

 container.classList.remove('hidden');
 document.getElementById('ad-media-zone')?.classList.add('has-file');
 const label = document.querySelector('#ad-media-zone .upload-label');
 if (label) label.textContent = file.name;

 const reader = new FileReader();
 reader.onload = (e) => {
 // If it's a video (of any type), use the <video> tag
 if (isVideo) {
 el.innerHTML = `<video src="${e.target.result}" controls style="max-width:100%;max-height:200px;border-radius:8px"></video>`;
 } else {
 // Otherwise, assume it's an image
 el.innerHTML = `<img src="${e.target.result}" style="max-width:100%;max-height:200px;border-radius:8px;object-fit:contain">`;
 }
 };
 reader.readAsDataURL(file);
}

// ====================================================
// BUYER TABS & ORDERS
// ====================================================
function switchBuyerTab(tab) {
 document.getElementById('tab-shop')?.classList.toggle('active', tab==='shop');
 document.getElementById('tab-orders')?.classList.toggle('active', tab==='orders');
 document.getElementById('tab-support')?.classList.toggle('active', tab==='support');
 document.getElementById('tab-services')?.classList.toggle('active', tab==='services');
 document.getElementById('buyer-shop-tab')?.classList.toggle('hidden', tab!=='shop');
 document.getElementById('buyer-orders-tab')?.classList.toggle('hidden', tab!=='orders');
 document.getElementById('buyer-support-tab')?.classList.toggle('hidden', tab!=='support');
 document.getElementById('buyer-services-tab')?.classList.toggle('hidden', tab!=='services');
 if (tab==='orders') loadBuyerOrders();
 if (tab==='support') loadBroadcastMessages('buyer-broadcast-list');
 if (tab==='services') loadServiceGigs();
}

async function __legacyDuplicate_loadBuyerOrders_3766() {
 if (!currentUser) { document.getElementById('buyer-orders-empty').classList.remove('hidden'); document.getElementById('buyer-orders-skeleton').classList.add('hidden'); return; }
 document.getElementById('buyer-orders-skeleton').classList.remove('hidden');
 document.getElementById('buyer-orders-list').classList.add('hidden');
 const { data: orders } = await db.from('orders').select('id, status, total_amount, created_at, delivery_name, delivery_address, items, payment_method, proof_url, seller_id, buyer_id').eq('buyer_id', currentUser.id).order('created_at',{ascending:false});
 document.getElementById('buyer-orders-skeleton').classList.add('hidden');
 const list = document.getElementById('buyer-orders-list');
 if (!orders?.length) { document.getElementById('buyer-orders-empty').classList.remove('hidden'); return; }
 document.getElementById('buyer-orders-empty').classList.add('hidden');
 list.classList.remove('hidden');
 const statusColors = {pending:'badge-gold',confirmed:'badge-blue',shipped:'badge-purple',delivered:'badge-green',cancelled:'badge-red'};
 list.innerHTML = (orders||[]).map(o=>`
 <div class="order-history-item">
 <div class="flex justify-between items-center flex-wrap gap-2 mb-2">
 <div><div class="font-bold">${o.id}</div><div class="text-xs color-text3">${fmtDate(o.created_at)}</div></div>
 <div class="flex items-center gap-2">
 <span class="badge ${statusColors[o.status]||'badge-gray'}">${o.status}</span>
 <span class="font-bold color-green">${fmtN(o.total_amount)}</span>
 </div>
 </div>
 <div class="flex gap-1 flex-wrap mb-2">${(o.items||[]).map(i=>`<span class="text-xs badge badge-gray">${escHtml(orderItemLabel(i))}</span>`).join('')}</div>
 <div class="flex gap-2 flex-wrap">
 ${o.status==='delivered'?`<button class="btn btn-outline btn-sm" onclick="openDisputeModal(${jsArg(o.id)})"><i class="fa-solid fa-exclamation-triangle"></i> Dispute</button>`:''}
 <a href="https://wa.me/2348116833356?text=Order ${o.id}" target="_blank" class="btn btn-outline btn-sm"><i class="fa-brands fa-whatsapp"></i> Track</a>
 </div>
 </div>`).join('');
}

async function loadBuyerOrders() {
 const skeleton = document.getElementById('buyer-orders-skeleton');
 const list = document.getElementById('buyer-orders-list');
 const empty = document.getElementById('buyer-orders-empty');
 if (!currentUser) { empty?.classList.remove('hidden'); skeleton?.classList.add('hidden'); list?.classList.add('hidden'); return; }
 skeleton?.classList.remove('hidden');
 list?.classList.add('hidden');
 empty?.classList.add('hidden');
 try {
  const { data: orders } = await runSelectWithColumnFallback('orders', ORDER_LIST_COLUMNS, q => q
  .eq('buyer_id', currentUser.id)
  .order('created_at',{ascending:false})
  .limit(DASHBOARD_PAGE_SIZE));
  const error = null;
 if (error) throw error;
 skeleton?.classList.add('hidden');
 if (!orders?.length) { empty?.classList.remove('hidden'); return; }
 list.classList.remove('hidden');
 const statusColors = {pending:'badge-gold',confirmed:'badge-blue',shipped:'badge-purple',delivered:'badge-green',cancelled:'badge-red',refunded:'badge-gray'};
 list.innerHTML = (orders || []).map(o => {
 const orderItems = Array.isArray(o.items) ? o.items : [];
 const firstItem = orderItems[0] || {};
 const productId = firstItem.id || firstItem.product_id || '';
 const itemHtml = orderItems.length
 ? orderItems.map(i => `<span class="text-xs badge badge-gray">${escHtml(orderItemLabel(i))}</span>`).join('')
 : '<span class="text-xs color-text3">Order item history is still saved for newer orders; this older order may not include item details.</span>';
 const proofUrl = o.proof_url || o.payment_proof_url || '';
 const paymentMethod = o.payment_method ? ` - ${escHtml(o.payment_method)}` : '';
 return `
 <div class="order-history-item buyer-order-card">
 <div class="buyer-order-head">
 <div class="buyer-order-title">
 <div class="font-bold">Order ${escHtml(String(o.id).slice(0, 10))}</div>
 <div class="text-xs color-text3">${fmtDate(o.created_at)}${paymentMethod}</div>
 </div>
 <div class="buyer-order-total">
  <span class="badge ${statusColors[o.status]||'badge-gray'}">${escHtml(orderStatusLabel(o.status || 'pending'))}</span>
 <strong>${fmtN(o.total_amount)}</strong>
 </div>
 </div>
 <div class="buyer-order-items">${itemHtml}</div>
 <div class="buyer-order-meta">
  <span><i class="fa-solid fa-truck-fast"></i> BUYSELL delivery team handles collection, tracking, and delivery.</span>
  <span><i class="fa-solid fa-location-dot"></i> ${escHtml(o.delivery_address || 'Delivery address not saved')}</span>
 </div>
 <div class="buyer-order-actions">
 ${o.seller_id ? `<button class="btn btn-outline btn-sm" onclick="openConversation(${jsArg(o.seller_id)},'Seller',${jsArg(productId)})"><i class="fa-solid fa-message"></i> Message Seller</button>` : ''}
 ${o.status==='delivered' && productId ? `<button class="btn btn-primary btn-sm" onclick="openReviewModal(${jsArg(productId)},'Purchased item',${jsArg(o.seller_id || '')})"><i class="fa-solid fa-star"></i> Review</button>` : ''}
 ${o.status==='delivered'?`<button class="btn btn-outline btn-sm" onclick="openDisputeModal(${jsArg(o.id)})"><i class="fa-solid fa-exclamation-triangle"></i> Dispute</button>`:''}
 ${proofUrl ? `<button type="button" class="btn btn-outline btn-sm" onclick="openPaymentProof(${jsArg(proofUrl)})"><i class="fa-solid fa-receipt"></i> Proof</button>` : ''}
 <button class="btn btn-outline btn-sm" onclick="openOrderTracking(${jsArg(o.id)})"><i class="fa-solid fa-truck"></i> Track</button>
 </div>
 </div>`;
 }).join('');
 } catch (e) {
 skeleton?.classList.add('hidden');
 list?.classList.remove('hidden');
 if (list) list.innerHTML = `<div class="order-history-item text-center color-text3">Could not load your orders right now. ${escHtml(e.message || '')}</div>`;
 }
}

// ====================================================
// SELLER STATS & CHART
// ====================================================
async function loadSellerStats() {
 if (!currentUser) return;
 const storeId = sellerStoreId();
 // Product managers do not see the store's orders or money.
 const seesOrders = canAccessSellerSection('orders');
 const { data: prods } = await db.from('products').select('id,status').eq('seller_id', storeId);
 const { data: orders } = seesOrders ? await db.from('orders').select('total_amount,status,created_at').eq('seller_id', storeId) : { data: [] };
 const { data: revs } = await db.from('reviews').select('rating').in('product_id', (prods||[]).map(p=>p.id));
 const active = (prods||[]).filter(p=>p.status==='active').length;
 const revenue = (orders||[]).filter(o=>o.status!=='cancelled').reduce((s,o)=>s+o.total_amount,0);
 const avgR = (revs||[]).length ? ((revs.reduce((s,r)=>s+r.rating,0)/revs.length).toFixed(1)) : ' - ';
 document.getElementById('st-products').textContent = active;
 document.getElementById('st-revenue').textContent = seesOrders ? fmtN(revenue) : '—';
 document.getElementById('st-orders').textContent = seesOrders ? (orders||[]).length : '—';
 document.getElementById('st-rating').textContent = avgR;
 document.getElementById('st-trial').textContent = 'Free';
 document.getElementById('st-days').textContent = 'Seller Access';
 // Withdrawal data
 if (canAccessSellerSection('withdrawals')) try {
 const wallet = await getSellerAvailableRevenue(storeId);
 document.getElementById('wd-available').textContent = fmtN(wallet.available);
 document.getElementById('wd-total').textContent = fmtN(wallet.paid);
 if (currentUser.profile) currentUser.profile.wallet_balance = wallet.available;
 } catch (err) {
 console.warn('Could not refresh seller available revenue:', err);
 document.getElementById('wd-available').textContent = fmtN(Math.max(0, revenue));
 document.getElementById('wd-total').textContent = fmtN(0);
 }
 // Orders badge
 const pending = (orders||[]).filter(o=>o.status==='pending').length;
 const badge = document.getElementById('orders-badge');
 badge.textContent = pending; badge.classList.toggle('hidden', !pending);
}

async function renderChart() {
 if (!currentUser) return;
 // The sales chart is made from orders, which product managers do not see.
 const seesOrders = canAccessSellerSection('orders');
 document.getElementById('chart-period')?.closest('.chart-card')?.classList.toggle('hidden', !seesOrders);
 if (!seesOrders) return;
 const days = parseInt(document.getElementById('chart-period').value);
 const since = new Date(); since.setDate(since.getDate() - days);
 const { data: orders } = await db.from('orders')
 .select('total_amount,created_at,status')
 .eq('seller_id', sellerStoreId())
 .gte('created_at', since.toISOString())
 .neq('status','cancelled');

 // Group by day
 const dayMap = {};
 for (let i = days-1; i >= 0; i--) {
 const d = new Date(); d.setDate(d.getDate()-i);
 dayMap[d.toISOString().slice(0,10)] = 0;
 }
 (orders||[]).forEach(o => {
 const key = o.created_at?.slice(0,10);
 if (key && dayMap[key] !== undefined) dayMap[key] += o.total_amount || 0;
 });
 const labels = Object.keys(dayMap).map(k => {
 const d = new Date(k);
 return d.toLocaleDateString('en-NG',{month:'short',day:'numeric'});
 });
 const data = Object.values(dayMap);

 const ctx = document.getElementById('sales-chart').getContext('2d');
 if (salesChart) salesChart.destroy();
 salesChart = new Chart(ctx, {
 type: 'line',
 data: { labels, datasets: [{ label: 'Revenue (NGN)', data, borderColor: '#19a847', backgroundColor: 'rgba(25,168,71,.08)', tension: 0.4, fill: true, pointBackgroundColor: '#19a847', pointRadius: 3 }] },
 options: { responsive: true, plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmtN(ctx.raw) } } }, scales: { y: { beginAtZero: true, ticks: { callback: v => fmtN(v) } }, x: { ticks: { maxTicksLimit: days>14?7:days } } } }
 });
}

async function loadSellerAnalytics() {
 if (!currentUser) return;
 const container = document.getElementById('seller-analytics-content');
 if (!container) return;
 container.innerHTML = '<div class="skeleton" style="height:200px"></div>';
 try {
 const result = await callEdge('seller-analytics', { days: 30 });
 const totals = result.totals || {};
 const series = result.series || [];
 const topProducts = result.top_products || [];
 container.innerHTML = `
 <div class="stats-grid mb-4">
 <div class="stat-card"><div class="stat-value">${fmtNum(totals.views || 0)}</div><div class="stat-label">Product Views</div></div>
 <div class="stat-card"><div class="stat-value">${fmtNum(totals.carts || 0)}</div><div class="stat-label">Add to Cart</div></div>
 <div class="stat-card"><div class="stat-value color-green">${fmtN(totals.revenue || 0)}</div><div class="stat-label">Revenue</div></div>
 <div class="stat-card"><div class="stat-value">${fmtNum(totals.orders || 0)}</div><div class="stat-label">Orders</div></div>
 <div class="stat-card"><div class="stat-value color-gold">${fmtNum(totals.conversion_rate || 0)}%</div><div class="stat-label">View to Order</div></div>
 <div class="stat-card"><div class="stat-value">${fmtNum(totals.cart_rate || 0)}%</div><div class="stat-label">View to Cart</div></div>
 </div>
 <div class="chart-card mb-4">
 <div class="chart-head"><h3>30-Day Performance</h3><span class="text-xs color-text3">Views, carts, and revenue</span></div>
 <canvas id="seller-analytics-chart"></canvas>
 </div>
 <div class="card overflow-hidden">
 <div class="card-pad" style="border-bottom:1px solid var(--border)"><h3>Top Products</h3></div>
 <div class="overflow-x"><table class="data-table"><thead><tr><th>Product</th><th>Views</th><th>Carts</th><th>Orders</th><th>Revenue</th></tr></thead><tbody>
 ${topProducts.length ? topProducts.map(p => `<tr><td>${escHtml(p.name)}</td><td>${fmtNum(p.views || 0)}</td><td>${fmtNum(p.carts || 0)}</td><td>${fmtNum(p.orders || 0)}</td><td class="font-bold color-green">${fmtN(p.revenue || 0)}</td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No analytics events yet</td></tr>'}
 </tbody></table></div>
 </div>`;

 const ctx = document.getElementById('seller-analytics-chart')?.getContext('2d');
 if (ctx && typeof Chart !== 'undefined') {
 if (sellerAnalyticsChart) sellerAnalyticsChart.destroy();
 sellerAnalyticsChart = new Chart(ctx, {
 type: 'line',
 data: {
 labels: series.map(row => new Date(row.date).toLocaleDateString('en-NG', { month:'short', day:'numeric' })),
 datasets: [
 { label: 'Views', data: series.map(row => row.views || 0), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.08)', tension: .35, yAxisID: 'count' },
 { label: 'Carts', data: series.map(row => row.carts || 0), borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,.08)', tension: .35, yAxisID: 'count' },
 { label: 'Revenue', data: series.map(row => row.revenue || 0), borderColor: '#19a847', backgroundColor: 'rgba(25,168,71,.08)', tension: .35, yAxisID: 'money' },
 ],
 },
 options: {
 responsive: true,
 interaction: { mode: 'index', intersect: false },
 scales: {
 count: { type: 'linear', position: 'left', beginAtZero: true },
 money: { type: 'linear', position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { callback: v => fmtN(v) } },
 },
 },
 });
 }
 } catch(e) {
 container.innerHTML = `<div class="card card-pad text-center color-text3">Could not load analytics. ${escHtml(e.message || '')}</div>`;
 }
}

// ====================================================
// SELLER PRODUCTS
// ====================================================
const NEWLY_COMING_PRODUCT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function buyerFacingPriceForSellerPrice(value) {
 const amount = Math.round(Number(value));
 if (!Number.isFinite(amount) || amount <= 0) return 0;
 return amount + Math.round((amount * commissionPercentForSellerPrice(amount)) / 100);
}

function ensureSellerPriceCommissionUI() {
 const priceInput = document.getElementById('p-price');
 if (!priceInput) return;
 const originalInput = document.getElementById('p-orig-price');
 const priceGroup = priceInput.closest('.form-group');
 const originalGroup = originalInput?.closest('.form-group');
 const priceLabel = priceGroup?.querySelector('label');
 const originalLabel = originalGroup?.querySelector('label');
 if (priceLabel) priceLabel.innerHTML = 'Your seller price (₦) <span class="req">*</span>';
 if (originalLabel) originalLabel.textContent = 'Your original seller price (optional)';
 let preview = document.getElementById('p-buyer-price-preview');
 if (!preview && priceGroup) {
  preview = document.createElement('div');
  preview.id = 'p-buyer-price-preview';
  preview.className = 'text-xs color-text3 mt-1';
  priceInput.insertAdjacentElement('afterend', preview);
 }
 const updatePreview = () => {
  if (!preview) return;
  const sellerPrice = Number(priceInput.value);
  const buyerPrice = buyerFacingPriceForSellerPrice(sellerPrice);
  preview.innerHTML = buyerPrice > 0
   ? `<i class="fa-solid fa-circle-check" style="color:var(--green)"></i> Buyer sees ${fmtN(buyerPrice)} (includes BUYSELL's ${commissionPercentForSellerPrice(sellerPrice)}% commission).`
   : 'BUYSELL adds 8% to this amount for buyers (6% from ₦300,000, 4% from ₦1,000,000).';
 };
 if (!priceInput.dataset.commissionPreviewBound) {
  priceInput.addEventListener('input', updatePreview);
  priceInput.dataset.commissionPreviewBound = 'true';
 }
 updatePreview();
}

function ensureSellerProductFilterOptions() {
 const select = document.getElementById('prod-filter');
 if (!select || select.querySelector('optgroup[data-product-filter-group="listing-state"]')) return;

 const group = document.createElement('optgroup');
 group.label = 'Listing state';
 group.dataset.productFilterGroup = 'listing-state';
 [
  ['activated', 'Activated'],
  ['not-activated', 'Not Activated'],
  ['newly-coming', 'Newly Coming'],
 ].forEach(([value, label]) => {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  group.appendChild(option);
 });
 select.appendChild(group);
}

function sellerProductMatchesFilter(product, filter) {
 const stock = Number(product?.stock_quantity);
 const status = String(product?.status || '').toLowerCase();
 if (filter === 'active') return status === 'active';
 if (filter === 'sold-out') return stock === 0;
 if (filter === 'activated') return status === 'active' && stock !== 0;
 if (filter === 'not-activated') return status !== 'active';
 if (filter === 'newly-coming') {
  const createdAt = new Date(product?.created_at || '').getTime();
  return Number.isFinite(createdAt) && Date.now() - createdAt <= NEWLY_COMING_PRODUCT_WINDOW_MS;
 }
 return true;
}

// The seller's own listings, kept so search and "Show more" work without refetching.
const SELLER_PRODUCTS_PAGE = 60;
let sellerProductRows = [];
let sellerProductRowsOwner = null;
let sellerProductsShown = SELLER_PRODUCTS_PAGE;
let sellerProductSearchTimeout;

function ensureSellerProductSearch() {
 const select = document.getElementById('prod-filter');
 if (!select || document.getElementById('sp-search')) return;
 const field = document.createElement('label');
 field.className = 'seller-product-search';
 field.innerHTML = '<i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>'
  + '<span class="sr-only">Search your products</span>'
  + '<input type="search" id="sp-search" autocomplete="off" placeholder="Search your products by name, category or price">'
  + '<button type="button" class="seller-product-search__clear hidden" aria-label="Clear product search"><i class="fa-solid fa-xmark"></i></button>';
 select.insertAdjacentElement('beforebegin', field);
 const input = field.querySelector('input');
 input.addEventListener('input', () => {
  window.clearTimeout(sellerProductSearchTimeout);
  sellerProductSearchTimeout = window.setTimeout(() => {
   sellerProductsShown = SELLER_PRODUCTS_PAGE;
   renderSellerProds();
  }, 150);
 });
 input.addEventListener('keydown', event => {
  if (event.key === 'Escape' && input.value) {
   event.preventDefault();
   clearSellerProductSearch();
  }
 });
 field.querySelector('button').addEventListener('click', clearSellerProductSearch);
 select.addEventListener('change', () => { sellerProductsShown = SELLER_PRODUCTS_PAGE; });
}

function clearSellerProductSearch() {
 const input = document.getElementById('sp-search');
 if (!input) return;
 input.value = '';
 sellerProductsShown = SELLER_PRODUCTS_PAGE;
 renderSellerProds();
 input.focus();
}

function showMoreSellerProds() {
 sellerProductsShown += SELLER_PRODUCTS_PAGE;
 renderSellerProds();
}

// "7800" or "₦7,800" finds listings at that buyer or seller price.
function sellerProductsAtPrice(query) {
 if (!/^(₦|n|ngn)?\s*\d[\d,]*(\.\d+)?$/i.test(query)) return [];
 const amount = Math.round(Number(query.replace(/[^\d.]/g, '')));
 return sellerProductRows.filter(product => [product.price, product.seller_price].some(value => Math.round(Number(value)) === amount));
}

function sellerProductRow(p) {
 return `
 <div class="prod-list-item">
 <img class="prod-list-img" src="${productThumbnail(p, 200) || PRODUCT_PLACEHOLDER_IMAGE}" alt="" loading="lazy">
 <div class="prod-list-info">
 <div class="prod-list-name">${escHtml(p.name)}</div>
  <div class="prod-list-price">Buyer price: ${fmtN(p.price)}</div>
  ${Number(p.seller_price) > 0 ? `<div class="text-xs color-text3">Your price: ${fmtN(p.seller_price)} <span aria-hidden="true">•</span> +${commissionPercentForSellerPrice(p.seller_price)}% BUYSELL commission</div>` : '<div class="text-xs color-text3">Buyer price includes BUYSELL commission</div>'}
 <div class="text-xs color-text3">BUYSELL delivery fee: ${fmtN(itemShippingFee(p))}</div>
 <div class="prod-list-meta">
 <span class="badge badge-${p.status==='active'?'green':'gray'}">${p.status}</span>
 <span class="stock-pill ${p.stock_quantity===0?'stock-out':p.stock_quantity<=5?'stock-low':'stock-high'}">Stock: ${p.stock_quantity??'N/A'}</span>
 ${p.has_video?'<span class="badge badge-purple"> Video</span>':''}
 </div>
 </div>
 <div class="prod-list-actions">
 <button onclick="editProduct(${jsArg(p.id)})" class="btn btn-outline btn-sm"><i class="fa-solid fa-pen"></i></button>
 <button onclick="deleteProduct(${jsArg(p.id)})" class="btn btn-danger btn-sm"><i class="fa-solid fa-trash"></i></button>
 ${p.status==='active'?`<button onclick="shareSellerProductStatus(${jsArg(p.id)})" class="btn btn-sm" style="background:#dcfce7;color:#15803d" title="Post to WhatsApp Status" aria-label="Post to WhatsApp Status"><i class="fa-brands fa-whatsapp"></i></button>`:''}
 <button onclick="toggleProductStatus(${jsArg(p.id)},${jsArg(p.status)})" class="btn btn-sm" style="background:${p.status==='active'?'#fef9c3':'var(--green-xlt)'};color:${p.status==='active'?'#a16207':'#15803d'}">
 ${p.status==='active'?'Pause':'Activate'}
 </button>
 </div>
 </div>`;
}

function renderSellerProds() {
 const list = document.getElementById('sp-list');
 const empty = document.getElementById('sp-empty');
 if (!list || !empty) return;
 const filter = document.getElementById('prod-filter')?.value || 'all';
 const input = document.getElementById('sp-search');
 const query = String(input?.value || '').trim().replace(/\s+/g, ' ').slice(0, 100);
 document.querySelector('.seller-product-search__clear')?.classList.toggle('hidden', !query);
 if (!sellerProductRows.length) {
  list.classList.add('hidden');
  empty.classList.remove('hidden');
  return;
 }
 let matches = sellerProductRows;
 let fixes = [];
 if (query) {
  const result = window.BuysellSearch
   ? window.BuysellSearch.searchProducts(sellerProductRows, query)
   : { items: sellerProductRows.filter(p => String(p.name || '').toLowerCase().includes(query.toLowerCase())), fixes: [] };
  matches = [...new Set([...sellerProductsAtPrice(query), ...result.items])];
  fixes = result.fixes;
 }
 const prods = matches.filter(product => sellerProductMatchesFilter(product, filter));
 empty.classList.add('hidden');
 list.classList.remove('hidden');
 if (!prods.length) {
  list.innerHTML = `<div class="seller-product-search__empty"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><p>${query ? `No products match “${escHtml(query)}”.` : 'No products match this filter.'}</p>${query ? '<button type="button" class="btn btn-outline btn-sm" onclick="clearSellerProductSearch()">Clear search</button>' : ''}</div>`;
  return;
 }
 const shown = prods.slice(0, sellerProductsShown);
 const count = prods.length.toLocaleString('en-NG');
 const searchedFor = query.split(' ').map(word => fixes.find(fix => fix.from === word.toLowerCase())?.to || word).join(' ');
 const summary = query
  ? `<strong>${count}</strong> ${prods.length === 1 ? 'product matches' : 'products match'} “${escHtml(searchedFor)}”${fixes.length ? ` <span>(you typed “${escHtml(query)}”)</span>` : ''}`
  : `<strong>${count}</strong> ${prods.length === 1 ? 'product' : 'products'}`;
 const more = prods.length - shown.length;
 list.innerHTML = `<p class="seller-product-search__count" aria-live="polite">${summary}${more > 0 ? ` <span>· showing ${shown.length.toLocaleString('en-NG')}</span>` : ''}</p>`
  + shown.map(sellerProductRow).join('')
  + (more > 0 ? `<button type="button" class="btn btn-outline btn-sm seller-products-more" onclick="showMoreSellerProds()">Show ${Math.min(more, SELLER_PRODUCTS_PAGE)} more</button>` : '');
}

async function loadSellerProds() {
 if (!currentUser) return;
 ensureSellerProductFilterOptions();
 ensureSellerProductSearch();
 const skeleton = document.getElementById('sp-skeleton');
 const list = document.getElementById('sp-list');
 const empty = document.getElementById('sp-empty');
 // After a pause or delete, keep the seller's list (and place in it) on screen while it refreshes.
 const refreshing = sellerProductRowsOwner === sellerStoreId() && sellerProductRows.length > 0;
 if (!refreshing) {
  skeleton?.classList.remove('hidden');
  list?.classList.add('hidden');
  empty?.classList.add('hidden');
 }
 let data;
 let error = null;
 try {
  // Use the authenticated seller endpoint so this view can show the seller's
  // own base price without exposing it in public product queries.
  const result = await callEdge('manage-product', { action: 'list' });
  data = Array.isArray(result?.products) ? result.products : [];
 } catch (requestError) {
  // A rolling web deployment can reach a newer app.js before its matching
  // manage-product function is published. Keep the seller dashboard usable
  // during that short window; the direct query exposes only the owner's own
  // public listings and never the private seller-pricing table.
  if (/product id is required/i.test(requestError?.message || '')) {
   try {
    const fallback = await runSelectWithColumnFallback(
     'products',
     SELLER_PRODUCT_COLUMNS,
     q => q.eq('seller_id', sellerStoreId()).order('created_at', { ascending: false }).limit(DASHBOARD_PAGE_SIZE),
    );
    data = fallback.data || [];
    console.warn('manage-product list endpoint is not deployed yet; using the seller product fallback.');
   } catch (fallbackError) {
    error = fallbackError;
   }
  } else {
   error = requestError;
  }
 }
 skeleton?.classList.add('hidden');
 if (error) { toast('Products unavailable', error.message, 'error'); return; }
 sellerProductRows = data || [];
 sellerProductRowsOwner = sellerStoreId();
 renderSellerProds();
 window.BuysellSearch?.prepareSearch(sellerProductRows);
}

async function submitProduct(e) {
  e.preventDefault();
  if (!currentUser) return;
  ensureSellerPriceCommissionUI();
 const btn = document.getElementById('pub-btn');
 btn.disabled = true;
 document.getElementById('pub-btn-text').textContent = '';
 document.getElementById('pub-spinner').classList.remove('hidden');
 try {
 // -- Input validation ---
 await ensureSellerProfileRole();

 const nameVal = document.getElementById('p-name').value.trim();
 const priceVal = parseFloat(document.getElementById('p-price').value);
 const stockVal = parseInt(document.getElementById('p-stock').value) || 0;
 const descVal = document.getElementById('p-desc').value.trim();
  const selectedCategory = document.getElementById('p-category').value;
  const customCategory = document.getElementById('p-custom-category')?.value.trim() || '';
  const isCustomCategory = isCustomProductCategoryValue(selectedCategory);
  const catVal = isCustomCategory ? customCategory.toLowerCase() : selectedCategory;
  const audienceVal = isCustomCategory || productCategoryHasAudience(catVal) ? document.getElementById('p-audience')?.value || '' : '';
 const condVal = document.getElementById('p-condition').value;
 const locVal = document.getElementById('p-location').value.trim();

 const VALID_CATS = ['electronics','fashion','home','phones','beauty','sports','arts','toys & games','musical instruments','services','vehicles','dropship','other'];
 const VALID_CONDS = ['new','used-like-new','used-good'];

 if (!nameVal || nameVal.length < 3) { toast('Invalid name','Product name must be at least 3 characters','warn'); return; }// Change this line inside submitProduct(e)
if (nameVal.length > 300) { 
 toast('Name too long', 'Max 300 characters', 'warn'); 
 return; 
}
 if (isNaN(priceVal) || priceVal <= 0) { toast('Invalid price','Enter a price greater than 0','warn'); return; }
 if (priceVal > 100000000) { toast('Price too high','Maximum price is \u20A6100,000,000','warn'); return; }
 if (stockVal < 0 || stockVal > 100000) { toast('Invalid stock','Stock must be between 0 and 100,000','warn'); return; }
 if (descVal.length > 2000) { toast('Description too long','Max 2,000 characters','warn'); return; }
  if (isCustomCategory && (customCategory.length < 2 || customCategory.length > 60)) { toast('Invalid custom category','Enter a category between 2 and 60 characters','warn'); return; }
  if (!isCustomCategory && !VALID_CATS.includes(catVal)) { toast('Invalid category','Please select a valid category','warn'); return; }
 if (!VALID_CONDS.includes(condVal)) { toast('Invalid condition','Please select a valid condition','warn'); return; }

 const imgFiles = fileListToArray('p-image');
 const vidFiles = fileListToArray('p-video');
 const savedImageUrls = editingProductId ? [...editingProductImages] : [];
 const remainingImageSlots = PRODUCT_IMAGE_LIMIT - savedImageUrls.length;
 if (editingProductId && imgFiles.length && remainingImageSlots <= 0) {
  toast('Picture limit reached', `Remove a saved picture before adding another. A listing can have up to ${PRODUCT_IMAGE_LIMIT} pictures.`, 'warn');
  return;
 }
 const newImageUrls = await uploadProductMediaFiles(imgFiles, 'image', remainingImageSlots);
 const imageUrls = editingProductId ? [...savedImageUrls, ...newImageUrls] : newImageUrls;
 const videoUrls = await uploadProductMediaFiles(vidFiles, 'video');
 const imgUrl = imageUrls[0] || null;
 const vidUrl = videoUrls[0] || '';

 const price = priceVal;
 const origPrice= parseFloat(document.getElementById('p-orig-price').value) || price;
  const shippingFee = BUYSELL_DELIVERY_FEE;
 const stock = stockVal;
 const prodData = {
 name: nameVal,
 description: descVal,
 price, original_price: Math.max(origPrice, price),
 shipping_fee: shippingFee,
 shipping_cost: shippingFee,
 category: catVal,
 audience: audienceVal || null,
 condition: condVal,
 location: locVal.substring(0, 100),
 has_video: videoUrls.length > 0, negotiable: document.getElementById('p-negotiable').checked,
 stock_quantity: stock, low_stock_alert: Math.max(0, parseInt(document.getElementById('p-low-stock').value)||3),
  };
 if (editingProductId) {
  // Always include image fields in edit mode so removed pictures are persisted.
  prodData.image_url = imgUrl;
  prodData.images = imageUrls;
 } else if (imgUrl) {
  prodData.image_url = imgUrl;
  prodData.images = imageUrls;
 }
 if (vidUrl) prodData.video_url = vidUrl;
 if (videoUrls.length) prodData.videos = videoUrls;

 let productNotificationRecord = null;
 let oldProductNotificationRecord = null;
 if (editingProductId) {
  const productIdForNotification = editingProductId;
  oldProductNotificationRecord = await fetchProductForNotification(productIdForNotification);
  // UPDATE mode
  const updateData = { ...prodData };
  if (!videoUrls.length) { delete updateData.video_url; delete updateData.videos; delete updateData.has_video; }
 await callEdge('manage-product', {
 action: 'update',
 product_id: editingProductId,
 data: updateData
  });
  productNotificationRecord = await fetchProductForNotification(productIdForNotification);
  editingProductId = null;
  hideProductImageManager();
  toast('Product Updated! OK', 'Changes saved successfully', 'success');
 const cancelBtn = document.getElementById('edit-cancel-btn');
 if (cancelBtn) cancelBtn.style.display = 'none';
 document.querySelector('#ds-add-product .dash-page-title').textContent = 'Add New Product';
 document.querySelector('#ds-add-product .dash-page-sub').textContent = 'Products with videos get 3x more sales! ';
 } else {
  // INSERT mode - server-side via Edge Function
  const createResult = await callEdge('manage-product', {
  action: 'create',
   data: prodData
   });
  const createdProductId = createResult?.product?.id || createResult?.product_id || createResult?.id;
  productNotificationRecord = createdProductId
  ? await fetchProductForNotification(createdProductId)
  : { ...prodData, status: 'active', seller_id: sellerStoreId() };
  toast('Product Published! ', 'Your product is now live', 'success');
  }
   notifyProductIfActive(productNotificationRecord, oldProductNotificationRecord);
   document.getElementById('add-prod-form').reset();
   ensureSellerPriceCommissionUI();
   showDash('products');
 } catch(err) {
 toast('Error', err.message, 'error');
 } finally {
 btn.disabled = false;
 document.getElementById('pub-btn-text').textContent = editingProductId ? 'Update Product' : 'Publish Product';
 document.getElementById('pub-spinner').classList.add('hidden');
 }
}

async function deleteProduct(id) {
 if (!confirm('Delete this product?')) return;
 // Matches the rendered handler text; JSON.stringify also yields a valid CSS string.
 const card = document.querySelector(`[onclick=${JSON.stringify(`editProduct(${JSON.stringify(String(id ?? ''))})`)}]`)?.closest('.prod-list-item');
 if (card) card.style.opacity = '.45';
 try {
  await ensureSellerProfileRole();
  await callEdge('manage-product', { action: 'delete', product_id: id });
  }
 catch(e) { if (card) card.style.opacity = ''; toast('Error', e.message, 'error'); return; }
 clearCacheByPrefix('products:');
 toast('Product Deleted', '', 'info');
 loadSellerProds();
}

async function toggleProductStatus(id, current) {
 const next = current === 'active' ? 'paused' : 'active';
 const card = document.querySelector(`[onclick=${JSON.stringify(`toggleProductStatus(${JSON.stringify(String(id ?? ''))},${JSON.stringify(String(current ?? ''))})`)}]`)?.closest('.prod-list-item');
 const statusBadge = card?.querySelector('.prod-list-meta .badge');
 if (statusBadge) {
  statusBadge.className = `badge badge-${next === 'active' ? 'green' : 'gray'}`;
  statusBadge.textContent = next;
 }
 try {
  await ensureSellerProfileRole();
  const oldProduct = await fetchProductForNotification(id);
  await callEdge('manage-product', { action: 'toggle_status', product_id: id });
  if (next === 'active') {
  const product = await fetchProductForNotification(id);
  notifyProductIfActive(product, oldProduct || { status: current });
  }
  }
 catch(e) { toast('Error', e.message, 'error'); return; }
   clearCacheByPrefix('products:');
   loadSellerProds();
}

// editing state
let editingProductId = null;
let editingProductImages = [];

function savedProductImageUrls(product = {}) {
 const candidates = [product.image_url, ...(Array.isArray(product.images) ? product.images : [])]
  .map(sanitizeUrl)
  .filter(Boolean);
 return [...new Set(candidates)].slice(0, PRODUCT_IMAGE_LIMIT);
}

function renderProductImageManager() {
 const manager = document.getElementById('product-image-manager');
 if (!manager) return;
 const pictureCount = editingProductImages.length;
 manager.innerHTML = `
  <div class="product-image-manager-head">
   <div><strong>Saved pictures</strong><span>${pictureCount} of ${PRODUCT_IMAGE_LIMIT} picture${pictureCount === 1 ? '' : 's'} currently on this listing</span></div>
   <span class="product-image-manager-help">The first picture is the cover</span>
  </div>
  ${pictureCount ? `<div class="product-image-manager-grid">${editingProductImages.map((url, index) => `
   <div class="product-image-manager-card">
    <img src="${escAttr(url)}" alt="Saved product picture ${index + 1}" loading="lazy">
    ${index === 0 ? '<span class="product-image-manager-cover">Cover</span>' : ''}
    <div class="product-image-manager-actions">
     ${index === 0
      ? '<span class="product-image-manager-cover-label"><i class="fa-solid fa-star"></i> Main picture</span>'
      : `<button type="button" class="product-image-manager-set-cover" onclick="setExistingProductImageCover(${index})"><i class="fa-solid fa-star"></i> Make cover</button>`}
     <button type="button" class="product-image-manager-remove" onclick="removeExistingProductImage(${index})" aria-label="Remove saved picture ${index + 1}" title="Remove from listing"><i class="fa-solid fa-trash"></i></button>
    </div>
   </div>`).join('')}</div>`
   : '<p class="product-image-manager-empty">No pictures are currently saved. Add new pictures below before updating this listing.</p>'}
  <p class="product-image-manager-note"><i class="fa-solid fa-circle-info"></i> Removed pictures are taken off the listing when you select Update Product.</p>`;
}

function showProductImageManager() {
 const input = document.getElementById('p-image');
 if (!input) return;
 let manager = document.getElementById('product-image-manager');
 if (!manager) {
  manager = document.createElement('section');
  manager.id = 'product-image-manager';
  manager.className = 'product-image-manager';
  input.closest('.form-group')?.insertAdjacentElement('afterend', manager);
 }
 renderProductImageManager();
}

function hideProductImageManager() {
 editingProductImages = [];
 document.getElementById('product-image-manager')?.remove();
}

function removeExistingProductImage(index) {
 if (!editingProductId || !editingProductImages[index]) return;
 editingProductImages.splice(index, 1);
 renderProductImageManager();
}

function setExistingProductImageCover(index) {
 if (!editingProductId || index < 0 || index >= editingProductImages.length) return;
 const [image] = editingProductImages.splice(index, 1);
 editingProductImages.unshift(image);
 renderProductImageManager();
}

async function editProduct(id) {
 let p = null;
 try {
  // The server returns the seller's private base price only to the listing
  // owner. Public products.price is the buyer-facing amount and must never be
  // fed back into the form as though it were the seller's price.
  const result = await callEdge('manage-product', { action: 'get', product_id: id });
  p = result?.product || null;
 } catch (error) {
  toast('Could not load product', error.message || 'Please try again.', 'error');
  return;
 }
 if (!p) { toast('Could not load product', '', 'error'); return; }
 editingProductId = id;
 showDash('add-product');
 ensureSellerPriceCommissionUI();
 editingProductImages = savedProductImageUrls(p);
 showProductImageManager();
 const imageInput = document.getElementById('p-image');
 if (imageInput) imageInput.value = '';
 // Pre-fill form
 document.getElementById('p-name').value = p.name || '';
 document.getElementById('p-price').value = p.seller_price ?? p.price ?? '';
 document.getElementById('p-orig-price').value = p.seller_original_price ?? p.original_price ?? '';
 document.getElementById('p-price').dispatchEvent(new Event('input'));
  const shippingFeeInput = document.getElementById('p-shipping-fee');
  if (shippingFeeInput) shippingFeeInput.value = BUYSELL_DELIVERY_FEE;
 document.getElementById('p-stock').value = p.stock_quantity ?? '';
 document.getElementById('p-low-stock').value = p.low_stock_alert || '';
  const categorySelect = document.getElementById('p-category');
  const savedCategory = p.category || 'electronics';
  categorySelect.value = savedCategory;
  if (categorySelect.value !== savedCategory) {
   categorySelect.value = '__custom__';
   document.getElementById('p-custom-category').value = savedCategory;
  }
  categorySelect.onchange?.();
  const audienceSelect = document.getElementById('p-audience');
  if (audienceSelect) audienceSelect.value = p.audience || '';
 document.getElementById('p-condition').value = p.condition || 'new';
 document.getElementById('p-desc').value = p.description || '';
 document.getElementById('p-location').value = p.location || '';
 document.getElementById('p-negotiable').checked = !!p.negotiable;
 // Update button and heading
 document.getElementById('pub-btn-text').textContent = 'Update Product';
 document.querySelector('#ds-add-product .dash-page-title').textContent = 'Edit Product';
 document.querySelector('#ds-add-product .dash-page-sub').textContent = 'Update your product details below';
 // Show cancel button
 let cancelBtn = document.getElementById('edit-cancel-btn');
 if (!cancelBtn) {
 cancelBtn = document.createElement('button');
 cancelBtn.id = 'edit-cancel-btn';
 cancelBtn.type = 'button';
 cancelBtn.className = 'btn btn-outline btn-full mt-2';
 cancelBtn.innerHTML = 'Cancel Edit';
 cancelBtn.onclick = cancelEditProduct;
 document.getElementById('pub-btn').after(cancelBtn);
 }
 cancelBtn.style.display = 'block';
 toast('Edit Mode', `Editing: ${p.name}`, 'info');
}

function cancelEditProduct() {
 editingProductId = null;
 hideProductImageManager();
 document.getElementById('add-prod-form').reset();
 ensureSellerPriceCommissionUI();
 document.getElementById('pub-btn-text').textContent = 'Publish Product';
 document.querySelector('#ds-add-product .dash-page-title').textContent = 'Add New Product';
 document.querySelector('#ds-add-product .dash-page-sub').textContent = 'Products with videos get 3x more sales! ';
 const cancelBtn = document.getElementById('edit-cancel-btn');
 if (cancelBtn) cancelBtn.style.display = 'none';
 showDash('products');
}

// ====================================================
// SELLER ORDERS
// ====================================================
async function loadSellerOrders() {
 if (!currentUser) return;
 document.getElementById('orders-skeleton')?.classList.remove('hidden');
 document.getElementById('orders-list')?.classList.add('hidden');
 document.getElementById('orders-empty')?.classList.add('hidden');
 const { data: orders } = await runSelectWithColumnFallback('orders', ORDER_LIST_COLUMNS, q => q
 .eq('seller_id', sellerStoreId())
 .order('created_at',{ascending:false})
 .limit(DASHBOARD_PAGE_SIZE));
 document.getElementById('orders-skeleton').classList.add('hidden');
 const list = document.getElementById('orders-list');
 if (!orders?.length) { document.getElementById('orders-empty').classList.remove('hidden'); return; }
 document.getElementById('orders-empty').classList.add('hidden');
 list.classList.remove('hidden');
 const statusColors = {pending:'badge-gold',confirmed:'badge-blue',shipped:'badge-purple',delivered:'badge-green',cancelled:'badge-red'};
 list.innerHTML = orders.map(o=>{
 const orderItems = Array.isArray(o.items) ? o.items : [];
 const firstItem = orderItems[0] || {};
 const productId = firstItem.id || firstItem.product_id || '';
 return `
 <div class="card card-pad mb-3">
 <div class="flex justify-between items-start flex-wrap gap-2 mb-2">
 <div><div class="font-bold">${o.id}</div><div class="text-xs color-text3">${fmtDate(o.created_at)}</div></div>
  <span class="badge ${statusColors[o.status]||'badge-gray'}">${escHtml(orderStatusLabel(o.status))}</span>
 </div>
 <div class="mb-2">${(o.items||[]).map(i=>`<span class="text-sm">${escHtml(orderItemLabel(i))}</span>`).join(', ')}</div>
 ${orderItemChoicePhotos(o.items)}
 <div class="flex justify-between items-center flex-wrap gap-2">
 <div>
 <div class="text-sm"><i class="fa-solid fa-user color-text3"></i> ${escHtml(o.delivery_name||'Buyer')}</div>
  <div class="text-xs color-text3"><i class="fa-solid fa-truck-fast"></i> BUYSELL delivery team will collect from you and manage tracking.</div>
  <div class="text-xs color-text3"><i class="fa-solid fa-map-marker-alt"></i> Buyer delivery area: ${escHtml(o.delivery_address||'')}</div>
 </div>
 <div class="text-right">
 <div class="font-bold color-green">${fmtN(o.total_amount)}</div>
 <div class="text-xs color-text3">${o.payment_method}</div>
 </div>
 </div>
 ${o.proof_url ? `<div class="mt-2"><button type="button" class="btn btn-outline btn-sm" onclick="openPaymentProof(${jsArg(o.proof_url)})"><i class="fa-solid fa-image"></i> View Proof</button></div>` : ''}
 <div class="flex gap-2 mt-3 flex-wrap">
 ${o.buyer_id ? `<button onclick="openConversation(${jsArg(o.buyer_id)},'Buyer',${jsArg(productId)})" class="btn btn-outline btn-sm"><i class="fa-solid fa-message"></i> Message Buyer</button>` : ''}
  ${o.status==='pending'?`<span class="badge badge-gold"><i class="fa-solid fa-box"></i> Prepare for BUYSELL pickup</span>`:''}
  ${o.status==='confirmed'?`<span class="badge badge-blue"><i class="fa-solid fa-truck-fast"></i> Pickup scheduled by BUYSELL</span>`:''}
  ${['shipped','in_transit','picked_up'].includes(String(o.status))?`<span class="badge badge-purple"><i class="fa-solid fa-route"></i> With BUYSELL delivery</span>`:''}
 
 </div>
 </div>`;
 }).join('');
}

async function updateOrderStatus(id, status) {
 try {
  const { data: oldOrder } = await db.from('orders').select('status').eq('id', id).maybeSingle();
  await callEdge('order-action', { action: 'update_status', order_id: id, status });
  if (status === 'confirmed') notifyOrderIfConfirmed(id, oldOrder?.status || 'pending');
  toast(`Order ${status}!`, '', 'success');
  loadSellerOrders();
  } catch(e) { toast('Error', e.message, 'error'); }
}

let activeTrackingOrderId = null;

function trackingLabel(status) {
 const labels = {
  pending: 'Payment Review',
  confirmed: 'BUYSELL Pickup Scheduled',
  picked_up: 'Collected by BUYSELL',
  shipped: 'Collected by BUYSELL',
  in_transit: 'With BUYSELL Delivery',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded'
 };
 return labels[String(status || 'pending').toLowerCase()] || String(status || 'pending').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function orderStatusLabel(status) {
 return trackingLabel(status);
}

async function openOrderTracking(orderId) {
 if (!currentUser) { showModal('auth-modal'); return; }
 markOrderNotificationsRead(orderId);
 activeTrackingOrderId = orderId;
 document.getElementById('tracking-order-id').textContent = orderId;
 document.getElementById('tracking-timeline').innerHTML = '<div class="text-center p-3"><span class="spinner"></span></div>';
 document.getElementById('tracking-status-strip').innerHTML = '';
 const updatePanel = document.getElementById('tracking-update-panel');
 updatePanel?.classList.toggle('hidden', !isAdmin());
 showModal('tracking-modal');

 try {
 const { data: order } = await db.from('orders').select('id,status,seller_id,buyer_id,created_at').eq('id', orderId).maybeSingle();
 const { data: events } = await db.from('order_tracking')
 .select('id,order_id,status,note,created_at,created_by')
 .eq('order_id', orderId)
 .order('created_at', { ascending: true });
 renderTrackingTimeline(order || { id: orderId, status: 'pending' }, events || []);
 } catch (e) {
 document.getElementById('tracking-timeline').innerHTML = `<p class="color-text3 text-sm">Could not load tracking updates. ${escHtml(e.message || '')}</p>`;
 }
}

function renderTrackingTimeline(order, events) {
 const steps = ['pending', 'confirmed', 'in_transit', 'delivered'];
 const statusRank = {
 pending: 0, confirmed: 1, picked_up: 2, shipped: 2, in_transit: 2, out_for_delivery: 2, delivered: 3
 };
 const currentRank = statusRank[order.status] ?? 0;
 document.getElementById('tracking-status-strip').innerHTML = steps.map((s, i) =>
 `<div class="tracking-step-chip ${i <= currentRank ? 'done' : ''}">${trackingLabel(s)}</div>`
 ).join('');

 const rows = events.length ? events : [{
 status: order.status || 'pending',
 note: 'Order placed',
 created_at: order.created_at || new Date().toISOString()
 }];
 document.getElementById('tracking-timeline').innerHTML = rows.map(e => `
 <div class="tracking-event">
 <div class="tracking-dot"><i class="fa-solid fa-check"></i></div>
 <div class="tracking-card">
 <strong>${escHtml(trackingLabel(e.status))}</strong>
 ${e.note ? `<p>${escHtml(e.note)}</p>` : ''}
 <span>${fmtDate(e.created_at)} - ${formatMsgTime(e.created_at)}</span>
 </div>
 </div>`).join('');
}

async function submitTrackingUpdate() {
 if (!activeTrackingOrderId) return;
 const status = document.getElementById('tracking-status-input').value;
 const note = document.getElementById('tracking-note-input').value.trim();
 try {
  const { data: oldOrder } = await db.from('orders').select('status').eq('id', activeTrackingOrderId).maybeSingle();
  await callEdge('order-action', { action: 'update_status', order_id: activeTrackingOrderId, status, note });
  if (status === 'confirmed') notifyOrderIfConfirmed(activeTrackingOrderId, oldOrder?.status || 'pending');
  document.getElementById('tracking-note-input').value = '';
 toast('Tracking Updated', trackingLabel(status), 'success');
 openOrderTracking(activeTrackingOrderId);
 if (currentRole === 'seller') loadSellerOrders();
 if (document.getElementById('buyer-orders-tab') && !document.getElementById('buyer-orders-tab').classList.contains('hidden')) loadBuyerOrders();
 } catch (e) {
 toast('Tracking Failed', e.message || 'Could not update tracking', 'error');
 }
}

// ====================================================
// SELLER REVIEWS
// ====================================================
async function loadSellerReviews() {
 if (!currentUser) return;
 const { data: prods } = await db.from('products').select('id').eq('seller_id', sellerStoreId());
 let { data: revs, error } = await db.from('reviews').select('*,profiles!reviewer_id(name)').in('product_id', (prods||[]).map(p=>p.id)).order('created_at',{ascending:false});
 if (error) {
 ({ data: revs } = await db.from('reviews').select('*,profiles!buyer_id(name)').in('product_id', (prods||[]).map(p=>p.id)).order('created_at',{ascending:false}));
 }
 document.getElementById('ds-reviews-skeleton').classList.add('hidden');
 const list = document.getElementById('ds-reviews-list');
 if (!revs?.length) { document.getElementById('ds-reviews-empty').classList.remove('hidden'); return; }
 document.getElementById('ds-reviews-empty').classList.add('hidden');
 const avg = revs.reduce((s,r)=>s+r.rating,0)/revs.length;
 const fiveStars = revs.filter(r=>r.rating===5).length;
 document.getElementById('rv-avg').textContent = avg.toFixed(1);
 document.getElementById('rv-total').textContent = revs.length;
 document.getElementById('rv-5star').textContent = fiveStars;
 list.classList.remove('hidden');
 list.innerHTML = revs.map(r=>`
 <div class="review-card">
 <div class="flex justify-between">
 <span class="reviewer-name">${escHtml(r.profiles?.name||'Buyer')}</span>
 <div class="stars sm">${starIcons(r.rating)}</div>
 </div>
 <p class="review-text">${escHtml(r.review_text || r.comment || '')}</p>
 <span class="text-xs color-text3">${fmtDate(r.created_at)}</span>
 </div>`).join('');
}

// ====================================================
// COMMISSION
// ====================================================
async function checkSellerCommission() {
 if (!currentUser?.profile) return;
 document.getElementById('comm-trial-end').textContent = 'No expiry';
 const badge = document.getElementById('comm-status-badge');
 if (badge) { badge.className='badge badge-green'; badge.textContent='Free Seller Access'; }
}

function payCommissionFlutterwave() {
 if (!currentUser) return;
 closeModal('suspended-modal');
 toast('No Payment Needed', 'Seller access is now free. You can keep using your store.', 'success', 6000);
 checkSellerCommission();
}

function payCommissionPaystack() {
 return payCommissionFlutterwave();
}

function payCommissionViaWallet() {
 if (!currentUser) return;
 toast('No Payment Needed', 'Seller access is now free. You do not need to renew anything.', 'info', 6000);
 checkSellerCommission();
}

async function submitCommissionReceipt() {
 const file = document.getElementById('commission-file').files[0];
 const ref = document.getElementById('commission-ref').value.trim();
 if (!file || !ref) { toast('Please upload receipt and enter reference', '', 'warn'); return; }
 if (!currentUser) { toast('Not logged in', '', 'error'); return; }

 try {
 toast('Uploading receipt...', '', 'info', 3000);

 // 1. Upload receipt image to Supabase Storage
 const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
 const path = `receipts/${currentUser.id}/${Date.now()}.${ext}`;
 const { data: uploadData, error: uploadErr } = await db.storage
 .from('uploads')
 .upload(path, file, { upsert: false });

 if (uploadErr) throw uploadErr;

 const { data: urlData } = db.storage.from('uploads').getPublicUrl(uploadData.path);
 const receiptUrl = urlData?.publicUrl || '';

 // 2. Insert record into commission_receipts table
 const { error: insertErr } = await db.from('commission_receipts').insert({
 seller_id: currentUser.id,
 receipt_url: receiptUrl,
 transaction_ref: validateInput(ref),
 amount: COMMISSION_AMOUNT / 100,
 status: 'pending'
 });

 if (insertErr) throw insertErr;

 toast('Receipt Submitted! OK', 'Admin will verify within 24hrs.', 'success', 6000);
 closeModal('commission-modal');
 
 // Clear form
 document.getElementById('commission-file').value = '';
 document.getElementById('commission-ref').value = '';
 } catch(e) {
 toast('Upload Failed', e.message || 'Please try again', 'error');
 }
}

// ====================================================
// SETTINGS
// ====================================================
async function loadSettings() {
 if (!currentUser?.profile) return;
 const team = isTeamStore();
 let p = currentUser.profile;
 if (team) {
  // A team member edits the store's details; update-profile returns only those.
  try {
   p = (await callEdge('update-profile', { action: 'get', store_id: sellerStoreId() }))?.profile || {};
  } catch (error) {
   toast('Store details unavailable', error.message || 'Please try again.', 'error');
   return;
  }
 }
 setSettingsForTeam(team);

 // Pre-fill existing basic data
 document.getElementById('s-store-name').value = p.store_name || '';
 document.getElementById('s-store-cat').value = p.store_category || p.category || 'Electronics';
 document.getElementById('s-store-desc').value = p.store_description || '';
 document.getElementById('s-whatsapp').value = p.whatsapp || '';
 document.getElementById('s-bank-name').value = p.bank_name || '';
 document.getElementById('s-account-num').value = p.account_number || '';
 document.getElementById('s-account-name').value = p.account_name || '';
 document.getElementById('s-paystack-key').value = p.paystack_key || '';
 document.getElementById('s-notif-email').value = p.notif_email || p.email || '';
 
 // Withdrawal panel indicators
 document.getElementById('wd-bank-name').textContent = p.bank_name || 'Not set';
 document.getElementById('wd-acct-num').textContent = p.account_number || ' - ';
 document.getElementById('wd-acct-name').textContent = p.account_name || ' - ';

 // --- NEW: BRAND CUSTOMIZATION LIVE DOM INJECTIONS ---
 const settingsSection = document.getElementById('ds-settings');
 if (settingsSection && !document.getElementById('brand-identity-panel')) {
 // Locate your settings form element container
 const formElement = document.getElementById('settings-save-btn')?.closest('form');
 if (formElement) {
 const brandPanelHtml = `
 <div class="card card-pad mb-4" id="brand-identity-panel" style="border-top: 4px solid var(--green)">
 <h3 class="mb-2"><i class="fa-solid fa-palette color-green"></i> Brand Identity Setup</h3>
 <p class="text-xs color-text3 mb-3">Upload your custom merchant logo and set up customer-facing profile accents.</p>
 
 <div class="form-grid form-grid-2 mb-3">
 <div class="form-group">
 <label class="form-label">Brand Logo Image</label>
 <div class="upload-zone" id="brand-logo-zone" onclick="document.getElementById('s-brand-logo-file').click()" style="padding: 1rem;">
 <i class="fa-solid fa-cloud-arrow-up color-green"></i>
 <div class="upload-label" id="brand-logo-filename" style="font-size: 0.78rem;">Click to choose Logo</div>
 <input type="file" id="s-brand-logo-file" accept="image/*" class="hidden" onchange="previewSellerBrandLogo(this)">
 </div>
 </div>
 <div class="form-group flex items-center justify-center">
 <div id="brand-logo-preview-wrap" style="width: 90px; height: 90px; border-radius: 14px; border: 2px dashed var(--border); overflow: hidden; background: var(--cream); display: flex; align-items: center; justify-content: center;">
 ${storeLogoPreview(p.logo_url)}
 </div>
 </div>
 </div>

 <div class="form-grid form-grid-2">
 <div class="form-group">
 <label class="form-label">Instagram Handle</label>
 <div class="input-group">
 <span class="input-prefix"><i class="fa-brands fa-instagram"></i></span>
 <input type="text" id="s-instagram" class="form-input" placeholder="username" value="${escAttr(p.instagram_handle || '')}">
 </div>
 </div>
 <div class="form-group">
 <label class="form-label">Physical Store Address</label>
 <div class="input-group">
 <span class="input-prefix"><i class="fa-solid fa-location-dot"></i></span>
 <input type="text" id="s-address" class="form-input" placeholder="e.g. Computer Village, Ikeja" value="${escAttr(p.store_address || '')}">
 </div>
 </div>
 </div>
 </div>`;
 
 // Inject the brand panel right before the form input wrapper groups
 formElement.insertAdjacentHTML('afterbegin', brandPanelHtml);
 }
 } else if (document.getElementById('brand-identity-panel')) {
 // If the node elements exist already, just populate fresh variables
 document.getElementById('s-instagram').value = p.instagram_handle || '';
 document.getElementById('s-address').value = p.store_address || '';
 document.getElementById('brand-logo-preview-wrap').innerHTML = storeLogoPreview(p.logo_url);
 }
}

function storeLogoPreview(url) {
 return url
  ? `<img src="${escAttr(url)}" style="width:100%; height:100%; object-fit:cover;" alt="">`
  : '<i class="fa-solid fa-store" style="font-size: 1.8rem; color: var(--border2)"></i>';
}

// Team members edit the store's details only: the bank, payment and
// notification fields stay with the owner.
function setSettingsForTeam(team) {
 const payment = document.getElementById('s-bank-name')?.closest('.form-grid')?.parentElement;
 const notification = document.getElementById('s-notif-email')?.closest('.form-group');
 payment?.classList.toggle('hidden', team);
 notification?.classList.toggle('hidden', team);
 ['s-bank-name', 's-account-num', 's-account-name', 's-notif-email'].forEach(id => {
  const input = document.getElementById(id);
  if (input) input.disabled = team;
 });
 const subtitle = document.querySelector('#ds-settings .dash-page-sub');
 if (subtitle) subtitle.textContent = team ? "Edit the store's details. Bank and payment details stay with the owner." : 'Manage your store info & payment details';
}

// Live local form file picker reader mapping callback
function previewSellerBrandLogo(input) {
 const file = input.files?.[0];
 if (!file) return;
 
 if (!file.type.startsWith('image/') || file.size > 3 * 1024 * 1024) {
 toast('Invalid Asset File', 'Please select an image file under 3MB.', 'warn');
 input.value = '';
 return;
 }
 
 const label = document.getElementById('brand-logo-filename');
 if (label) label.textContent = file.name;
 
 const reader = new FileReader();
 reader.onload = (e) => {
 const wrap = document.getElementById('brand-logo-preview-wrap');
 if (wrap) wrap.innerHTML = `<img src="${e.target.result}" style="width:100%; height:100%; object-fit:cover;">`;
 };
 reader.readAsDataURL(file);
}

// Complete rewrite of saveSettings execution handler block
async function saveSettings(e) {
 e.preventDefault();
 if (!currentUser) return;
 
 const btn = document.getElementById('settings-save-btn');
 const oldHtml = btn?.innerHTML;
 
 const updates = {
 store_name: document.getElementById('s-store-name').value.trim(),
 store_category: document.getElementById('s-store-cat').value,
 store_description: document.getElementById('s-store-desc').value.trim(),
 whatsapp: document.getElementById('s-whatsapp').value.trim(),
  paystack_key: document.getElementById('s-paystack-key').value.trim(),
  notif_email: document.getElementById('s-notif-email').value.trim(),
  bank_name: document.getElementById('s-bank-name').value.trim(),
  account_number: document.getElementById('s-account-num').value.trim(),
  account_name: document.getElementById('s-account-name').value.trim(),
  // Added extended metadata attributes
  instagram_handle: document.getElementById('s-instagram')?.value.trim() || '',
  store_address: document.getElementById('s-address')?.value.trim() || ''
 };
 // A team member saves the store's details only, to the store they work on.
 const team = isTeamStore();
 if (team) ['paystack_key', 'notif_email', 'bank_name', 'account_number', 'account_name'].forEach(key => delete updates[key]);

 if (!updates.store_name || !updates.whatsapp) {
 toast('Missing details', 'Store Name and WhatsApp contact are required.', 'warn');
 return;
 }
 
 if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Saving Identity...'; }
 
 try {
 // 1. Process brand logo profile uploads asynchronously if populated
 const logoFileInput = document.getElementById('s-brand-logo-file');
 if (logoFileInput?.files?.[0]) {
 const file = logoFileInput.files[0];
 const ext = safeFileExt(file.name, 'jpg');
 // uploads/branding/<user id>/ is the folder the storage policy lets each user write to.
 const path = `branding/${currentUser.id}/${Date.now()}.${ext}`;

 toast('Uploading logo...', '', 'info', 2000);
 const uploaded = await uploadToFirstAvailableBucket(['uploads'], path, file, { contentType: file.type, upsert: false });
 updates.logo_url = uploaded.publicUrl;
 }

// 2. Clean payload metrics and transmit straight to the profile edge framework
 const cleanUpdates = purgePayloadNulls(updates);
 const updateResult = await callEdge('update-profile', team ? { ...cleanUpdates, store_id: sellerStoreId() } : cleanUpdates);

 if (team) {
  sellerStoreContext.name = updateResult?.profile?.store_name || sellerStoreContext.name;
  renderTeamStoreBanner();
  toast('Store Details Saved', `${sellerStoreContext.name} is updated.`, 'success');
  return;
 }
 // Synced properties updates locally
 if (currentUser.profile) Object.assign(currentUser.profile, updateResult?.profile || cleanUpdates);
 toast('Profile Brand Saved! ', 'Your store profile parameters are updated.', 'success');
 loadWithdrawalData();
 } catch (err) {
 toast('Save Failed', err.message || 'Could not update your store profile.', 'error');
 } finally {
 if (btn) { btn.disabled = false; btn.innerHTML = oldHtml || '<i class="fa-solid fa-floppy-disk"></i> Save All Settings'; }
 }
}


// ====================================================
// WITHDRAWALS
// ====================================================
async function loadWithdrawalData() {
 if (!currentUser) return;
 
 // A full admin on the team sees the store's earnings and payouts, but not
 // the owner's bank details, and cannot request a payout.
 const team = isTeamStore();
 const requestCard = document.getElementById('wd-amount')?.closest('.card');
 requestCard?.classList.toggle('hidden', team);
 let teamNote = document.getElementById('wd-team-note');
 if (team && !teamNote && requestCard) {
  teamNote = document.createElement('div');
  teamNote.id = 'wd-team-note';
  teamNote.className = 'card card-pad mb-4';
  teamNote.style.maxWidth = '500px';
  teamNote.innerHTML = '<h3 class="mb-1">Payouts</h3><p class="text-sm color-text3">Only the store owner can request payouts. Payouts go to the bank account the owner saved.</p>';
  requestCard.insertAdjacentElement('afterend', teamNote);
 }
 teamNote?.classList.toggle('hidden', !team);

 // Simultaneously pull profile configs, raw order vectors, standard bank payouts, and internal wallet purchases
 const [{ data: profile }, { data: withdrawals }, wallet] = await Promise.all([
 team ? Promise.resolve({ data: null }) : fetchOwnPrivateProfile(currentUser.id).then(data => ({ data })),
 db.from('withdrawals').select('amount,status,created_at,id').eq('seller_id', sellerStoreId()).order('created_at',{ascending:false}),
 getSellerAvailableRevenue(sellerStoreId())
 ]);

 if (profile) {
 currentUser.profile = { ...(currentUser.profile || {}), ...profile };
 document.getElementById('wd-bank-name').textContent = profile.bank_name || 'Not set';
 document.getElementById('wd-acct-num').textContent = profile.account_number || ' - ';
 document.getElementById('wd-acct-name').textContent = profile.account_name || ' - ';
 }

 const available = wallet.available;
 const pendingAmt = wallet.pending;
 const totalPaid = wallet.paid;

 // 5. Render exact calculated metrics cleanly to display viewport layout frames
 document.getElementById('wd-available').textContent = fmtN(available);
 document.getElementById('wd-pending').textContent = fmtN(pendingAmt);
 document.getElementById('wd-total').textContent = fmtN(totalPaid);
 
 // Sync the locally cached user profile runtime configuration state 
 if (currentUser.profile) {
 currentUser.profile.wallet_balance = available;
 }

 renderWithdrawalHistory(withdrawals || []);
}

async function requestWithdrawal() {
 if (isTeamStore()) { toast('Owner only', 'Only the store owner can request payouts.', 'warn'); return; }
 const amount = parseFloat(document.getElementById('wd-amount').value);
 if (!amount || amount < 5000) { toast('Minimum withdrawal is \u20A65,000','','warn'); return; }
 try {
 const wallet = await getSellerAvailableRevenue(currentUser.id);
 if (amount > wallet.available) {
 toast('Insufficient Balance', `You can withdraw up to ${fmtN(wallet.available)} after wallet purchases and pending withdrawals.`, 'warn');
 document.getElementById('wd-available').textContent = fmtN(wallet.available);
 if (currentUser.profile) currentUser.profile.wallet_balance = wallet.available;
 return;
 }
 await callEdge('request-withdrawal', {
 amount,
 bank_name: currentUser.profile?.bank_name || '',
 account_number: currentUser.profile?.account_number || '',
 account_name: currentUser.profile?.account_name || ''
 });
 } catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Withdrawal Requested!', `${fmtN(amount)} - processed within 24hrs`, 'success');
 document.getElementById('wd-amount').value = '';
 await loadWithdrawalData();
}

// ====================================================
// DROPSHIPPING
// ====================================================
const dropshipCatalog = [
 { id:'mini-projector', niche:'electronics', name:'Mini Projector HD', supplier:'Temu', cost:45000, price:120000, shipping:6500, stock:120, delivery:'7-12 days', demand:'High', image:'https://images.unsplash.com/photo-1601944177325-f8867652837f?w=600&h=420&fit=crop', description:'Portable mini projector for movies, football nights, and coding presentations.' },
 { id:'earbuds-pro', niche:'electronics', name:'Wireless Earbuds Pro', supplier:'AliExpress', cost:12000, price:35000, shipping:2500, stock:240, delivery:'8-15 days', demand:'High', image:'https://images.unsplash.com/photo-1606220588913-b3aacb4d2f46?w=600&h=420&fit=crop', description:'Bluetooth earbuds with charging case, deep bass, and touch controls.' },
 { id:'smart-watch', niche:'electronics', name:'Fitness Smart Watch', supplier:'Temu', cost:18000, price:55000, shipping:3000, stock:180, delivery:'6-10 days', demand:'High', image:'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&h=420&fit=crop', description:'Smart watch with fitness tracking, heart-rate monitoring, and durable strap.' },
 { id:'esp32-camera', niche:'electronics', name:'Seeed Studio XIAO ESP32S3 Sense', supplier:'Amazon', cost:15000, price:29000, shipping:4500, stock:95, delivery:'5-9 days', demand:'Very High', image:'https://images.unsplash.com/photo-1517055720413-77a13546dd1e?w=600&h=420&fit=crop', description:'ESP32S3 board with OV2640 camera module, perfect for hardware AI tracking projects.' },
 { id:'anti-theft-bag', niche:'fashion', name:'Anti-Theft Travel Backpack', supplier:'AliExpress', cost:14000, price:42000, shipping:3500, stock:130, delivery:'11-19 days', demand:'High', image:'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600&h=420&fit=crop', description:'Durable anti-theft backpack with laptop compartment and water-resistant fabric.' },
 { id:'oled-display', niche:'electronics', name:'1.3-inch RGB OLED Display Module', supplier:'Amazon', cost:5000, price:12000, shipping:2000, stock:150, delivery:'4-8 days', demand:'High', image:'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=600&h=420&fit=crop', description:'High-contrast 240x240 mini display, crisp visual rendering for microcontrollers.' }
];
let dropshipConnections = {};
let activeDropshipCatalog = dropshipCatalog;

function normalizeDropshipItem(item) {
 return {
 id: item.id,
 niche: item.niche || 'other',
 name: item.name || 'Dropship Product',
 supplier: item.supplier || item.supplier_name || 'Global Supplier',
 supplier_key: item.supplier_key || 'global',
 cost: Number(item.cost ?? item.supplier_cost ?? 0),
 price: Number(item.price ?? item.suggested_price ?? 0),
 shipping: Number(item.shipping ?? item.shipping_cost ?? 0),
 stock: Number(item.stock ?? item.stock_quantity ?? 999),
 delivery: item.delivery || item.delivery_estimate || 'International shipping',
 demand: item.demand || 'Medium',
 image: item.image || item.image_url || '',
 description: item.description || '',
 };
}

function ensureGrowthSections() {
 renderDropshipSection();
 renderAffiliateSection();
}

function __legacyDuplicate_renderDropshipSection_4731() {
 const section = document.getElementById('ds-dropshipping');
 if (!section || section.dataset.enhanced === 'true') return;
 section.dataset.enhanced = 'true';
 section.innerHTML = `
 <h1 class="dash-page-title">Global Dropshipping</h1>
 <p class="dash-page-sub">Research winning products, set your markup, and publish supplier-backed listings.</p>
 
 <div class="dropship-hero mb-4">
 <div><h2>Source globally. Sell locally.</h2><p>Use curated products, supplier cost estimates, and suggested Nigerian retail prices to build listings faster.</p></div>
 <button class="btn btn-primary" onclick="showDash('add-product')"><i class="fa-solid fa-plus"></i> Add Manual Listing</button>
 </div>

 <div class="dropship-stats mb-4">
 <div class="stat-card"><div class="stat-value color-green" id="ds-imported">0</div><div class="stat-label">Imported Listings</div></div>
 <div class="stat-card"><div class="stat-value" id="ds-sales">\u20A60</div><div class="stat-label">Dropship Sales</div></div>
 <div class="stat-card"><div class="stat-value color-gold" id="ds-profit">\u20A60</div><div class="stat-label">Estimated Profit</div></div>
 <div class="stat-card"><div class="stat-value color-text3" id="ds-pending">0</div><div class="stat-label">Orders Pending</div></div>
 </div>

 <div class="dash-two-col mb-4">
 <div class="card card-pad">
 <div class="flex justify-between items-center mb-3 gap-2 wrap"><h3>Supplier Connections</h3><span class="text-xs color-text3">Saved on this device</span></div>
 <div class="supplier-grid">
 <div class="supplier-card" data-supplier-card="aliexpress">
 <div class="flex items-center gap-3 mb-3">
 <div class="trust-icon" style="background:#fee2e2;font-size:1.1rem"><i class="fa-solid fa-globe" style="color:#e53e3e"></i></div>
 <div><div class="font-600">AliExpress</div><div class="text-xs color-text3">Wide catalogue, budget pricing</div></div>
 </div>
 <a href="https://best.aliexpress.com" target="_blank" class="btn btn-primary btn-full btn-sm" style="text-decoration:none; text-align:center;">
 <i class="fa-solid fa-external-link-alt"></i> Browse AliExpress
 </a>
 </div>
 <div class="supplier-card" data-supplier-card="temu">
 <div class="flex items-center gap-3 mb-3">
 <div class="trust-icon" style="background:#ffedd5;font-size:1.1rem"><i class="fa-solid fa-bolt" style="color:#d97706"></i></div>
 <div><div class="font-600">Temu</div><div class="text-xs color-text3">Trending consumer goods, lightning fast air shipping</div></div>
 </div>
 <a href="https://www.temu.com" target="_blank" class="btn btn-primary btn-full btn-sm" style="text-decoration:none; text-align:center; background:#ea580c;">
 <i class="fa-solid fa-external-link-alt"></i> Browse Temu
 </a>
 </div>
 <div class="supplier-card" data-supplier-card="amazon" style="grid-column: span 2;">
 <div class="flex items-center gap-3 mb-3">
 <div class="trust-icon" style="background:#fef9c3;font-size:1.1rem"><i class="fa-brands fa-amazon" style="color:#a16207"></i></div>
 <div><div class="font-600">Amazon Premium</div><div class="text-xs color-text3">High-quality components, tools, and developer supplies</div></div>
 </div>
 <a href="https://www.amazon.com" target="_blank" class="btn btn-primary btn-full btn-sm" style="text-decoration:none; text-align:center; background:#232f3e;">
 <i class="fa-solid fa-external-link-alt"></i> Browse Amazon
 </a>
 </div>
 </div>
 </div>
 
 <div class="card card-pad">
 <h3 class="mb-3">Profit Calculator</h3>
 <div class="form-grid form-grid-2">
 <div class="form-group"><label class="form-label">Supplier Cost (\u20A6)</label><input type="number" id="ds-calc-cost" class="form-input" value="12000" inputmode="numeric" oninput="updateDropshipCalculator()"></div>
 <div class="form-group"><label class="form-label">Selling Price (\u20A6)</label><input type="number" id="ds-calc-price" class="form-input" value="35000" inputmode="numeric" oninput="updateDropshipCalculator()"></div>
 </div>
 <div class="form-grid form-grid-2">
 <div class="form-group"><label class="form-label">Shipping (\u20A6)</label><input type="number" id="ds-calc-ship" class="form-input" value="3500" inputmode="numeric" oninput="updateDropshipCalculator()"></div>
 <div class="form-group"><label class="form-label">Marketplace Fee (%)</label><input type="number" id="ds-calc-fee" class="form-input" value="3" inputmode="numeric" oninput="updateDropshipCalculator()"></div>
 </div>
 <div class="profit-result"><span>Net Profit</span><strong id="ds-calc-profit">\u20A60</strong><small id="ds-calc-margin">0% margin</small></div>
 </div>
 </div>

 <div class="card card-pad mb-4" style="background:var(--cream); border:1px solid var(--border);">
 <label class="form-label" style="font-size:.85rem;">Import Product by URL</label>
 <div style="display:flex; gap:.5rem;">
 <input type="url" id="ds-import-url" class="form-input" placeholder="Paste AliExpress, Temu, or Amazon product link here..." style="flex:1;">
 <button class="btn btn-primary" onclick="importFromUrl(event)">
 <i class="fa-solid fa-download"></i> Fetch & Import
 </button>
 </div>
 <p class="text-xs color-text3 mt-1">Copy a product link from the supplier and paste it here to automatically generate a listing.</p>
 </div>

 <div class="card card-pad mb-4">
 <div class="flex justify-between items-center mb-3 gap-2 wrap">
 <h3>Hot Products for Nigeria</h3>
 <div class="flex gap-2 wrap">
 <select id="ds-filter" class="form-select" style="width:auto;padding:.4rem .7rem;font-size:.78rem" onchange="renderDropshipCatalog()">
 <option value="all">All niches</option><option value="electronics">Electronics</option><option value="home">Home</option><option value="fashion">Fashion</option><option value="beauty">Beauty</option>
 </select>
 <button class="btn btn-outline btn-sm" onclick="renderDropshipCatalog()"><i class="fa-solid fa-rotate"></i> Refresh</button>
 </div>
 </div>
 <div class="hot-items-grid" id="dropship-catalog"></div>
 </div>

 <div class="card overflow-hidden">
 <div class="card-pad flex justify-between items-center gap-2 wrap" style="border-bottom:1px solid var(--border)">
 <h3>Imported Dropship Listings</h3>
 <button class="btn btn-outline btn-sm" onclick="loadDropshipData()"><i class="fa-solid fa-rotate"></i> Reload</button>
 </div>
 <div class="overflow-x">
 <table class="data-table"><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th><th>Action</th></tr></thead>
 <tbody id="ds-imported-table"><tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No dropship products imported yet</td></tr></tbody></table>
 </div>
 </div>`;
}

async function connectSupplier(supplier) {
 try {
 const result = await callEdge('manage-dropship', { action: 'connect_supplier', supplier_key: supplier });
 dropshipConnections[result.supplier_key || supplier] = true;
 updateSupplierCards();
 toast(`${result.supplier_name || (supplier==='aliexpress'?'AliExpress':'CJ Dropshipping')} Connected!`, 'You can now import products', 'success');
 } catch(e) {
 toast('Connection Failed', e.message, 'error');
 }
}

async function loadSupplierConnections() {
 try {
 const result = await callEdge('manage-dropship', { action: 'list_connections' });
 dropshipConnections = {};
 (result.connections || []).forEach(conn => { dropshipConnections[conn.supplier_key] = true; });
 } catch(e) {
 dropshipConnections = {};
 }
}

function updateSupplierCards() {
 document.querySelectorAll('[data-supplier-card]').forEach(card => {
 const supplier = card.dataset.supplierCard;
 const btn = card.querySelector('button');
 const isConnected = !!dropshipConnections[supplier];
 card.classList.toggle('connected', isConnected);
 if (btn) btn.innerHTML = isConnected ? '<i class="fa-solid fa-check"></i> Connected' : 'Connect';
 });
}

async function __legacyDuplicate_renderDropshipCatalog_4866() {
 const grid = document.getElementById('dropship-catalog');
 if (!grid) return;
 const filter = document.getElementById('ds-filter')?.value || 'all';
 try {
 const result = await callEdge('manage-dropship', { action: 'list_catalog', niche: filter });
 activeDropshipCatalog = (result.catalog || []).map(normalizeDropshipItem);
 } catch(e) {
 activeDropshipCatalog = dropshipCatalog;
 }
 const items = activeDropshipCatalog.filter(p => filter === 'all' || p.niche === filter);
 grid.innerHTML = items.map(p => {
 const profit = p.price - p.cost - p.shipping - Math.round(p.price * 0.03);
 const margin = Math.max(0, Math.round((profit / p.price) * 100));
 return `<div class="hot-item dropship-product-card">
 <img src="${p.image}" alt="${escAttr(p.name)}" loading="lazy">
 <div class="hot-item-body">
 <div class="flex justify-between gap-2"><div class="font-600 text-sm">${escHtml(p.name)}</div><span class="badge badge-green">${p.demand}</span></div>
 <div class="text-xs color-text3 mt-1">${escHtml(p.supplier)} - ${escHtml(p.delivery)}</div>
 <div class="dropship-price-row"><span>Cost ${fmtN(p.cost)}</span><strong>${fmtN(p.price)}</strong></div>
 <div class="hot-profit">Profit ${fmtN(profit)} - ${margin}% margin</div>
 <button class="btn btn-primary btn-full btn-sm mt-2" onclick="importDropshipById(${jsArg(p.id)})"><i class="fa-solid fa-download"></i> Import Listing</button>
 </div>
 </div>`;
 }).join('');
}

async function __legacyDuplicate_importFromUrl_4893(event) {
 if (!currentUser) { showModal('auth-modal'); return; }
 
 const urlInput = document.getElementById('ds-import-url');
 const productUrl = urlInput.value.trim();
 
 if (!productUrl) { 
 toast('Missing Link', 'Please paste a product link first', 'warn'); 
 return; 
 }

 const btn = event.currentTarget;
 const oldHtml = btn.innerHTML;
 btn.disabled = true;
 btn.innerHTML = '<span class="spinner-dark"></span> Fetching Data...';

 try {
 // Call the Edge Function to scrape the URL and create the product
 const result = await callEdge('manage-dropship', {
 action: 'import_from_url',
 url: productUrl,
 seller_id: currentUser.id
 });

 toast('Product Imported! ', `${result.name || 'Item'} added to your store`, 'success');
 urlInput.value = ''; // Clear the input
 
 // Refresh the dashboard tables to show the new product
 loadDropshipData();
 loadSellerProds();
 
 } catch (err) {
 console.error("URL Import Error:", err);
 toast('Import Failed', err.message || 'Could not fetch product details from that link.', 'error');
 } finally {
 btn.disabled = false;
 btn.innerHTML = oldHtml;
 }
}

async function __legacyDuplicate_importDropshipById_4933(id) {
 const item = activeDropshipCatalog.find(p => p.id === id) || dropshipCatalog.find(p => p.id === id);
 if (!item) return;
 return importDropship(item);
}

async function __legacyDuplicate_importDropship_4939(itemOrName, cost, price, emoji) {
 if (!currentUser) { showModal('auth-modal'); return; }
 const item = typeof itemOrName === 'object'
 ? itemOrName
 : { name: itemOrName, cost, price, shipping: 0, image: '', description: `Imported from global supplier. ${itemOrName}`, stock: 999, supplier: 'Global Supplier' };
 try {
 await callEdge('manage-dropship', {
 action: 'import_product',
 catalog_id: item.id,
 data: {
 name: item.name,
 description: item.description,
 supplier_key: item.supplier_key || (item.supplier === 'AliExpress' ? 'aliexpress' : item.supplier === 'CJ Dropshipping' ? 'cj' : 'global'),
 supplier_cost: item.cost || 0,
 suggested_price: item.price || price || 0,
 price: item.price || price || 0,
 shipping_cost: item.shipping || 0,
 stock_quantity: item.stock || 999,
 delivery_estimate: item.delivery || 'International shipping',
 image_url: item.image || '',
 },
 });
 toast(`${emoji || 'Imported'} ${item.name}`, `Listed at ${fmtN(item.price)}`, 'success');
 loadDropshipData();
 loadSellerProds();
 } catch(e) {
 toast('Import Failed', e.message, 'error');
 }
}

function updateDropshipCalculator() {
 const cost = parseFloat(document.getElementById('ds-calc-cost')?.value) || 0;
 const price = parseFloat(document.getElementById('ds-calc-price')?.value) || 0;
 const ship = parseFloat(document.getElementById('ds-calc-ship')?.value) || 0;
 const feePct = parseFloat(document.getElementById('ds-calc-fee')?.value) || 0;
 const links = Math.max(1, parseFloat(document.getElementById('ds-calc-links')?.value) || source1688Cart.length || 1);
 const yuanRate = parseFloat(document.getElementById('ds-calc-yuan-rate')?.value) || 0;
 const kg = Math.max(1, parseFloat(document.getElementById('ds-calc-kg')?.value) || 1);
 const usdPerKg = parseFloat(document.getElementById('ds-calc-usd-per-kg')?.value) || 0;
 const usdRate = parseFloat(document.getElementById('ds-calc-usd-rate')?.value) || 0;
 const repack = parseFloat(document.getElementById('ds-calc-repack')?.value) || 0;
 const linkChargeYuan = get1688LinkChargeYuan(links);
 const linkChargeNgn = linkChargeYuan * yuanRate;
 const internationalShipping = kg * usdPerKg * usdRate;
 const fee = price * feePct / 100;
 const totalCost = cost + ship + linkChargeNgn + internationalShipping + repack + fee;
 const profit = price - totalCost;
 const margin = price > 0 ? Math.round((profit / price) * 100) : 0;
 const profitEl = document.getElementById('ds-calc-profit');
 const marginEl = document.getElementById('ds-calc-margin');
 const breakdownEl = document.getElementById('ds-cost-breakdown');
 if (profitEl) profitEl.textContent = fmtN(profit);
 if (marginEl) marginEl.textContent = `${margin}% margin`;
 if (breakdownEl) {
  breakdownEl.innerHTML = `<div><span>Link handling</span><strong>${linkChargeYuan} yuan (${fmtN(linkChargeNgn)})</strong></div><div><span>International shipping</span><strong>${kg}kg x $${usdPerKg}/kg = ${fmtN(internationalShipping)}</strong></div><div><span>Repacking</span><strong>${fmtN(repack)}</strong></div><div><span>Total estimated cost</span><strong>${fmtN(totalCost)}</strong></div>`;
 }
 renderSourcingEstimate();
}

function get1688LinkChargeYuan(linkCount = 1) {
 const count = Math.max(1, Number(linkCount) || 1);
 if (count <= 10) return 35;
 if (count <= 20) return 60;
 return 90;
}

async function __legacyDuplicate_loadDropshipData_5004() {
 if (!currentUser) return;
 ensureGrowthSections();
 await renderDropshipCatalog();
 await loadSupplierConnections();
 updateSupplierCards();
 updateDropshipCalculator();
  const { data: products } = await db.from('products')
  .select('id,name,price,image_url,stock_quantity,status,created_at')
  .eq('seller_id', currentUser.id)
  .eq('category', 'dropship')
  .order('created_at', { ascending:false })
  .limit(DASHBOARD_PAGE_SIZE);
 const dropshipProducts = products || [];
 const importedEl = document.getElementById('ds-imported');
 if (importedEl) importedEl.textContent = dropshipProducts.length;
 const { data: orders } = await db.from('orders').select('total_amount,status,items').eq('seller_id', currentUser.id);
 const ids = new Set(dropshipProducts.map(p => p.id));
 const dsOrders = (orders || []).filter(o => ids.has(o.product_id));
 const sales = dsOrders.filter(o => o.status === 'delivered').reduce((s,o)=>s + (o.total_amount || 0), 0);
 const pending = dsOrders.filter(o => !['delivered','cancelled','refunded'].includes(o.status)).length;
 document.getElementById('ds-sales').textContent = fmtN(sales);
 document.getElementById('ds-profit').textContent = fmtN(sales * 0.35);
 document.getElementById('ds-pending').textContent = pending;
 const tbody = document.getElementById('ds-imported-table');
 if (!tbody) return;
 if (!dropshipProducts.length) {
 tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No dropship products imported yet</td></tr>';
 return;
 }
 tbody.innerHTML = dropshipProducts.map(p => `<tr>
 <td><div class="flex items-center gap-2"><img src="${p.image_url || 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=120'}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover"><div><div class="font-600 text-sm">${escHtml(p.name)}</div><div class="text-xs color-text3">${fmtDate(p.created_at)}</div></div></div></td>
 <td class="font-bold color-green">${fmtN(p.price)}</td>
 <td>${p.stock_quantity ?? 'N/A'}</td>
 <td><span class="badge ${p.status === 'active' ? 'badge-green' : 'badge-gold'}">${escHtml(p.status || 'draft')}</span></td>
 <td><button class="btn btn-outline btn-sm" onclick="editProduct(${jsArg(p.id)})"><i class="fa-solid fa-pen"></i> Edit</button></td>
 </tr>`).join('');
}

// 1688 sourcing integration overrides the earlier generic supplier UI.
const source1688Catalog = [
 { id:'1688-shoes', category:'Fashion', title:'Sheepskin French-style wedge slip-on shoes', price:'CNY 79.00-99.00', moq:'MOQ 1 pair', supplier:'Huizhou Shunbuda Shoes Co.', tags:['Real 1688 page','Quality assurance'], image:'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=700&q=80', url:'https://detail.1688.com/offer/1051231740308.html' },
 { id:'1688-fashion', category:'Fashion', title:'Fashion and apparel sourcing', price:'Open 1688', moq:'Search clothing', supplier:'1688 category search', tags:['Clothing','Private label'], image:'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=700&q=80', url:'https://s.1688.com/selloffer/offer_search.htm?keywords=clothing' },
 { id:'1688-electronics', category:'Electronics', title:'Electronics and phone accessories', price:'Open 1688', moq:'Search gadgets', supplier:'1688 category search', tags:['Power banks','Phone parts'], image:'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=700&q=80', url:'https://s.1688.com/selloffer/offer_search.htm?keywords=electronics' },
 { id:'1688-home', category:'Home', title:'Home, kitchen, and daily goods', price:'Open 1688', moq:'Search home goods', supplier:'1688 category search', tags:['Kitchen','Homeware'], image:'https://images.unsplash.com/photo-1516594798947-e65505dbb29d?auto=format&fit=crop&w=700&q=80', url:'https://s.1688.com/selloffer/offer_search.htm?keywords=home%20goods' },
 { id:'1688-beauty', category:'Beauty', title:'Beauty and personal care supplies', price:'Open 1688', moq:'Search beauty', supplier:'1688 category search', tags:['Cosmetics','Tools'], image:'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=700&q=80', url:'https://s.1688.com/selloffer/offer_search.htm?keywords=beauty' },
 { id:'1688-packaging', category:'Packaging', title:'Packaging materials and mailers', price:'Open 1688', moq:'Bulk packs', supplier:'1688 category search', tags:['Bags','Boxes'], image:'https://images.unsplash.com/photo-1607344645866-009c320f6ab0?auto=format&fit=crop&w=700&q=80', url:'https://s.1688.com/selloffer/offer_search.htm?keywords=packaging' },
 { id:'1688-factory', category:'Factory', title:'Find factories on 1688', price:'Factory access', moq:'Browse makers', supplier:'1688 Find Factory', tags:['Factories','Manufacturers'], image:'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=700&q=80', url:'https://mind.1688.com/1688pc/pc-home/r3Dc8JjQaK4BfAz5xyw7/index.html?wh_pha=true&wh_pid=3650667' },
 { id:'1688-industrial', category:'Industrial', title:'Industrial supplies and tools', price:'Industrial access', moq:'Business buying', supplier:'1688 industrial channel', tags:['Industrial','B2B'], image:'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=700&q=80', url:'https://mind.1688.com/1688pc/pc-home/wkjhxWbz6dfhkixKdyrW/index.html?wh_pha=true&wh_pid=3590995' },
 { id:'1688-ai-industrial', category:'Industrial', title:'AI industrial product finder', price:'Open 1688', moq:'Image search', supplier:'1688 industry AI', tags:['AI finder','Parameters'], image:'https://images.unsplash.com/photo-1581090700227-1e37b190418e?auto=format&fit=crop&w=700&q=80', url:'https://industrybot.1688.com/#/pc?from=home-center-card' },
 { id:'1688-main', category:'all', title:'Main 1688 homepage', price:'Open 1688', moq:'All products', supplier:'1688.com', tags:['Homepage','All categories'], image:'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80', url:'https://www.1688.com/' }
];
const DS_1688_CART_KEY = 'bs_1688_sourcing_cart';
const DS_1688_BULK_QUEUE_KEY = 'bs_1688_bulk_queue';
let active1688Category = 'all';
let extracted1688Product = null;
let source1688Cart = readStoredJson(DS_1688_CART_KEY, []);
let bulk1688Rows = readStoredJson(DS_1688_BULK_QUEUE_KEY, []);

// The 1688 page: send a sourcing request, follow it, find products, work out
// costs, and manage 1688 listings. Requests live in public.sourcing_requests
// (supabase/migrations/20261103000000_sourcing_requests.sql).
const SOURCING_STEPS = [
 ['submitted', 'Sent'],
 ['reviewing', 'Reviewing'],
 ['quoted', 'Quote ready'],
 ['paid', 'Paid'],
 ['ordered', 'Ordered'],
 ['at_warehouse', 'China warehouse'],
 ['in_transit', 'On the way'],
 ['delivered', 'Delivered'],
];
const SOURCING_STATUS_LABELS = Object.fromEntries([...SOURCING_STEPS, ['cancelled', 'Cancelled']]);
let sourcingRequests = [];
let activeSourcingTab = 'request';

function renderDropshipSection() {
 const section = document.getElementById('ds-dropshipping');
 if (!section || section.dataset.enhanced === 'sourcing') return;
 section.dataset.enhanced = 'sourcing';
 const profile = currentUser?.profile || {};
 section.innerHTML = `
 <div class="src-hero">
  <div class="src-hero__copy">
   <span class="src-eyebrow"><i class="fa-solid fa-earth-asia"></i> 1688 Sourcing</span>
   <h1 class="dash-page-title">Buy straight from China's factories</h1>
   <p>Paste product links from 1688. BUYSELL checks the supplier, sends you a quote, buys, ships, and delivers to you in Nigeria.</p>
   <div class="src-hero__actions">
    <button type="button" class="src-btn src-btn--gold" onclick="switchSourcingTab('request');document.getElementById('src-links')?.focus()"><i class="fa-solid fa-plus"></i> New request</button>
    <button type="button" class="src-btn src-btn--ghost" onclick="openDropshipSupportChat()"><i class="fa-solid fa-comments"></i> Chat with sourcing</button>
   </div>
  </div>
  <dl class="src-hero__stats">
   <div><dt>Open requests</dt><dd id="src-open-count">0</dd></div>
   <div><dt>Quotes waiting</dt><dd id="src-quoted-count">0</dd></div>
   <div><dt>1688 listings</dt><dd id="ds-imported">0</dd></div>
  </dl>
 </div>

 <nav class="src-tabs" role="tablist" aria-label="1688 sourcing">
  ${[['request', 'fa-paper-plane', 'New request'], ['requests', 'fa-list-check', 'My requests'], ['find', 'fa-magnifying-glass', 'Find products'], ['calculator', 'fa-calculator', 'Costs & profit'], ['listings', 'fa-store', 'My 1688 listings']]
   .map(([tab, icon, label]) => `<button type="button" role="tab" data-src-tab="${tab}" aria-selected="${tab === activeSourcingTab}" class="${tab === activeSourcingTab ? 'active' : ''}"><i class="fa-solid ${icon}"></i> ${label}${tab === 'requests' ? ' <span class="src-tab-count hidden" id="src-requests-count">0</span>' : ''}</button>`).join('')}
 </nav>

 <section class="src-panel" data-src-panel="request">
  <div class="src-steps-row">
   <div class="src-card src-card--main">
    <div class="src-card__head"><span class="src-step">1</span><div><h3>Add the products</h3><p>Paste 1688 product links, one per line. Add a quantity after a comma if you like: <code>link, 10</code>.</p></div></div>
    <textarea id="src-links" class="form-textarea src-links" rows="4" placeholder="https://detail.1688.com/offer/1051231740308.html&#10;https://detail.1688.com/offer/7262948351.html, 20"></textarea>
    <div class="src-row">
     <button type="button" class="src-btn src-btn--dark" onclick="addSourcingLinks()"><i class="fa-solid fa-plus"></i> Add to request</button>
     <label class="src-btn src-btn--light"><i class="fa-solid fa-file-csv"></i> Upload CSV<input id="ds-1688-bulk-file" type="file" accept=".csv,text/csv" onchange="handle1688BulkCsv(this)" hidden></label>
     <button type="button" class="src-link-btn" onclick="download1688BulkTemplate()">CSV template</button>
    </div>
    <div id="ds-1688-cart" class="src-items"></div>
    <div class="src-card__head src-card__head--spaced"><span class="src-step">2</span><div><h3>Where should it go?</h3><p>BUYSELL uses these to reach you with the quote and to deliver.</p></div></div>
    <div class="form-grid form-grid-2">
     <div class="form-group"><label class="form-label" for="ds-1688-contact">WhatsApp number</label><input id="ds-1688-contact" class="form-input" maxlength="120" inputmode="tel" placeholder="e.g. 0801 234 5678" value="${escAttr(profile.whatsapp || '')}"></div>
     <div class="form-group"><label class="form-label" for="ds-1688-destination">Deliver to (city)</label><input id="ds-1688-destination" class="form-input" maxlength="120" placeholder="e.g. Benin City" value="${escAttr(profile.location || profile.city || '')}"></div>
    </div>
    <div class="form-group"><label class="form-label" for="ds-1688-request-note">Notes for BUYSELL (optional)</label><textarea id="ds-1688-request-note" class="form-textarea" rows="2" maxlength="2000" placeholder="Colours, sizes, budget, the date you need it by..."></textarea></div>
   </div>
   <aside class="src-card src-card--side">
    <h3>Estimate</h3>
    <p class="src-muted">A guide only. BUYSELL confirms the final quote before you pay anything.</p>
    <div id="src-estimate" class="src-estimate"></div>
    <div class="form-group"><label class="form-label" for="ds-calc-kg">Estimated weight (kg)</label><input type="number" id="ds-calc-kg" class="form-input" min="1" step="0.1" value="1" inputmode="decimal" oninput="updateDropshipCalculator()"><small class="form-hint">Shipping is charged from 1 kg.</small></div>
    <button type="button" class="src-btn src-btn--gold src-btn--wide" id="src-submit" onclick="submit1688SourcingRequest(event)"><i class="fa-solid fa-paper-plane"></i> Send to BUYSELL</button>
    <div class="src-row src-row--center">
     <button type="button" class="src-link-btn" onclick="export1688Cart('csv')"><i class="fa-solid fa-file-csv"></i> CSV</button>
     <button type="button" class="src-link-btn" onclick="export1688Cart('xls')"><i class="fa-solid fa-file-excel"></i> Excel</button>
     <button type="button" class="src-link-btn" onclick="clear1688Cart()"><i class="fa-solid fa-trash"></i> Clear</button>
    </div>
    <ol class="src-how">
     <li><strong>You send links.</strong> Add quantity, colour and size.</li>
     <li><strong>BUYSELL quotes.</strong> We check the supplier, price and shipping.</li>
     <li><strong>We buy and deliver.</strong> Follow every step in My requests.</li>
    </ol>
   </aside>
  </div>
 </section>

 <section class="src-panel hidden" data-src-panel="requests">
  <div class="src-panel__head"><h3>My requests</h3><button type="button" class="src-link-btn" onclick="loadSellerDropshipUpdates()"><i class="fa-solid fa-rotate"></i> Refresh</button></div>
  <div id="src-local-unsent"></div>
  <div id="ds-1688-updates" class="src-requests"></div>
 </section>

 <section class="src-panel hidden" data-src-panel="find">
  <div class="src-card">
   <form class="src-search" onsubmit="open1688Search(event)">
    <select id="ds-1688-search-mode" class="form-select" aria-label="Search type"><option>1688 Search</option><option>Factories</option><option>Industrial</option></select>
    <input id="ds-1688-search" class="form-input" type="search" placeholder="Search 1688: shoes, bags, phone cases, packaging...">
    <button class="src-btn src-btn--dark" type="submit"><i class="fa-solid fa-magnifying-glass"></i> Search 1688</button>
   </form>
   <p class="src-muted">Opens 1688 in a new tab. Copy the link of any product you like and paste it into New request.</p>
  </div>
  <div class="src-panel__head"><h3>Shortcuts</h3><div class="src-chips" id="ds-1688-tabs">${['all', 'Fashion', 'Electronics', 'Home', 'Beauty', 'Factory', 'Industrial', 'Packaging'].map(cat => `<button type="button" class="btn ${cat === 'all' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="set1688Category(${jsArg(cat)})">${cat === 'all' ? 'All' : cat}</button>`).join('')}</div></div>
  <div class="hot-items-grid ds-1688-catalog" id="dropship-catalog"></div>
 </section>

 <section class="src-panel hidden" data-src-panel="calculator">
  <div class="src-two">
   <div class="src-card">
    <h3>Profit on a listing</h3>
    <div class="form-grid form-grid-2"><div class="form-group"><label class="form-label">1688 cost (₦)</label><input type="number" id="ds-calc-cost" class="form-input" value="12000" inputmode="numeric" oninput="updateDropshipCalculator()"></div><div class="form-group"><label class="form-label">Your selling price (₦)</label><input type="number" id="ds-calc-price" class="form-input" value="35000" inputmode="numeric" oninput="updateDropshipCalculator()"></div></div>
    <div class="form-grid form-grid-2"><div class="form-group"><label class="form-label">Local delivery (₦)</label><input type="number" id="ds-calc-ship" class="form-input" value="2500" inputmode="numeric" oninput="updateDropshipCalculator()"></div><div class="form-group"><label class="form-label">Marketplace fee (%)</label><input type="number" id="ds-calc-fee" class="form-input" value="3" inputmode="numeric" oninput="updateDropshipCalculator()"></div></div>
    <div class="profit-result"><span>Net profit</span><strong id="ds-calc-profit">₦0</strong><small id="ds-calc-margin">0% margin</small></div>
   </div>
   <div class="src-card">
    <h3>Sourcing charges</h3>
    <div class="ds-fee-tier-grid"><div><strong>1-10 links</strong><span>35 yuan</span></div><div><strong>11-20 links</strong><span>60 yuan</span></div><div><strong>21-40 links</strong><span>90 yuan</span></div></div>
    <div class="form-grid form-grid-2"><div class="form-group"><label class="form-label">Number of links</label><input type="number" id="ds-calc-links" class="form-input" min="1" value="1" inputmode="numeric" oninput="updateDropshipCalculator()"></div><div class="form-group"><label class="form-label">Yuan to ₦ rate</label><input type="number" id="ds-calc-yuan-rate" class="form-input" value="220" inputmode="numeric" oninput="updateDropshipCalculator()"></div></div>
    <div class="form-grid form-grid-2"><div class="form-group"><label class="form-label">Shipping per kg (USD)</label><input type="number" id="ds-calc-usd-per-kg" class="form-input" step="0.1" value="12" inputmode="decimal" oninput="updateDropshipCalculator()"></div><div class="form-group"><label class="form-label">USD to ₦ rate</label><input type="number" id="ds-calc-usd-rate" class="form-input" value="1600" inputmode="numeric" oninput="updateDropshipCalculator()"></div></div>
    <div class="form-group"><label class="form-label">Repacking (₦)</label><input type="number" id="ds-calc-repack" class="form-input" value="0" inputmode="numeric" oninput="updateDropshipCalculator()"></div>
    <div class="ds-cost-breakdown" id="ds-cost-breakdown"></div>
   </div>
  </div>
 </section>

 <section class="src-panel hidden" data-src-panel="listings">
  <div class="src-two">
   <div class="src-card">
    <h3>Sell a 1688 product on BUYSELL</h3>
    <p class="src-muted">Paste a 1688 link or the page's copied code. BUYSELL fills in the details for a listing; buyers' orders are sourced and delivered by BUYSELL.</p>
    <textarea id="ds-1688-url" class="form-textarea" rows="3" placeholder="https://detail.1688.com/offer/..."></textarea>
    <div class="form-grid form-grid-2">
     <div class="form-group"><label class="form-label">Your seller price (₦)</label><input id="ds-1688-sell-price" class="form-input" type="number" inputmode="numeric" placeholder="e.g. 35000" oninput="updateDropshipCalculator()"><small class="form-hint">Buyers see this plus BUYSELL's commission (8% below ₦300,000, 6% to ₦1M, 4% from ₦1M).</small></div>
     <div class="form-group"><label class="form-label">Quantity</label><input id="ds-1688-qty" class="form-input" type="number" min="1" value="1" inputmode="numeric"></div>
    </div>
    <div class="src-row">
     <button type="button" class="src-btn src-btn--light" onclick="extract1688Product(event)"><i class="fa-solid fa-wand-magic-sparkles"></i> Get details</button>
     <button type="button" class="src-btn src-btn--dark" onclick="publish1688Product(event)"><i class="fa-solid fa-store"></i> Publish listing</button>
     <button type="button" class="src-link-btn" onclick="addExtracted1688ToCart()">Add to request instead</button>
    </div>
    <div id="ds-1688-preview" class="ds-1688-preview"></div>
   </div>
   <div class="src-card">
    <h3>Sales</h3>
    <dl class="src-mini-stats"><div><dt>Delivered sales</dt><dd id="ds-sales">₦0</dd></div><div><dt>Orders in progress</dt><dd id="ds-pending">0</dd></div><div><dt>Products in request</dt><dd id="ds-cart-count">0</dd></div></dl>
   </div>
  </div>
  <div class="src-card src-card--flush"><div class="src-panel__head src-panel__head--padded"><h3>My 1688 listings</h3><button type="button" class="src-link-btn" onclick="loadDropshipData()"><i class="fa-solid fa-rotate"></i> Refresh</button></div><div class="overflow-x"><table class="data-table"><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th><th></th></tr></thead><tbody id="ds-imported-table"><tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No 1688 listings yet</td></tr></tbody></table></div></div>
 </section>`;
 section.querySelector('.src-tabs').addEventListener('click', event => {
  const tab = event.target.closest('[data-src-tab]');
  if (tab) switchSourcingTab(tab.dataset.srcTab);
 });
 section.addEventListener('change', handleSourcingItemEdit);
}

function switchSourcingTab(tab = 'request') {
 activeSourcingTab = tab;
 const section = document.getElementById('ds-dropshipping');
 if (!section) return;
 section.querySelectorAll('[data-src-tab]').forEach(button => {
  const active = button.dataset.srcTab === tab;
  button.classList.toggle('active', active);
  button.setAttribute('aria-selected', String(active));
 });
 section.querySelectorAll('[data-src-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.srcPanel !== tab));
 if (tab === 'requests') loadSellerDropshipUpdates();
 if (tab === 'find') renderDropshipCatalog();
}

// Adds parsed rows to the request list, skipping links already in it.
function addSourcingRows(rows = []) {
 const known = new Set(source1688Cart.map(item => (item.url || item.title || '').toLowerCase()));
 const fresh = rows.filter(row => {
  const key = (row.url || row.title || '').toLowerCase();
  if (!key || known.has(key)) return false;
  known.add(key);
  return true;
 });
 source1688Cart = [...source1688Cart, ...fresh].slice(0, 60);
 appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
 render1688Cart();
 fresh.slice(0, 6).forEach(enrichSourcingItem);
 return fresh.length;
}

function addSourcingLinks() {
 const input = document.getElementById('src-links');
 const rows = String(input?.value || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, index) => {
  const url = line.match(/https?:\/\/[^\s,]+/)?.[0];
  if (!url) return null;
  const qty = Number(line.slice(line.indexOf(url) + url.length).match(/\d+/)?.[0] || 1);
  return normalize1688BulkRow({ url, quantity: qty }, source1688Cart.length + index);
 }).filter(Boolean);
 if (!rows.length) { toast('No links found', 'Paste at least one 1688 product link.', 'warn'); return; }
 const added = addSourcingRows(rows);
 if (input) input.value = '';
 toast(added ? 'Added to your request' : 'Already in your request', added ? `${added} product${added === 1 ? '' : 's'} added.` : 'Those links are already listed.', added ? 'success' : 'info');
}

// Fills in the title and picture from 1688 when the extractor can reach it.
async function enrichSourcingItem(item) {
 if (!item?.url || item.enriched || !/1688\.com/i.test(item.url)) return;
 item.enriched = true;
 try {
  const result = await callEdge('extract-1688-product', { url: item.url });
  const product = result?.product || {};
  const target = source1688Cart.find(entry => entry.url === item.url);
  if (!target) return;
  if (product.title && /^1688 product/.test(target.title || '')) target.title = target.name = product.title;
  if (product.image && !target.imageFromSeller) target.image = product.image;
  if (product.price) target.price = product.price;
  if (product.moq) target.moq = product.moq;
  if (product.supplier) target.supplier = product.supplier;
  appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
  render1688Cart();
 } catch (_) {}
}

function handleSourcingItemEdit(event) {
 const field = event.target.closest('[data-src-item]');
 if (!field) return;
 const item = source1688Cart[Number(field.dataset.srcItem)];
 if (!item) return;
 const key = field.dataset.srcField;
 item[key] = key === 'quantity' ? Math.max(1, Math.min(100000, Number(field.value) || 1)) : field.value.trim().slice(0, 300);
 if (key === 'title') item.name = item.title;
 appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
 render1688Cart();
}

function render1688Cart() {
 const list = document.getElementById('ds-1688-cart');
 const count = document.getElementById('ds-cart-count');
 if (count) count.textContent = source1688Cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
 const linkInput = document.getElementById('ds-calc-links');
 if (linkInput) linkInput.value = Math.max(1, source1688Cart.length);
 updateDropshipCalculator();
 if (!list) return;
 if (!source1688Cart.length) {
  list.innerHTML = '<div class="src-empty"><i class="fa-solid fa-box-open"></i><span>No products yet. Paste 1688 links above.</span></div>';
  return;
 }
 const placeholder = 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=200&q=60';
 list.innerHTML = `<div class="src-items__head"><strong>${source1688Cart.length} product${source1688Cart.length === 1 ? '' : 's'} in this request</strong></div>`
  + source1688Cart.map((item, index) => `<div class="src-item">
   <img src="${escAttr(item.image || placeholder)}" alt="" loading="lazy">
   <div class="src-item__body">
    <input class="src-item__title" data-src-item="${index}" data-src-field="title" value="${escAttr(item.title || '')}" aria-label="Product name">
    <a href="${escAttr(sanitizeUrl(item.url || '#'))}" target="_blank" rel="noopener" class="src-item__link">${escHtml((item.url || '').replace(/^https?:\/\//, '').slice(0, 60) || 'No link')}</a>
    <div class="src-item__fields">
     <label>Qty <input type="number" min="1" data-src-item="${index}" data-src-field="quantity" value="${Number(item.quantity || 1)}"></label>
     <label class="src-item__variant">Colour / size <input data-src-item="${index}" data-src-field="variant" value="${escAttr(item.variant || '')}" placeholder="e.g. Black, 42"></label>
    </div>
    ${item.price && !/to confirm|on request/i.test(item.price) ? `<span class="src-item__price">1688 price: ${escHtml(item.price)}</span>` : ''}
   </div>
   <button type="button" class="src-item__remove" onclick="remove1688CartItem(${index})" aria-label="Remove ${escAttr(item.title || 'product')}"><i class="fa-solid fa-xmark"></i></button>
  </div>`).join('');
}

function handle1688BulkCsv(input) {
 const file = input?.files?.[0];
 if (!file) return;
 const reader = new FileReader();
 reader.onload = () => {
  const added = addSourcingRows(parse1688BulkText(reader.result || ''));
  toast('CSV added', `${added} product${added === 1 ? '' : 's'} added to your request.`, added ? 'success' : 'info');
  input.value = '';
 };
 reader.onerror = () => toast('CSV error', 'Could not read that file.', 'error');
 reader.readAsText(file);
}

function sourcingEstimate() {
 const value = id => parseFloat(document.getElementById(id)?.value) || 0;
 const links = Math.max(1, source1688Cart.length);
 const linkChargeYuan = get1688LinkChargeYuan(links);
 const linkCharge = linkChargeYuan * value('ds-calc-yuan-rate');
 const kg = Math.max(1, value('ds-calc-kg') || 1);
 const shipping = kg * value('ds-calc-usd-per-kg') * value('ds-calc-usd-rate');
 const repacking = value('ds-calc-repack');
 return {
  links, link_charge_yuan: linkChargeYuan, link_charge_ngn: Math.round(linkCharge), shipping_kg: kg,
  usd_per_kg: value('ds-calc-usd-per-kg'), usd_rate: value('ds-calc-usd-rate'), yuan_rate: value('ds-calc-yuan-rate'),
  shipping_ngn: Math.round(shipping), repacking_ngn: Math.round(repacking), total_ngn: Math.round(linkCharge + shipping + repacking),
 };
}

function renderSourcingEstimate() {
 const box = document.getElementById('src-estimate');
 if (!box) return;
 const estimate = sourcingEstimate();
 box.innerHTML = `
  <div><span>Sourcing charge (${estimate.links} link${estimate.links === 1 ? '' : 's'})</span><strong>${fmtN(estimate.link_charge_ngn)}</strong></div>
  <div><span>Shipping, ${estimate.shipping_kg} kg</span><strong>${fmtN(estimate.shipping_ngn)}</strong></div>
  ${estimate.repacking_ngn ? `<div><span>Repacking</span><strong>${fmtN(estimate.repacking_ngn)}</strong></div>` : ''}
  <div class="src-estimate__total"><span>Estimated service cost</span><strong>${fmtN(estimate.total_ngn)}</strong></div>
  <small>Plus the products' own 1688 prices, confirmed in your quote.</small>`;
}
function build1688SearchUrl(query, mode = '1688 Search') {
 const term = String(query || '').trim() || 'wholesale';
 if (mode === 'Factories') return 'https://mind.1688.com/1688pc/pc-home/r3Dc8JjQaK4BfAz5xyw7/index.html?wh_pha=true&wh_pid=3650667';
 if (mode === 'Industrial') return query.trim() ? `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeURIComponent(`${term} industrial`)}` : 'https://mind.1688.com/1688pc/pc-home/wkjhxWbz6dfhkixKdyrW/index.html?wh_pha=true&wh_pid=3590995';
 return `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeURIComponent(term)}`;
}

function open1688Search(event) {
 event?.preventDefault();
 window.open(build1688SearchUrl(document.getElementById('ds-1688-search')?.value || '', document.getElementById('ds-1688-search-mode')?.value || '1688 Search'), '_blank', 'noopener');
}

function set1688Category(category = 'all') {
 active1688Category = category;
 renderDropshipCatalog();
}

function renderDropshipCatalog() {
 const grid = document.getElementById('dropship-catalog');
 if (!grid) return;
 document.querySelectorAll('#ds-1688-tabs .btn').forEach(btn => {
  const isActive = btn.textContent.trim() === (active1688Category === 'all' ? 'All' : active1688Category);
  btn.classList.toggle('btn-primary', isActive);
  btn.classList.toggle('btn-outline', !isActive);
 });
 const items = source1688Catalog.filter(item => active1688Category === 'all' || item.category === active1688Category);
 grid.innerHTML = items.map(p => `<div class="hot-item dropship-product-card ds-1688-card"><img src="${escAttr(p.image)}" alt="${escAttr(p.title)}" loading="lazy"><div class="hot-item-body"><span class="badge badge-green ds-1688-category">${escHtml(p.category)}</span><div class="font-600 text-sm ds-1688-title">${escHtml(p.title)}</div><div class="text-xs color-text3 mt-1">${escHtml(p.supplier)} - ${escHtml(p.moq)}</div><div class="dropship-price-row"><span>${escHtml(p.price)}</span><strong>1688</strong></div><div class="tag-row">${p.tags.map(tag => `<span class="badge badge-gray">${escHtml(tag)}</span>`).join('')}</div><div class="ds-1688-card-actions"><a class="btn btn-outline btn-sm" href="${escAttr(p.url)}" target="_blank" rel="noopener"><i class="fa-solid fa-up-right-from-square"></i> Open</a><button class="btn btn-primary btn-sm" onclick="prepare1688CatalogItem(${jsArg(p.id)})"><i class="fa-solid fa-cart-plus"></i> Use</button></div></div></div>`).join('');
}

function readMatch(text, pattern) {
 const match = String(text || '').match(pattern);
 return match ? match[1].replace(/\\u002F/g, '/').replace(/\\"/g, '"').trim() : '';
}

function normalize1688Url(value = '') {
 const text = String(value || '').trim();
 const offerId = text.match(/offer[\/=](\d+)/i)?.[1] || text.match(/offerId["'=:%20]+(\d+)/i)?.[1] || text.match(/"offerId":(\d+)/)?.[1];
 return offerId ? `https://detail.1688.com/offer/${offerId}.html` : text;
}

function extractProductDetails(raw) {
 const text = String(raw || '').trim();
 const title = readMatch(text, /"subject":"([^"]+)"/) || readMatch(text, /<title>(.*?)\s*-\s*[^<]*<\/title>/is) || readMatch(text, /<title>(.*?)<\/title>/is) || '1688 product request';
 const image = readMatch(text, /"fullPathImageURI":"([^"]+)"/) || readMatch(text, /"imageUrl":"(https?:\/\/[^"]+)"/) || readMatch(text, /(https?:\/\/cbu01\.alicdn\.com\/[^"'<\s]+?\.(?:jpg|jpeg|png|webp))/i);
 const price = readMatch(text, /"priceDisplay":"([^"]+)"/) || readMatch(text, /"originalPriceDisplay":"([^"]+)"/);
 const supplier = readMatch(text, /"companyName":"([^"]+)"/) || readMatch(text, /"loginId":"([^"]+)"/) || '1688 supplier';
 const moqAmount = readMatch(text, /"beginAmount":(\d+)/);
 return normalize1688Product({ title, name: title, image, image_url: image, price: price ? `CNY ${price}` : 'Price on request', supplier, moq: moqAmount ? `MOQ ${moqAmount}` : 'MOQ to confirm', url: normalize1688Url(text), note: 'BUYSELL sourcing team will confirm price, MOQ, supplier, and shipping before order placement.' });
}

function normalize1688Product(product = {}) {
 const title = product.title || product.name || product.subject || '1688 product request';
 const image = product.image || product.image_url || product.mainImage || 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80';
 return { id: product.id || `1688-${Date.now()}`, title, name: title, category: product.category || 'dropship', price: product.price || product.priceDisplay || 'Price on request', supplier: product.supplier || product.supplier_name || '1688 supplier', moq: product.moq || 'MOQ to confirm', variant: product.variant || '', note: product.note || '', image, url: product.url || product.link || '', quantity: Number(product.quantity || document.getElementById('ds-1688-qty')?.value || 1) || 1 };
}

function sync1688PriceFields(product = {}) {
 const sellInput = document.getElementById('ds-1688-sell-price');
 const calcPrice = document.getElementById('ds-calc-price');
 if (sellInput?.value && calcPrice) calcPrice.value = sellInput.value;
 // 1688 prices are in yuan: convert with the seller's own "Yuan to ₦ rate",
 // and leave any other price (already naira, or unknown) alone.
 const priceText = String(product.price || '');
 const cny = /CNY|RMB|¥|yuan/i.test(priceText) ? priceText.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/)?.[1] : '';
 const yuanRate = parseFloat(document.getElementById('ds-calc-yuan-rate')?.value) || 0;
 const calcCost = document.getElementById('ds-calc-cost');
 if (cny && yuanRate > 0 && calcCost) calcCost.value = Math.round(Number(cny) * yuanRate);
 updateDropshipCalculator();
}

function render1688ExtractPreview(product) {
 const el = document.getElementById('ds-1688-preview');
 if (!el) return;
 if (!product) { el.innerHTML = ''; return; }
 el.innerHTML = `<div class="ds-1688-preview-card"><img src="${escAttr(product.image || '')}" alt="${escAttr(product.title || '1688 product')}" loading="lazy"><div><h3>${escHtml(product.title || '1688 product')}</h3><div class="preview-meta"><span>${escHtml(product.price || 'Price on request')}</span><span>${escHtml(product.moq || 'MOQ to confirm')}</span><span>${escHtml(product.supplier || '1688 supplier')}</span>${product.variant ? `<span>${escHtml(product.variant)}</span>` : ''}</div><div class="flex gap-2 wrap mt-2"><button class="btn btn-primary btn-sm" onclick="publish1688Product(event)"><i class="fa-solid fa-store"></i> Publish BUYSELL Listing</button><button class="btn btn-outline btn-sm" onclick="addExtracted1688ToCart()"><i class="fa-solid fa-cart-plus"></i> Add to Cart</button>${product.url ? `<a class="btn btn-ghost btn-sm" href="${escAttr(product.url)}" target="_blank" rel="noopener">Open 1688</a>` : ''}</div></div></div>`;
}

async function extract1688Product(event) {
 if (!currentUser) { showModal('auth-modal'); return; }
 const raw = document.getElementById('ds-1688-url')?.value.trim() || '';
 if (!raw) { toast('Missing 1688 Link', 'Paste a 1688 product URL or copied page code first.', 'warn'); return; }
 const btn = event?.currentTarget;
 const oldHtml = btn?.innerHTML || '';
 if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-dark"></span> Extracting...'; }
 try {
  const looksLikeHtml = /<html|window\.context|<title|fullPathImageURI|priceDisplay/i.test(raw);
  const result = await callEdge('extract-1688-product', looksLikeHtml ? { html: raw } : { url: raw });
  extracted1688Product = normalize1688Product(result.product || extractProductDetails(raw));
  toast('1688 Details Extracted', 'Review before publishing or sending to BUYSELL.', 'success');
 } catch (err) {
  extracted1688Product = extractProductDetails(raw);
  toast('Local Extraction Used', 'The server extractor is unavailable, so BUYSELL captured the link details locally.', 'info', 6500);
 } finally {
  render1688ExtractPreview(extracted1688Product);
  sync1688PriceFields(extracted1688Product);
  if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
 }
}

function prepare1688CatalogItem(id) {
 const item = source1688Catalog.find(product => product.id === id);
 if (!item) return;
 extracted1688Product = normalize1688Product({ ...item, name: item.title, note: 'Prepared from BUYSELL 1688 access links.' });
 document.getElementById('ds-1688-url').value = item.url;
 render1688ExtractPreview(extracted1688Product);
 addExtracted1688ToCart();
}

function addExtracted1688ToCart() {
 if (!extracted1688Product) { toast('Extract First', 'Extract or choose a 1688 product before adding to cart.', 'warn'); return; }
 const qty = Math.max(1, Number(document.getElementById('ds-1688-qty')?.value || extracted1688Product.quantity || 1));
 const item = { ...extracted1688Product, quantity: qty, desired_price: Number(document.getElementById('ds-1688-sell-price')?.value || 0) };
 source1688Cart = [item, ...source1688Cart.filter(product => product.url !== item.url && product.title !== item.title)].slice(0, 20);
 appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
 render1688Cart();
 toast('Added to Sourcing Cart', 'BUYSELL can now review this 1688 item.', 'success');
}

function remove1688CartItem(index) {
 source1688Cart.splice(index, 1);
 appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
 render1688Cart();
}

function clear1688Cart() {
 source1688Cart = [];
 appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
 render1688Cart();
}

function csvCell(value = '') {
 const text = String(value ?? '');
 return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function __legacyDuplicate_parseCsvLine_5313(line = '') {
 const cells = [];
 let cell = '';
 let quoted = false;
 for (let i = 0; i < line.length; i++) {
  const ch = line[i];
  if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; continue; }
  if (ch === '"') { quoted = !quoted; continue; }
  if (ch === ',' && !quoted) { cells.push(cell.trim()); cell = ''; continue; }
  cell += ch;
 }
 cells.push(cell.trim());
 return cells;
}

function normalize1688BulkRow(row = {}, index = 0) {
 const title = row.title || row.name || row.product || `1688 product ${index + 1}`;
 const url = normalize1688Url(row.url || row.link || row.product_url || row['1688_link'] || row['1688 url'] || '');
 return normalize1688Product({
  id: row.id || `bulk-1688-${Date.now()}-${index}`,
  title,
  name: title,
  url,
  image: row.image || row.image_url || '',
  price: row.price || row.cost || 'Price to confirm',
  supplier: row.supplier || '1688 supplier',
  moq: row.moq || 'MOQ to confirm',
  variant: row.variant || row.options || '',
  note: row.note || row.notes || '',
  quantity: row.quantity || row.qty || 1
 });
}

function parse1688BulkText(text = '') {
 const lines = String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
 if (!lines.length) return [];
 const first = parseCsvLine(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, '_'));
 const hasHeader = first.some(h => ['url','link','product_url','1688_link','title','name','qty','quantity'].includes(h));
 const headers = hasHeader ? first : ['url', 'title', 'quantity', 'variant', 'note'];
 const dataLines = hasHeader ? lines.slice(1) : lines;
 return dataLines.map((line, index) => {
  const cells = parseCsvLine(line);
  const row = {};
  headers.forEach((header, i) => { row[header] = cells[i] || ''; });
  if (!hasHeader && /^https?:\/\//i.test(cells[0] || '')) {
   row.url = cells[0];
   row.title = cells[1] || `1688 product ${index + 1}`;
  }
  return normalize1688BulkRow(row, index);
 }).filter(item => item.url || item.title);
}

function save1688BulkQueue(rows = bulk1688Rows) {
 bulk1688Rows = rows.slice(0, 500);
 appStorage.setItem(DS_1688_BULK_QUEUE_KEY, JSON.stringify(bulk1688Rows));
 render1688BulkPreview();
}

function render1688BulkPreview() {
 const el = document.getElementById('ds-1688-bulk-preview');
 if (!el) return;
 if (!bulk1688Rows.length) {
  el.innerHTML = '<div class="empty-state compact"><i class="fa-solid fa-file-csv"></i><p>No bulk 1688 links queued yet.</p></div>';
  return;
 }
 el.innerHTML = `<div class="ds-1688-bulk-head"><strong>${bulk1688Rows.length} queued link${bulk1688Rows.length === 1 ? '' : 's'}</strong><button class="btn btn-ghost btn-sm" onclick="save1688BulkQueue([])">Clear Queue</button></div>
 <div class="ds-1688-bulk-list">${bulk1688Rows.slice(0, 8).map(item => `<div><strong>${escHtml(item.title)}</strong><span>Qty ${Number(item.quantity || 1)} - ${escHtml(item.url || 'No URL')}</span></div>`).join('')}${bulk1688Rows.length > 8 ? `<p class="text-xs color-text3 mt-2">+${bulk1688Rows.length - 8} more rows</p>` : ''}</div>`;
}

function addPasted1688Links() {
 const input = document.getElementById('ds-1688-bulk-paste');
 const rows = parse1688BulkText(input?.value || '');
 if (!rows.length) { toast('No Links Found', 'Paste one 1688 link per line or CSV rows first.', 'warn'); return; }
 save1688BulkQueue([...rows, ...bulk1688Rows]);
 if (input) input.value = '';
 toast('Links Queued', `${rows.length} row${rows.length === 1 ? '' : 's'} ready for cart or export.`, 'success');
}

function add1688BulkQueueToCart() {
 if (!bulk1688Rows.length) { toast('Queue Empty', 'Upload or paste 1688 links first.', 'warn'); return; }
 const merged = [...bulk1688Rows, ...source1688Cart];
 const seen = new Set();
 source1688Cart = merged.filter(item => {
  const key = `${item.url || ''}|${item.title || ''}`.toLowerCase();
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
 }).slice(0, 500);
 appStorage.setItem(DS_1688_CART_KEY, JSON.stringify(source1688Cart));
 render1688Cart();
 toast('Queue Added to Cart', 'Bulk 1688 products are ready for supplier export or BUYSELL sourcing.', 'success');
}

function downloadTextFile(filename, content, type = 'text/plain') {
 const blob = new Blob([content], { type });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url;
 a.download = filename;
 a.click();
 URL.revokeObjectURL(url);
}

function build1688ExportRows() {
 return (source1688Cart.length ? source1688Cart : bulk1688Rows).map((item, index) => ({
  no: index + 1,
  title: item.title || item.name || '',
  url: item.url || '',
  quantity: Number(item.quantity || 1),
  variant: item.variant || '',
  price: item.price || '',
  desired_price: item.desired_price || '',
  supplier: item.supplier || '',
  moq: item.moq || '',
  note: item.note || ''
 }));
}

function export1688Cart(format = 'csv') {
 const rows = build1688ExportRows();
 if (!rows.length) { toast('Nothing to Export', 'Add 1688 products to the cart or bulk queue first.', 'warn'); return; }
 const headers = ['No','Product Title','1688 URL','Quantity','Variant','1688 Price','Desired Selling Price','Supplier','MOQ','Notes'];
 const body = rows.map(row => [row.no,row.title,row.url,row.quantity,row.variant,row.price,row.desired_price,row.supplier,row.moq,row.note].map(csvCell).join(',')).join('\n');
 const csv = `${headers.map(csvCell).join(',')}\n${body}`;
 const stamp = new Date().toISOString().slice(0, 10);
 if (format === 'xls' || format === 'xlsx') {
  const htmlRows = [headers, ...rows.map(row => [row.no,row.title,row.url,row.quantity,row.variant,row.price,row.desired_price,row.supplier,row.moq,row.note])]
   .map(cells => `<tr>${cells.map(cell => `<td>${escHtml(cell)}</td>`).join('')}</tr>`).join('');
  const html = `<html><head><meta charset="utf-8"></head><body><table>${htmlRows}</table></body></html>`;
  downloadTextFile(`buysell_1688_supplier_order_${stamp}.xls`, html, 'application/vnd.ms-excel');
  toast('Excel Export Ready', 'Supplier order sheet downloaded.', 'success');
  return;
 }
 downloadTextFile(`buysell_1688_supplier_order_${stamp}.csv`, csv, 'text/csv;charset=utf-8');
 toast('CSV Export Ready', 'Supplier order CSV downloaded.', 'success');
}

function download1688BulkTemplate() {
 const template = 'title,url,quantity,variant,price,supplier,moq,note\nSample shoes,https://detail.1688.com/offer/1051231740308.html,2,Black size 40,CNY 79,Huizhou Shunbuda Shoes Co.,MOQ 1 pair,Confirm stock before ordering\n';
 downloadTextFile('buysell_1688_bulk_template.csv', template, 'text/csv;charset=utf-8');
}

async function publish1688Product(event) {
 if (!currentUser) { showModal('auth-modal'); return; }
 if (!extracted1688Product) { toast('Extract First', 'Choose or extract a 1688 product before publishing.', 'warn'); return; }
 const btn = event?.currentTarget;
 const oldHtml = btn?.innerHTML || '';
 const price = Number(document.getElementById('ds-1688-sell-price')?.value || document.getElementById('ds-calc-price')?.value || 0);
 if (!price || price < 100) { toast('Add Seller Price', 'Enter your base seller price before publishing.', 'warn'); return; }
 const productData = {
  name: extracted1688Product.title,
  // Buyers read the description, so the 1688 link and supplier name stay out
  // of it; they are saved privately with the listing (source_1688 below).
  description: `${extracted1688Product.note || ''}\n\nMOQ: ${extracted1688Product.moq}\nBUYSELL sourcing and delivery team handles confirmation, collection, shipping updates, and tracking.`,
  price,
  original_price: price,
  shipping_fee: Number(document.getElementById('ds-calc-ship')?.value || 0),
  shipping_cost: Number(document.getElementById('ds-calc-ship')?.value || 0),
  category: 'dropship',
  condition: 'new',
  location: 'BUYSELL 1688 sourcing',
  stock_quantity: 999,
  low_stock_alert: 3,
  image_url: extracted1688Product.image,
  images: extracted1688Product.image ? [extracted1688Product.image] : [],
  negotiable: true
 };
 try {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-dark"></span> Publishing...'; }
  const sourceUrl = String(extracted1688Product.url || '').trim();
  const source_1688 = /^https?:\/\//i.test(sourceUrl) ? {
   url: sourceUrl,
   supplier_name: extracted1688Product.supplier || '',
   supplier_cost: Number(document.getElementById('ds-calc-cost')?.value || 0),
   shipping_cost: productData.shipping_cost
  } : undefined;
  await callEdge('manage-product', { action: 'create', data: productData, source_1688 });
   toast('1688 Listing Published', `Buyers see ${fmtN(buyerFacingPriceForSellerPrice(price))}, including BUYSELL's ${commissionPercentForSellerPrice(price)}% commission.`, 'success');
  loadDropshipData();
  loadSellerProds();
 } catch (error) {
  toast('Publish Failed', error.message || 'Could not publish this 1688 listing.', 'error');
 } finally {
  if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
 }
}

function sourcingRef(id) {
 return String(id || '').slice(0, 6).toUpperCase();
}

function sourcingRequestItems(items = []) {
 return items.slice(0, 60).map(item => ({
  title: String(item.title || item.name || '1688 product').slice(0, 300),
  url: String(item.url || '').slice(0, 600),
  quantity: Math.max(1, Math.min(100000, Number(item.quantity || 1))),
  variant: String(item.variant || '').slice(0, 300),
  price: String(item.price || '').slice(0, 120),
  desired_price: Number(item.desired_price || 0) || null,
  image: String(item.image || '').slice(0, 600),
  supplier: String(item.supplier || '').slice(0, 200),
  moq: String(item.moq || '').slice(0, 120),
  note: String(item.note || '').slice(0, 500),
 }));
}

async function saveSourcingRequest({ items, contact, destination, note, estimate }) {
 const { data, error } = await db.from('sourcing_requests').insert({
  seller_id: currentUser.id,
  contact: String(contact || '').slice(0, 120),
  destination: String(destination || '').slice(0, 120),
  note: String(note || '').slice(0, 2000),
  items: sourcingRequestItems(items),
  link_count: items.length,
  estimate: estimate || {},
 }).select('id,created_at').single();
 if (error) throw error;
 // Telegram alert for the BUYSELL team; the notification center alerts them too.
 callEdge('order-workflow', { action: 'sourcing_alert', id: data.id }).catch(() => {});
 return data;
}

async function submit1688SourcingRequest(event) {
 if (!currentUser) { showModal('auth-modal'); return; }
 if (!source1688Cart.length) {
  toast('Add products first', 'Paste at least one 1688 link into your request.', 'warn');
  document.getElementById('src-links')?.focus();
  return;
 }
 const contact = document.getElementById('ds-1688-contact')?.value.trim() || '';
 const destination = document.getElementById('ds-1688-destination')?.value.trim() || '';
 if (!contact) { toast('Add your WhatsApp number', 'BUYSELL sends your quote there.', 'warn'); document.getElementById('ds-1688-contact')?.focus(); return; }
 if (!destination) { toast('Add a delivery city', 'Tell BUYSELL where to deliver.', 'warn'); document.getElementById('ds-1688-destination')?.focus(); return; }
 const button = event?.currentTarget || document.getElementById('src-submit');
 const oldHtml = button?.innerHTML || '';
 if (button) { button.disabled = true; button.innerHTML = '<span class="spinner-dark"></span> Sending...'; }
 try {
  const saved = await saveSourcingRequest({
   items: source1688Cart,
   contact,
   destination,
   note: document.getElementById('ds-1688-request-note')?.value.trim() || '',
   estimate: sourcingEstimate(),
  });
  toast('Request sent', `Request ${sourcingRef(saved.id)} is with BUYSELL. You'll get the quote here and on WhatsApp.`, 'success', 7000);
  clear1688Cart();
  const noteInput = document.getElementById('ds-1688-request-note');
  if (noteInput) noteInput.value = '';
  switchSourcingTab('requests');
 } catch (error) {
  toast('Request not sent', error.message || 'Please try again.', 'error', 7000);
 } finally {
  if (button) { button.disabled = false; button.innerHTML = oldHtml; }
 }
}

// "My requests": the seller's requests with a step-by-step tracker.
async function loadSellerDropshipUpdates() {
 const list = document.getElementById('ds-1688-updates');
 if (!list || !currentUser) return;
 if (!sourcingRequests.length) list.innerHTML = '<div class="src-empty"><span class="spinner"></span></div>';
 renderUnsentSourcingRequests();
 const { data, error } = await db.from('sourcing_requests')
  .select('id,status,items,link_count,contact,destination,note,estimate,quote_amount,admin_note,tracking,created_at,updated_at')
  .eq('seller_id', currentUser.id)
  .order('created_at', { ascending: false })
  .limit(50);
 if (error) {
  list.innerHTML = `<div class="src-empty"><i class="fa-solid fa-triangle-exclamation"></i><span>${escHtml(/sourcing_requests/.test(error.message || '') ? 'Sourcing requests are being set up. Please try again shortly.' : (error.message || 'Could not load your requests.'))}</span></div>`;
  return;
 }
 sourcingRequests = data || [];
 const open = sourcingRequests.filter(row => !['delivered', 'cancelled'].includes(row.status));
 const quoted = sourcingRequests.filter(row => row.status === 'quoted');
 const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
 setText('src-open-count', open.length);
 setText('src-quoted-count', quoted.length);
 const tabCount = document.getElementById('src-requests-count');
 if (tabCount) { tabCount.textContent = open.length; tabCount.classList.toggle('hidden', !open.length); }
 list.innerHTML = sourcingRequests.length
  ? sourcingRequests.map(renderSourcingRequestCard).join('')
  : '<div class="src-empty"><i class="fa-solid fa-paper-plane"></i><span>No requests yet. Send your first 1688 links from New request.</span></div>';
}

function renderSourcingRequestCard(row) {
 const items = Array.isArray(row.items) ? row.items : [];
 const cancelled = row.status === 'cancelled';
 const stepIndex = SOURCING_STEPS.findIndex(([status]) => status === row.status);
 const steps = SOURCING_STEPS.map(([status, label], index) => `<li class="${!cancelled && index < stepIndex ? 'done' : ''}${!cancelled && index === stepIndex ? ' current' : ''}"><span></span>${escHtml(label)}</li>`).join('');
 const units = items.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
 const canCancel = ['submitted', 'reviewing'].includes(row.status);
 const quote = Number(row.quote_amount) > 0 && !cancelled
  ? `<div class="src-quote"><div><span>BUYSELL quote</span><strong>${fmtN(row.quote_amount)}</strong></div><button type="button" class="src-btn src-btn--gold" onclick="askAboutSourcingQuote(${jsArg(row.id)})"><i class="fa-solid fa-comments"></i> Accept or ask</button></div>`
  : '';
 return `<article class="src-request${cancelled ? ' is-cancelled' : ''}">
  <header class="src-request__head">
   <div><strong>Request ${escHtml(sourcingRef(row.id))}</strong><span>${fmtDate(row.created_at)} · ${items.length} link${items.length === 1 ? '' : 's'}, ${units} item${units === 1 ? '' : 's'} · ${escHtml(row.destination || 'Nigeria')}</span></div>
   <span class="src-status src-status--${escAttr(row.status)}">${escHtml(SOURCING_STATUS_LABELS[row.status] || row.status)}</span>
  </header>
  ${cancelled ? '' : `<ol class="src-track">${steps}</ol>`}
  ${quote}
  ${row.admin_note ? `<p class="src-request__note"><i class="fa-solid fa-message"></i> ${escHtml(row.admin_note)}</p>` : ''}
  ${row.tracking ? `<p class="src-request__note"><i class="fa-solid fa-truck-fast"></i> ${escHtml(row.tracking)}</p>` : ''}
  <details class="src-request__items"><summary>Products in this request</summary><ul>${items.map(item => `<li><span>${escHtml(item.title || '1688 product')}${item.variant ? ` · ${escHtml(item.variant)}` : ''}</span><b>×${Number(item.quantity || 1)}</b>${item.url ? `<a href="${escAttr(sanitizeUrl(item.url))}" target="_blank" rel="noopener" aria-label="Open on 1688"><i class="fa-solid fa-up-right-from-square"></i></a>` : ''}</li>`).join('')}</ul></details>
  <footer class="src-request__actions">
   <button type="button" class="src-link-btn" onclick="askAboutSourcingQuote(${jsArg(row.id)})"><i class="fa-solid fa-comments"></i> Chat about this</button>
   ${canCancel ? `<button type="button" class="src-link-btn src-link-btn--danger" onclick="cancelSourcingRequest(${jsArg(row.id)})"><i class="fa-solid fa-xmark"></i> Cancel request</button>` : ''}
  </footer>
 </article>`;
}

async function askAboutSourcingQuote(id) {
 const row = sourcingRequests.find(entry => entry.id === id);
 await openDropshipSupportChat();
 const input = document.getElementById('msg-input');
 if (input && row) {
  input.value = row.status === 'quoted'
   ? `Hello BUYSELL, I accept the quote of ${fmtN(row.quote_amount)} for 1688 request ${sourcingRef(id)}. How do I pay?`
   : `Hello BUYSELL, I have a question about 1688 request ${sourcingRef(id)}.`;
  input.dispatchEvent(new Event('input'));
 }
}

async function cancelSourcingRequest(id) {
 if (!confirm(`Cancel request ${sourcingRef(id)}?`)) return;
 const { error } = await db.from('sourcing_requests').update({ status: 'cancelled' }).eq('id', id).select('id').single();
 if (error) { toast('Could not cancel', 'BUYSELL may already have quoted it. Chat with sourcing instead.', 'error'); return; }
 toast('Request cancelled', `Request ${sourcingRef(id)} was cancelled.`, 'info');
 loadSellerDropshipUpdates();
}

// Requests that only reached this browser before sourcing requests had a table.
function renderUnsentSourcingRequests() {
 const box = document.getElementById('src-local-unsent');
 if (!box) return;
 const unsent = readStoredJson('bs_1688_sourcing_requests', []).filter(row => Array.isArray(row.items) && row.items.length);
 box.innerHTML = unsent.length
  ? `<div class="src-alert"><i class="fa-solid fa-circle-exclamation"></i><div><strong>${unsent.length} earlier request${unsent.length === 1 ? ' was' : 's were'} never sent</strong><span>A fault kept ${unsent.length === 1 ? 'it' : 'them'} on this device only. Send ${unsent.length === 1 ? 'it' : 'them'} to BUYSELL now.</span></div><button type="button" class="src-btn src-btn--dark" onclick="sendUnsentSourcingRequests(event)">Send now</button></div>`
  : '';
}

async function sendUnsentSourcingRequests(event) {
 const button = event?.currentTarget;
 if (button) { button.disabled = true; button.textContent = 'Sending...'; }
 const unsent = readStoredJson('bs_1688_sourcing_requests', []);
 const remaining = [];
 let sent = 0;
 for (const row of unsent) {
  if (!Array.isArray(row.items) || !row.items.length) continue;
  try {
   await saveSourcingRequest({
    items: row.items,
    contact: row.contact || currentUser.profile?.whatsapp || currentUser.email || '',
    destination: row.destination || 'Nigeria',
    note: `Sent again from this device (first tried ${fmtDate(row.created_at)}).`,
    estimate: {},
   });
   sent += 1;
  } catch (_) {
   remaining.push(row);
  }
 }
 appStorage.setItem('bs_1688_sourcing_requests', JSON.stringify(remaining));
 toast(sent ? 'Requests sent' : 'Not sent', sent ? `${sent} request${sent === 1 ? '' : 's'} sent to BUYSELL.` : 'Please try again shortly.', sent ? 'success' : 'error');
 loadSellerDropshipUpdates();
}

// ---------- Admin: 1688 requests ----------
const ADMIN_SOURCING_STATUSES = SOURCING_STEPS.map(([status]) => status).concat('cancelled');
let adminSourcingFilter = 'open';

async function loadAdminDropshipRequests() {
 const lists = getActiveAdminElements('admin-dropship-requests-list');
 if (!lists.length) return;
 lists.forEach(el => { el.innerHTML = '<div class="skeleton" style="height:120px;border-radius:12px"></div>'; });
 const { data, error } = await db.from('sourcing_requests')
  .select('id,seller_id,status,items,link_count,contact,destination,note,estimate,quote_amount,admin_note,tracking,created_at,updated_at')
  .order('created_at', { ascending: false })
  .limit(150);
 if (error) {
  const msg = escHtml(error.message || 'Could not load 1688 requests.');
  lists.forEach(el => { el.innerHTML = `<div class="empty-state compact"><i class="fa-solid fa-triangle-exclamation"></i><p>${msg}</p></div>`; });
  return;
 }
 const rows = data || [];
 const sellers = await getProfilesByIds(rows.map(row => row.seller_id));
 window.__adminDropshipRequests = rows.map(row => ({ ...row, seller: sellers[row.seller_id] || {} }));
 renderAdminDropshipRequests();
}

function renderAdminDropshipRequests() {
 const rows = window.__adminDropshipRequests || [];
 const filters = [['open', 'Open'], ['submitted', 'New'], ['quoted', 'Quoted'], ['in_progress', 'In progress'], ['done', 'Done'], ['all', 'All']];
 const visible = rows.filter(row => {
  if (adminSourcingFilter === 'all') return true;
  if (adminSourcingFilter === 'open') return !['delivered', 'cancelled'].includes(row.status);
  if (adminSourcingFilter === 'in_progress') return ['paid', 'ordered', 'at_warehouse', 'in_transit'].includes(row.status);
  if (adminSourcingFilter === 'done') return ['delivered', 'cancelled'].includes(row.status);
  return row.status === adminSourcingFilter;
 });
 const count = key => rows.filter(row => (key === 'open' ? !['delivered', 'cancelled'].includes(row.status) : key === 'submitted' ? row.status === 'submitted' : false)).length;
 const head = `<div class="src-admin-filters">${filters.map(([key, label]) => `<button type="button" class="${adminSourcingFilter === key ? 'active' : ''}" onclick="adminSourcingFilter=${jsArg(key)};renderAdminDropshipRequests()">${label}${['open', 'submitted'].includes(key) && count(key) ? ` <b>${count(key)}</b>` : ''}</button>`).join('')}</div>`;
 const html = head + (visible.length ? visible.map(renderAdminDropshipRequestCard).join('') : '<div class="empty-state compact"><i class="fa-solid fa-truck-ramp-box"></i><p>No 1688 requests here.</p></div>');
 getActiveAdminElements('admin-dropship-requests-list').forEach(el => { el.innerHTML = html; });
}

function renderAdminDropshipRequestCard(row = {}) {
 const id = escAttr(row.id || '');
 const items = Array.isArray(row.items) ? row.items : [];
 const seller = row.seller || {};
 const sellerName = seller.store_name || seller.name || seller.email || 'Seller';
 const phone = String(row.contact || '').replace(/[^\d+]/g, '');
 const waNumber = phone.startsWith('0') ? `234${phone.slice(1)}` : phone.replace(/^\+/, '');
 const options = ADMIN_SOURCING_STATUSES.map(status => `<option value="${status}" ${row.status === status ? 'selected' : ''}>${escHtml(SOURCING_STATUS_LABELS[status])}</option>`).join('');
 return `<article class="admin-dropship-request-card src-admin-card">
  <div class="admin-dropship-request-head">
   <div><h4>Request ${escHtml(sourcingRef(row.id))} · ${escHtml(sellerName)}</h4><p>${fmtDate(row.created_at)} · ${items.length} link${items.length === 1 ? '' : 's'} · deliver to ${escHtml(row.destination || 'Nigeria')}</p></div>
   <span class="src-status src-status--${escAttr(row.status)}">${escHtml(SOURCING_STATUS_LABELS[row.status] || row.status)}</span>
  </div>
  <ol class="src-admin-items">${items.map(item => `<li><a href="${escAttr(sanitizeUrl(item.url || '#'))}" target="_blank" rel="noopener">${escHtml(item.title || '1688 product')}</a> <b>×${Number(item.quantity || 1)}</b>${item.variant ? ` <span>${escHtml(item.variant)}</span>` : ''}${item.price ? ` <em>${escHtml(item.price)}</em>` : ''}</li>`).join('')}</ol>
  ${row.note ? `<p class="src-request__note"><i class="fa-solid fa-note-sticky"></i> ${escHtml(row.note)}</p>` : ''}
  <div class="admin-dropship-meta">
   <span><i class="fa-brands fa-whatsapp"></i> ${waNumber ? `<a href="https://wa.me/${escAttr(waNumber)}" target="_blank" rel="noopener">${escHtml(row.contact)}</a>` : escHtml(row.contact || 'No number')}</span>
   ${row.estimate?.total_ngn ? `<span><i class="fa-solid fa-calculator"></i> Seller's estimate ${fmtN(row.estimate.total_ngn)}</span>` : ''}
  </div>
  <div class="src-admin-form">
   <label>Status<select class="form-select" id="ds-admin-status-${id}">${options}</select></label>
   <label>Quote (₦)<input class="form-input" id="ds-admin-quote-${id}" type="number" min="0" inputmode="numeric" value="${row.quote_amount ?? ''}" placeholder="e.g. 250000"></label>
   <label class="src-admin-form__wide">Note to the seller<input class="form-input" id="ds-admin-message-${id}" value="${escAttr(row.admin_note || '')}" maxlength="500" placeholder="What the quote covers, what you need from them..."></label>
   <label class="src-admin-form__wide">Tracking<input class="form-input" id="ds-admin-tracking-${id}" value="${escAttr(row.tracking || '')}" maxlength="300" placeholder="Carrier and tracking number"></label>
  </div>
  <div class="flex gap-2 wrap mt-2">
   <button class="btn btn-primary btn-sm" onclick="adminUpdateDropshipRequest(${jsArg(row.id)})"><i class="fa-solid fa-floppy-disk"></i> Save & notify seller</button>
   <button class="btn btn-outline btn-sm" onclick="adminMessageDropshipper(${jsArg(row.id)})"><i class="fa-solid fa-message"></i> Chat with seller</button>
  </div>
 </article>`;
}

function getAdminDropshipInput(id, type) {
 const selector = `[id="ds-admin-${type}-${id}"]`;
 return Array.from(document.querySelectorAll(selector)).find(el => !el.closest('.adm-tab.hidden')) || document.querySelector(selector);
}

async function adminUpdateDropshipRequest(id) {
 const status = getAdminDropshipInput(id, 'status')?.value || 'reviewing';
 const quoteValue = getAdminDropshipInput(id, 'quote')?.value;
 const quote = quoteValue === '' || quoteValue === undefined ? null : Math.max(0, Number(quoteValue) || 0);
 if (status === 'quoted' && !quote) { toast('Add the quote', 'Enter the amount before marking it quoted.', 'warn'); return; }
 const { error } = await db.from('sourcing_requests').update({
  status,
  quote_amount: quote,
  admin_note: getAdminDropshipInput(id, 'message')?.value.trim() || '',
  tracking: getAdminDropshipInput(id, 'tracking')?.value.trim() || '',
 }).eq('id', id).select('id').single();
 if (error) { toast('Update failed', error.message || 'Could not update the request.', 'error'); return; }
 toast('Request updated', 'The seller has been notified.', 'success');
 loadAdminDropshipRequests();
}

function adminMessageDropshipper(id) {
 const row = (window.__adminDropshipRequests || []).find(entry => entry.id === id);
 if (!row?.seller_id) { toast('Seller missing', 'This request has no seller.', 'warn'); return; }
 const seller = row.seller || {};
 openConversation(row.seller_id, seller.store_name || seller.name || 'Seller');
 const input = document.getElementById('msg-input');
 if (input && !input.value) {
  input.value = `About your 1688 request ${sourcingRef(id)}: `;
  input.dispatchEvent(new Event('input'));
 }
}

async function importFromUrl(event) {
 await extract1688Product(event);
 if (extracted1688Product) await publish1688Product(event);
}

async function importDropshipById(id) {
 prepare1688CatalogItem(id);
 return publish1688Product();
}

async function importDropship(itemOrName, cost, price, emoji) {
 extracted1688Product = normalize1688Product(typeof itemOrName === 'object' ? itemOrName : { title: itemOrName, price: price ? fmtN(price) : 'Price on request' });
 render1688ExtractPreview(extracted1688Product);
 addExtracted1688ToCart();
}

async function loadDropshipData() {
 if (!currentUser) return;
 ensureGrowthSections();
 renderDropshipCatalog();
 render1688Cart();
 render1688BulkPreview();
 loadSellerDropshipUpdates();
  updateDropshipCalculator();
 const { data: products } = await db.from('products')
 .select('id,name,price,image_url,stock_quantity,status,created_at')
 .eq('seller_id', currentUser.id)
 .eq('category', 'dropship')
 .order('created_at', { ascending:false })
 .limit(DASHBOARD_PAGE_SIZE);
 const dropshipProducts = products || [];
 const importedEl = document.getElementById('ds-imported');
 if (importedEl) importedEl.textContent = dropshipProducts.length;
 const { data: orders } = await db.from('orders').select('id,total_amount,status,items,created_at,seller_id').eq('seller_id', currentUser.id);
 const sales = (orders || []).filter(o => o.status === 'delivered').reduce((s,o)=>s + (o.total_amount || 0), 0);
 const pending = (orders || []).filter(o => !['delivered','cancelled','refunded'].includes(o.status)).length;
 const salesEl = document.getElementById('ds-sales');
 const pendingEl = document.getElementById('ds-pending');
 if (salesEl) salesEl.textContent = fmtN(sales);
 if (pendingEl) pendingEl.textContent = pending;
 const tbody = document.getElementById('ds-imported-table');
 if (!tbody) return;
 if (!dropshipProducts.length) {
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No 1688 listings yet</td></tr>';
  return;
 }
 // Supplier links are kept out of the public listing; only the seller (and
 // admins) can read them in dropship_imports.
 const supplierLinks = {};
 const { data: imports } = await db.from('dropship_imports')
 .select('product_id,source_url')
 .eq('seller_id', currentUser.id)
 .in('product_id', dropshipProducts.map(p => p.id));
 (imports || []).forEach(row => {
  if (row.product_id && /^https?:\/\//i.test(row.source_url || '')) supplierLinks[row.product_id] = row.source_url;
 });
 tbody.innerHTML = dropshipProducts.map(p => `<tr><td><div class="flex items-center gap-2"><img src="${escAttr(p.image_url || 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=120')}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover"><div><div class="font-600 text-sm">${escHtml(p.name)}</div><div class="text-xs color-text3">BUYSELL 1688 sourcing - ${fmtDate(p.created_at)}</div></div></div></td><td class="font-bold color-green">${fmtN(p.price)}</td><td>${p.stock_quantity ?? 'N/A'}</td><td><span class="badge ${p.status === 'active' ? 'badge-green' : 'badge-gold'}">${escHtml(p.status || 'draft')}</span></td><td><button class="btn btn-outline btn-sm" onclick="editProduct(${jsArg(p.id)})"><i class="fa-solid fa-pen"></i> Edit</button>${supplierLinks[p.id] ? ` <a class="btn btn-outline btn-sm" href="${escAttr(supplierLinks[p.id])}" target="_blank" rel="noopener noreferrer" title="Only you can see this link"><i class="fa-solid fa-link"></i> Supplier link</a>` : ''}</td></tr>`).join('');
}

function rowText(row = {}) {
 return [row.request, row.delivery_name, row.delivery_address, row.status, safeStringify(row.items)].filter(Boolean).join(' ');
}

function safeStringify(value) {
 try {
  return typeof value === 'string' ? value : JSON.stringify(value || '');
 } catch {
  return '';
 }
}

function is1688Request(row = {}) {
 return /1688|dropship|sourcing/i.test(rowText(row));
}

function parseSellerIdFromRequest(row = {}) {
 const text = rowText(row);
 return row.seller_id || row.buyer_id || text.match(/seller id:\s*([a-f0-9-]{24,})/i)?.[1] || '';
}

function getDropshipRequestTitle(row = {}) {
 if (row.name) return row.name;
 const itemText = safeStringify(row.items);
 const firstTitle = itemText.match(/"title"\s*:\s*"([^"]+)"/i)?.[1] || itemText.match(/"name"\s*:\s*"([^"]+)"/i)?.[1];
 return firstTitle || row.delivery_name || '1688 sourcing request';
}

function buildDropshipRequestSummary(row = {}) {
 const text = row.request || safeStringify(row.items) || row.delivery_address || 'No request details available.';
 return String(text).slice(0, 1000);
}

async function updateRowWithColumnFallback(table, id, payload) {
 let remaining = { ...payload };
 let lastError = null;
 for (let attempt = 0; attempt < 8 && Object.keys(remaining).length; attempt++) {
  const { error } = await db.from(table).update(remaining).eq('id', id);
  if (!error) return true;
  lastError = error;
  const missing = missingColumn(error);
  if (missing && Object.prototype.hasOwnProperty.call(remaining, missing)) {
   delete remaining[missing];
   continue;
  }
  break;
 }
 throw lastError || new Error(`Could not update ${table}`);
}

async function insertMessageWithFallback(payload) {
 const variants = [
  { ...payload },
  { sender_id: payload.sender_id, receiver_id: payload.receiver_id, message: payload.content, order_id: payload.order_id, is_read: false },
  { sender_id: payload.sender_id, receiver_id: payload.receiver_id, body: payload.content, order_id: payload.order_id, is_read: false },
  { sender_id: payload.sender_id, receiver_id: payload.receiver_id, content: payload.content, is_read: false }
 ];
 let lastError = null;
 for (const base of variants) {
  let remaining = Object.fromEntries(Object.entries(base).filter(([, value]) => value !== undefined && value !== ''));
  for (let attempt = 0; attempt < 8 && Object.keys(remaining).length; attempt++) {
   const { error } = await db.from('messages').insert(remaining);
   if (!error) return true;
   lastError = error;
   const missing = missingColumn(error);
   if (missing && Object.prototype.hasOwnProperty.call(remaining, missing)) {
    delete remaining[missing];
    continue;
   }
   break;
  }
 }
 throw lastError || new Error('Could not send admin message');
}

function dropshipChatPrefill() {
 const items = (source1688Cart || []).slice(0, 4)
  .map(item => `${item.title || item.name || '1688 product'} × ${Number(item.quantity || 1)}`)
  .join(', ');
 const note = document.getElementById('ds-1688-request-note')?.value.trim();
 const lines = ['[1688 sourcing request]'];
 if (items) lines.push(`Products: ${items}${source1688Cart.length > 4 ? ` (+${source1688Cart.length - 4} more)` : ''}`);
 if (note) lines.push(`Notes: ${note}`);
 lines.push('Please help me confirm supplier availability, the final quote, and delivery timeline.');
 return lines.join('\n');
}

async function openDropshipSupportChat() {
 if (!currentUser) {
  showModal('auth-modal');
  toggleAuth('login');
  return;
 }
 await openAdminSupportChat(dropshipChatPrefill());
 chatState.metaNote = 'BUYSELL 1688 sourcing team';
 renderChatHeader();
 setMessageQuickReplies('dropship');
}

// ====================================================
// AFFILIATE
// ====================================================
function renderAffiliateSection() {
 const section = document.getElementById('ds-affiliate');
 if (!section || section.dataset.enhanced === 'true') return;
 section.dataset.enhanced = 'true';
 section.innerHTML = `
 <h1 class="dash-page-title">Affiliate & Referral</h1>
 <p class="dash-page-sub">Invite sellers, track conversions, and prepare payout-ready referral earnings.</p>
 <div class="referral-box mb-4">
 <div class="flex justify-between items-start gap-3 wrap">
 <div><h3 style="color:#fff;margin-bottom:.28rem">Refer sellers and earn \u20A61,000 each</h3><p style="color:rgba(255,255,255,.68);font-size:.84rem;max-width:620px">Share your link with business owners. You earn \u20A61,000 when a seller you refer has their first order delivered. Shoppers who join with your link get \u20A6500 off their first order.</p></div>
 <span class="badge badge-gold">First-sale reward</span>
 </div>
 <div class="referral-input-row" style="margin-top:1.25rem">
 <input type="text" id="referral-link" readonly>
 <button class="btn btn-primary" onclick="copyReferralLink()"><i class="fa-solid fa-copy"></i> Copy</button>
 <button class="btn btn-outline" onclick="shareReferralLink()" style="background:rgba(255,255,255,.08);color:#fff;border-color:rgba(255,255,255,.2)"><i class="fa-solid fa-share-nodes"></i> Share</button>
 </div>
 <div class="affiliate-share-row">
 <button onclick="shareReferralChannel('whatsapp')"><i class="fa-brands fa-whatsapp"></i> WhatsApp</button>
 <button onclick="shareReferralChannel('facebook')"><i class="fa-brands fa-facebook"></i> Facebook</button>
 <button onclick="shareReferralChannel('x')"><i class="fa-brands fa-x-twitter"></i> X</button>
 <button onclick="copyReferralMessage()"><i class="fa-solid fa-message"></i> Copy message</button>
 </div>
 </div>
 <div class="affiliate-grid mb-4">
 <div class="stat-card"><div class="stat-value color-green" id="aff-total">\u20A60</div><div class="stat-label">Total Earnings</div></div>
 <div class="stat-card"><div class="stat-value" id="aff-pending">\u20A60</div><div class="stat-label">Pending</div></div>
 <div class="stat-card"><div class="stat-value" id="aff-clicks">0</div><div class="stat-label">Sign-ups</div></div>
 <div class="stat-card"><div class="stat-value" id="aff-conversions">0</div><div class="stat-label">Rewards</div></div>
 </div>
 <div class="dash-two-col mb-4">
 <div class="card card-pad"><h3 class="mb-3">Referral Toolkit</h3><div class="affiliate-tool-list"><button onclick="copyReferralMessage()"><i class="fa-solid fa-copy"></i><span>Copy invite message</span></button><button onclick="downloadReferralQr()"><i class="fa-solid fa-qrcode"></i><span>Open QR code</span></button><button onclick="showDash('advertise')"><i class="fa-solid fa-bullhorn"></i><span>Promote your offer</span></button></div></div>
 <div class="card card-pad"><h3 class="mb-3">Payout Readiness</h3><div class="affiliate-payout-box"><div><span>Minimum payout</span><strong>\u20A65,000</strong></div><div><span>Bank account</span><strong id="aff-bank-status">Not set</strong></div></div><button class="btn btn-primary btn-full mt-3" onclick="requestAffiliatePayout()"><i class="fa-solid fa-wallet"></i> Request Affiliate Payout</button></div>
 </div>
 <div class="card card-pad mb-4"><h3 class="mb-3">External Programs</h3><div class="affiliate-program-grid">
 <div class="affiliate-program-card"><i class="fa-brands fa-amazon" style="color:#f90"></i><strong>Amazon</strong><span>Track imported product links manually.</span><button class="btn btn-outline btn-sm" onclick="connectAffiliateProgram('Amazon')">Add Program</button></div>
 <div class="affiliate-program-card"><i class="fa-solid fa-bag-shopping" style="color:var(--green)"></i><strong>Jumia</strong><span>Save marketplace affiliate links.</span><button class="btn btn-outline btn-sm" onclick="connectAffiliateProgram('Jumia')">Add Program</button></div>
 <div class="affiliate-program-card"><i class="fa-brands fa-ebay" style="color:#0064d2"></i><strong>eBay</strong><span>Useful for gadget resellers.</span><button class="btn btn-outline btn-sm" onclick="connectAffiliateProgram('eBay')">Add Program</button></div>
 <div class="affiliate-program-card"><i class="fa-solid fa-link" style="color:var(--purple)"></i><strong>Custom</strong><span>Add any brand or partner link.</span><button class="btn btn-outline btn-sm" onclick="connectAffiliateProgram('Custom')">Add Link</button></div>
 </div></div>
 <div class="card overflow-hidden"><div class="card-pad" style="border-bottom:1px solid var(--border)"><h3>Recent Earnings</h3></div><div class="overflow-x"><table class="data-table"><thead><tr><th>Date</th><th>Activity</th><th>Source</th><th>Amount</th><th>Status</th></tr></thead><tbody id="aff-table-body"><tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No earnings yet</td></tr></tbody></table></div></div>`;
}

function copyRef() {
 const link = document.getElementById('referral-link').value;
 navigator.clipboard.writeText(link).then(()=>toast('Referral Link Copied!','Earn \u20A61,000 for each seller you refer who makes a sale','success'));
}

async function __legacyDuplicate_loadFlashSaleProducts_5847() {
 if (!currentUser) {
 console.warn("Flash Sale: No current user");
 return;
 }
 
 const selectEl = document.getElementById('flash-product');
 if (!selectEl) {
 console.error("Flash Sale: Element #flash-product not found in DOM");
 return;
 }
 
 selectEl.innerHTML = '<option value="">Loading products...</option>';
 
 try {
 console.log("Fetching active products for seller:", currentUser.id);
 
 // We add a manual check for the status column to ensure it matches your DB
 const { data: products, error } = await db.from('products')
 .select('id, name, price, status')
 .eq('seller_id', currentUser.id)
 .eq('status', 'active');
 
 if (error) {
 console.error("Supabase Query Error:", error);
 throw error;
 }
 
 console.log("Products found:", products);
 
 if (!products || products.length === 0) {
 selectEl.innerHTML = '<option value="">No active products found</option>';
 return;
 }
 
 // Build options
 let options = products.map(p => 
 `<option value="${p.id}">${escHtml(p.name)} (${fmtN(p.price)})</option>`
 ).join('');
 
 selectEl.innerHTML = '<option value="">Select a product...</option>' + options;
 
 } catch(e) {
 console.error("Critical Flash Sale Load Error:", e);
 selectEl.innerHTML = '<option value="">Load Failed (Check Console)</option>';
 toast('Error', 'Check console for DB query error', 'error');
 }
}

// The signed-in user's referral link. /ref/<code> redirects to /?ref=<code>
// (vercel.json), which handleDeepLink remembers until sign-up.
function myReferralLink() {
 const rc = currentUser?.profile?.referral_code || 'ref_' + String(currentUser?.id || '').substr(0, 8);
 return /(^|\.)buysell-marketplace\.com$/.test(window.location.hostname)
  ? `https://www.buysell-marketplace.com/ref/${encodeURIComponent(rc)}`
  : `${window.location.origin}/?ref=${encodeURIComponent(rc)}`;
}

async function loadAffiliateData() {
 if (!currentUser) return;
 ensureGrowthSections();
 document.getElementById('referral-link').value = myReferralLink();
 const bankStatus = document.getElementById('aff-bank-status');
 if (bankStatus) bankStatus.textContent = currentUser.profile?.account_number ? `${currentUser.profile.bank_name || 'Bank'} ending ${String(currentUser.profile.account_number).slice(-4)}` : 'Not set';
 let refs = [];
 const { data, error } = await db.from('referrals')
 .select('id,referrer_id,source,amount,paid,created_at')
 .eq('referrer_id', currentUser.id)
 .order('created_at', { ascending:false })
 .limit(DASHBOARD_PAGE_SIZE);
 if (!error) refs = data || [];
 const earned = (refs||[]).filter(r=>r.paid).reduce((s,r)=>s+(Number(r.amount)||0),0);
 const pending = (refs||[]).filter(r=>!r.paid).reduce((s,r)=>s+(Number(r.amount)||0),0);
 document.getElementById('aff-total').textContent = fmtN(earned);
 document.getElementById('aff-pending').textContent = fmtN(pending);
 document.getElementById('aff-conversions').textContent = (refs||[]).length;
 // People who signed up with this user's link (migration 20261222080000).
 db.rpc('buysell_my_referral_signups').then(({ data, error: signupError }) => {
  const el = document.getElementById('aff-clicks');
  if (el) el.textContent = signupError ? '-' : fmtNum(Number(data) || 0);
 });
 const tbody = document.getElementById('aff-table-body');
 if (!refs?.length) { tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text3)">No earnings yet. Share your referral link!</td></tr>'; return; }
 const referralSource = source => ({ seller_first_sale: "Seller's first sale", seller_activation: 'Seller store activated' })[source] || source || 'Referral link';
 tbody.innerHTML = refs.map(r=>`<tr><td>${fmtDate(r.created_at)}</td><td>Seller Referral</td><td>${escHtml(referralSource(r.source))}</td><td class="font-bold color-green">${fmtN(Number(r.amount)||0)}</td><td><span class="badge ${r.paid?'badge-green':'badge-gold'}">${r.paid?'Paid':'Pending'}</span></td></tr>`).join('');
}

function getReferralMessage() {
 const link = document.getElementById('referral-link')?.value || '';
 return `Open your seller store on BUYSELL Nigeria, or shop and get \u20A6500 off your first order of \u20A62,000 or more. Use my link: ${link}`;
}

// Counted shares of the user's own link on this device. The referral page
// shows real sign-ups instead (buysell_my_referral_signups).
function bumpAffiliateClick() {
 if (!currentUser) return;
 const key = `bs_aff_clicks_${currentUser.id}`;
 appStorage.setItem(key, String(Number(appStorage.getItem(key) || '0') + 1));
}

function shareReferralLink() {
 const link = document.getElementById('referral-link')?.value || '';
 bumpAffiliateClick();
 if (navigator.share) navigator.share({ title: 'Join BUYSELL Nigeria', text: 'Open your seller store on BUYSELL Nigeria.', url: link }).catch(()=>{});
 else copyReferralLink();
}

function shareReferralChannel(channel) {
 const link = document.getElementById('referral-link')?.value || '';
 const text = encodeURIComponent(getReferralMessage());
 bumpAffiliateClick();
 const urls = {
 whatsapp: `https://wa.me/?text=${text}`,
 facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`,
 x: `https://twitter.com/intent/tweet?text=${text}`
 };
 window.open(urls[channel], '_blank', 'noopener,noreferrer');
}

function copyReferralMessage() {
 navigator.clipboard.writeText(getReferralMessage()).then(() => toast('Invite Message Copied', 'Paste it on WhatsApp, Facebook, or SMS.', 'success'));
}

function downloadReferralQr() {
 const link = encodeURIComponent(document.getElementById('referral-link')?.value || '');
 bumpAffiliateClick();
 window.open(`https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${link}`, '_blank', 'noopener,noreferrer');
}

function connectAffiliateProgram(name) {
 const url = prompt(`Paste your ${name} affiliate link or program URL:`);
 if (!url) return;
 const programs = JSON.parse(appStorage.getItem('bs_affiliate_programs') || '[]');
 programs.push({ name, url, created_at: new Date().toISOString() });
 appStorage.setItem('bs_affiliate_programs', JSON.stringify(programs));
 toast(`${name} Added`, 'Program link saved on this device.', 'success');
}

function requestAffiliatePayout() {
 const pending = parseFloat((document.getElementById('aff-pending')?.textContent || '0').replace(/[^\d.]/g,'')) || 0;
 
 // REMOVED: Legacy account_number validation block to allow platform-managed payout processing
 if (pending < 5000) { 
 toast('Not Ready Yet', 'Minimum affiliate payout is \u20A65,000.', 'warn'); 
 return; 
 }
 
 const wdAmountInput = document.getElementById('wd-amount');
 if (wdAmountInput) wdAmountInput.value = pending;
 
 showDash('withdrawals');
 toast('Payout Prepared', 'Review and submit your payout processing request.', 'info');
}

async function loadWithdrawalHistory() {
 if (!currentUser) return;
 const { data: wds } = await db.from('withdrawals')
 .select('id,amount,status,created_at')
 .eq('seller_id', sellerStoreId())
 .order('created_at',{ascending:false})
 .limit(DASHBOARD_PAGE_SIZE);
 const tbody = document.getElementById('wd-history');
 if (!wds?.length) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:2rem;color:var(--text3)">No withdrawals yet</td></tr>'; return; }
 const totalPaid = wds.filter(w=>w.status==='paid').reduce((s,w)=>s+w.amount,0);
 const pendingAmt = wds.filter(w=>w.status==='pending').reduce((s,w)=>s+w.amount,0);
 document.getElementById('wd-pending').textContent = fmtN(pendingAmt);
 document.getElementById('wd-total').textContent = fmtN(totalPaid);
 tbody.innerHTML = wds.map(w=>`<tr><td>${fmtDate(w.created_at)}</td><td class="font-bold">${fmtN(w.amount)}</td><td><span class="badge ${w.status==='paid'?'badge-green':w.status==='rejected'?'badge-red':'badge-gold'}">${w.status}</span></td><td class="text-xs color-text3">${w.id?.substr(0,8)||' - '}</td></tr>`).join('');
}

// ====================================================
// DISPUTES
// ====================================================
let disputeOrderId = null;
function openDisputeModal(orderId) {
 disputeOrderId = orderId;
 document.getElementById('dispute-order-id').textContent = orderId;
 document.getElementById('dispute-type').value = '';
 document.getElementById('dispute-desc').value = '';
 showModal('dispute-modal');
}

async function submitDisputeDirect(orderId, type, desc) {
 if (!currentUser || !orderId) throw new Error('Order not found for this dispute.');
 const { data: order } = await db.from('orders').select('id,buyer_id,seller_id,status').eq('id', orderId).maybeSingle();
 if (!order) throw new Error('Could not find this order.');
 if (order.buyer_id !== currentUser.id && order.seller_id !== currentUser.id && !isAdmin()) {
 throw new Error('You can only file a dispute for your own order.');
 }
 const base = {
 order_id: orderId,
 buyer_id: order.buyer_id || currentUser.id,
 seller_id: order.seller_id || null,
 status: 'open'
 };
 const attempts = [
 { ...base, dispute_type: type, description: desc },
 { ...base, dispute_type: type, message: desc },
 { ...base, issue_type: type, details: desc },
 { ...base, type, message: desc },
 { ...base, reason: type, note: desc },
 { order_id: orderId, user_id: currentUser.id, dispute_type: type, message: desc, status: 'open' },
 { order_id: orderId, user_id: currentUser.id, type, status: 'open' }
 ];
 let lastError = null;
 for (const row of attempts) {
 const cleanRow = { ...row };
 for (let i = 0; i < 8; i++) {
 const { error } = await db.from('disputes').insert(cleanRow);
 if (!error) return;
 lastError = error;
 
 // FIXED: Pointed to your actual global function string parser
 const missing = missingColumn(error);
 const msg = (error.message || '').toLowerCase();
 
 // Intercept either column discrepancies or strict schema cache mismatches safely
 if (!missing || (!msg.includes('column') && !msg.includes('schema cache')) || !(missing in cleanRow)) break;
 delete cleanRow[missing];
 }
 }
 throw lastError || new Error('Could not file dispute.');
}

async function submitDispute() {
 const type = document.getElementById('dispute-type').value;
 const desc = document.getElementById('dispute-desc').value.trim();
 if (!type || !desc) { toast('Please fill all fields','','warn'); return; }
 try {
 try {
 await callEdge('submit-dispute', {
 order_id: disputeOrderId,
 dispute_type: type,
 description: desc
 });
 } catch (edgeError) {
 console.warn('submit-dispute function failed, using direct insert:', edgeError);
 await submitDisputeDirect(disputeOrderId, type, desc);
 }
 } catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Dispute Filed', 'Admin will review within 24hrs', 'success');
 closeModal('dispute-modal');
}

// ====================================================
// SUPER ADMIN - full gated panel
// ====================================================
let _adminSellersCache = [];
let _adminRevenueChart = null;

function isAdmin() {
 // Both email AND database role must match - prevents email spoofing
 return isAdminEmail();
}

function guardAdminPanel() {
 const guard = document.getElementById('admin-guard');
 const content = document.getElementById('admin-content');
 if (!isAdmin()) {
 guard?.classList.remove('hidden');
 content?.classList.add('hidden');
 return false;
 }
 guard?.classList.add('hidden');
 content?.classList.remove('hidden');
 return true;
}

// ====================================================
// ADMIN BRANDING
// ====================================================
let tempLogoFile = null;

function previewAdminLogo(input) {
 if (input.files && input.files[0]) {
 tempLogoFile = input.files[0];
 const reader = new FileReader();
 reader.onload = function(e) {
 const previewContainer = getActiveAdminElement('logo-preview-container');
 const previewImage = getActiveAdminElement('logo-preview-img');
 const uploadZone = getActiveAdminElement('logo-zone');
 previewContainer?.classList.remove('hidden');
 if (previewImage) previewImage.src = e.target.result;
 uploadZone?.classList.add('has-file');
 const uploadLabel = uploadZone?.querySelector('.upload-label');
 if (uploadLabel) uploadLabel.textContent = tempLogoFile.name;
 }
 reader.readAsDataURL(tempLogoFile);
 }
}

async function saveAdminLogo() {
 if (!tempLogoFile) return toast('No file selected', 'Please choose an image first', 'warn');
 if (!isAdmin()) return toast('Access Denied', '', 'error');

 const btn = getActiveAdminElement('save-logo-btn');
 if (!btn) return;
 btn.disabled = true; 
 btn.innerHTML = '<span class="spinner"></span> Saving...';

 try {
 // 1. Upload to Supabase (using your existing 'uploads' bucket)
 const ext = safeFileExt(tempLogoFile.name, 'png');
 const path = `branding/${currentUser.id}/logo_${Date.now()}.${ext}`;

 const { error: upErr, data } = await db.storage.from('uploads').upload(path, tempLogoFile, { contentType: tempLogoFile.type, upsert: false });
 if (upErr) throw upErr;
 
 // 2. Get Public URL
 const { data: pubData } = db.storage.from('uploads').getPublicUrl(path);
 const logoUrl = pubData.publicUrl;

 // 3. Save to browser storage so it persists instantly for all page reloads
 // (In a full scale app, you'd also save this to a 'site_settings' table in Supabase)
 appStorage.setItem('buysell_custom_logo', logoUrl);
 
 // 4. Apply globally to the DOM right now
 applySiteLogo(logoUrl);
 
 toast('Logo Updated! ', 'Your new branding is live', 'success');
 } catch(e) {
 console.error("Logo upload error:", e);
 toast('Upload Failed', 'Check your Supabase storage permissions', 'error');
 } finally {
 btn.disabled = false; 
 btn.innerHTML = '<i class="fa-solid fa-save"></i> Save & Apply Logo';
 }
}

// Function to hunt down every logo element and replace it with the image
const PLATFORM_BRAND_ASSETS = Object.freeze({
 light: '/brand/svg/buysell_primary_light.svg',
 transparent: '/brand/svg/buysell_transparent_color.svg',
 dark: '/brand/svg/buysell_primary_dark.svg',
 green: '/brand/svg/buysell_reverse_green.svg',
 icon: '/brand/svg/buysell_icon_transparent.svg',
});

function makePlatformBrandImage(variant = 'light', className = '') {
 const image = document.createElement('img');
 const isIcon = variant === 'icon';
 image.src = PLATFORM_BRAND_ASSETS[variant] || PLATFORM_BRAND_ASSETS.light;
 image.alt = 'BUYSELL Nigeria';
 image.width = isIcon ? 512 : 1200;
 image.height = isIcon ? 512 : 420;
 image.decoding = 'async';
 image.dataset.platformBrandLogo = 'true';
 image.className = `platform-brand-asset platform-brand-asset--${variant} ${className}`.trim();
 return image;
}

function setPlatformWordmark(target, variant = 'light') {
 if (!target || target.dataset.platformBrandVariant === variant) return;
 target.replaceChildren(makePlatformBrandImage(variant));
 target.classList.add('platform-brand-wordmark', `platform-brand-wordmark--${variant}`);
 target.dataset.platformBrandVariant = variant;
 if (target.tagName === 'A') target.setAttribute('aria-label', 'BUYSELL Nigeria home');
}

function setPlatformIcon(target) {
 if (!target || target.dataset.platformBrandVariant === 'icon') return;
 target.replaceChildren(makePlatformBrandImage('icon'));
 target.classList.add('platform-brand-icon');
 target.dataset.platformBrandVariant = 'icon';
}

function applyPlatformBrandAssets() {
 setPlatformWordmark(document.querySelector('#main-nav .nav-brand-sm'), 'transparent');
 setPlatformWordmark(document.querySelector('#seller-dashboard .dash-sidebar-head .brand-text'), 'dark');
 setPlatformWordmark(document.querySelector('#service-provider-view .dash-sidebar-head .brand-text'), 'dark');
 setPlatformWordmark(document.querySelector('#auth-modal .auth-logo'), 'transparent');
 document.querySelectorAll('#buyer-sidebar-user-guest .brand-icon').forEach(setPlatformIcon);
 document.querySelectorAll('#terms-modal .brand-icon, #privacy-modal .brand-icon').forEach(setPlatformIcon);
}

function applySiteLogo(url) {
 if (!url) return;
 document.querySelectorAll('.brand-icon').forEach(icon => {
 // Replace the text "B" with the uploaded image
 icon.innerHTML = `<img src="${sanitizeUrl(url)}" alt="Logo" style="width:100%;height:100%;object-fit:contain;border-radius:inherit;">`;
 // Remove the green background gradient so the image looks clean
 icon.style.background = 'transparent';
 icon.style.boxShadow = 'none';
 });
 document.querySelectorAll('[data-platform-brand-logo="true"]').forEach(image => {
 image.src = sanitizeUrl(url);
 image.alt = 'Logo';
 image.style.objectFit = 'contain';
 });
}
 
function switchAdminTab(tab) {
 const adminRoot = getActiveAdminRoot();
 if (!adminRoot) return;
 // Hide all tab panels
 adminRoot.querySelectorAll('.adm-tab').forEach(p => p.classList.add('hidden'));
 // Deactivate all sidebar nav items
 adminRoot.querySelectorAll('.dash-nav-item, [data-admin-tab]').forEach(b => b.classList.remove('active'));
 // Show selected panel
 getActiveAdminElement('adm-tab-' + tab)?.classList.remove('hidden');
 // Highlight sidebar item
 adminRoot.querySelector('#ap-nav-' + tab)?.classList.add('active');
 getActiveAdminElement('atab-' + tab)?.classList.add('active');
 adminRoot.querySelectorAll('[data-admin-tab="' + tab + '"]').forEach(b => b.classList.add('active'));
 // Load data
 if (tab === 'overview') loadAdminOverview();
 if (tab === 'sellers') loadAdminSellers();
 if (tab === 'orders') loadAdminOrders();
 if (tab === 'dropship-requests') loadAdminDropshipRequests();
 if (tab === 'disputes') loadAdminDisputes();
 if (tab === 'withdrawals') loadAdminWithdrawals();
 if (tab === 'receipts') loadAdminReceipts();
 if (tab === 'broadcast') {
  loadBroadcastHistory();
  refreshBroadcastProductPreview();
 }
 if (tab === 'ai') adminAiHistory = [];
 if (tab === 'accounts') loadAdminAccounts();
 if (tab === 'kyc') loadAdminKyc();
 if (tab === 'online') loadAdminOnlineUsers();
 if (tab === 'upcoming') loadAdminUpcomingProducts();
 if (tab === 'whatsapp-listings') loadAdminWhatsAppListings();
 if (tab === 'bogo-promo') loadAdminBogoPromo();
 if (tab === 'branding') renderAdminFestiveCard(true);
}

// Festive decorations (Branding tab). One button per season switches the
// website's decorations on for every visitor; "Off" removes them. The seasons
// and their designs live in src/lib/festiveThemes.js and
// src/components/FestiveDecorations.jsx; the choice is stored in
// public.site_settings (key festive_theme), which only verified admins change.
let adminFestiveSetting = null;
let adminFestiveError = '';

function festiveAdminCardMarkup() {
 const themes = window.BuysellFestive?.FESTIVE_THEMES || [];
 const current = adminFestiveSetting?.theme || 'off';
 const liveTheme = themes.find(theme => theme.key === current);
 const options = [{ key: 'off', label: 'Off', icon: '' }, ...themes];
 const defaultMessage = liveTheme ? window.BuysellFestive.festiveMessage(liveTheme, '') : "Leave empty to use each season's own greeting.";
 const status = adminFestiveError
  ? `<span class="color-danger">${escHtml(adminFestiveError)}</span>`
  : liveTheme
   ? `<i class="fa-solid fa-circle" style="color:#16a34a;font-size:.55rem"></i> <strong>${escHtml(liveTheme.label)}</strong> decorations are live for every visitor.`
   : 'Decorations are off. Pick a season to decorate the website for everyone.';
 return `<section class="card card-pad-lg festive-admin-card" data-festive-admin-card>
  <h3 class="mb-1"><i class="fa-solid fa-gifts color-green"></i> Festive decorations</h3>
  <p class="text-xs color-text3 mb-3">Decorates the whole website for every visitor during a festive season: a greeting banner with hanging decorations and a gentle falling effect. Switch it off when the season ends.</p>
  <p class="text-sm mb-3" data-festive-status>${status}</p>
  <div class="festive-admin-grid">${options.map(option => `
   <button type="button" class="festive-admin-option${option.key === current ? ' active' : ''}" data-festive-option="${escAttr(option.key)}" onclick="adminSetFestiveTheme(${jsArg(option.key)})" aria-pressed="${option.key === current}">
    <span class="festive-admin-swatch ${option.key === 'off' ? 'festive-admin-swatch--off' : `festive-banner festive-banner--${escAttr(option.key)}`}" aria-hidden="true"></span>
    <strong>${option.icon ? `${option.icon} ` : ''}${escHtml(option.label)}</strong>
    ${option.key === current ? `<small>${option.key === 'off' ? 'Current' : 'Live now'}</small>` : ''}
   </button>`).join('')}
  </div>
  <div class="form-group mt-3">
   <label class="form-label">Banner message <span class="color-text3">(optional)</span></label>
   <input class="form-input" data-festive-message maxlength="160" value="${escAttr(adminFestiveSetting?.message || '')}" placeholder="${escAttr(defaultMessage)}">
   <p class="text-xs color-text3 mt-1">Saved when you pick a season. Leave it empty for the season's own greeting.</p>
  </div>
  <label class="festive-admin-toggle"><input type="checkbox" data-festive-effects ${adminFestiveSetting?.effects === false ? '' : 'checked'}> Falling effect (snow, confetti, hearts, petals or stars)</label>
 </section>`;
}

async function renderAdminFestiveCard(load = false) {
 if (!isAdmin()) return;
 if (load) {
  try {
   const { data, error } = await db.from('site_settings').select('value,updated_at').eq('key', 'festive_theme').maybeSingle();
   if (error) throw error;
   adminFestiveSetting = { ...(data?.value || { theme: 'off' }), updated_at: data?.updated_at || '' };
   adminFestiveError = '';
  } catch (error) {
   adminFestiveError = /site_settings/.test(error?.message || '')
    ? 'Festive decorations are not set up yet: run the migration 20261204020000_site_settings_festive_theme.sql.'
    : 'Could not load the festive setting.';
  }
 }
 document.querySelectorAll('[id="adm-tab-branding"]').forEach(panel => {
  const existing = panel.querySelector('[data-festive-admin-card]');
  const holder = document.createElement('div');
  holder.innerHTML = festiveAdminCardMarkup();
  if (existing) existing.replaceWith(holder.firstElementChild);
  else panel.appendChild(holder.firstElementChild);
 });
}

function festiveAdminInput(selector) {
 const nodes = [...document.querySelectorAll(selector)];
 return nodes.find(node => node.offsetParent !== null) || nodes[0] || null;
}

async function adminSetFestiveTheme(key) {
 if (!isAdmin()) return;
 const themes = window.BuysellFestive?.FESTIVE_THEMES || [];
 const theme = themes.find(item => item.key === key);
 if (key !== 'off' && !theme) return;
 const message = (festiveAdminInput('[data-festive-message]')?.value || '').trim().slice(0, 160);
 const effects = festiveAdminInput('[data-festive-effects]')?.checked !== false;
 const value = { theme: key, message: message || null, effects };
 document.querySelectorAll('[data-festive-option]').forEach(button => { button.disabled = true; });
 try {
  const { data, error } = await db.from('site_settings')
   .upsert({ key: 'festive_theme', value }, { onConflict: 'key' })
   .select('updated_at')
   .maybeSingle();
  if (error) throw error;
  adminFestiveSetting = { ...value, updated_at: data?.updated_at || new Date().toISOString() };
  adminFestiveError = '';
  window.dispatchEvent(new CustomEvent('buysell:festive-theme', { detail: adminFestiveSetting }));
  toast(
   key === 'off' ? 'Festive decorations are off' : `${theme.label} decorations are live`,
   key === 'off' ? 'The website is back to normal for everyone.' : 'Every visitor sees them on their next page load.',
   'success',
   4500,
  );
 } catch (error) {
  const notSetUp = /site_settings/.test(error?.message || '');
  toast('Could not change the decorations', notSetUp ? 'Run the migration 20261204020000_site_settings_festive_theme.sql first.' : (error?.message || 'Please try again.'), 'error', 7000);
 }
 renderAdminFestiveCard(false);
}

function whatsappListingsPanelMarkup() {
 return `<div class="whatsapp-admin-workspace">
  <section class="card card-pad-lg whatsapp-admin-card">
   <div class="flex justify-between items-start gap-3 flex-wrap mb-3">
    <div>
     <span class="admin-command-kicker"><i class="fa-brands fa-whatsapp"></i> Private collector control</span>
     <h3 class="mb-1">Approved WhatsApp groups</h3>
     <p class="text-xs color-text3">Only active group IDs are monitored. Changes reach the collector automatically within about one minute.</p>
    </div>
    <button class="btn btn-outline btn-sm" onclick="loadAdminWhatsAppListings()"><i class="fa-solid fa-rotate"></i> Refresh</button>
   </div>
   <div class="form-grid form-grid-2 whatsapp-group-form">
    <div class="form-group"><label class="form-label">Group label <span class="text-xs color-text3">Optional</span></label><input class="form-input" data-whatsapp-group-name placeholder="e.g. Abuja Fashion Sellers"></div>
    <div class="form-group"><label class="form-label">WhatsApp group ID <span class="req">*</span></label><input class="form-input" data-whatsapp-group-jid placeholder="120363…@g.us" autocomplete="off"></div>
   </div>
   <div class="flex justify-between items-center gap-2 flex-wrap">
    <p class="text-xs color-text3" style="margin:0"><i class="fa-solid fa-lock"></i> Group IDs stay private and are never shown to buyers.</p>
    <button class="btn btn-primary" onclick="adminAddWhatsAppGroup()"><i class="fa-solid fa-plus"></i> Add approved group</button>
   </div>
   <div class="whatsapp-admin-group-list" data-whatsapp-group-list><div class="text-sm color-text3">Loading approved groups...</div></div>
  </section>

  <section class="card card-pad-lg whatsapp-admin-card">
   <div class="flex justify-between items-start gap-3 flex-wrap mb-3">
    <div>
     <span class="admin-command-kicker"><i class="fa-solid fa-boxes-stacked"></i> Import review queue</span>
     <h3 class="mb-1">WhatsApp product listings</h3>
     <p class="text-xs color-text3">Buyer price is the seller’s stated amount plus BUYSELL’s commission: <strong>8%</strong> below ₦300,000, <strong>6%</strong> up to ₦1,000,000, <strong>4%</strong> above. Source prices are visible here only for review.</p>
    </div>
    <div class="flex gap-2 flex-wrap whatsapp-admin-listing-tools">
     <button class="btn btn-primary btn-sm hidden" data-whatsapp-activate-all onclick="adminActivateAllWhatsAppListings()"><i class="fa-solid fa-check-double"></i> <span>Activate all pending</span></button>
     <button class="btn btn-outline btn-sm" onclick="loadAdminWhatsAppListings()"><i class="fa-solid fa-rotate"></i> Refresh</button>
    </div>
   </div>
   <div class="whatsapp-admin-listings" data-whatsapp-listings><div class="text-sm color-text3">Loading imported listings...</div></div>
  </section>
 </div>`;
}

function ensureWhatsAppListingsAdminPanel() {
 const appendPanel = (host) => {
  if (!host || host.querySelector('[data-whatsapp-listings-panel]')) return;
  const panel = document.createElement('div');
  panel.id = 'adm-tab-whatsapp-listings';
  panel.className = 'adm-tab hidden';
  panel.dataset.whatsappListingsPanel = 'true';
  panel.innerHTML = whatsappListingsPanelMarkup();
  host.appendChild(panel);
 };

 document.querySelectorAll('#admin-content .admin-tab-bar, #ap-mobile-tabs').forEach(tabBar => {
  if (tabBar.querySelector('[data-admin-tab="whatsapp-listings"]')) return;
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'buyer-tab';
  tab.dataset.adminTab = 'whatsapp-listings';
  tab.innerHTML = '<i class="fa-brands fa-whatsapp"></i> WhatsApp';
  tab.addEventListener('click', () => switchAdminTab('whatsapp-listings'));
  tabBar.appendChild(tab);
 });

 const sellerAdmin = document.getElementById('admin-content');
 appendPanel(sellerAdmin);

 const portalOverview = document.querySelector('#admin-portal-view #adm-tab-overview');
 appendPanel(portalOverview?.parentElement);

 const sidebarNav = document.querySelector('#admin-portal-view .admin-sidebar nav');
 if (sidebarNav && !sidebarNav.querySelector('#ap-nav-whatsapp-listings')) {
  const navItem = document.createElement('a');
  navItem.href = '#';
  navItem.id = 'ap-nav-whatsapp-listings';
  navItem.className = 'dash-nav-item';
  navItem.style.cssText = 'margin-bottom:.3rem;display:flex';
  navItem.innerHTML = '<i class="fa-brands fa-whatsapp"></i> WhatsApp Listings';
  navItem.addEventListener('click', event => { event.preventDefault(); switchAdminTab('whatsapp-listings'); });
  const upcomingLink = sidebarNav.querySelector('#ap-nav-upcoming');
  upcomingLink?.insertAdjacentElement('afterend', navItem) || sidebarNav.appendChild(navItem);
 }
}

function bogoPromoPanelMarkup() {
 return `<div class="bogo-admin-workspace" data-bogo-promo-workspace>
  <section class="card card-pad-lg bogo-admin-card">
   <div class="flex justify-between items-start gap-3 flex-wrap mb-3">
    <div>
     <span class="admin-command-kicker"><i class="fa-solid fa-tags"></i> Promotions &amp; Discounts</span>
     <h3 class="mb-1">Commission-funded promotions</h3>
     <p class="text-xs color-text3">BOGO and delivery subsidies are paid from BUYSELL's commission (8%, 6% or 4% of the seller price). Each item's share is capped at its own commission.</p>
    </div>
    <span class="badge badge-gray" data-bogo-promo-status>Loading…</span>
   </div>
   <div class="bogo-admin-toggle-row">
    <div><strong>Enable commission-funded BOGO promo</strong><p class="text-xs color-text3">Buyers can choose one qualifying gift at checkout.</p></div>
    <label class="bogo-toggle" aria-label="Enable commission-funded BOGO promo"><input type="checkbox" data-bogo-promo-enabled><span></span></label>
   </div>
    <div class="form-grid form-grid-2 mt-3">
    <div class="form-group"><label class="form-label">Platform profit share for gift (%)</label><input type="number" min="0" max="8" step="0.01" inputmode="decimal" class="form-input" data-bogo-profit-share placeholder="5"><p class="text-xs color-text3 mt-1">Maximum 8%, the highest commission. Each item gives at most its own commission (8%, 6% or 4%).</p></div>
    <div class="form-group"><label class="form-label">Minimum qualifying order value (₦)</label><input type="number" min="0" step="1" inputmode="numeric" class="form-input" data-bogo-min-order placeholder="0"><p class="text-xs color-text3 mt-1">Optional customer merchandise threshold before delivery.</p></div>
    </div>
    <hr style="border:0;border-top:1px solid var(--border);margin:1.25rem 0">
    <div class="flex justify-between items-start gap-3 flex-wrap mb-2">
     <div><h3 class="mb-1"><i class="fa-solid fa-truck-fast color-green"></i> Platform-funded free shipping</h3><p class="text-xs color-text3">BUYSELL pays the courier subsidy; seller product payouts remain unchanged.</p></div>
     <span class="badge badge-gray" data-free-shipping-status>Loadingâ€¦</span>
    </div>
    <div class="bogo-admin-toggle-row">
     <div><strong>Enable platform-funded free shipping</strong><p class="text-xs color-text3">Apply a full or capped delivery subsidy at checkout.</p></div>
     <label class="bogo-toggle" aria-label="Enable platform-funded free shipping"><input type="checkbox" data-free-shipping-enabled><span></span></label>
    </div>
    <div class="form-grid form-grid-2 mt-3">
     <div class="form-group"><label class="form-label">Free-shipping mode</label><select class="form-select" data-free-shipping-mode><option value="HYBRID">Hybrid — full at threshold, capped below</option><option value="FULL_THRESHOLD">Full only after threshold</option><option value="PERCENTAGE_CAP">Percentage cap only</option></select></div>
     <div class="form-group"><label class="form-label">Platform commission share for shipping (%)</label><input type="number" min="0" max="8" step="0.01" inputmode="decimal" class="form-input" data-free-shipping-profit-share placeholder="3"><p class="text-xs color-text3 mt-1">Maximum 8% of the main item's seller price, and never more than that item's commission.</p></div>
     <div class="form-group"><label class="form-label">Minimum customer merchandise total (â‚¦)</label><input type="number" min="0" step="1" inputmode="numeric" class="form-input" data-free-shipping-min-order placeholder="100"><p class="text-xs color-text3 mt-1">Used for full threshold and hybrid modes.</p></div>
     <div class="form-group"><label class="form-label">Promotion stacking</label><label class="flex items-center gap-2 text-sm" style="min-height:42px"><input type="checkbox" data-allow-promo-stacking> Allow BOGO and free shipping together</label><p class="text-xs color-text3 mt-1">When off, selecting a BOGO gift disables the shipping subsidy.</p></div>
    </div>
   <div class="flex justify-between items-center gap-2 flex-wrap mt-2">
    <p class="text-xs color-text3" style="margin:0"><i class="fa-solid fa-shield-halved"></i> Eligibility and final amounts are recalculated on the server at payment time.</p>
     <button class="btn btn-primary" type="button" onclick="saveAdminBogoPromo()"><i class="fa-solid fa-floppy-disk"></i> Save promotion settings</button>
   </div>
  </section>
 </div>`;
}

function ensureBogoPromoAdminPanel() {
 const appendPanel = (host) => {
  if (!host || host.querySelector('[data-bogo-promo-panel]')) return;
  const panel = document.createElement('div');
  const portalHost = panel.closest?.('#admin-portal-view') || host.closest?.('#admin-portal-view');
  panel.id = portalHost ? 'adm-tab-bogo-promo-portal' : 'adm-tab-bogo-promo';
  if (portalHost) panel.dataset.adminLegacyId = 'adm-tab-bogo-promo';
  panel.className = 'adm-tab hidden';
  panel.dataset.bogoPromoPanel = 'true';
  panel.innerHTML = bogoPromoPanelMarkup();
  host.appendChild(panel);
 };

 document.querySelectorAll('#admin-content .admin-tab-bar, #ap-mobile-tabs').forEach(tabBar => {
  if (tabBar.querySelector('[data-admin-tab="bogo-promo"]')) return;
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'buyer-tab';
  tab.dataset.adminTab = 'bogo-promo';
   tab.innerHTML = '<i class="fa-solid fa-tags"></i> Promotions';
  tab.addEventListener('click', () => switchAdminTab('bogo-promo'));
  tabBar.appendChild(tab);
 });

 appendPanel(document.getElementById('admin-content'));
 const portalOverview = document.querySelector('#admin-portal-view #adm-tab-overview');
 appendPanel(portalOverview?.parentElement);

 const sidebarNav = document.querySelector('#admin-portal-view .admin-sidebar nav');
 if (sidebarNav && !sidebarNav.querySelector('#ap-nav-bogo-promo')) {
  const navItem = document.createElement('a');
  navItem.href = '#';
  navItem.id = 'ap-nav-bogo-promo';
  navItem.className = 'dash-nav-item';
  navItem.style.cssText = 'margin-bottom:.3rem;display:flex';
   navItem.innerHTML = '<i class="fa-solid fa-tags"></i> Promotions';
  navItem.addEventListener('click', event => { event.preventDefault(); switchAdminTab('bogo-promo'); });
  const whatsappLink = sidebarNav.querySelector('#ap-nav-whatsapp-listings');
  whatsappLink?.insertAdjacentElement('afterend', navItem) || sidebarNav.appendChild(navItem);
 }
}

function visibleBogoAdminInput(selector) {
 const nodes = [...document.querySelectorAll(selector)];
 return nodes.find(node => node.offsetParent !== null) || nodes[0] || null;
}

async function adminBogoPromoRequest(action, payload = {}) {
 if (!isAdmin()) throw new Error('Administrator access is required.');
 return callEdge('bogo-promo', { action, ...payload });
}

function applyAdminBogoPromoSettings(settings = {}) {
  const enabled = settings.bogo_promo_enabled === true;
  const share = bogoNumber(settings.bogo_profit_share_percent, 10);
  const minimum = bogoNumber(settings.bogo_min_order_value, 0);
  const freeShippingEnabled = settings.free_shipping_promo_enabled === true;
  const freeShippingMode = ['FULL_THRESHOLD', 'PERCENTAGE_CAP', 'HYBRID'].includes(String(settings.free_shipping_mode || '').toUpperCase())
   ? String(settings.free_shipping_mode).toUpperCase()
   : 'HYBRID';
  const freeShippingShare = bogoNumber(settings.free_shipping_profit_share_percent, 10);
  const freeShippingMinimum = bogoNumber(settings.free_shipping_min_order_value, 100);
  const stacking = settings.allow_promo_stacking === true;
  document.querySelectorAll('[data-bogo-promo-enabled]').forEach(node => { node.checked = enabled; });
  document.querySelectorAll('[data-bogo-profit-share]').forEach(node => { node.value = share; });
  document.querySelectorAll('[data-bogo-min-order]').forEach(node => { node.value = minimum; });
  document.querySelectorAll('[data-free-shipping-enabled]').forEach(node => { node.checked = freeShippingEnabled; });
  document.querySelectorAll('[data-free-shipping-mode]').forEach(node => { node.value = freeShippingMode; });
  document.querySelectorAll('[data-free-shipping-profit-share]').forEach(node => { node.value = freeShippingShare; });
  document.querySelectorAll('[data-free-shipping-min-order]').forEach(node => { node.value = freeShippingMinimum; });
  document.querySelectorAll('[data-allow-promo-stacking]').forEach(node => { node.checked = stacking; });
  document.querySelectorAll('[data-bogo-promo-status]').forEach(node => {
   node.className = `badge ${enabled ? 'badge-green' : 'badge-gray'}`;
   node.textContent = enabled ? 'Enabled' : 'Disabled';
  });
  document.querySelectorAll('[data-free-shipping-status]').forEach(node => {
   node.className = `badge ${freeShippingEnabled ? 'badge-green' : 'badge-gray'}`;
   node.textContent = freeShippingEnabled ? 'Enabled' : 'Disabled';
  });
}

async function loadAdminBogoPromo() {
  if (!isAdmin()) return;
  ensureBogoPromoAdminPanel();
  document.querySelectorAll('[data-free-shipping-status]').forEach(node => { node.className = 'badge badge-gray'; node.textContent = 'Loading...'; });
 document.querySelectorAll('[data-bogo-promo-status]').forEach(node => { node.className = 'badge badge-gray'; node.textContent = 'Loading…'; });
 try {
  const result = await adminBogoPromoRequest('admin_get_config');
  applyAdminBogoPromoSettings(result?.settings || result?.config || result || {});
 } catch (error) {
  document.querySelectorAll('[data-bogo-promo-status]').forEach(node => { node.className = 'badge badge-red'; node.textContent = 'Unavailable'; });
  toast('Could not load promotion settings', error.message || 'Please try again.', 'error');
 }
}

async function saveAdminBogoPromo() {
  const enabledInput = visibleBogoAdminInput('[data-bogo-promo-enabled]');
  const shareInput = visibleBogoAdminInput('[data-bogo-profit-share]');
  const minimumInput = visibleBogoAdminInput('[data-bogo-min-order]');
  const freeShippingEnabledInput = visibleBogoAdminInput('[data-free-shipping-enabled]');
  const freeShippingModeInput = visibleBogoAdminInput('[data-free-shipping-mode]');
  const freeShippingShareInput = visibleBogoAdminInput('[data-free-shipping-profit-share]');
  const freeShippingMinimumInput = visibleBogoAdminInput('[data-free-shipping-min-order]');
  const stackingInput = visibleBogoAdminInput('[data-allow-promo-stacking]');
  const profitShare = bogoNumber(shareInput?.value, NaN);
  const minimumOrderValue = bogoNumber(minimumInput?.value, NaN);
  const freeShippingShare = bogoNumber(freeShippingShareInput?.value, NaN);
  const freeShippingMinimum = bogoNumber(freeShippingMinimumInput?.value, NaN);
  const freeShippingMode = String(freeShippingModeInput?.value || '').toUpperCase();
 if (!Number.isFinite(profitShare) || profitShare < 0 || profitShare > 8) {
  toast('Invalid profit share', 'Enter a value from 0 to 8% (the highest commission).', 'warn');
  return;
 }
 if (!Number.isFinite(minimumOrderValue) || minimumOrderValue < 0) {
  toast('Invalid minimum order value', 'Enter zero or a positive naira amount.', 'warn');
  return;
 }
  if (!['FULL_THRESHOLD', 'PERCENTAGE_CAP', 'HYBRID'].includes(freeShippingMode)) {
   toast('Invalid free-shipping mode', 'Choose full threshold, percentage cap, or hybrid.', 'warn');
   return;
  }
  if (!Number.isFinite(freeShippingShare) || freeShippingShare < 0 || freeShippingShare > 8) {
   toast('Invalid shipping share', 'Enter a value from 0 to 8% (the highest commission).', 'warn');
   return;
  }
  if (!Number.isFinite(freeShippingMinimum) || freeShippingMinimum < 0) {
   toast('Invalid shipping minimum', 'Enter zero or a positive naira amount.', 'warn');
   return;
  }
 try {
  const result = await adminBogoPromoRequest('admin_update_config', {
   bogo_promo_enabled: Boolean(enabledInput?.checked),
   bogo_profit_share_percent: profitShare,
   bogo_min_order_value: minimumOrderValue,
   free_shipping_promo_enabled: Boolean(freeShippingEnabledInput?.checked),
   free_shipping_mode: freeShippingMode,
   free_shipping_profit_share_percent: freeShippingShare,
   free_shipping_min_order_value: freeShippingMinimum,
   allow_promo_stacking: Boolean(stackingInput?.checked),
  });
  applyAdminBogoPromoSettings(result?.settings || result?.config || result || {});
  loadActivePromotions().catch(() => {});
  toast('Promotion settings saved', enabledInput?.checked ? 'The BOGO offer is now available at checkout.' : 'The BOGO offer is now disabled.', 'success');
 } catch (error) {
  toast('Could not save promotion settings', error.message || 'Please try again.', 'error');
 }
}

function visibleWhatsAppAdminInput(selector) {
 const nodes = [...document.querySelectorAll(selector)];
 const filled = nodes.find(node => node.value && node.value.trim().length > 0);
 if (filled) return filled;
 return nodes.find(node => node.offsetParent !== null) || nodes[0] || null;
}

async function adminWhatsAppRequest(command, payload = {}) {
 if (!isAdmin()) throw new Error('Administrator access is required.');
 return callEdge('whatsapp-listing-action', { action: 'admin', command, ...payload });
}

function renderAdminWhatsAppGroups(groups) {
 const markup = !groups.length
 ? '<div class="empty-state whatsapp-admin-empty"><i class="fa-brands fa-whatsapp"></i><p>No approved groups yet. Add an approved WhatsApp group ID above.</p></div>'
 : groups.map(group => `<article class="whatsapp-admin-group-row">
   <div class="whatsapp-admin-group-icon"><i class="fa-brands fa-whatsapp"></i></div>
   <div class="whatsapp-admin-group-info"><strong>${escHtml(group.display_name || 'WhatsApp group')}</strong><code>${escHtml(group.group_jid)}</code><span>${group.is_active ? 'Collector active' : 'Collector paused'} · Added ${fmtDate(group.created_at)}</span></div>
   <div class="whatsapp-admin-group-actions">
    <span class="badge ${group.is_active ? 'badge-green' : 'badge-gray'}">${group.is_active ? 'Active' : 'Paused'}</span>
    <button class="btn btn-outline btn-sm" onclick="adminSetWhatsAppGroupActive(${jsArg(group.id)},${group.is_active ? 'false' : 'true'})">${group.is_active ? 'Pause' : 'Activate'}</button>
    <button class="btn btn-outline btn-sm" style="color:var(--red);border-color:#fecaca" onclick="adminDeleteWhatsAppGroup(${jsArg(group.id)})" title="Remove group"><i class="fa-solid fa-trash"></i></button>
   </div>
  </article>`).join('');
 document.querySelectorAll('[data-whatsapp-group-list]').forEach(node => { node.innerHTML = markup; });
}

function renderAdminWhatsAppListings(listings) {
 const markup = !listings.length
 ? '<div class="empty-state whatsapp-admin-empty"><i class="fa-solid fa-inbox"></i><p>No products have been imported from approved WhatsApp groups yet.</p></div>'
 : `<div class="whatsapp-admin-listing-table">${listings.map(listing => {
  const product = listing.product || {};
  const state = listing.deleted_at ? 'Removed' : listing.sold_at || Number(product.stock_quantity) === 0 ? 'Sold' : product.status === 'active' ? 'Live' : product.status === 'paused' ? 'Paused' : product.status === 'rejected' ? 'Rejected' : 'Pending review';
 const stateClass = state === 'Live' ? 'badge-green' : state === 'Pending review' ? 'badge-gold' : 'badge-gray';
  const cover = sanitizeUrl(product.image_url || '');
  const canActivate = !listing.deleted_at && !listing.sold_at && product.status !== 'active';
  const canPause = !listing.deleted_at && !listing.sold_at && product.status === 'active';
  const sourcePrice = Number(listing.source_price);
  const pricingLine = Number.isFinite(sourcePrice) && sourcePrice > 0
  ? `Source ${fmtN(sourcePrice)} + ₦${fmtNum(listing.price_markup ?? (buyerFacingPriceForSellerPrice(sourcePrice) - sourcePrice))} = <b>${fmtN(product.price)}</b>`
  : `Buyer price: <b>${fmtN(product.price)}</b>`;
  return `<article class="whatsapp-admin-listing-row">
   <div class="whatsapp-admin-product-thumb">${cover ? `<img src="${escAttr(cover)}" alt="">` : '<i class="fa-solid fa-image"></i>'}</div>
   <div class="whatsapp-admin-product-info"><strong>${escHtml(product.name || 'Imported product')}</strong><span>${escHtml(product.category || 'Other')} · ${escHtml(product.location || 'Location not set')} · ${fmtDate(listing.created_at)}</span><small>${pricingLine}</small></div>
   <div class="whatsapp-admin-product-state"><span class="badge ${stateClass}">${state}</span><a class="btn btn-outline btn-sm" href="/product?id=${encodeURIComponent(listing.product_id)}" target="_blank" rel="noopener">View</a></div>
   <div class="whatsapp-admin-product-actions">
    ${canActivate ? `<button class="btn btn-primary btn-sm" onclick="adminUpdateWhatsAppListing(${jsArg(listing.product_id)},'activate')"><i class="fa-solid fa-check"></i> Activate</button>` : ''}
    ${canPause ? `<button class="btn btn-outline btn-sm" onclick="adminUpdateWhatsAppListing(${jsArg(listing.product_id)},'pause')">Pause</button>` : ''}
    ${!listing.deleted_at && !listing.sold_at ? `<button class="btn btn-outline btn-sm" style="color:var(--red);border-color:#fecaca" onclick="adminUpdateWhatsAppListing(${jsArg(listing.product_id)},'remove')">Remove</button>` : ''}
   </div>
  </article>`;
 }).join('')}</div>`;
 document.querySelectorAll('[data-whatsapp-listings]').forEach(node => { node.innerHTML = markup; });
}

async function loadAdminWhatsAppListings() {
 if (!isAdmin()) return;
 ensureWhatsAppListingsAdminPanel();
 document.querySelectorAll('[data-whatsapp-group-list]').forEach(node => { node.innerHTML = '<div class="text-sm color-text3">Loading approved groups...</div>'; });
 document.querySelectorAll('[data-whatsapp-listings]').forEach(node => { node.innerHTML = '<div class="text-sm color-text3">Loading imported listings...</div>'; });
 try {
  const [groupResult, listingResult] = await Promise.all([
   adminWhatsAppRequest('list_groups'),
   adminWhatsAppRequest('list_listings'),
  ]);
  renderAdminWhatsAppGroups(groupResult.groups || []);
  renderAdminWhatsAppListings(listingResult.listings || []);
  renderAdminWhatsAppActivateAll(listingResult.pending_count);
 } catch (error) {
  const message = escHtml(error.message || 'Could not load WhatsApp collector data.');
  document.querySelectorAll('[data-whatsapp-group-list], [data-whatsapp-listings]').forEach(node => { node.innerHTML = `<div class="text-sm color-danger">${message}</div>`; });
 }
}

async function adminAddWhatsAppGroup() {
 const groupInput = visibleWhatsAppAdminInput('[data-whatsapp-group-jid]');
 const nameInput = visibleWhatsAppAdminInput('[data-whatsapp-group-name]');
 const groupJid = groupInput?.value.trim() || '';
 const displayName = nameInput?.value.trim() || '';
 if (!groupJid) { toast('Group ID required', 'Paste the WhatsApp group ID ending in @g.us.', 'warn'); return; }
 try {
  await adminWhatsAppRequest('add_group', { group_jid: groupJid, display_name: displayName });
  document.querySelectorAll('[data-whatsapp-group-jid], [data-whatsapp-group-name]').forEach(node => { node.value = ''; });
  toast('WhatsApp group added', 'The collector will begin monitoring it within about one minute.', 'success');
  loadAdminWhatsAppListings();
 } catch (error) {
  toast('Could not add group', error.message || 'Please check the group ID and try again.', 'error');
 }
}

async function adminSetWhatsAppGroupActive(groupId, isActive) {
 try {
  await adminWhatsAppRequest('set_group_active', { group_id: groupId, is_active: isActive });
  toast(isActive ? 'Group activated' : 'Group paused', 'The collector will sync this change shortly.', 'success');
  loadAdminWhatsAppListings();
 } catch (error) {
  toast('Could not update group', error.message || 'Please try again.', 'error');
 }
}

async function adminDeleteWhatsAppGroup(groupId) {
 if (!confirm('Remove this WhatsApp group? New posts from it will no longer be imported.')) return;
 try {
  await adminWhatsAppRequest('delete_group', { group_id: groupId });
  toast('WhatsApp group removed', 'The collector will stop monitoring it shortly.', 'info');
  loadAdminWhatsAppListings();
 } catch (error) {
  toast('Could not remove group', error.message || 'Please try again.', 'error');
 }
}

// "Activate all pending": shown while imports wait for review, with how many
// (all of them, not only the 100 listed).
let adminWhatsAppPendingCount = 0;
function renderAdminWhatsAppActivateAll(pendingCount) {
 adminWhatsAppPendingCount = Number(pendingCount) || 0;
 document.querySelectorAll('[data-whatsapp-activate-all]').forEach(button => {
  button.classList.toggle('hidden', adminWhatsAppPendingCount < 1);
  button.disabled = false;
  const label = button.querySelector('span');
  if (label) label.textContent = `Activate all pending (${adminWhatsAppPendingCount.toLocaleString('en-NG')})`;
 });
}

// Makes every import waiting for review live at once. Rejected, paused, sold
// and removed listings stay as they are. Buyers get one notification for the
// whole batch, not one per product.
async function adminActivateAllWhatsAppListings() {
 const count = adminWhatsAppPendingCount;
 if (!count) return;
 if (!confirm(`Make all ${count.toLocaleString('en-NG')} pending WhatsApp products live now?\n\nBuyers will see them straight away and get one notification for the batch. Rejected, paused and removed listings are not touched.`)) return;
 const buttons = document.querySelectorAll('[data-whatsapp-activate-all]');
 buttons.forEach(button => {
  button.disabled = true;
  const label = button.querySelector('span');
  if (label) label.textContent = 'Activating…';
 });
 try {
  const result = await adminWhatsAppRequest('activate_all');
  const activated = Number(result?.activated) || 0;
  renderAdminWhatsAppActivateAll(Math.max(0, count - activated));
  toast(activated ? `${activated.toLocaleString('en-NG')} products are live` : 'Nothing to activate', activated ? 'Buyers were sent one notification for the batch.' : 'No pending listings were left to activate.', activated ? 'success' : 'info', 5000);
 } catch (error) {
  renderAdminWhatsAppActivateAll(count);
  toast('Could not activate the listings', error.message || 'Please try again.', 'error', 7000);
 }
 loadAdminWhatsAppListings();
}

async function adminUpdateWhatsAppListing(productId, mode) {
 const labels = { activate: 'activate', pause: 'pause', remove: 'remove' };
 if (mode === 'remove' && !confirm('Remove this imported listing from the marketplace? This cannot be undone from the dashboard.')) return;
 try {
  await adminWhatsAppRequest('update_listing', { product_id: productId, mode });
  toast(`Listing ${labels[mode] || 'updated'}`, mode === 'activate' ? 'It is now visible to buyers.' : 'The listing status has been updated.', 'success');
  loadAdminWhatsAppListings();
 } catch (error) {
  toast('Could not update listing', error.message || 'Please try again.', 'error');
 }
}

async function uploadUpcomingMediaFiles(files, kind) {
 const isVideo = kind === 'video';
 const maxCount = isVideo ? 4 : 10;
 const maxSize = isVideo ? PRODUCT_MAX_VIDEO_SIZE : PRODUCT_MAX_IMAGE_SIZE;
 const allowedTypes = isVideo ? PRODUCT_ALLOWED_VID_TYPES : PRODUCT_ALLOWED_IMG_TYPES;
 const folder = isVideo ? 'upcoming/videos' : 'upcoming/images';
 const selected = files.slice(0, maxCount);
 if (files.length > maxCount) toast('Media limit applied', `Only the first ${maxCount} ${isVideo ? 'videos' : 'pictures'} were uploaded.`, 'warn');
 const urls = [];
 for (let i = 0; i < selected.length; i++) {
  const file = selected[i];
  if (!allowedTypes.includes(file.type)) throw new Error(`Unsupported ${isVideo ? 'video' : 'image'}: ${file.name}`);
  if (file.size > maxSize) throw new Error(`${file.name} is too large.`);
  const ext = safeFileExt(file.name, isVideo ? 'mp4' : 'jpg');
  const path = `${folder}/${currentUser.id}/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const uploaded = await uploadToFirstAvailableBucket(['products', 'uploads'], path, file, { contentType: file.type, upsert: false });
  if (uploaded.publicUrl) urls.push(uploaded.publicUrl);
 }
 return urls;
}

function isAdminSurfaceVisible(node) {
 if (!node || !node.isConnected) return false;
 for (let current = node; current && current !== document.body; current = current.parentElement) {
  if (current.classList?.contains('hidden')) return false;
  const styles = window.getComputedStyle?.(current);
  if (styles?.display === 'none' || styles?.visibility === 'hidden') return false;
 }
 return true;
}

function getActiveAdminRoot() {
 const portal = document.getElementById('admin-portal-view');
 const sellerAdmin = document.getElementById('ds-admin');
 if (isAdminSurfaceVisible(portal)) return portal;
 if (isAdminSurfaceVisible(sellerAdmin)) return sellerAdmin;
 return sellerAdmin || portal || null;
}

function getActiveAdminElements(id) {
 const root = getActiveAdminRoot();
 const safeId = String(id).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
 if (root) {
  const scoped = [...root.querySelectorAll(`[id="${safeId}"], [data-admin-legacy-id="${safeId}"]`)];
  if (scoped.length) return scoped;
 }
 const node = document.getElementById(id);
 return node ? [node] : [];
}

function getActiveAdminElement(id) {
 return getActiveAdminElements(id)[0] || null;
}

function getVisibleAdminElement(id) {
 return getActiveAdminElement(id);
}

async function submitUpcomingProduct() {
 if (!guardAdminPanel()) return;
 const btn = getVisibleAdminElement('up-submit-btn');
 const title = getVisibleAdminElement('up-title')?.value.trim();
 const description = getVisibleAdminElement('up-desc')?.value.trim();
 const launchDate = getVisibleAdminElement('up-launch-date')?.value || null;
 const priority = parseInt(getVisibleAdminElement('up-priority')?.value || '1', 10) || 1;
 const imageFiles = Array.from(getVisibleAdminElement('up-images')?.files || []);
 const videoFiles = Array.from(getVisibleAdminElement('up-videos')?.files || []);
 if (!title || title.length < 3) { toast('Missing title', 'Enter an upcoming product name.', 'warn'); return; }
 if (!imageFiles.length && !videoFiles.length) { toast('Media required', 'Upload at least one picture or video.', 'warn'); return; }
 btn.disabled = true;
 const oldHtml = btn.innerHTML;
 btn.innerHTML = '<span class="spinner"></span> Uploading...';
 try {
  const images = await uploadUpcomingMediaFiles(imageFiles, 'image');
  const videos = await uploadUpcomingMediaFiles(videoFiles, 'video');
  const row = {
  title,
  description,
  launch_date: launchDate,
  priority,
  images,
  videos,
  image_url: images[0] || '',
  video_url: videos[0] || '',
  status: 'active',
  created_by: currentUser.id,
  };
  const { error } = await db.from('upcoming_products').insert(row);
  if (error) throw error;
  ['up-title','up-desc','up-launch-date','up-images','up-videos'].forEach(id => { const el = getVisibleAdminElement(id); if (el) el.value = ''; });
  const priorityEl = getVisibleAdminElement('up-priority');
  if (priorityEl) priorityEl.value = '1';
  toast('Upcoming Product Published', 'It is now visible in the buyer portal.', 'success');
  loadAdminUpcomingProducts();
  loadUpcomingProducts();
 } catch (e) {
  toast('Upload Failed', e.message || 'Could not publish upcoming product.', 'error');
 } finally {
  btn.disabled = false;
  btn.innerHTML = oldHtml;
 }
}

async function loadAdminUpcomingProducts() {
 if (!guardAdminPanel()) return;
 const list = getVisibleAdminElement('admin-upcoming-list');
 if (!list) return;
 list.innerHTML = '<div class="text-sm color-text3">Loading upcoming products...</div>';
 try {
  const { data, error } = await db.from('upcoming_products')
  .select('id,title,description,image_url,video_url,images,videos,launch_date,priority,status,created_at')
  .order('priority', { ascending: false })
  .order('created_at', { ascending: false })
  .limit(30);
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) {
  list.innerHTML = '<div class="empty-state"><i class="fa-solid fa-calendar-plus"></i><p>No upcoming products uploaded yet.</p></div>';
  return;
  }
  list.innerHTML = rows.map(row => {
  const { images, videos } = upcomingMediaList(row);
  const cover = videos[0] || images[0] || '';
  return `<div class="admin-upcoming-item">
  <div class="admin-upcoming-thumb">${cover ? (videos[0] ? `<video src="${escAttr(cover)}" muted></video>` : `<img src="${escAttr(cover)}" alt="">`) : '<i class="fa-solid fa-image"></i>'}</div>
  <div class="admin-upcoming-info">
  <strong>${escHtml(row.title || 'Upcoming Product')}</strong>
  <span>${escHtml(row.launch_date ? fmtDate(row.launch_date) : 'Coming soon')} - ${images.length} picture${images.length === 1 ? '' : 's'} - ${videos.length} video${videos.length === 1 ? '' : 's'}</span>
  <p>${escHtml(row.description || '')}</p>
  </div>
  <div class="admin-upcoming-actions">
  <span class="badge ${row.status === 'active' ? 'badge-green' : 'badge-gray'}">${escHtml(row.status || 'active')}</span>
  <button class="btn btn-outline btn-sm" onclick="toggleUpcomingProduct(${jsArg(row.id)},${jsArg(row.status || 'active')})">${row.status === 'active' ? 'Hide' : 'Show'}</button>
  <button class="btn btn-outline btn-sm" style="color:var(--red);border-color:#fecaca" onclick="deleteUpcomingProduct(${jsArg(row.id)})"><i class="fa-solid fa-trash"></i></button>
  </div>
  </div>`;
  }).join('');
 } catch (e) {
  list.innerHTML = `<div class="text-sm color-danger">Could not load upcoming products: ${escHtml(e.message || 'Unknown error')}</div>`;
 }
}

async function toggleUpcomingProduct(id, status) {
 if (!guardAdminPanel()) return;
 const next = status === 'active' ? 'hidden' : 'active';
 const { error } = await db.from('upcoming_products').update({ status: next }).eq('id', id);
 if (error) { toast('Error', error.message, 'error'); return; }
 toast('Upcoming Product Updated', `Status: ${next}`, 'success');
 loadAdminUpcomingProducts();
 loadUpcomingProducts();
}

async function deleteUpcomingProduct(id) {
 if (!guardAdminPanel()) return;
 if (!confirm('Delete this upcoming product?')) return;
 const { error } = await db.from('upcoming_products').delete().eq('id', id);
 if (error) { toast('Error', error.message, 'error'); return; }
 toast('Deleted', 'Upcoming product removed.', 'info');
 loadAdminUpcomingProducts();
 loadUpcomingProducts();
}

/* -- OVERVIEW -- */
function setTextAllById(id, value) {
 getActiveAdminElements(id).forEach(node => { node.textContent = value; });
}

function getVisibleElementById(id) {
 return getActiveAdminElement(id);
}

const ONLINE_USER_WINDOW_MS = 5 * 60 * 1000;

function isUserOnline(profile = {}) {
 const lastSeen = profile.last_seen_at ? new Date(profile.last_seen_at).getTime() : 0;
 return !!lastSeen && Date.now() - lastSeen <= ONLINE_USER_WINDOW_MS;
}

function formatProfileDate(value) {
 return value ? `${fmtDate(value)} - ${formatMsgTime(value)}` : 'Never';
}

async function fetchAdminUserActivity(limit = 200) {
 let { data, error } = await db.from('profiles')
 .select('id,name,email,role,accounts,login_count,last_login_at,last_seen_at,created_at,kyc_status')
 .order('last_seen_at', { ascending: false, nullsFirst: false })
 .limit(limit);
 if (error) {
 console.warn('User activity columns unavailable, using basic profile list:', error.message || error);
 ({ data, error } = await db.from('profiles')
 .select('id,name,email,role,accounts,created_at,kyc_status')
 .order('created_at', { ascending: false })
 .limit(limit));
 }
 if (error) throw error;
 return data || [];
}

async function loadAdminOverview() {
 if (!guardAdminPanel()) return;
 const [{ data: sellers }, { data: buyers }, { data: orders }, { count: productCount }, { count: pendingAdCount }, userActivityResult, pendingKycResult] = await Promise.all([
  db.from('profiles').select('id,commission_paid,trial_end,role,is_suspended').eq('role','seller'),
  db.from('profiles').select('id').eq('role','buyer'),
  db.from('orders').select('total_amount,created_at,status').neq('status','cancelled'),
  db.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active'),
  db.from('advertisements').select('id', { count: 'exact', head: true }).in('status', ['pending', 'pending_payment']),
  fetchAdminUserActivity().then(data => ({ data })).catch(error => ({ data: [], error })),
  db.from('kyc_verifications').select('id', { count: 'exact', head: true }).in('status', ['pending', 'submitted', 'in_review', 'review'])
  ]);
 const activeSellers = (sellers||[]).filter(s => !s.is_suspended).length;
 const freeSellers = (sellers||[]).length;
 const suspended= (sellers||[]).filter(s => s.is_suspended).length;
 const revenue = (orders||[]).reduce((s,o) => s + (o.total_amount||0), 0);

 setTextAllById('adm-total-sellers', (sellers||[]).length);
 setTextAllById('adm-total-buyers', (buyers||[]).length);
 setTextAllById('adm-revenue', fmtN(revenue));
 setTextAllById('adm-commission-due', fmtN(Math.round(revenue * PLATFORM_FEE_PCT)));
 setTextAllById('adm-paid', activeSellers);
 setTextAllById('adm-trial', freeSellers);
 setTextAllById('adm-suspended', suspended);
 setTextAllById('adm-total-products', productCount || 0);
 setTextAllById('adm-pending-ads', pendingAdCount || 0);
 setTextAllById('adm-online-users', (userActivityResult.data || []).filter(isUserOnline).length);
 setTextAllById('adm-pending-kyc', pendingKycResult.count || 0);

 // Disputes count
 const { count } = await db.from('disputes').select('id', { count:'exact', head:true }).eq('status','open');
 setTextAllById('adm-disputes', count || 0);

  // Revenue bar chart
  _renderAdminRevenueChart(orders || []);
}

async function loadAdminOnlineUsers() {
 if (!guardAdminPanel()) return;
 const tbody = getVisibleElementById('adm-online-list');
 const countEl = getVisibleElementById('adm-online-count');
 if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center text-sm color-text3 p-3">Loading user activity...</td></tr>';
 try {
 const users = await fetchAdminUserActivity(300);
 const onlineCount = users.filter(isUserOnline).length;
 setTextAllById('adm-online-users', onlineCount);
 if (countEl) countEl.textContent = `${onlineCount} online`;
 if (!users.length) {
 if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center text-sm color-text3 p-3">No users found</td></tr>';
 return;
 }
 if (tbody) tbody.innerHTML = users.map(user => {
 const online = isUserOnline(user);
 const role = user.accounts || user.role || 'buyer';
 const loginCount = Number(user.login_count || 0);
 const statusBadge = online ? '<span class="badge badge-green">Online</span>' : '<span class="badge badge-outline">Offline</span>';
 return `<tr>
 <td><div style="font-weight:700;font-size:.84rem">${escHtml(user.name || 'User')}</div><div class="text-xs color-text3">${escHtml(user.email || '')}</div></td>
 <td><span class="badge badge-outline">${escHtml(String(role).replace('_', ' '))}</span></td>
 <td>${statusBadge}</td>
 <td class="font-bold">${loginCount}</td>
 <td class="text-xs color-text3">${formatProfileDate(user.last_login_at)}</td>
 <td class="text-xs color-text3">${formatProfileDate(user.last_seen_at)}</td>
 </tr>`;
 }).join('');
 } catch (e) {
 if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="text-center text-sm color-danger p-3">Error: ${escHtml(e.message || 'Could not load user activity')}</td></tr>`;
 }
}

 // ====================================================
// ADMIN AI ASSISTANT
// ====================================================

async function askAdminBot(preset) {
 const input = getActiveAdminElement('admin-ai-input');
 const msg = preset || input?.value.trim();
 if (!msg) return;
 if (!preset && input) input.value = '';

 // Add user message
 const container = getActiveAdminElement('admin-ai-messages');
 if (!container) return;
 const userDiv = document.createElement('div');
 userDiv.style.cssText = 'display:flex;flex-direction:row-reverse;gap:.42rem';
 userDiv.innerHTML = `<div style="background:var(--forest);color:#fff;padding:.52rem .82rem;border-radius:14px;font-size:.79rem;max-width:82%;line-height:1.5">${escHtml(msg)}</div>`;
 container.appendChild(userDiv);

 adminAiHistory.push({ role: 'user', content: msg });

 // Typing indicator
 const typingDiv = document.createElement('div');
 typingDiv.id = 'admin-typing';
 typingDiv.style.cssText = 'display:flex;gap:.42rem;align-items:center';
 typingDiv.innerHTML = `<div style="background:var(--green-xlt);color:var(--green);font-size:.76rem;flex-shrink:0;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center"><i class="fa-solid fa-robot"></i></div><div style="background:#fff;border:1px solid var(--border);padding:.52rem .82rem;border-radius:14px;font-size:.79rem;color:var(--text3)">Thinking...</div>`;
 container.appendChild(typingDiv);
 container.scrollTop = container.scrollHeight;

 try {
 const data = await postAiRequest({
 messages: adminAiHistory,
 context: {
 task: 'admin_assistant',
 platform: 'BUYSELL Nigeria',
 admin_email: ADMIN_EMAIL,
 total_sellers: getActiveAdminElement('adm-total-sellers')?.textContent || '?',
 total_buyers: getActiveAdminElement('adm-total-buyers')?.textContent || '?',
 total_revenue: getActiveAdminElement('adm-revenue')?.textContent || '?',
 open_disputes: getActiveAdminElement('adm-disputes')?.textContent || '?',
 }
 }, getAiEndpoints('smooth-handler'));

 let reply = data.reply || getAdminAiFallback(msg);
 
 // Check for mass suspension trigger
 if (reply.includes('[ACTION: SUSPEND_UNPAID_SELLERS]')) {
 reply = reply.replace('[ACTION: SUSPEND_UNPAID_SELLERS]', '').trim();
 executeMassSuspension();
 }

 adminAiHistory.push({ role: 'assistant', content: reply });

 document.getElementById('admin-typing')?.remove();
 const replyDiv = document.createElement('div');
 replyDiv.style.cssText = 'display:flex;gap:.42rem';
 // Format bold text as simple bold html
 const formattedReply = escHtml(reply).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
 replyDiv.innerHTML = `<div style="background:var(--green-xlt);color:var(--green);font-size:.76rem;flex-shrink:0;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center"><i class="fa-solid fa-robot"></i></div><div style="background:#fff;border:1px solid var(--border);padding:.52rem .82rem;border-radius:14px;font-size:.79rem;max-width:82%;line-height:1.5">${formattedReply}</div>`;
 container.appendChild(replyDiv);

 } catch(e) {
 const reply = getAdminAiFallback(msg);
 adminAiHistory.push({ role: 'assistant', content: reply });
 document.getElementById('admin-typing')?.remove();
 const replyDiv = document.createElement('div');
 replyDiv.style.cssText = 'display:flex;gap:.42rem';
 replyDiv.innerHTML = `<div style="background:var(--green-xlt);color:var(--green);font-size:.76rem;flex-shrink:0;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center"><i class="fa-solid fa-robot"></i></div><div style="background:#fff;border:1px solid var(--border);padding:.52rem .82rem;border-radius:14px;font-size:.79rem;max-width:82%;line-height:1.5">${escHtml(reply)}</div>`;
 container.appendChild(replyDiv);
 toast('AI in basic mode', e.message || 'Using offline admin help', 'warn');
 }
 container.scrollTop = container.scrollHeight;
}
function getAdminAiFallback(message) {
 const text = String(message || '').toLowerCase();
 if (text.includes('unpaid') || text.includes('expired') || text.includes('suspend')) {
 return 'Seller subscriptions are now free. Use Accounts only for manual account review, reactivation, KYC, disputes, or policy enforcement.';
 }
 if (text.includes('receipt') || text.includes('commission')) {
 return 'Seller subscription receipts are now legacy only. Basic seller access no longer depends on commission payment.';
 }
 if (text.includes('kyc')) {
 return 'Use the KYC Verify tab to open submitted documents. Approve only when the document matches the profile details; reject with a clear reason when it does not.';
 }
 if (text.includes('dispute')) {
 return 'Review open disputes from the Disputes tab. Compare the order status, uploaded proof, and buyer/seller notes before resolving or escalating.';
 }
 return 'I am in basic admin mode right now. I can still guide you through sellers, receipts, KYC, disputes, ads, and account enforcement from the admin tabs.';
}

async function executeMassSuspension() {
 toast('No Subscription Enforcement', 'Seller access is free, so unpaid/expired seller suspension is disabled.', 'info', 6000);
}
 
async function loadAdminSellers() {
 if (!guardAdminPanel()) return;
 getActiveAdminElement('admin-skeleton')?.classList.remove('hidden');
 getActiveAdminElement('admin-list')?.classList.add('hidden');
 getActiveAdminElement('admin-empty')?.classList.add('hidden');

  const { data: sellers } = await runSelectWithColumnFallback('profiles', SELLER_ADMIN_COLUMNS, q => q
  .eq('role','seller')
  .order('created_at',{ascending:false})
  .limit(DASHBOARD_PAGE_SIZE));
 _adminSellersCache = sellers || [];
 getActiveAdminElement('admin-skeleton')?.classList.add('hidden');

 const filter = getActiveAdminElement('adm-seller-filter')?.value || 'all';
 _renderAdminSellerList(_applySellerFilter(_adminSellersCache, filter));
}

function _applySellerFilter(sellers, filter) {
 if (filter === 'paid') return sellers.filter(s => !s.is_suspended);
 if (filter === 'trial') return sellers;
 if (filter === 'suspended') return sellers.filter(s => s.is_suspended);
 return sellers;
}

function filterAdminSellers() {
 const q = (getActiveAdminElement('adm-seller-search')?.value || '').trim().toLowerCase();
 let list = _adminSellersCache;
 if (q) list = list.filter(s =>
 (s.name||'').toLowerCase().includes(q) ||
 (s.email||'').toLowerCase().includes(q) ||
 (s.store_name||'').toLowerCase().includes(q)
 );
 const filter = getActiveAdminElement('adm-seller-filter')?.value || 'all';
 _renderAdminSellerList(_applySellerFilter(list, filter));
}

function _renderAdminSellerList(sellers) {
 const list = getActiveAdminElement('admin-list');
 const empty = getActiveAdminElement('admin-empty');
 const count = getActiveAdminElement('adm-seller-count');
 if (count) count.textContent = `${sellers.length} seller${sellers.length !== 1 ? 's' : ''}`;
 if (!list || !empty) return;
 if (!sellers.length) { empty.classList.remove('hidden'); list.classList.add('hidden'); return; }
 empty.classList.add('hidden');
 list.classList.remove('hidden');
 list.innerHTML = sellers.map(s => {
 const badge = s.is_suspended
 ? `<span class="badge badge-red">Admin Review</span>`
 : `<span class="badge badge-green">Free Access</span>`;
 const approveBtn = `<button onclick="adminToggleCommission(${jsArg(s.id)},true)" class="btn btn-sm btn-primary"><i class="fa-solid fa-check"></i> Mark Free</button>`;
 const accessBtn = s.is_suspended
 ? `<button onclick="adminReactivateUser(${jsArg(s.id)})" class="btn btn-primary btn-sm"><i class="fa-solid fa-rotate-left"></i> Reactivate</button>`
 : `<button onclick="adminDeactivateUser(${jsArg(s.id)})" class="btn btn-outline btn-sm" style="color:var(--red);border-color:var(--red)"><i class="fa-solid fa-ban"></i> Deactivate</button>`;
 const waBtn = s.whatsapp
 ? `<a href="https://wa.me/${s.whatsapp.replace(/\D/g,'')}" target="_blank" class="btn btn-sm" style="background:#dcfce7;color:#15803d"><i class="fa-brands fa-whatsapp"></i></a>`
 : '';
 return `
 <div class="admin-seller-card" id="asc-${s.id}">
 <div class="flex items-center gap-3" style="flex:1;min-width:0">
 <div class="seller-avatar" style="flex-shrink:0">${(s.name||'S')[0].toUpperCase()}</div>
 <div style="min-width:0">
 <div class="font-600" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(s.name||'Unknown')}</div>
 <div class="text-xs color-text3">${escHtml(s.email||'')}</div>
 ${s.store_name ? `<div class="text-xs color-text3"> ${escHtml(s.store_name)}</div>` : ''}
 ${s.accounts ? `<div class="text-xs color-text3">Accounts: ${escHtml(s.accounts)}</div>` : ''}
 <div class="text-xs color-text3">Joined: ${fmtDate(s.created_at)}</div>
 <div class="flex gap-1 mt-1 flex-wrap">${badge}</div>
 </div>
 </div>
 <div class="flex gap-2 flex-wrap" style="flex-shrink:0">
 ${approveBtn}
 ${accessBtn}
 ${waBtn}
 <button onclick="adminViewStorefront(${jsArg(s.id)})" class="btn btn-outline btn-sm" title="View store"><i class="fa-solid fa-store"></i></button>
 <button onclick="adminDeleteSeller(${jsArg(s.id)})" class="btn btn-danger btn-sm" title="Delete"><i class="fa-solid fa-trash"></i></button>
 </div>
 </div>`;
 }).join('');
}

async function adminToggleCommission(id, paid) {
 try { await callEdge('admin-action', { action: 'toggle_commission', target_id: id, data: { commission_paid: paid } }); }
 catch(e) { toast('Error', e.message, 'error'); return; }
 // Optimistic update on card
 const card = document.getElementById('asc-' + id);
 if (card) {
 const badge = card.querySelector('.badge');
 if (badge) { badge.className = 'badge ' + (paid ? 'badge-green' : 'badge-red'); badge.textContent = paid ? 'OK Active' : 'Warning Overdue'; }
 }
 toast(paid ? 'OK Seller Activated' : 'Blocked Access Revoked', '', paid ? 'success' : 'warn');
 loadAdminSellers();
}

function adminViewStorefront(id) { viewStorefront(id); }

async function adminDeleteSeller(id) {
 if (!confirm('Permanently delete this seller and all their products?')) return;
 try { await callEdge('admin-action', { action: 'delete_seller', target_id: id }); }
 catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Seller Deleted', '', 'info');
 loadAdminSellers();
}

/* -- ORDERS -- */
async function loadAdminOrders() {
 if (!isAdmin()) return;
 getActiveAdminElement('adm-orders-skeleton')?.classList.remove('hidden');
 getActiveAdminElement('adm-orders-list')?.classList.add('hidden');
 getActiveAdminElement('adm-orders-empty')?.classList.add('hidden');
 const filter = getActiveAdminElement('adm-order-filter')?.value || 'all';
 try {
  const { data: orders = [] } = await runSelectWithColumnFallback('orders', ORDER_LIST_COLUMNS, q => {
   let builder = q.order('created_at', { ascending: false }).limit(120);
   if (filter !== 'all') builder = builder.eq('status', filter);
   return builder;
  });
  getActiveAdminElement('adm-orders-skeleton')?.classList.add('hidden');
  const countEl = getActiveAdminElement('adm-order-count');
  if (countEl) countEl.textContent = (orders || []).length + ' orders';
  const list = getActiveAdminElement('adm-orders-list');
  if (!orders?.length) { getActiveAdminElement('adm-orders-empty')?.classList.remove('hidden'); return; }
  list?.classList.remove('hidden');
  const sc = {pending:'badge-gold',confirmed:'badge-blue',shipped:'badge-purple',delivered:'badge-green',cancelled:'badge-red',refunded:'badge-gray'};
  list.innerHTML = orders.map(o => `
 <div class="card card-pad mb-2">
 <div class="flex justify-between items-start flex-wrap gap-2 mb-2">
 <div>
 <div class="font-bold text-sm">${escHtml(o.id)}</div>
 <div class="text-xs color-text3">${fmtDate(o.created_at)} - ${escHtml(o.payment_method||'')}</div>
 <div class="text-xs mt-1">${(o.items||[]).map(i=>escHtml(orderItemLabel(i))).join(', ')}</div>
 ${orderItemChoicePhotos(o.items)}
 </div>
 <div class="text-right">
 <div class="font-bold color-green">${fmtN(o.total_amount)}</div>
  <span class="badge ${sc[o.status]||'badge-gray'}">${escHtml(orderStatusLabel(o.status))}</span>
 </div>
 </div>
 <div class="text-xs color-text3 mb-2"><i class="fa-solid fa-user"></i> ${escHtml(o.delivery_name||' - ')} &nbsp;|&nbsp; <i class="fa-solid fa-map-marker-alt"></i> ${escHtml((o.delivery_address||'').substr(0,50))}</div>
 <div class="flex gap-2 flex-wrap">
  ${o.status==='pending' && o.proof_url ? `<button onclick="adminUpdateOrder(${jsArg(o.id)},'confirmed')" class="btn btn-primary btn-sm"><i class="fa-solid fa-check"></i> Verify Payment & Schedule Pickup</button>` : ''}
  ${o.status==='pending' && !o.proof_url ? `<span class="text-xs color-text3">Awaiting payment receipt</span>` : ''}
  ${o.status==='confirmed' ? `<button onclick="adminUpdateOrder(${jsArg(o.id)},'shipped')" class="btn btn-sm" style="background:#ede9fe;color:var(--purple)">Collected by BUYSELL</button>` : ''}
  ${o.status==='shipped' ? `<button onclick="adminUpdateOrder(${jsArg(o.id)},'delivered')" class="btn btn-sm" style="background:#dcfce7;color:#15803d">Mark Delivered</button>` : ''}
 ${!['cancelled','refunded'].includes(o.status) ? `<button onclick="adminUpdateOrder(${jsArg(o.id)},'cancelled')" class="btn btn-outline btn-sm">Cancel</button>` : ''}
 ${o.proof_url ? `<button type="button" class="btn btn-outline btn-sm" onclick="openPaymentProof(${jsArg(o.proof_url)})"><i class="fa-solid fa-image"></i> Proof</button>` : ''}
 </div>
 </div>`).join('');
 } catch(err) {
  console.warn('Could not load admin orders:', err);
  getActiveAdminElement('adm-orders-skeleton')?.classList.add('hidden');
  getActiveAdminElement('adm-orders-empty')?.classList.remove('hidden');
 }
}

async function adminUpdateOrder(id, status) {
 try {
  const { data: oldOrder } = await db.from('orders').select('status').eq('id', id).maybeSingle();
  await callEdge('admin-action', { action: 'update_order', target_id: id, data: { status } });
  if (status === 'confirmed') notifyOrderIfConfirmed(id, oldOrder?.status || 'pending');
  toast('Order updated to ' + orderStatusLabel(status), '', 'success');
  loadAdminOrders();
  } catch(e) { toast('Error', e.message, 'error'); }
}

/* -- DISPUTES -- */
async function loadAdminDisputes() {
 if (!isAdmin()) return;
 const dl = getActiveAdminElement('admin-disputes-list');
 try {
  const { data: disputes = [] } = await runSelectWithColumnFallback('disputes', DISPUTE_LIST_COLUMNS, q => q.order('created_at', { ascending: false }).limit(60));
  const open = (disputes || []).filter(d => d.status === 'open').length;
  const dispEl = getActiveAdminElement('adm-disputes');
  if (dispEl) dispEl.textContent = open;
  if (!disputes?.length) { if (dl) dl.innerHTML = '<p class="color-text3 text-sm">No disputes.</p>'; return; }
  if (dl) dl.innerHTML = disputes.map(d => `
 <div class="dispute-card ${d.status==='open'?'open-dispute':'resolved'} mb-2">
 <div class="flex justify-between items-start flex-wrap gap-2 mb-2">
 <div>
 <div class="font-600 text-sm">Order: ${escHtml(d.order_id || d.id)}</div>
 <div class="text-xs color-text3">${fmtDate(d.created_at)}</div>
 <div class="text-sm mt-1"><strong>${escHtml((d.dispute_type || d.reason || '').replace(/-/g,' '))}</strong></div>
 <div class="text-xs color-text3 mt-1">${escHtml((d.description||d.reason||'').substr(0,200))}${(d.description?.length||0)>200?'...':''}</div>
 </div>
 <span class="badge ${d.status==='open'?'badge-red':d.status==='resolved'?'badge-green':'badge-orange'}">${escHtml(d.status||'open')}</span>
 </div>
 ${d.status==='open' ? `
 <div class="flex gap-2 flex-wrap">
 <button onclick="resolveDispute(${jsArg(d.id)})" class="btn btn-primary btn-sm"><i class="fa-solid fa-check"></i> Resolve</button>
 <button onclick="refundDispute(${jsArg(d.id)},${jsArg(d.order_id||d.id)})" class="btn btn-danger btn-sm"><i class="fa-solid fa-undo"></i> Refund</button>
 <a href="https://wa.me/?text=Re%20dispute%20Order%20${escAttr(d.order_id||d.id)}" target="_blank" class="btn btn-outline btn-sm"><i class="fa-brands fa-whatsapp"></i></a>
 </div>` : ''}
 </div>`).join('');
 } catch(err) {
  console.warn('Could not load disputes:', err);
  if (dl) dl.innerHTML = '<p class="color-text3 text-sm">No disputes.</p>';
 }
}

async function resolveDispute(id) {
 try { await callEdge('admin-action', { action: 'resolve_dispute', target_id: id }); }
 catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Dispute Resolved OK', '', 'success');
 loadAdminDisputes();
}

async function refundDispute(disputeId, orderId) {
 try { await callEdge('admin-action', { action: 'refund_dispute', target_id: disputeId, data: { order_id: orderId } }); }
 catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Refund Issued', 'Order ' + orderId + ' marked refunded', 'success');
 loadAdminDisputes();
}

/* -- WITHDRAWALS -- */
async function loadAdminWithdrawals() {
 if (!isAdmin()) return;
 getActiveAdminElement('adm-wd-skeleton')?.classList.remove('hidden');
 getActiveAdminElement('adm-wd-list')?.classList.add('hidden');
 getActiveAdminElement('adm-wd-empty')?.classList.add('hidden');
 const { data: wds } = await db.from('withdrawals').select('*,profiles(name,email,whatsapp)').order('created_at',{ascending:false}).limit(80);
 getActiveAdminElement('adm-wd-skeleton')?.classList.add('hidden');
 if (!wds?.length) { getActiveAdminElement('adm-wd-empty')?.classList.remove('hidden'); return; }
 const list = getActiveAdminElement('adm-wd-list');
 if (!list) return;
 list.classList.remove('hidden');
 list.innerHTML = wds.map(w => {
 const borderColor = w.status==='pending' ? 'var(--gold)' : w.status==='paid' ? 'var(--green)' : 'var(--danger)';
 const badge = w.status==='pending' ? 'badge-gold' : w.status==='paid' ? 'badge-green' : 'badge-red';
 return `<div class="card card-pad mb-2" style="border-left:4px solid ${borderColor}">
 <div class="flex justify-between items-start flex-wrap gap-2">
 <div>
 <div class="font-bold" style="font-size:1.05rem;color:var(--green)">${fmtN(w.amount)}</div>
 <div class="font-600 text-sm">${escHtml(w.profiles?.name||'Seller')}</div>
 <div class="text-xs color-text3">${escHtml(w.profiles?.email||'')}</div>
 <div class="text-xs mt-1"><b>${escHtml(w.bank_name||'')}</b> - ${escHtml(w.account_number||'')} - ${escHtml(w.account_name||'')}</div>
 <div class="text-xs color-text3">${fmtDate(w.created_at)}</div>
 </div>
 <div class="flex flex-col items-end gap-2">
 <span class="badge ${badge}">${w.status}</span>
 ${w.status==='pending' ? `
 <div class="flex gap-2">
 <button onclick="adminPayWithdrawal(${jsArg(w.id)})" class="btn btn-primary btn-sm"><i class="fa-solid fa-check"></i> Mark Paid</button>
 <button onclick="adminRejectWithdrawal(${jsArg(w.id)})" class="btn btn-outline btn-sm">Reject</button>
 </div>` :
 w.status==='paid' ? `<div class="text-xs color-green">Paid ${fmtDate(w.paid_at)}</div>` :
 `<div class="text-xs color-danger">${escHtml(w.reject_reason||'Rejected')}</div>`}
 </div>
 </div>
 </div>`;
 }).join('');
}

async function adminPayWithdrawal(id) {
 try {
 try {
 await callEdge('admin-action', { action: 'pay_withdrawal', target_id: id });
 } catch (edgeError) {
 console.warn('pay_withdrawal function failed, using scoped update:', edgeError);
 let update = { status: 'paid', paid_at: new Date().toISOString() };
 for (let i = 0; i < 4; i++) {
 const { error } = await db.from('withdrawals')
 .update(update)
 .eq('id', id)
 .eq('status', 'pending');
 if (!error) break;
 const missing = getMsgMissingColumn(error);
 if (!missing || !(missing in update)) throw error;
 delete update[missing];
 }
 }
 }
 catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Withdrawal Marked Paid OK', '', 'success');
 loadAdminWithdrawals();
}

async function adminRejectWithdrawal(id) {
 const reason = prompt('Reason for rejection (optional):') || 'Rejected by admin';
 try {
 try {
 await callEdge('admin-action', { action: 'reject_withdrawal', target_id: id, data: { reason } });
 } catch (edgeError) {
 console.warn('reject_withdrawal function failed, using scoped update:', edgeError);
 const attempts = [
 { status: 'rejected', reject_reason: reason },
 { status: 'rejected', rejection_reason: reason },
 { status: 'rejected', reason },
 { status: 'rejected', note: reason },
 { status: 'rejected' }
 ];
 let lastError = null;
 let saved = false;
 for (const attempt of attempts) {
 const update = { ...attempt };
 for (let i = 0; i < 4; i++) {
 const { error } = await db.from('withdrawals')
 .update(update)
 .eq('id', id)
 .eq('status', 'pending');
 if (!error) { saved = true; break; }
 lastError = error;
 const missing = getMsgMissingColumn(error);
 if (!missing || !(missing in update)) break;
 delete update[missing];
 }
 if (saved) break;
 }
 if (!saved) throw lastError || new Error('Could not reject withdrawal.');
 }
 }
 catch(e) { toast('Error', e.message, 'error'); return; }
 toast('Withdrawal Rejected', '', 'warn');
 loadAdminWithdrawals();
}

/* -- BROADCAST -- */
function getProductThumbnail(product = {}) {
 return productThumbnail(product) || PRODUCT_PLACEHOLDER_IMAGE;
}

function productPublicLink(productId) {
 return `${PUBLIC_SITE_URL}/product.html?id=${encodeURIComponent(productId)}`;
}

function shortProductDescription(product = {}, max = 130) {
 const raw = String(product.description || product.category || 'Tap to view details, price, photos, and delivery options.').replace(/\s+/g, ' ').trim();
 return raw.length > max ? `${raw.slice(0, max - 1).trim()}...` : raw;
}

async function loadRecentBroadcastProducts(limit = 4) {
 const { data, error } = await runSelectWithColumnFallback('products', [
  'id','name','description','price','category','image_url','images','status','created_at','stock_quantity'
 ], query => query
  .eq('status', 'active')
  .order('created_at', { ascending: false })
  .limit(limit));
 if (error) throw error;
 return (data || []).filter(product => Number(product.stock_quantity ?? 1) !== 0).slice(0, limit);
}

function buildProductBroadcastBody(intro, productsForBroadcast) {
 const lines = productsForBroadcast.map((product, index) => {
  return `${index + 1}. ${product.name || 'Product'} - ${fmtN(product.price || 0)}
${shortProductDescription(product, 160)}
${productPublicLink(product.id)}`;
 });
 return [intro || 'Fresh products are now available on BUYSELL.', '', 'Recent products:', ...lines].join('\n');
}

function serializeBroadcastProducts(productsForBroadcast) {
 return productsForBroadcast.map(product => ({
  id: product.id,
  name: product.name || 'Product',
  description: shortProductDescription(product, 170),
  price: Number(product.price || 0),
  image_url: getProductThumbnail(product),
  url: productPublicLink(product.id),
 }));
}

function renderBroadcastProductPreview(productsForBroadcast = []) {
 const html = productsForBroadcast.length
 ? productsForBroadcast.map(product => broadcastProductCard(product)).join('')
 : '<p class="text-xs color-text3">No active recent products found yet.</p>';
 getActiveAdminElements('bc-product-preview').forEach(el => {
  el.innerHTML = html;
 });
}

async function refreshBroadcastProductPreview() {
 getActiveAdminElements('bc-product-preview').forEach(el => {
  el.innerHTML = '<div class="skeleton" style="height:92px;border-radius:12px"></div>';
 });
 try {
  renderBroadcastProductPreview(serializeBroadcastProducts(await loadRecentBroadcastProducts(4)));
 } catch (error) {
  getActiveAdminElements('bc-product-preview').forEach(el => {
   el.innerHTML = `<p class="text-xs color-danger">Could not load recent products: ${escHtml(error.message || 'Unknown error')}</p>`;
  });
 }
}

function broadcastProductCard(product = {}) {
 const image = product.image_url || getProductThumbnail(product);
 const url = product.url || productPublicLink(product.id);
 return `<a class="broadcast-product-card" href="${escAttr(url)}" onclick="event.preventDefault();openProduct(${jsArg(product.id)})">
 <img src="${escAttr(image)}" alt="${escAttr(product.name || 'Product')}" loading="lazy">
 <div>
 <strong>${escHtml(product.name || 'Product')}</strong>
 <span class="broadcast-product-price">${fmtN(product.price || 0)}</span>
 <p>${escHtml(product.description || shortProductDescription(product))}</p>
 </div>
 </a>`;
}

function extractBroadcastProductIds(body = '') {
 const ids = new Set();
 String(body || '').replace(/[?&]product=([a-zA-Z0-9_-]+)/g, (_, id) => {
  ids.add(id);
  return '';
 });
 return [...ids].slice(0, 4);
}

async function loadProductsByIds(ids = []) {
 if (!ids.length) return [];
 const { data, error } = await runSelectWithColumnFallback('products', [
  'id','name','description','price','category','image_url','images','status','created_at','stock_quantity'
 ], query => query.in('id', ids).limit(ids.length));
 if (error) throw error;
 const byId = new Map((data || []).map(product => [product.id, product]));
 return ids.map(id => byId.get(id)).filter(Boolean);
}

function broadcastBodyIntro(body = '') {
 return String(body || '').split('Recent products:')[0].trim();
}

async function sendBroadcast() {
 if (!isAdmin()) return;
 const title = getActiveAdminElement('bc-title')?.value.trim();
 const intro = getActiveAdminElement('bc-body')?.value.trim();
 const target = getActiveAdminElement('bc-target')?.value || 'all';
 const type = document.querySelector('input[name="bc-type"]:checked')?.value || 'info';
  
 if (!title) { toast('Add a broadcast title', '', 'warn'); return; }
  
 try {
 const recentProducts = await loadRecentBroadcastProducts(4);
 if (!recentProducts.length) { toast('No Products Found', 'Add active products before sending a product broadcast.', 'warn'); return; }
 const productDigest = serializeBroadcastProducts(recentProducts);
 const body = buildProductBroadcastBody(intro, recentProducts);
  // Passes payload keys straight to your Edge Function
 const result = await callEdge('send-broadcast', { title, body, target, type, products: productDigest });
 const sent = Number(result?.sent || 0);
 const failed = Number(result?.failed || 0);
 const skipped = Number(result?.skipped || 0);
 if (failed) {
  const firstFailure = result?.failures?.[0];
  const hint = firstFailure?.hint || firstFailure?.error || 'Some emails could not be sent.';
  toast('Broadcast Partially Sent', `Sent: ${sent}. Failed: ${failed}. Skipped: ${skipped}. ${hint}`, 'warn', 9000);
 } else {
  toast('Broadcast Sent!', `Sent: ${sent}. Skipped invalid: ${skipped}.`, 'success');
 }
 }
 catch(e) {
 toast('Error', e.message, 'error');
 return;
 }

 const titleInput = getActiveAdminElement('bc-title');
 const bodyInput = getActiveAdminElement('bc-body');
 if (titleInput) titleInput.value = '';
 if (bodyInput) bodyInput.value = '';
 renderBroadcastProductPreview([]);
 loadBroadcastHistory();
}

async function loadBroadcastHistory() {
  const { data: bcs } = await db.from('broadcasts')
  .select('id,title,body,type,target,created_at')
  .order('created_at',{ascending:false})
  .limit(10);
  const el = getActiveAdminElement('bc-history');
  if (!el) return;
  const icons = { info:'Info', success:'OK', warn:'Warning', error:'' };
  const productIds = [...new Set((bcs || []).flatMap(b => extractBroadcastProductIds(b.body)))].slice(0, 20);
  const linkedProducts = await loadProductsByIds(productIds).catch(() => []);
  const productById = new Map(linkedProducts.map(product => [product.id, product]));
  el.innerHTML = (bcs||[]).length
  ? bcs.map(b => {
  const cards = extractBroadcastProductIds(b.body)
   .map(id => productById.get(id))
   .filter(Boolean)
   .map(product => broadcastProductCard(serializeBroadcastProducts([product])[0]))
   .join('');
  return `<div class="card card-pad mb-2" style="border-left:3px solid var(--green)">
  <div class="flex justify-between items-center mb-1">
  <span class="font-600 text-sm">${icons[b.type]||'"'} ${escHtml(b.title)}</span>
  <span class="text-xs color-text3">${fmtDate(b.created_at)}</span>
  </div>
  <div class="text-xs color-text3 mb-1">To: <b>${b.target}</b></div>
  <div class="text-sm" style="white-space:pre-line">${escHtml(broadcastBodyIntro(b.body) || b.body)}</div>
  ${cards ? `<div class="broadcast-product-list">${cards}</div>` : ''}
  </div>`;
  }).join('')
  : '<p class="color-text3 text-sm">None sent yet.</p>';
}

// ====================================================
// ADMIN - RECEIPTS MANAGEMENT
// ====================================================
function getBroadcastTargetsForProfile(profile = currentUser?.profile || {}) {
 const role = profile.role || 'buyer';
 const targets = new Set(['all']);
 if (role === 'buyer' || role === 'both' || role === 'admin') targets.add('buyers');
 if (isSellerAccount(profile)) targets.add('sellers');
 if (role === 'service_provider' || profile.accounts === 'service_provider') targets.add('service_providers');
 return [...targets];
}

async function loadBroadcastMessages(containerId, limit = 5) {
 const el = document.getElementById(containerId);
 if (!el || !currentUser) return;
 el.innerHTML = '<div class="text-center p-2"><span class="spinner"></span></div>';
 try {
  const { data, error } = await db.from('broadcasts')
  .select('id,title,body,type,target,created_at')
 .in('target', getBroadcastTargetsForProfile())
 .order('created_at', { ascending: false })
  .limit(limit);
  if (error) throw error;
  const productIds = [...new Set((data || []).flatMap(b => extractBroadcastProductIds(b.body)))].slice(0, 12);
  const linkedProducts = await loadProductsByIds(productIds).catch(() => []);
  const productById = new Map(linkedProducts.map(product => [product.id, product]));
  el.innerHTML = (data || []).length
  ? data.map(b => {
  const cards = extractBroadcastProductIds(b.body)
   .map(id => productById.get(id))
   .filter(Boolean)
   .map(product => broadcastProductCard(serializeBroadcastProducts([product])[0]))
   .join('');
  return `
  <div class="broadcast-message-card">
  <div class="font-600 text-sm">${escHtml(b.title || 'Admin message')}</div>
  <div class="text-xs color-text3">${escHtml(broadcastBodyIntro(b.body) || b.body || '')}</div>
  ${cards ? `<div class="broadcast-product-list">${cards}</div>` : ''}
  <div class="text-xs color-text3" style="margin-top:.25rem">${fmtDate(b.created_at)}</div>
  </div>`;
  }).join('')
  : '<p class="text-xs color-text3">No admin messages yet.</p>';
 } catch (_) {
 el.innerHTML = '<p class="text-xs color-text3">Could not load admin messages.</p>';
 }
}

async function loadAdminReceipts() {
 if (!guardAdminPanel()) return;
 try {
 const { data: receipts } = await db.from('commission_receipts')
 .select('*, profiles(name, email)')
 .order('created_at', { ascending: false });

 const all = receipts || [];
 const pending = all.filter(r => r.status === 'pending').length;
 const approved = all.filter(r => r.status === 'approved').length;
 const rejected = all.filter(r => r.status === 'rejected').length;

 const pendingEl = getActiveAdminElement('rcpt-pending');
 const approvedEl = getActiveAdminElement('rcpt-approved');
 const rejectedEl = getActiveAdminElement('rcpt-rejected');
 if (pendingEl) pendingEl.textContent = pending;
 if (approvedEl) approvedEl.textContent = approved;
 if (rejectedEl) rejectedEl.textContent = rejected;

 const tbody = getActiveAdminElement('rcpt-table-body');
 if (!tbody) return;
 if (!all.length) {
 tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;color:var(--text3)">No receipts submitted yet</td></tr>';
 return;
 }

 tbody.innerHTML = all.map(r => {
 const sellerName = r.profiles?.name || r.profiles?.email || 'Unknown';
 const statusBadge = r.status === 'approved' ? 'badge-green'
 : r.status === 'rejected' ? 'badge-red' : 'badge-gold';
 const actions = r.status === 'pending'
 ? `<button class="btn btn-primary btn-sm" onclick="approveReceipt(${jsArg(r.id)},${jsArg(r.seller_id)})" style="margin-right:.3rem"><i class="fa-solid fa-check"></i></button><button class="btn btn-outline btn-sm" style="color:var(--red);border-color:var(--red)" onclick="rejectReceipt(${jsArg(r.id)})"><i class="fa-solid fa-times"></i></button>`
 : `<span class="text-xs color-text3">${r.status}</span>`;
 return `<tr>
 <td style="font-weight:600;font-size:.82rem">${escHtml(sellerName)}</td>
 <td class="text-xs">${fmtDate(r.created_at)}</td>
 <td class="text-xs" style="font-family:monospace">${escHtml(r.transaction_ref)}</td>
 <td><a href="${r.receipt_url}" target="_blank" class="btn btn-ghost btn-sm" style="color:var(--blue)"><i class="fa-solid fa-image"></i> View</a></td>
 <td><span class="badge ${statusBadge}">${r.status}</span></td>
 <td>${actions}</td>
 </tr>`;
 }).join('');
 } catch(e) {
 console.error('loadAdminReceipts error:', e);
 }
}

async function approveReceipt(receiptId, sellerId) {
 if (!confirm('Approve this receipt and activate the seller?')) return;
 try {
 await callEdge('admin-action', { action: 'approve_receipt', target_id: receiptId, data: { seller_id: sellerId } });
 toast('Receipt Approved', 'Seller store is now active.', 'success');
 loadAdminReceipts();
 loadAdminAccounts();
 } catch(e) {
 toast('Error', e.message, 'error');
 }
}

async function rejectReceipt(receiptId) {
 const note = prompt('Reason for rejection (optional):') || '';
 try {
 await callEdge('admin-action', { action: 'reject_receipt', target_id: receiptId, data: { reason: note } });
 toast('Receipt Rejected', 'Seller has been notified.', 'warn');
 loadAdminReceipts();
 loadAdminAccounts();
 } catch(e) {
 toast('Error', e.message, 'error');
 }
}
/* -- ACCOUNT MANAGEMENT -- */
async function loadAdminAccounts() {
 if (!guardAdminPanel()) return;
 loadCommissionActivations();
 loadAdPayments();
 loadTrialExtensions();
}

async function loadCommissionActivations() {
 const tbody = getActiveAdminElement('acct-comm-list');
 if (!tbody) return;
 try {
 const { data: receipts } = await db.from('commission_receipts')
 .select('*, profiles(name, email)')
 .eq('status', 'pending')
 .order('created_at', { ascending: false });

 if (!receipts || !receipts.length) {
 tbody.innerHTML = '<tr><td colspan="5" class="text-center text-sm color-text3 p-3">No pending commission receipts</td></tr>';
 return;
 }

 tbody.innerHTML = receipts.map(r => `
 <tr>
 <td style="font-weight:600;font-size:.82rem">${escHtml(r.profiles?.name || 'Unknown')}<br><span class="text-xs color-text3">${escHtml(r.profiles?.email || '')}</span></td>
 <td class="text-xs">${fmtDate(r.created_at)}</td>
 <td class="text-xs" style="font-family:monospace">${escHtml(r.transaction_ref)}</td>
 <td><a href="${r.receipt_url}" target="_blank" class="btn btn-ghost btn-sm" style="color:var(--blue)"><i class="fa-solid fa-image"></i> View</a></td>
 <td>
 <button class="btn btn-primary btn-sm" onclick="adminActivateSeller(${jsArg(r.seller_id)}, ${jsArg(r.id)})"><i class="fa-solid fa-check"></i> Activate</button>
 </td>
 </tr>
 `).join('');
 } catch(e) {
 tbody.innerHTML = `<tr><td colspan="5" class="text-center text-sm color-danger p-3">Error: ${e.message}</td></tr>`;
 }
}

async function loadAdPayments() {
 const tbody = getActiveAdminElement('acct-ads-list');
 if (!tbody) return;
 try {
 let { data: ads, error } = await db.from('advertisements')
 .select('*, profiles!advertiser_id(name, email)')
 .in('status', ['pending', 'pending_payment'])
 .order('created_at', { ascending: false });
 if (error) {
 ({ data: ads } = await db.from('advertisements')
 .select('*, profiles!user_id(name, email)')
 .in('status', ['pending', 'pending_payment'])
 .order('created_at', { ascending: false }));
 }

 if (!ads || !ads.length) {
 tbody.innerHTML = '<tr><td colspan="5" class="text-center text-sm color-text3 p-3">No pending ad approvals</td></tr>';
 return;
 }

 tbody.innerHTML = ads.map(a => `
 <tr>
 <td style="font-weight:600;font-size:.82rem">${escHtml(a.profiles?.name || 'Unknown')}<br><span class="text-xs color-text3">${escHtml(a.profiles?.email || '')}</span></td>
 <td class="text-xs">${escHtml(a.title)}</td>
 <td class="text-xs" style="font-family:monospace">${escHtml(a.payment_reference || 'N/A')}</td>
 <td><a href="${a.media_url}" target="_blank" class="btn btn-ghost btn-sm" style="color:var(--blue)"><i class="fa-solid fa-image"></i> View</a></td>
 <td>
 <button class="btn btn-primary btn-sm" onclick="adminApproveAd(${jsArg(a.id)})" style="margin-right:.3rem"><i class="fa-solid fa-check"></i></button>
 <button class="btn btn-outline btn-sm" onclick="adminRejectAd(${jsArg(a.id)})" style="color:var(--red);border-color:var(--red)"><i class="fa-solid fa-times"></i></button>
 </td>
 </tr>
 `).join('');
 } catch(e) {
 tbody.innerHTML = `<tr><td colspan="5" class="text-center text-sm color-danger p-3">Error loading ads.</td></tr>`;
 }
}

let _trialExtensionsCache = [];
async function loadTrialExtensions() {
 const tbody = getActiveAdminElement('acct-trials-list');
 if (!tbody) return;
 try {
 const { data: sellers } = await db.from('profiles')
 .select('id,name,email,role,store_name,commission_paid,trial_end,is_suspended,created_at')
 .eq('role', 'seller')
 .order('trial_end', { ascending: true });

 _trialExtensionsCache = sellers || [];
 _renderTrialExtensions(_trialExtensionsCache);
 } catch(e) {
 tbody.innerHTML = `<tr><td colspan="5" class="text-center text-sm color-danger p-3">Error loading sellers.</td></tr>`;
 }
}

function filterTrialExtensions() {
 const q = (getActiveAdminElement('acct-trial-search')?.value || '').trim().toLowerCase();
 if (!q) return _renderTrialExtensions(_trialExtensionsCache);
 const filtered = _trialExtensionsCache.filter(s => 
 (s.name||'').toLowerCase().includes(q) || 
 (s.email||'').toLowerCase().includes(q)
 );
 _renderTrialExtensions(filtered);
}

function _renderTrialExtensions(sellers) {
 const tbody = getActiveAdminElement('acct-trials-list');
 if (!tbody) return;
 if (!sellers.length) {
 tbody.innerHTML = '<tr><td colspan="5" class="text-center text-sm color-text3 p-3">No sellers found.</td></tr>';
 return;
 }
 tbody.innerHTML = sellers.map(s => {
 const status = s.is_suspended
 ? '<span class="badge badge-red">Admin Review</span>'
 : '<span class="badge badge-green">Free Access</span>';
 const accessBtn = s.is_suspended
 ? `<button class="btn btn-primary btn-sm" onclick="adminReactivateUser(${jsArg(s.id)})"><i class="fa-solid fa-rotate-left"></i> Reactivate</button>`
 : `<button class="btn btn-outline btn-sm" style="color:var(--red);border-color:var(--red)" onclick="adminDeactivateUser(${jsArg(s.id)})"><i class="fa-solid fa-ban"></i> Deactivate</button>`;
 const activateBtn = s.commission_paid ? '' : `<button class="btn btn-primary btn-sm" onclick="adminGrantCommission(${jsArg(s.id)})"><i class="fa-solid fa-check"></i> Mark Free</button>`;
 
 return `
 <tr>
 <td style="font-weight:600;font-size:.82rem">${escHtml(s.name || 'Unknown')}</td>
 <td class="text-xs color-text3">${escHtml(s.email || '')}</td>
 <td class="text-xs">Free</td>
 <td>${status}</td>
 <td><div class="flex gap-1 flex-wrap">${activateBtn}${accessBtn}</div></td>
 </tr>
 `;
 }).join('');
}

async function adminActivateSeller(sellerId, receiptId) {
 if (!confirm('Approve this receipt and activate the seller?')) return;
 try {
 await callEdge('admin-action', { action: 'approve_receipt', target_id: receiptId, data: { seller_id: sellerId } });
 toast('Seller Activated', 'Commission payment approved.', 'success');
 loadAdminAccounts();
 loadAdminReceipts();
 } catch(e) {
 toast('Error', e.message, 'error');
 }
}

async function adminApproveAd(adId) {
 if (!confirm('Approve this advertisement?')) return;
 try {
 await callEdge('admin-action', { action: 'approve_ad', target_id: adId });
 toast('Ad Approved', 'It is now active on the dashboard.', 'success');
 loadAdminAccounts();
 } catch(e) {
 toast('Error', e.message, 'error');
 }
}

async function adminRejectAd(adId) {
 if (!confirm('Reject this advertisement?')) return;
 try {
 await callEdge('admin-action', { action: 'reject_ad', target_id: adId });
 toast('Ad Rejected', 'Advertiser has been updated.', 'info');
 loadAdminAccounts();
 } catch(e) {
 toast('Error', e.message, 'error');
 }
}

async function adminExtendTrial(sellerId, currentEnd) {
 toast('No Trial Needed', 'Seller access is free and does not expire.', 'info', 6000);
}

async function adminGrantCommission(sellerId) {
 if (!confirm('Mark this seller as free/active?')) return;
 try {
 await callEdge('admin-action', { action: 'grant_commission', target_id: sellerId });
 toast('Seller Activated', 'Seller free access is active.', 'success');
 loadAdminAccounts();
 loadAdminSellers();
 } catch(e) {
 toast('Error', e.message, 'error');
 }
}

// Suspension changes other users' accounts, so it runs only in the
// admin-action Edge Function, which verifies the caller is an admin.
async function adminDeactivateUser(userId) {
 if (!confirm('Deactivate this account and pause their listings?')) return;
 try {
 await callEdge('admin-action', { action: 'deactivate_user', target_id: userId, data: { user_id: userId } });
 toast('Account Deactivated', 'Listings were paused.', 'warn');
 loadAdminAccounts();
 loadAdminSellers();
 } catch(e) {
 toast('Error', e.message || 'Could not deactivate this account.', 'error');
 }
}

async function adminReactivateUser(userId) {
 if (!confirm('Reactivate this account and listings?')) return;
 try {
 await callEdge('admin-action', { action: 'reactivate_user', target_id: userId, data: { user_id: userId } });
 toast('Account Reactivated', 'Listings were restored.', 'success');
 loadAdminAccounts();
 loadAdminSellers();
 } catch(e) {
 toast('Error', e.message || 'Could not reactivate this account.', 'error');
 }
}
async function checkBroadcastForUser() {
 if (!currentUser) return;
 const targets = getBroadcastTargetsForProfile();
 const { data: bcs } = await db.from('broadcasts')
 .select('id,title,body,type,target,created_at')
 .in('target', targets)
 .order('created_at',{ascending:false})
 .limit(2);
 (bcs||[]).forEach((b, i) => setTimeout(() => toast(b.title, b.body, b.type||'info', 7000), i * 2200));
}

/* -- REVENUE CHART -- */
function _renderAdminRevenueChart(orders) {
 const ctx = getActiveAdminElement('admin-revenue-chart');
 if (!ctx) return;
 const days = 30;
 const dayMap = {};
 for (let i = days-1; i >= 0; i--) {
 const d = new Date(); d.setDate(d.getDate()-i);
 dayMap[d.toISOString().slice(0,10)] = 0;
 }
 orders.forEach(o => { const k = o.created_at?.slice(0,10); if (k && dayMap[k] !== undefined) dayMap[k] += o.total_amount||0; });
 const labels = Object.keys(dayMap).map(k => new Date(k).toLocaleDateString('en-NG',{month:'short',day:'numeric'}));
 const data = Object.values(dayMap);
 if (_adminRevenueChart) _adminRevenueChart.destroy();
 _adminRevenueChart = new Chart(ctx, {
 type: 'bar',
 data: { labels, datasets:[{ label:'Revenue (NGN)', data, backgroundColor:'rgba(25,168,71,.2)', borderColor:'#19a847', borderWidth:1.5, borderRadius:4 }] },
 options: { responsive:true, plugins:{ legend:{display:false}, tooltip:{callbacks:{label:c=>fmtN(c.raw)}} }, scales:{ y:{ beginAtZero:true, ticks:{callback:v=>fmtN(v)} }, x:{ ticks:{maxTicksLimit:8} } } }
 });
}

// ====================================================
// CHATBOT
// ====================================================
// ====================================================
// CLAUDE-POWERED CHATBOT (replaces old rule-based bot)
// ====================================================

async function sendChat() {
 const input = document.getElementById('chat-input');
 const msg = input.value.trim();
 if (!msg) return;

 addChatMsg(msg, 'user');
 input.value = '';
 chatHistory.push({ role: 'user', content: msg });

 // Show typing indicator
 const typingId = 'typing-' + Date.now();
 addChatMsg('...', 'bot', typingId);

 // Build context from current app state
 const context = {
 current_page: getCurrentPage(),
 user_role: currentRole || 'visitor',
 cart_item_count: cart.length,
 cart_total: cartPayableSubtotal(),
 current_product: currentProd
 ? { name: currentProd.name, price: currentProd.price, category: currentProd.category }
 : null,
 };

 try {
 const data = await postAiRequest({
 messages: chatHistory,
 context,
 systemPrompt: getChatSystemPrompt(context),
 }, getAiEndpoints('chat-bot-handler'));

 const reply = data.reply || getChatFallback(msg, context);
 chatHistory.push({ role: 'assistant', content: reply });

 // Replace typing indicator with real reply
 const typingEl = document.getElementById(typingId);
 if (typingEl) typingEl.querySelector('.cb-bubble').textContent = reply;

 } catch (err) {
 const typingEl = document.getElementById(typingId);
 const fallback = getChatFallback(msg, context);
 if (typingEl) typingEl.querySelector('.cb-bubble').textContent = fallback;
 chatHistory.push({ role: 'assistant', content: fallback });
 }
}

// Helper - detect which "page" user is on
function getChatSystemPrompt(context) {
 return `You are BUYSELL Nigeria's marketplace assistant. Help buyers, sellers, and service providers with shopping, payments, delivery, orders, reviews, ads, KYC, and dashboard steps. Be concise, friendly, and practical. Current page: ${context.current_page}. User role: ${context.user_role}.`;
}

function getChatFallback(message, context = {}) {
 const text = String(message || '').toLowerCase();
 if (text.includes('pay') || text.includes('payment') || text.includes('paystack') || text.includes('flutterwave')) {
 return 'BUYSELL checkout currently uses bank transfer only. Transfer the displayed amount to BUYSELL, upload your receipt, and wait for admin verification before delivery is scheduled.';
 }
 if (text.includes('order') || text.includes('track')) {
 return 'Open My Orders to view your order status. After you submit a bank-transfer receipt, wait for BUYSELL to verify it; then your confirmed order and delivery updates will appear there.';
 }
 if (text.includes('review')) {
 return 'Open the product, choose a star rating, write your experience, and submit the review. Reviews help other buyers know which sellers are reliable.';
 }
 if (text.includes('sell') || text.includes('seller')) {
 return 'To sell, sign up as a seller, complete your profile, add products from the dashboard, and keep your WhatsApp and payment details updated.';
 }
 if (text.includes('kyc') || text.includes('verify')) {
 return 'KYC is reviewed by the admin. Upload clear documents from your dashboard and wait for approval before relying on verified-seller features.';
 }
 if (text.includes('ad') || text.includes('advert')) {
 return 'Create an ad from the Advertise section, upload your media, add a link, and pay the placement fee. The ad becomes active after payment verification.';
 }
 if (context.cart_item_count) {
 return `You have ${context.cart_item_count} item${context.cart_item_count === 1 ? '' : 's'} in your cart. You can continue shopping or go to checkout when ready.`;
 }
 return 'I am in basic help mode right now, but I can still guide you with products, payments, orders, reviews, seller setup, ads, and KYC.';
}

function getCurrentPage() {
 if (document.getElementById('seller-dashboard')?.style.display !== 'none') return 'seller-dashboard';
 if (document.getElementById('storefront-view')?.style.display !== 'none') return 'storefront';
 if (document.getElementById('product-modal')?.classList.contains('open')) return 'product-detail';
 return 'buyer-marketplace';
}

// Updated addChatMsg - accepts optional id for typing indicator replacement
function addChatMsg(text, sender, id = null) {
 const container = document.getElementById('chat-messages');
 const div = document.createElement('div');
 div.className = `cb-msg ${sender}`;
 if (id) div.id = id;

 div.innerHTML = sender === 'bot'
 ? `<div class="cb-avatar" style="background:var(--green-xlt);color:var(--green);font-size:.76rem;flex-shrink:0">
 <i class="fa-solid fa-robot"></i>
 </div>
 <div class="cb-bubble">${sender === 'bot' ? text : escHtml(text)}</div>`
 : `<div class="cb-bubble">${escHtml(text)}</div>`;

 container.appendChild(div);
 container.scrollTop = container.scrollHeight;
}

// Clear history when chat is closed (optional - remove to keep memory)
function toggleChat() {
 const win = document.getElementById('chatbot-window');
 const wasOpen = win.classList.contains('open');
 win.classList.toggle('open');
 // Optionally reset history on open for a fresh session:
 
}

function askBot(q) {
 document.getElementById('chat-input').value = q;
 sendChat();
}
// ====================================================
// CSV BULK UPLOAD
// ====================================================
let csvRows = [];

function downloadCsvTemplate() {
 const headers = ['name','price','original_price','shipping_fee','category','condition','description','location','stock_quantity','negotiable','image_url','images','video_url','videos'];
 const example = ['iPhone 14 Pro Max','450000','550000','2500','phones','new','Brand new sealed iPhone 14 Pro Max 256GB','Ikeja Lagos','5','false','https://example.com/main.jpg','https://example.com/side.jpg|https://example.com/back.jpg','https://example.com/demo.mp4','https://example.com/demo2.mp4'];
 const csv = [headers.join(','), example.join(',')].join('\n');
 const blob = new Blob([csv], { type: 'text/csv' });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a'); a.href = url; a.download = 'buysell_product_template.csv'; a.click();
 URL.revokeObjectURL(url);
}

function parseCsvLine(line) {
 const vals = [];
 let current = '';
 let quoted = false;
 for (let i = 0; i < line.length; i++) {
  const char = line[i];
  const next = line[i + 1];
  if (char === '"' && quoted && next === '"') {
  current += '"';
  i++;
  } else if (char === '"') {
  quoted = !quoted;
  } else if (char === ',' && !quoted) {
  vals.push(current.trim());
  current = '';
  } else {
  current += char;
  }
 }
 vals.push(current.trim());
 return vals.map(v => v.replace(/^"|"$/g, ''));
}

function splitMediaUrls(value) {
 return String(value || '')
 .split(/[|;]/)
 .map(url => sanitizeUrl(url.trim()))
 .filter(Boolean);
}

function handleCsvUpload(input) {
 const file = input.files[0];
 if (!file) return;
 const reader = new FileReader();
 reader.onload = e => {
 const lines = e.target.result.split('\n').filter(l => l.trim());
  const headers = parseCsvLine(lines[0]).map(h => h.trim().toLowerCase());
  csvRows = lines.slice(1).map(line => {
  const vals = parseCsvLine(line);
 const obj = {};
 headers.forEach((h, i) => obj[h] = (vals[i]||'').trim().replace(/^"|"$/g,''));
 return obj;
 }).filter(r => r.name && r.price);

 const zone = document.getElementById('csv-zone');
 zone.classList.add('has-file');
 zone.querySelector('.upload-label').textContent = `${csvRows.length} products ready to import`;

 const preview = document.getElementById('csv-preview');
 preview.classList.remove('hidden');
  preview.innerHTML = `
  <div class="card card-pad" style="background:var(--cream)">
  <div class="flex justify-between items-center mb-2">
  <span class="font-600 text-sm">${csvRows.length} products found</span>
  <span class="text-xs color-text3">Prices are seller prices</span>
  </div>
  <div style="max-height:130px;overflow-y:auto">
  ${csvRows.slice(0,5).map(r => { const sellerPrice = parseFloat(r.price) || 0; const buyerPrice = buyerFacingPriceForSellerPrice(sellerPrice); return `<div class="flex justify-between text-xs py-1 border-b border-border gap-2"><span>${escHtml(r.name)}</span><span class="font-bold color-green">Seller ${fmtN(sellerPrice)} <span class="color-text3">→ Buyer ${fmtN(buyerPrice)}</span></span></div>`; }).join('')}
  ${csvRows.length>5 ? `<div class="text-xs color-text3 mt-1 text-center">+${csvRows.length-5} more...</div>` : ''}
  </div>
  </div>`;
 document.getElementById('csv-import-btn').classList.remove('hidden');
 };
 reader.readAsText(file);
}

async function importCsvProducts() {
 if (!csvRows.length || !currentUser) return;
 const btn = document.getElementById('csv-import-btn');
 btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Importing...';
 const toCreate = csvRows.map(r => {
  const imageUrls = [sanitizeUrl(r.image_url || ''), ...splitMediaUrls(r.images)].filter(Boolean);
  const videoUrls = [sanitizeUrl(r.video_url || ''), ...splitMediaUrls(r.videos)].filter(Boolean);
  return {
  name: r.name, description: r.description||r.name,
  price: parseFloat(r.price)||0,
  original_price: parseFloat(r.original_price)||parseFloat(r.price)||0,
  shipping_fee: Math.max(0, parseFloat(r.shipping_fee ?? r.shipping_cost ?? 0)||0),
  shipping_cost: Math.max(0, parseFloat(r.shipping_fee ?? r.shipping_cost ?? 0)||0),
  category: r.category||'electronics',
  condition: r.condition||'new',
  location: r.location||'Nigeria',
  stock_quantity: parseInt(r.stock_quantity)||10,
  negotiable: r.negotiable==='true'||r.negotiable==='1',
  image_url: imageUrls[0] || '',
  images: imageUrls,
  video_url: videoUrls[0] || '',
  videos: videoUrls,
  has_video: videoUrls.length > 0,
  status: 'active'
  };
 });
 const BATCH = 50;
 let imported = 0;
 try {
  for (let i = 0; i < toCreate.length; i += BATCH) {
   // Server-side pricing is required for every row. The Edge Function stores
   // the seller price privately and writes the commission-inclusive buyer price.
   const result = await callEdge('manage-product', { action: 'bulk_create', products: toCreate.slice(i, i + BATCH) });
   imported += Number(result?.count || 0);
  }
  toast(`${imported} Products Imported! `, 'Buyer prices include BUYSELL\'s commission (8%, 6% or 4% by price).', 'success');
  csvRows = [];
  document.getElementById('csv-file').value = '';
  document.getElementById('csv-preview').classList.add('hidden');
  btn.classList.add('hidden');
  document.getElementById('csv-zone').classList.remove('has-file');
  document.getElementById('csv-zone').querySelector('.upload-label').textContent = 'Click to upload CSV file';
  loadSellerProds();
 } catch (error) {
  const completed = imported ? ` ${imported} product${imported === 1 ? '' : 's'} imported before the error.` : '';
  toast('CSV import failed', `${error.message || 'Could not import the products.'}${completed}`, 'error');
 } finally {
  btn.disabled = false;
  btn.innerHTML = '<i class="fa-solid fa-upload"></i> Import Products';
 }
}

// ====================================================
// SHARE PRODUCT
// ====================================================
function shareProduct(prod) {
 const url = productShareUrl(prod.id);
 const text = `Check out "${prod.name}" for ${fmtN(prod.price)} on BUYSELL Nigeria!`;
 const imageUrl = prod.images?.[0] || prod.image_url || '';
 shareLinkWithImage({
  title: prod.name,
  text,
  url,
  imageUrl,
  imageName: 'buysell-product.jpg',
 }).then(shared => {
  if (!shared) toast('Link Copied!', 'Share it with buyers', 'success');
 }).catch(error => {
  if (error?.name !== 'AbortError') toast('Share unavailable', 'Please try again.', 'error');
 });
}

// Handle direct links for product, store, category, referral, and cart routes.
async function handleDeepLink() {
 const params = new URLSearchParams(window.location.search);
 const productId = params.get('product');
 const storeId = params.get('store');
  const category = params.get('category');
  const search = normalizeMarketplaceSearch(params.get('q') || '');
  const refCode = params.get('ref');
  const page = params.get('page');
  const shouldOpenCart = params.get('cart') === 'open';
  const shouldOpenCheckout = params.get('checkout') === 'open';
 if (productId) {
  openProduct(productId);
  return;
  }
   if (storeId) {
   viewStorefront(storeId);
   }
 if ((category || search) && !productId && !storeId) {
  await loadProducts();
  if (category) {
   filterCat(category, { scroll: !search });
   document.title = `${categoryLabel(category)} - BUYSELL Nigeria`;
  }
  if (search) {
   setupMarketplaceSearchInput();
   runMarketplaceSearch(search, { updateUrl: false, scroll: true });
   document.title = `Search “${search}” - BUYSELL Nigeria`;
  }
 }
 if (refCode) {
  // Track referral click
  appStorage.setItem('bs_ref', refCode);
 }
 if (page === 'cart' || shouldOpenCart) {
  openCart({ page: true });
 }
 if (page === 'checkout' || shouldOpenCheckout) {
  await ensureCurrentUser();
  await startCheckout({ historyMode: 'replace' });
 }
 if (page === 'messages' || page === 'chat') {
  await ensureCurrentUser();
  openInbox();
 }
}

// ====================================================
// WHATSAPP ORDER NOTIFICATION
// ====================================================
function sendWhatsAppOrderNotification(order, sellerWa) {
 if (!sellerWa) return;
 const phone = sellerWa.replace(/\D/g,'');
 const items = (order.items||[]).map(orderItemLabel).join(', ');
 const msg = encodeURIComponent(
 ` NEW ORDER on BUYSELL!\n\n` +
 `Order ID: ${order.id}\n` +
 `Items: ${items}\n` +
 `Total: ${fmtN(order.total_amount)}\n` +
 `Payment: ${order.payment_method}\n\n` +
 `Deliver to:\n${order.delivery_name}\n${order.delivery_phone}\n${order.delivery_address}\n\n` +
 `Log in to dashboard to confirm: ${PUBLIC_SITE_URL}`
 );
 // Open in background tab (silent notification fallback)
 const waUrl = `https://wa.me/${phone}?text=${msg}`;
 const link = document.createElement('a');
 link.href = waUrl; link.target = '_blank'; link.rel = 'noopener';
 document.body.appendChild(link);
 link.click();
 document.body.removeChild(link);
}

async function notifyTelegramPaymentProof(orderId) {
 try {
  await callEdge('telegram-payment-proof', { order_id: orderId });
 } catch (error) {
  // A Telegram outage must not lose the buyer's submitted order; it remains in
  // the admin payment-review queue with its receipt attached.
  console.warn('Telegram payment-proof notification failed:', error);
 }
}

// Full saveOrderToDb implementation (with WA notification)
async function saveOrderToDb(txRef, method, paystackRef, proofUrl='') {
 try {
 const payload = {
 ...checkoutBogoPayload(),
 delivery_name: document.getElementById('co-name').value.trim(),
 delivery_phone: document.getElementById('co-phone').value.trim(),
 delivery_address: document.getElementById('co-address').value.trim(),
 payment_method: method,
 payment_ref: txRef || paystackRef || '',
 proof_url: proofUrl,
 referral_code: appStorage.getItem('bs_ref') || ''
 };

 // Never write orders directly from the browser. The server re-prices the
 // cart, verifies BOGO eligibility, and writes the seller allocation ledger
 // together with the pending transfer order.
 const result = await callEdge('bogo-promo', { action: 'create_transfer_order', ...payload });
 if (!result?.success || !result?.order_id) throw new Error(result?.error || 'Order creation request failed.');
 const orderId = result.order_id;
 const totalAmount = bogoNumber(result.total_amount ?? result.total ?? result.quote?.total_amount, 0);
 if (totalAmount <= 0) throw new Error('The server did not return a valid order total.');
 if (result.quote) bogoCheckoutState.quote = result.quote;

 // --- Cleanup, Notifications, and Analytics ---
 appStorage.removeItem('bs_ref');
 
  await notifyTelegramPaymentProof(orderId);

  trackAnalytics({
 event_type: 'order_created',
 seller_id: cart[0]?.seller_id,
 order_id: orderId,
 quantity: cart.reduce((sum, c) => sum + (c.qty || 1), 0),
 amount: totalAmount,
 metadata: { payment_method: method || 'transfer', is_bogo_order: Boolean(result.is_bogo_order ?? bogoCheckoutState.freeItemId) },
 });

 // --- Update the UI ---
 cart = []; 
 saveCart();
 document.getElementById('co-order-id').textContent = orderId;
 document.getElementById('co-order-total').textContent = fmtN(totalAmount);
 goCheckoutStep(3);
 const successTitle = document.querySelector('#co-p3 h2');
 const successText = document.querySelector('#co-p3 .color-text3');
 if (successTitle) successTitle.textContent = 'Receipt Submitted!';
 if (successText) successText.textContent = 'BUYSELL will verify your bank transfer before scheduling pickup or delivery.';
 
 toast('Receipt Submitted', 'Your payment is awaiting BUYSELL admin verification.', 'success', 5000);

 return { success: true, order_id: orderId, total: totalAmount };

 } catch(err) {
 throw new Error(err.message);
 }
}

// ====================================================
// STOREFRONT SALES COUNT
// ====================================================
// viewStorefront - full implementation with order count + reviews
// ====================================================
// STORE PAGE
// ====================================================
// A store's active products are loaded once (1,000 at a time), then searched,
// filtered by category, sorted and shown 24 at a time in the browser. Its
// public totals (delivered orders, reviews, rating) come from
// public.buysell_store_stats, because shoppers cannot read orders themselves.
const STORE_PAGE_SIZE = 24;
const STORE_MAX_PRODUCTS = 5000;
let storefrontState = null;
let storefrontSearchTimer;

async function viewStorefront(sellerId) {
 if (!sellerId) return false;
 closeModal('product-modal');
 const buyerView = document.getElementById('buyer-view');
 const storefrontView = document.getElementById('storefront-view');
 const sellerDash = document.getElementById('seller-dashboard');
 const adminPortal = document.getElementById('admin-portal-view');
 const accountView = document.getElementById('account-view');

 // Resolve the seller before changing views: a missing or deleted seller must
 // leave the visitor on their current page instead of a blank screen.
 let seller = null;
 try {
  seller = await fetchProfileById(sellerId);
 } catch (error) {
  console.warn('Storefront profile lookup failed:', error);
 }
 if (!seller) { toast('Store not found', '', 'error'); return false; }

 // Store links come from product cards, direct URLs, adverts and the Admin
 // "View store" control, so hide every other top-level surface.
 [buyerView, sellerDash, adminPortal, accountView].forEach(view => {
  if (!view) return;
  view.classList.add('hidden');
  view.style.setProperty('display', 'none', 'important');
 });
 revealView(storefrontView);
 document.body.classList.remove('in-seller', 'platform-seller-mode');

 const platformStore = isPlatformProfile(seller);
 const storeLabel = platformStore ? 'BUYSELL Platform Store' : getPlatformStoreLabel(seller);
 const storeDescription = platformStore
  ? (seller.store_description || 'Official BUYSELL marketplace store for platform-listed products and trusted offers.')
  : (seller.store_description || '');
 const verified = platformStore || Boolean(seller.seller_verified) || isKycApprovedStatus(seller.kyc_status || seller.verification_status);

 storefrontState = { sellerId, seller, label: storeLabel, rows: [], stats: null, loading: true, query: '', category: 'all', sort: 'newest', shown: STORE_PAGE_SIZE };
 setupStorefrontControls();
 renderStorefrontHeader({ seller, sellerId, platformStore, storeLabel, storeDescription, verified });
 renderStorefrontStats();
 renderStorefrontChips();
 renderStorefrontProducts();

 currentStoreShare = {
  title: storeLabel,
  text: storeDescription || `Shop ${storeLabel} on BUYSELL Nigeria.`,
  url: storeShareUrl(sellerId),
  logoUrl: seller.logo_url || '',
 };
 document.title = `${storeLabel} - BUYSELL Nigeria`;
 history.pushState(null, '', `?store=${sellerId}`);
 window.scrollTo({ top: 0 });

 const [rows, stats] = await Promise.all([loadStorefrontProducts(sellerId), loadStorefrontStats(sellerId)]);
 // Another store may have been opened while this one loaded.
 if (storefrontState?.sellerId !== sellerId) return true;
 storefrontState.rows = rows.map(product => ({ ...product, profiles: seller }));
 storefrontState.stats = stats;
 storefrontState.loading = false;
 renderStorefrontStats();
 renderStorefrontChips();
 renderStorefrontProducts();
 return true;
}

async function loadStorefrontProducts(sellerId) {
 const rows = [];
 for (let start = 0; start < STORE_MAX_PRODUCTS; start += 1000) {
  const { data, error } = await runSelectWithColumnFallback('products', PRODUCT_LIST_COLUMNS, q => q
   .eq('seller_id', sellerId)
   .eq('status', 'active')
   .order('created_at', { ascending: false })
   .range(start, start + 999));
  if (error) {
   console.warn('Store products could not be loaded:', error);
   break;
  }
  rows.push(...(data || []));
  if (!data || data.length < 1000) break;
 }
 return rows;
}

async function loadStorefrontStats(sellerId) {
 try {
  const { data, error } = await db.rpc('buysell_store_stats', { p_seller_id: sellerId });
  if (error) throw error;
  return data && typeof data === 'object' ? data : null;
 } catch (error) {
  console.warn('Store totals unavailable:', error?.message || error);
  return null;
 }
}

function renderStorefrontHeader({ seller, sellerId, platformStore, storeLabel, storeDescription, verified }) {
 document.getElementById('storefront-view')?.classList.toggle('is-platform', platformStore);

 const avatar = document.getElementById('sfx-avatar');
 const logo = sanitizeUrl(seller.logo_url || '');
 if (logo) avatar.innerHTML = `<img src="${escAttr(logo)}" alt="">`;
 else if (platformStore) avatar.innerHTML = '<i class="fa-solid fa-shield-halved"></i>';
 else avatar.textContent = String(storeLabel || 'S').trim().charAt(0).toUpperCase();

 document.getElementById('sfx-name').textContent = storeLabel;
 const badge = document.getElementById('sfx-badge');
 if (platformStore) {
  badge.className = 'sfx-badge is-platform';
  badge.innerHTML = '<i class="fa-solid fa-shield-halved"></i> Platform Store';
 } else if (verified) {
  badge.className = 'sfx-badge is-verified';
  badge.innerHTML = '<i class="fa-solid fa-circle-check"></i> Verified seller';
 } else {
  badge.className = 'sfx-badge hidden';
  badge.innerHTML = '';
 }

 const meta = ['<span class="sfx-rating-line" id="sfx-rating-line"></span>'];
 if (seller.store_address) meta.push(`<span><i class="fa-solid fa-location-dot"></i> ${escHtml(seller.store_address)}</span>`);
 const since = seller.created_at ? new Date(seller.created_at) : null;
 if (since && !Number.isNaN(since.getTime())) {
  meta.push(`<span><i class="fa-regular fa-calendar"></i> On BUYSELL since ${escHtml(since.toLocaleDateString('en-NG', { month: 'long', year: 'numeric' }))}</span>`);
 }
 document.getElementById('sfx-meta').innerHTML = meta.join('');

 const desc = document.getElementById('sfx-desc');
 const readMore = document.getElementById('sfx-read-more');
 desc.textContent = storeDescription;
 desc.classList.toggle('hidden', !storeDescription);
 desc.classList.add('is-clamped');
 readMore.textContent = 'Read more';
 readMore.classList.toggle('hidden', storeDescription.length < 160);

 const messageButton = document.getElementById('sfx-message-btn');
 messageButton.querySelector('span').textContent = platformStore ? 'Chat with BUYSELL' : 'Message seller';
 messageButton.onclick = () => openConversation(sellerId, storeLabel);
}

function toggleStorefrontDescription() {
 const desc = document.getElementById('sfx-desc');
 const readMore = document.getElementById('sfx-read-more');
 const clamped = desc.classList.toggle('is-clamped');
 readMore.textContent = clamped ? 'Read more' : 'Show less';
}

function renderStorefrontStats() {
 const state = storefrontState;
 const box = document.getElementById('sfx-stats');
 const ratingLine = document.getElementById('sfx-rating-line');
 if (!state || !box) return;
 if (state.loading) {
  box.innerHTML = '<div class="sfx-stat is-loading"></div>'.repeat(4);
  if (ratingLine) ratingLine.innerHTML = '';
  return;
 }
 const { rows, stats } = state;
 const categories = new Set(rows.map(product => normalizeProductCategory(product.category) || 'other')).size;
 const reviews = Number(stats?.reviews) || 0;
 const rating = Number(stats?.rating) || 0;
 const delivered = Number(stats?.delivered) || 0;
 const tiles = [
  ['fa-box-open', fmtNum(rows.length), rows.length === 1 ? 'Product' : 'Products'],
  ['fa-layer-group', fmtNum(categories), categories === 1 ? 'Category' : 'Categories'],
 ];
 if (delivered > 0) tiles.push(['fa-truck-fast', fmtNum(delivered), delivered === 1 ? 'Order delivered' : 'Orders delivered']);
 tiles.push(reviews > 0
  ? ['fa-star', rating.toFixed(1), `${fmtNum(reviews)} ${reviews === 1 ? 'review' : 'reviews'}`]
  : ['fa-seedling', 'New', 'No reviews yet']);
 box.innerHTML = tiles.map(([icon, value, label]) => `<div class="sfx-stat"><i class="fa-solid ${icon}" aria-hidden="true"></i><strong>${escHtml(value)}</strong><span>${escHtml(label)}</span></div>`).join('');
 if (ratingLine) {
  ratingLine.innerHTML = reviews > 0
   ? `<span class="sfx-stars" aria-hidden="true">${starIcons(rating)}</span> ${rating.toFixed(1)} · ${fmtNum(reviews)} ${reviews === 1 ? 'review' : 'reviews'}`
   : '<i class="fa-regular fa-star"></i> No reviews yet';
 }
}

function setupStorefrontControls() {
 const search = document.getElementById('sfx-search');
 const clear = document.getElementById('sfx-search-clear');
 const sort = document.getElementById('sfx-sort');
 const chips = document.getElementById('sfx-chips');
 if (!search || !sort || !chips) return;
 search.value = '';
 clear?.classList.add('hidden');
 sort.value = 'newest';
 sort.querySelector('option[value="relevance"]').hidden = true;
 if (search.dataset.ready === 'true') return;
 search.dataset.ready = 'true';
 search.addEventListener('input', () => {
  clear?.classList.toggle('hidden', !search.value);
  window.clearTimeout(storefrontSearchTimer);
  storefrontSearchTimer = window.setTimeout(() => setStorefrontQuery(search.value), 180);
 });
 search.addEventListener('keydown', event => {
  if (event.key === 'Escape' && search.value) {
   event.preventDefault();
   search.value = '';
   clear?.classList.add('hidden');
   setStorefrontQuery('');
  } else if (event.key === 'Enter') {
   event.preventDefault();
   search.blur();
  }
 });
 clear?.addEventListener('click', () => {
  search.value = '';
  clear.classList.add('hidden');
  setStorefrontQuery('');
  search.focus();
 });
 sort.addEventListener('change', () => {
  if (!storefrontState) return;
  storefrontState.sort = sort.value;
  storefrontState.shown = STORE_PAGE_SIZE;
  renderStorefrontProducts();
 });
 chips.addEventListener('click', event => {
  const chip = event.target.closest('[data-store-cat]');
  if (!chip || !storefrontState) return;
  storefrontState.category = chip.dataset.storeCat;
  storefrontState.shown = STORE_PAGE_SIZE;
  renderStorefrontChips();
  renderStorefrontProducts();
 });
}

function setStorefrontQuery(value) {
 const state = storefrontState;
 if (!state) return;
 const query = normalizeMarketplaceSearch(value);
 const sort = document.getElementById('sfx-sort');
 const relevance = sort?.querySelector('option[value="relevance"]');
 if (relevance) relevance.hidden = !query;
 // "Best match" is chosen when a search starts, and dropped when it ends.
 if (query && !state.query && state.sort === 'newest') state.sort = 'relevance';
 if (!query && state.sort === 'relevance') state.sort = 'newest';
 if (sort) sort.value = state.sort;
 state.query = query;
 state.shown = STORE_PAGE_SIZE;
 renderStorefrontProducts();
}

function renderStorefrontChips() {
 const state = storefrontState;
 const box = document.getElementById('sfx-chips');
 if (!state || !box) return;
 const counts = new Map();
 state.rows.forEach(product => {
  const key = normalizeProductCategory(product.category) || 'other';
  counts.set(key, (counts.get(key) || 0) + 1);
 });
 if (state.loading || counts.size < 2) {
  box.innerHTML = '';
  box.classList.add('hidden');
  return;
 }
 const chips = [['all', 'All', state.rows.length], ...[...counts.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([key, count]) => [key, categoryLabel(key), count])];
 box.classList.remove('hidden');
 box.innerHTML = chips.map(([key, label, count]) => {
  const active = state.category === key;
  return `<button type="button" class="sfx-chip${active ? ' active' : ''}" data-store-cat="${escAttr(key)}" aria-pressed="${active}">${escHtml(label)}<span>${fmtNum(count)}</span></button>`;
 }).join('');
}

function storefrontResults() {
 const state = storefrontState;
 let rows = state.rows;
 if (state.category !== 'all') rows = rows.filter(product => (normalizeProductCategory(product.category) || 'other') === state.category);
 let fixes = [];
 let partial = false;
 if (state.query) {
  if (window.BuysellSearch) {
   const result = window.BuysellSearch.searchProducts(rows, state.query);
   rows = result.items;
   fixes = result.fixes;
   partial = result.partial;
  } else {
   const term = state.query.toLowerCase();
   rows = rows.filter(product => `${product.name} ${product.description} ${product.category}`.toLowerCase().includes(term));
  }
 }
 const price = product => Number(marketplaceDisplayPrice(product)) || 0;
 const created = product => new Date(product.created_at || 0).getTime() || 0;
 if (state.sort === 'price-asc') rows = [...rows].sort((a, b) => price(a) - price(b));
 else if (state.sort === 'price-desc') rows = [...rows].sort((a, b) => price(b) - price(a));
 else if (state.sort === 'newest' && state.query) rows = [...rows].sort((a, b) => created(b) - created(a));
 return { rows, fixes, partial };
}

function renderStorefrontProducts() {
 const state = storefrontState;
 const grid = document.getElementById('sfx-grid');
 const empty = document.getElementById('sfx-empty');
 const count = document.getElementById('sfx-count');
 const more = document.getElementById('sfx-more');
 if (!state || !grid || !empty || !count || !more) return;

 if (state.loading) {
  grid.innerHTML = '<div class="sfx-skeleton"><span></span><i></i><i></i></div>'.repeat(8);
  grid.setAttribute('aria-busy', 'true');
  count.textContent = 'Loading products…';
  empty.classList.add('hidden');
  more.classList.add('hidden');
  return;
 }
 grid.removeAttribute('aria-busy');

 const { rows, fixes, partial } = storefrontResults();
 const visible = rows.slice(0, state.shown);
 grid.innerHTML = visible.map(product => prodCard(product)).join('');

 if (!state.rows.length) {
  empty.innerHTML = '<span class="sfx-empty-icon"><i class="fa-solid fa-box-open"></i></span><h3>No products here yet</h3><p>This store hasn\'t listed anything for sale. Check back soon.</p>';
  empty.classList.remove('hidden');
 } else if (!rows.length) {
  empty.innerHTML = `<span class="sfx-empty-icon"><i class="fa-solid fa-magnifying-glass"></i></span><h3>No matches in this store</h3><p>Try another word or category.</p><button type="button" class="btn btn-outline btn-sm" onclick="resetStorefrontFilters()">Show all products</button>`;
  empty.classList.remove('hidden');
 } else {
  empty.classList.add('hidden');
 }

 if (!state.rows.length) {
  count.textContent = '';
 } else {
  const corrected = state.query.split(' ').map(word => fixes.find(fix => fix.from === word.toLowerCase())?.to || word).join(' ');
  const parts = [`${fmtNum(rows.length)} ${rows.length === 1 ? 'product' : 'products'}`];
  if (state.query) parts.push(`for “${corrected}”`);
  if (state.category !== 'all') parts.push(`in ${categoryLabel(state.category)}`);
  count.textContent = `${parts.join(' ')}${partial ? ' (closest matches)' : ''}`;
 }

 const remaining = rows.length - visible.length;
 more.classList.toggle('hidden', remaining <= 0);
 more.textContent = remaining > 0 ? `Show more products (${fmtNum(remaining)} left)` : '';
}

function showMoreStorefrontProducts() {
 if (!storefrontState) return;
 storefrontState.shown += STORE_PAGE_SIZE;
 renderStorefrontProducts();
}

function resetStorefrontFilters() {
 if (!storefrontState) return;
 const search = document.getElementById('sfx-search');
 if (search) search.value = '';
 document.getElementById('sfx-search-clear')?.classList.add('hidden');
 storefrontState.category = 'all';
 renderStorefrontChips();
 setStorefrontQuery('');
}

// ====================================================
// UTIL
// ====================================================

function missingColumn(error) {
 if (!error) return "";
 const text = `${error.message || ""} ${error.details || ""} ${error.hint || ""}`;
 const quoted =
  text.match(/find the '([^']+)' column/i) ||
  text.match(/'([^']+)' column/i) ||
  text.match(/column "([^"]+)"/i) ||
  text.match(/column\s+\w+\.([a-z0-9_]+)\s+does not exist/i) ||
  text.match(/column\s+([a-z0-9_]+)\s+does not exist/i);
 return quoted ? quoted[1] : "";
}

function fmtN(n) { return '\u20A6' + fmtNum(n); }
function fmtNum(n) { if (!n && n!==0) return '0'; return Math.round(n).toLocaleString('en-NG'); }
function fmtDate(d) { if (!d) return ''; return new Date(d).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}); }
function starValue(rating = 5) {
 return Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
}
function starText(rating = 5) {
 const value = starValue(rating);
 return '\u2605'.repeat(value) + '\u2606'.repeat(5 - value);
}
function starIcons(rating = 5) {
 const value = starValue(rating);
 return '<i class="fa-solid fa-star"></i>'.repeat(value) + '<i class="fa-regular fa-star"></i>'.repeat(5 - value);
}
function escHtml(s) {
 return String(s||'')
 .replace(/&/g,'&amp;')
 .replace(/</g,'&lt;')
 .replace(/>/g,'&gt;')
 .replace(/"/g,'&quot;')
 .replace(/'/g,'&#x27;')
 .replace(/\//g,'&#x2F;');
}
function escAttr(s) {
 // Safe for use inside HTML attributes
 // Whole characters (the "u" flag): an emoji is one entity, not two broken halves.
 return String(s||'').replace(/[^a-zA-Z0-9 _\-\.,:@]/gu, c => '&#'+c.codePointAt(0)+';');
}
// Use for every value passed as an argument in an inline on*="..." handler.
// The browser decodes HTML entities before running the handler, so escAttr
// alone cannot stop a quote in a name or URL from ending the JS string; the
// value is first made a JSON string literal, then encoded for the attribute.
function jsArg(value) {
 return escAttr(JSON.stringify(String(value ?? '')));
}
function sanitizeUrl(url) {
 if (!url) return '';
 const rawUrl = String(url).trim();
 if (/^[a-z0-9]+\.supabase\.co\//i.test(rawUrl)) {
 return `https://${rawUrl}`;
 }
 const u = rawUrl.toLowerCase();
 if (u.startsWith('javascript:') || u.startsWith('data:text') || u.startsWith('vbscript:')) return '';
 return rawUrl;
}

// ====================================================
// SECURITY PLUG: PURGE PAYLOAD NULLS
// ====================================================
function purgePayloadNulls(obj) {
 if (typeof obj !== 'object' || obj === null) return obj;
 
 const clean = { ...obj };
 Object.keys(clean).forEach(key => {
 // Convert empty frontend fields to clean database null objects
 if (clean[key] === '' || clean[key] === undefined) {
 clean[key] = null;
 }
 });
 return clean;
}

let pickupMap = null;
let currentMode = 'home';
let currentMarkers = []; // Keeps track of active pins so we can delete them when the state changes

// Shows currentMode in the checkout controls without touching what the buyer typed.
function syncDeliveryModeUi() {
 const isPickup = currentMode === 'pickup';
 document.getElementById('pickup-container')?.classList.toggle('hidden', !isPickup);
 const pickupBtn = document.getElementById('btn-pickup');
 const homeBtn = document.getElementById('btn-home');
 if (pickupBtn) pickupBtn.className = isPickup ? 'btn btn-primary btn-sm flex-1' : 'btn btn-outline btn-sm flex-1';
 if (homeBtn) homeBtn.className = !isPickup ? 'btn btn-primary btn-sm flex-1' : 'btn btn-outline btn-sm flex-1';
 const addrLabel = document.getElementById('addr-label');
 const addrInput = document.getElementById('co-address');
 if (addrLabel) addrLabel.textContent = isPickup ? "Pickup Instructions" : "Delivery Address";
 if (addrInput) addrInput.placeholder = isPickup ? "e.g. I will be there by 4pm" : "Street, area, city, state";
}

function setDeliveryMode(mode) {
 currentMode = mode;
 const isPickup = mode === 'pickup';
 syncDeliveryModeUi();

 // Clear inputs if switching back to home delivery
 if (!isPickup) {
 document.getElementById('selected-hub-input').value = '';
 document.getElementById('co-address').value = '';
 }

 if (isPickup) {
 initLeaflet();
 }
 // Delivery and pickup are priced on the server, so the total must be re-quoted.
 refreshBogoCheckout().catch(() => {});
 updateCheckoutTotals();
}

function initLeaflet() {
 // Always give the browser a moment to render the modal container
 setTimeout(() => {
 if (!pickupMap) {
 // Initialize map centered on Nigeria
 pickupMap = L.map('map').setView([9.0820, 8.6753], 6); 
 L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
 attribution: ' OpenStreetMap'
 }).addTo(pickupMap);
 }
 
 pickupMap.invalidateSize(); // Fixes the gray-box modal rendering bug
 
 // Load the hubs for whichever state is currently selected in the dropdown
 const initialState = document.getElementById('state-selector').value;
 loadHubsForState(initialState);
 
 }, 300);
}

function getSafeHubStateAliases(stateName) {
 const normalized = String(stateName || '').trim();
 const aliases = {
  'Federal Capital Territory (Abuja)': ['Federal Capital Territory (Abuja)', 'Federal Capital Territory', 'Abuja', 'FCT'],
  'Federal Capital Territory': ['Federal Capital Territory', 'Federal Capital Territory (Abuja)', 'Abuja', 'FCT'],
  Abuja: ['Abuja', 'Federal Capital Territory (Abuja)', 'Federal Capital Territory', 'FCT'],
  FCT: ['FCT', 'Federal Capital Territory (Abuja)', 'Federal Capital Territory', 'Abuja']
 };
 return aliases[normalized] || [normalized];
}

// Dynamic Supabase fetcher. Keep this field list aligned with public.safe_hubs.
async function loadHubsForState(stateName) {
 // 1. Clear old pins from the map
 currentMarkers.forEach(marker => pickupMap.removeLayer(marker));
 currentMarkers = [];
 
 document.getElementById('selected-hub-input').placeholder = "Fetching secure hubs...";
 document.getElementById('selected-hub-input').value = ""; // Reset selection

 try {
 // 2. Fetch live data from Supabase
 const { data, error } = await db
 .from('safe_hubs')
  .select('id,name,info,state,latitude,longitude,is_active')
  .in('state', getSafeHubStateAliases(stateName))
  .eq('is_active', true);

 if (error) throw error;

  const uniqueHubs = (data || []).filter((hub, index, hubs) => {
   const key = [hub.state, hub.name, hub.info, hub.latitude, hub.longitude].join('|');
   return hubs.findIndex(candidate => [candidate.state, candidate.name, candidate.info, candidate.latitude, candidate.longitude].join('|') === key) === index;
  }).filter(hub => Number.isFinite(Number(hub.latitude)) && Number.isFinite(Number(hub.longitude)));

  if (uniqueHubs.length > 0) {
  const bounds = []; // Used to auto-zoom the map perfectly

  uniqueHubs.forEach(hub => {
  const latitude = Number(hub.latitude);
  const longitude = Number(hub.longitude);
  const name = String(hub.name || 'Verified pickup hub');
  const info = String(hub.info || 'Pickup details supplied after selection');
  const marker = L.marker([latitude, longitude]).addTo(pickupMap);
  marker.bindPopup(`<b class="hub-label">${escHtml(name)}</b><br>${escHtml(info)}`);

  marker.on('click', () => {
  document.getElementById('selected-hub-input').value = name;
  document.getElementById('co-address').value = `VERIFIED HUB: ${name} (${info})`;
  toast('Hub Selected', name, 'success');
  });

  currentMarkers.push(marker);
  bounds.push([latitude, longitude]);
 });

 // 3. Auto-zoom map to fit all the new pins perfectly
 pickupMap.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
 document.getElementById('selected-hub-input').placeholder = "Click a pin on the map";
 
 } else {
  document.getElementById('selected-hub-input').placeholder = "No verified hubs in this state yet.";
 }
 } catch (err) {
 console.error("Error fetching hubs:", err);
  toast('Map Error', 'Safe hubs are temporarily unavailable. Please try again.', 'error');
 }
}
// Share product from detail modal
function shareCurrentProduct() {
 if (currentProd) shareProduct(currentProd);
}

function hardenExternalLinks(root = document) {
 root.querySelectorAll?.('a[target="_blank"]').forEach(link => {
 const rel = new Set(String(link.getAttribute('rel') || '').toLowerCase().split(/\s+/).filter(Boolean));
 rel.add('noopener');
 rel.add('noreferrer');
 link.setAttribute('rel', Array.from(rel).join(' '));
 });
}

function installSecurityDomGuards() {
 hardenExternalLinks();
 const observer = new MutationObserver(records => {
 records.forEach(record => {
 record.addedNodes.forEach(node => {
 if (node.nodeType !== 1) return;
 if (node.matches?.('a[target="_blank"]')) hardenExternalLinks(node.parentElement || document);
 else hardenExternalLinks(node);
 });
 });
 });
 observer.observe(document.body, { childList: true, subtree: true });
}

// ====================================================
// INIT
// ====================================================
// ====================================================
// UNIFIED SINGLE-PAGE RUNTIME INITIALIZATION
// ====================================================
// ====================================================
// UNIFIED SINGLE-PAGE RUNTIME INITIALIZATION
// ====================================================
// ====================================================
// UNIFIED SINGLE-PAGE RUNTIME INITIALIZATION
// ====================================================
(async function init() {
  console.log(" Launching single-page application lifecycle...");
  if (await refreshStaleServiceWorkerData()) return;
  installSecurityDomGuards();
  showCookieConsent();
  applyPlatformBrandAssets();
  
  const savedLogo = appStorage.getItem('buysell_custom_logo');
 if (savedLogo) applySiteLogo(savedLogo);

 if (typeof updateCartCount === 'function') updateCartCount();
 if (typeof updateWishlistCount === 'function') updateWishlistCount();
 await ensureCurrentUser();
 if (typeof handleDeepLink === 'function') await handleDeepLink();
 if (typeof checkBroadcastForUser === 'function') checkBroadcastForUser();

  // Real-time subscriptions are optional enhancements. A missing/offline
  // Supabase client must not abort marketplace startup or leave the buyer view
  // hidden on desktop.
  if (db && typeof db.channel === 'function') {
   // Real-time order updates for sellers
   db.channel('orders-rt').on('postgres_changes', {
   event: 'INSERT',
   schema: 'public',
   table: 'orders'
   }, payload => {
   if (currentRole === 'seller' && payload.new?.seller_id === currentUser?.id) {
   toast('New Order! ', 'Check your orders panel', 'success', 6000);
   if (typeof loadSellerOrders === 'function') loadSellerOrders();
   if (typeof loadSellerStats === 'function') loadSellerStats();
   }
   }).subscribe();

   // Real-time low stock alerts
   db.channel('stock-rt').on('postgres_changes', {
   event: 'UPDATE',
   schema: 'public',
   table: 'products'
   }, payload => {
   const p = payload.new;
   const isTargetMerchant = currentRole === 'seller' && p?.seller_id === currentUser?.id;

   if (isTargetMerchant && p?.stock_quantity !== undefined && p?.low_stock_alert) {
   if (p.stock_quantity <= p.low_stock_alert && p.stock_quantity > 0) {
   toast(`Warning Low Stock: ${p.name}`, `Only ${p.stock_quantity} left inside inventory`, 'warn', 7000);
   }
   }
   }).subscribe();
  }
})(); // ' This explicitly shuts down the self-invoking function thread cleanly.
// --- PHASE 1-4 INJECTIONS ---
function validateInput(str) {
 if (typeof str !== 'string') return '';
 
 // EXCLUSION GUARD: Target actual dangerous HTML tag injections, ignore generic words
 const malformedTagInjection = /<script.*?>.*?<\/script>|<[^>]+on\w+\s*=\s*["'][^"]*["']/i;
 if (malformedTagInjection.test(str)) {
 toast('Security Notice', 'Invalid markdown tags blocked.', 'error');
 throw new Error("HTML markup characters excluded from database capture pipelines.");
 }
 return str.trim();
}

function showAdminPortal() {
 // Admin uses the seller dashboard with the admin tab active
 // (The ds-admin section contains all admin tabs and is gated by guardAdminPanel)
 showSellerDashboard();
 // After render, switch to the admin section
 setTimeout(() => {
 showDash('admin');
 // Populate spd user info if relevant
 if (currentUser) {
 const dash = document.getElementById('dash-user-name');
 if (dash) dash.textContent = currentUser.profile?.name || 'Admin';
 }
 toast('" Admin Portal', 'Welcome back, Commander', 'info', 4000);
 }, 80);
}

function showServiceDashboard() {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 window.bsAppViewActive = true;
 ['buyer-view', 'seller-dashboard', 'storefront-view'].forEach(id => {
 const view = document.getElementById(id);
 if (!view) return;
 view.classList.add('hidden');
 view.style.display = 'none';
 });

 const serviceView = document.getElementById('service-provider-view');
 if (serviceView) {
 serviceView.classList.remove('hidden');
 serviceView.style.display = 'block';
 }
 document.body.classList.add('in-seller');
 currentRole = 'service_provider';

 // Populate user info in SPD sidebar
 const nameEl = document.getElementById('spd-user-name');
 const emailEl = document.getElementById('spd-user-email');
 if (nameEl) nameEl.textContent = currentUser.profile?.name || 'Service Pro';
 if (emailEl) emailEl.textContent = currentUser.email || '';

 // Load data and show default section
 showSpdDash('overview');
 loadMyGigs();
}

function copyReferralLink() {
 const link = document.getElementById('referral-link')?.value;
 if(!link) return;
 navigator.clipboard.writeText(link).then(() => {
 toast('Referral Link Copied! "-', 'Share it to start earning.', 'success');
 });
}

function importDropshipProduct(btn, productId) {
 // Security validation (Phase 4 mock)
 btn.innerHTML = '<span class="spin-anim"><i class="fa-solid fa-circle-notch"></i></span> Importing...';
 // Mock backend delay
 setTimeout(() => {
 btn.innerHTML = '<i class="fa-solid fa-check"></i> Imported';
 btn.classList.add('btn-imported');
 toast('Success', 'Product imported to your store!', 'success');
 }, 1200);
}


function showSpdDash(section) {
 // Hide all sections by adding .hidden class
 document.querySelectorAll('.spd-section').forEach(s => s.classList.add('hidden'));
 // Deactivate all nav items
 document.querySelectorAll('#spd-sidebar .dash-nav-item').forEach(n => n.classList.remove('active'));
 
 // Show target by removing .hidden class
 const el = document.getElementById(`spd-sec-${section}`);
 if (el) el.classList.remove('hidden');
 
 // Activate target nav
 const navEl = document.getElementById(`spd-nav-${section}`);
 if (navEl) navEl.classList.add('active');

 // Load section-specific data
 if (section === 'overview') loadSpdOverview();
 if (section === 'portfolio') loadMyGigs();
 if (section === 'settings') loadSpdSettings();
}

// ====================================================
// SERVICE ECONOMY - Browse & Filter (Buyer Side)
// ====================================================
let _allServiceGigs = [];

async function loadServiceGigs() {
 document.getElementById('svc-skeleton').classList.remove('hidden');
 document.getElementById('svc-grid').classList.add('hidden');
 document.getElementById('svc-empty').classList.add('hidden');

 try {
 const { data, error } = await db.from('service_gigs')
 .select('*, profiles(name, whatsapp)')
 .eq('status', 'active')
 .order('created_at', { ascending: false });
 if (error) throw error;
 _allServiceGigs = data || [];
 renderServiceCards(_allServiceGigs);
 } catch(e) {
 document.getElementById('svc-skeleton').classList.add('hidden');
 document.getElementById('svc-empty').classList.remove('hidden');
 }
}

function filterServices(category) {
 // Update active chip
 document.querySelectorAll('[data-svc]').forEach(c => {
 c.classList.toggle('active', c.dataset.svc === category);
 });
 if (category === 'all') {
 renderServiceCards(_allServiceGigs);
 } else {
 renderServiceCards(_allServiceGigs.filter(g => g.category === category));
 }
}

function renderServiceCards(gigs) {
 document.getElementById('svc-skeleton').classList.add('hidden');
 document.getElementById('svc-count').textContent = gigs.length;

 if (!gigs.length) {
 document.getElementById('svc-grid').classList.add('hidden');
 document.getElementById('svc-empty').classList.remove('hidden');
 return;
 }
 document.getElementById('svc-empty').classList.add('hidden');
 const grid = document.getElementById('svc-grid');
 grid.classList.remove('hidden');

 const categoryIcons = {
 'Plumbing': 'fa-faucet-drip', 'Electrical': 'fa-bolt', 'Cleaning': 'fa-broom',
 'Tailoring': 'fa-scissors', 'Carpentry': 'fa-hammer', 'Painting': 'fa-paint-roller',
 'Photography': 'fa-camera', 'Design': 'fa-pen-nib', 'Catering': 'fa-utensils', 'Other': 'fa-tools'
 };
 const categoryColors = {
 'Plumbing': '#3b82f6', 'Electrical': '#f59e0b', 'Cleaning': '#10b981',
 'Tailoring': '#8b5cf6', 'Carpentry': '#d97706', 'Painting': '#ec4899',
 'Photography': '#6366f1', 'Design': '#14b8a6', 'Catering': '#f43f5e', 'Other': '#6b7280'
 };

 grid.innerHTML = gigs.map(g => {
 const icon = categoryIcons[g.category] || 'fa-tools';
 const color = categoryColors[g.category] || 'var(--green)';
 const provName = g.profiles?.name || 'Service Pro';
 const wa = (g.whatsapp || g.profiles?.whatsapp || '').replace(/\D/g,'');
 const waLink = wa ? `https://wa.me/${wa}?text=Hi%20${encodeURIComponent(provName)}%2C%20I%20found%20you%20on%20BUYSELL%20and%20I'm%20interested%20in%20your%20service%3A%20${encodeURIComponent(g.title)}` : '#';
 const thumbImg = (g.portfolio_urls && g.portfolio_urls.length) ? g.portfolio_urls[0] : '';
 const thumbHtml = thumbImg ? `<img src="${thumbImg}" style="width:100%;height:120px;object-fit:cover">` : `<div style="height:120px;background:linear-gradient(135deg,${color}22,${color}08);display:flex;align-items:center;justify-content:center"><i class="fa-solid ${icon}" style="font-size:2rem;color:${color};opacity:.4"></i></div>`;
 return `
 <div class="card" style="overflow:hidden;transition:transform .2s,box-shadow .2s;cursor:default">
 ${thumbHtml}
 <div style="padding:1rem">
 <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.5rem">
 <div style="width:32px;height:32px;border-radius:8px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0">
 <i class="fa-solid ${icon}" style="color:${color};font-size:.85rem"></i>
 </div>
 <div>
 <div style="font-weight:700;font-size:.88rem;line-height:1.3">${escHtml(g.title)}</div>
 <div style="font-size:.7rem;color:var(--text3)">${escHtml(g.category)} - ${escHtml(g.location || '-')}</div>
 </div>
 </div>
 <p style="font-size:.78rem;color:var(--text2);line-height:1.55;margin-bottom:.65rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${escHtml(g.description || 'No description provided.')}</p>
 <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.75rem">
 <div>
 <div style="font-size:.65rem;color:var(--text3);text-transform:uppercase;letter-spacing:0">Starting from</div>
 <div style="font-size:1.1rem;font-weight:800;color:var(--green)">${fmtN(g.starting_rate || g.price || 0)}</div>
 </div>
 <div style="display:flex;align-items:center;gap:.35rem">
 <div style="width:24px;height:24px;border-radius:50%;background:var(--green-xlt);display:flex;align-items:center;justify-content:center">
 <i class="fa-solid fa-user" style="font-size:.6rem;color:var(--green)"></i>
 </div>
 <span style="font-size:.75rem;font-weight:600">${escHtml(provName)}</span>
 </div>
 </div>
 <div style="display:flex;gap:.5rem">
 <button class="btn btn-outline btn-sm" style="flex:1" onclick="viewProviderProfile(${jsArg(g.provider_id)})">
 <i class="fa-solid fa-user"></i> View Profile
 </button>
 <a href="${waLink}" target="_blank" class="btn btn-primary btn-sm" style="flex:1;text-decoration:none">
 <i class="fa-brands fa-whatsapp"></i> Contact
 </a>
 </div>
 </div>
 </div>`;
 }).join('');
}

// ====================================================
// SERVICE PROVIDER - Overview Stats
// ====================================================
async function loadSpdOverview() {
 if (!currentUser) return;
 try {
  const [{ data: gigs }, { data: bookings }] = await Promise.all([
  db.from('service_gigs')
  .select('id,title,category,starting_rate,status,portfolio_urls')
  .eq('provider_id', currentUser.id)
  .limit(DASHBOARD_PAGE_SIZE),
  db.from('service_bookings')
  .select('id,status,created_at')
  .eq('provider_id', currentUser.id)
  .order('created_at', { ascending: false })
  .limit(DASHBOARD_PAGE_SIZE)
  ]);
  const activeGigs = (gigs || []).filter(g => g.status === 'active');
  const activeBookings = bookings || [];
  const openLeads = activeBookings.filter(b => !['completed', 'cancelled'].includes(String(b.status || '').toLowerCase())).length;
  
  document.getElementById('spd-gigs').textContent = activeGigs.length;
  document.getElementById('spd-views').textContent = activeBookings.length;
  document.getElementById('spd-leads').textContent = openLeads;

 // Populate recent leads section with active gig summary cards
 const leadsContainer = document.querySelector('#spd-sec-overview .card.card-pad.mb-4');
 if (leadsContainer && activeGigs.length > 0) {
 leadsContainer.innerHTML = `
 <h3 class="mb-3"><i class="fa-solid fa-briefcase"></i> Your Active Services</h3>
 ${activeGigs.map(g => {
 const thumb = (g.portfolio_urls && g.portfolio_urls.length) ? g.portfolio_urls[0] : '';
 return `<div style="display:flex;align-items:center;gap:.75rem;padding:.6rem;background:var(--cream);border-radius:10px;border:1px solid var(--border);margin-bottom:.5rem">
 ${thumb ? `<img src="${thumb}" style="width:48px;height:48px;object-fit:cover;border-radius:8px;flex-shrink:0">` : `<div style="width:48px;height:48px;border-radius:8px;background:var(--green-xlt);display:flex;align-items:center;justify-content:center;flex-shrink:0"><i class="fa-solid fa-tools" style="color:var(--green)"></i></div>`}
 <div style="flex:1;min-width:0">
 <div style="font-weight:700;font-size:.85rem">${escHtml(g.title)}</div>
 <div style="font-size:.72rem;color:var(--text3)">${escHtml(g.category)} - ${fmtN(g.starting_rate||0)}</div>
 </div>
 <span class="badge ${g.status==='active'?'badge-green':'badge-red'}">${g.status}</span>
 </div>`;
 }).join('')}`;
 }
 } catch(e) { console.error('SPD overview error:', e); }
}

// ====================================================
// SERVICE PROVIDER - Settings
// ====================================================
async function loadSpdSettings() {
 if (!currentUser?.profile) return;
 const p = currentUser.profile;
 const nameEl = document.getElementById('spd-s-name');
 const waEl = document.getElementById('spd-s-wa');
 const bioEl = document.getElementById('spd-s-bio');
 if (nameEl) nameEl.value = p.name || '';
 if (waEl) waEl.value = p.whatsapp || '';
 if (bioEl) bioEl.value = p.store_description || '';
}

async function saveServiceProfile() {
 if (!currentUser) return;
 const name = document.getElementById('spd-s-name')?.value.trim();
 const wa = document.getElementById('spd-s-wa')?.value.trim();
 const bio = document.getElementById('spd-s-bio')?.value.trim();

 if (!name) { toast('Name required', '', 'warn'); return; }

 try {
 const { error } = await db.from('profiles').update({
 name: validateInput(name),
 whatsapp: wa,
 store_description: validateInput(bio)
 }).eq('id', currentUser.id);
 
 if (error) throw error;
 
 // Update local profile
 currentUser.profile.name = name;
 currentUser.profile.whatsapp = wa;
 currentUser.profile.store_description = bio;
 
 // Update sidebar display
 document.getElementById('spd-user-name').textContent = name;
 
 toast('Profile Saved! OK', 'Your changes are now live.', 'success');
 } catch(e) {
 toast('Save Failed', e.message, 'error');
 }
}

// ====================================================
// SERVICE PROVIDER - Load My Gigs (Portfolio)
// ====================================================
async function loadMyGigs() {
 if (!currentUser) return;
 try {
 const { data } = await db.from('service_gigs')
  .select('id,title,category,description,location,starting_rate,status,portfolio_urls,created_at')
 .eq('provider_id', currentUser.id)
 .order('created_at', { ascending: false });
 const gigs = data || [];
 const countEl = document.getElementById('spd-gigs');
 if (countEl) countEl.textContent = gigs.filter(g => g.status === 'active').length;
 const listEl = document.getElementById('spd-gigs-list');
 if (!listEl) return;
 if (!gigs.length) {
 listEl.innerHTML = '<div class="empty-state"><i class="fa-solid fa-folder-open" style="font-size:2rem;color:var(--border2);display:block;margin-bottom:.65rem"></i><p class="color-text3 text-sm">Your portfolio is empty. Post your first service above!</p></div>';
 return;
 }
 listEl.innerHTML = gigs.map(g => {
 const thumb = (g.portfolio_urls && g.portfolio_urls.length) ? g.portfolio_urls[0] : '';
 const imgCount = (g.portfolio_urls || []).length;
 return `
 <div class="card mb-3" style="overflow:hidden;border-left:3px solid ${g.status==='active'?'var(--green)':'var(--red)'}">
 <div style="display:flex;gap:.75rem;padding:1rem">
 ${thumb 
 ? `<img src="${thumb}" style="width:72px;height:72px;object-fit:cover;border-radius:10px;flex-shrink:0">`
 : `<div style="width:72px;height:72px;border-radius:10px;background:var(--green-xlt);display:flex;align-items:center;justify-content:center;flex-shrink:0"><i class="fa-solid fa-tools" style="color:var(--green);font-size:1.3rem"></i></div>`
 }
 <div style="flex:1;min-width:0">
 <div style="display:flex;justify-content:space-between;align-items:start;gap:.5rem">
 <div>
 <div style="font-weight:700;font-size:.92rem">${escHtml(g.title)}</div>
 <div style="font-size:.72rem;color:var(--text3);margin-top:.15rem">${escHtml(g.category)} - ${escHtml(g.location || '-')}</div>
 </div>
 <span class="badge ${g.status==='active'?'badge-green':'badge-red'}">${g.status}</span>
 </div>
 <p style="font-size:.78rem;color:var(--text2);margin-top:.4rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.45">${escHtml(g.description || 'No description')}</p>
 <div style="display:flex;align-items:center;justify-content:space-between;margin-top:.6rem">
 <div style="display:flex;align-items:center;gap:.75rem">
 <span style="font-weight:800;color:var(--green);font-size:.95rem">${fmtN(g.starting_rate||0)}</span>
 ${imgCount > 0 ? `<span style="font-size:.7rem;color:var(--text3)"><i class="fa-solid fa-images"></i> ${imgCount} photo${imgCount>1?'s':''}</span>` : ''}
 </div>
 <button class="btn btn-ghost btn-sm" style="color:var(--red);font-size:.72rem" onclick="deleteGig(${jsArg(g.id)})">
 <i class="fa-solid fa-trash"></i> Delete
 </button>
 </div>
 </div>
 </div>
 </div>`;
 }).join('');
 } catch(e) { console.error('loadMyGigs error:', e); }
}

async function deleteGig(gigId) {
 if (!confirm('Delete this gig? This cannot be undone.')) return;
 try {
 const { error } = await db.from('service_gigs').delete().eq('id', gigId).eq('provider_id', currentUser.id);
 if (error) throw error;
 toast('Gig Deleted', '', 'success');
 loadMyGigs();
 loadSpdOverview();
 } catch(e) {
 toast('Delete Failed', e.message, 'error');
 }
}

// ====================================================
// SERVICE PROVIDER - Publish Gig (with Image Upload)
// ====================================================
async function publishServiceGig() {
 if (!currentUser) { showModal('auth-modal'); return; }
 const title = document.getElementById('spd-title')?.value.trim();
 const category = document.getElementById('spd-category')?.value;
 const rate = parseFloat(document.getElementById('spd-rate')?.value) || 0;
 const location = document.getElementById('spd-location')?.value.trim();
 const desc = document.getElementById('spd-desc')?.value.trim();
 const wa = document.getElementById('spd-wa')?.value.trim();
 const imgInput = document.getElementById('spd-images');
 const files = imgInput?.files ? Array.from(imgInput.files).slice(0, 4) : [];

 if (!title || !rate || !location || !desc || !wa) {
 toast('Please fill all fields', '', 'warn'); return;
 }

 try {
 toast('Publishing...', 'Uploading your gig', 'info', 3000);

 // Upload portfolio images
 let imageUrls = [];
 for (const file of files) {
 const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'');
 const path = `gigs/${currentUser.id}/${Date.now()}_${Math.random().toString(36).substr(2,5)}.${ext}`;
 const { data, error: upErr } = await db.storage.from('uploads').upload(path, file, { upsert: false });
 if (!upErr && data) {
 const { data: urlData } = db.storage.from('uploads').getPublicUrl(data.path);
 if (urlData?.publicUrl) imageUrls.push(urlData.publicUrl);
 }
 }

 const { error } = await db.from('service_gigs').insert({
 provider_id: currentUser.id,
 title: validateInput(title),
 category,
 starting_rate: rate,
 location: validateInput(location),
 description: validateInput(desc),
 whatsapp: wa,
 portfolio_urls: imageUrls,
 status: 'active',
 created_at: new Date().toISOString()
 });
 if (error) throw error;

 toast('Service Published! ', 'Your gig is now live on BUYSELL', 'success');
 ['spd-title','spd-rate','spd-location','spd-desc','spd-wa'].forEach(id => {
 const el = document.getElementById(id); if (el) el.value = '';
 });
 if (imgInput) imgInput.value = '';
 document.getElementById('spd-img-preview').innerHTML = '';
 const gigsEl = document.getElementById('spd-gigs');
 if (gigsEl) gigsEl.textContent = parseInt(gigsEl.textContent || '0') + 1;
 loadMyGigs();
 } catch(e) {
 toast('Publish Failed', e.message, 'error');
 }
}

// ====================================================
// SERVICE PROVIDER - Image Preview
// ====================================================
document.addEventListener('DOMContentLoaded', () => {
 const imgInput = document.getElementById('spd-images');
 if (imgInput) {
 imgInput.addEventListener('change', () => {
 const preview = document.getElementById('spd-img-preview');
 preview.innerHTML = '';
 const files = Array.from(imgInput.files).slice(0, 4);
 files.forEach(f => {
 const reader = new FileReader();
 reader.onload = e => {
 preview.innerHTML += `<img src="${e.target.result}" style="width:72px;height:72px;object-fit:cover;border-radius:8px;border:2px solid var(--border)">`;
 };
 reader.readAsDataURL(f);
 });
 if (imgInput.files.length > 4) toast('Max 4 images', 'Only the first 4 will be uploaded', 'warn');
 });
 }
});

// ====================================================
// VIEW PROVIDER PROFILE (Buyer Side)
// ====================================================
async function viewProviderProfile(providerId) {
 showModal('sp-profile-modal');

 try {
  const provider = await fetchProfileById(providerId, 'single');
  const { data: gigs } = await db.from('service_gigs')
  .select('id,title,category,description,starting_rate,status,portfolio_urls,created_at')
  .eq('provider_id', providerId)
  .eq('status', 'active')
  .order('created_at', { ascending: false });

 const name = provider?.name || 'Service Pro';
 const wa = (provider?.whatsapp || '').replace(/\D/g, '');
 const allGigs = gigs || [];
 const mainGig = allGigs[0];

 document.getElementById('sp-p-name').textContent = name;
 document.getElementById('sp-p-category').innerHTML = '<i class="fa-solid fa-tag"></i> ' + (mainGig?.category || 'General');
 document.getElementById('sp-p-location').innerHTML = '<i class="fa-solid fa-map-pin"></i> ' + (mainGig?.location || 'Nigeria');
 document.getElementById('sp-p-gig-count').textContent = allGigs.length;
 document.getElementById('sp-p-bio').textContent = provider?.store_description || mainGig?.description || 'No bio available.';

 // Services & Pricing
 const svcList = document.getElementById('sp-p-services-list');
 svcList.innerHTML = allGigs.length
 ? allGigs.map(g => `<div style="display:flex;align-items:center;justify-content:space-between;padding:.65rem .85rem;background:var(--cream);border-radius:10px;border:1px solid var(--border)"><div><div style="font-weight:600;font-size:.85rem">${escHtml(g.title)}</div><div style="font-size:.72rem;color:var(--text3)">${escHtml(g.category)}</div></div><div style="font-weight:800;color:var(--green);font-size:.95rem">\u20A6${(g.starting_rate||g.price||0).toLocaleString()}</div></div>`).join('')
 : '<p class="color-text3 text-sm">No services listed.</p>';

 // Portfolio Gallery
 const allImages = allGigs.flatMap(g => g.portfolio_urls || []);
 const gallery = document.getElementById('sp-p-gallery');
 gallery.innerHTML = allImages.length
 ? allImages.map(url => `<img src="${url}" style="width:100%;aspect-ratio:1;object-fit:cover;cursor:pointer;border-radius:6px" onclick="window.open(${jsArg(url)},'_blank')">`).join('')
 : '<p class="color-text3 text-sm" style="grid-column:1/-1;text-align:center;padding:1rem">No portfolio images yet.</p>';

  const serviceReviews = await loadServiceProviderReviews(providerId);
  const avgRating = serviceReviews.length
  ? (serviceReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / serviceReviews.length).toFixed(1)
  : '0.0';
  document.getElementById('sp-p-rating').textContent = avgRating;
  document.getElementById('sp-p-reviews-count').textContent = String(serviceReviews.length);
  document.getElementById('sp-p-reviews').innerHTML = serviceReviews.length
  ? serviceReviews.slice(0, 8).map(review => `<div class="review-card"><div class="flex justify-between items-center"><strong class="text-sm">${escHtml(review.client?.name || 'Client')}</strong><span class="stars sm">${starIcons(review.rating)}</span></div><p class="review-text">${escHtml(review.comment || review.review_text || '')}</p><span class="text-xs color-text3">${fmtDate(review.created_at)}</span></div>`).join('')
  : '<p class="color-text3 text-sm">No reviews yet. Be the first to hire and review!</p>';

 // WhatsApp CTA
 document.getElementById('sp-p-wa-btn').href = wa
 ? `https://wa.me/${wa}?text=Hi%20${encodeURIComponent(name)}%2C%20I%20found%20you%20on%20BUYSELL%20and%20I'd%20like%20to%20hire%20you.`
 : '#';
 } catch(e) {
 console.error('Profile load error:', e);
 }
}

// ====================================================
// HELP MODAL
// ====================================================
function openHelpModal() { showModal('help-modal'); }

// ====================================================
// ADMIN KYC MANAGEMENT
// ====================================================
function getAdminKycElement(id) {
 return getVisibleElementById(id);
}

async function fetchAdminKycRows(filter) {
 try {
  const result = await callEdge('admin-kyc', { action: 'list', filter });
  const rows = result?.rows || [];
  const profileMap = new Map();
  (result?.profiles || []).forEach(profile => profileMap.set(profile.id, profile));
  return { rows, profileMap };
 } catch (edgeError) {
  console.warn('admin-kyc list failed, falling back to direct query:', edgeError);
 }

 let query = db.from('kyc_verifications').select(KYC_LIST_COLUMNS.join(',')).order('created_at', { ascending: false }).limit(DASHBOARD_PAGE_SIZE);
 if (filter === 'pending') {
  query = query.in('status', ['pending', 'submitted', 'in_review', 'review']);
 } else if (filter !== 'all') {
  query = query.eq('status', filter);
 }
 const { data: rows, error } = await query;
 if (error) throw error;

 const userIds = [...new Set((rows || []).map(k => k.user_id).filter(Boolean))];
 const profileMap = new Map();
 if (userIds.length) {
  const { data: profiles, error: profileError } = await db
  .from('profiles')
  .select('id,name,email,whatsapp')
  .in('id', userIds);
  if (profileError) console.warn('KYC profile lookup failed:', profileError);
  (profiles || []).forEach(profile => profileMap.set(profile.id, profile));
 }
 return { rows: rows || [], profileMap };
}

async function loadAdminKyc() {
 if (!guardAdminPanel()) return;
 const skeleton = getAdminKycElement('adm-kyc-skeleton');
 const list = getAdminKycElement('adm-kyc-list');
 const empty = getAdminKycElement('adm-kyc-empty');
 skeleton?.classList.remove('hidden'); list?.classList.add('hidden'); empty?.classList.add('hidden');

 try {
  const filter = getAdminKycElement('adm-kyc-filter')?.value || 'pending';
  const { rows, profileMap } = await fetchAdminKycRows(filter);

  skeleton?.classList.add('hidden');
  if (!rows || !rows.length) { empty?.classList.remove('hidden'); return; }
 list?.classList.remove('hidden');
 list.style.display = 'flex';

 list.innerHTML = rows.map(k => {
  const profile = profileMap.get(k.user_id) || {};
  const isPending = ['pending', 'submitted', 'in_review', 'review'].includes(String(k.status || '').toLowerCase());
  const statusBadge = k.status === 'approved' ? '<span class="badge badge-green">Approved</span>'
  : k.status === 'rejected' ? '<span class="badge badge-red">Rejected</span>'
  : k.status === 'in_review' ? '<span class="badge badge-gold">AI Reviewed</span>'
  : '<span class="badge badge-gold">Pending</span>';
 return `
 <div class="card card-pad">
 <div class="flex justify-between items-start gap-2 flex-wrap mb-2">
 <div>
 <div class="font-bold">${escHtml(profile.name || 'Unknown')}</div>
 <div class="text-xs color-text3">${escHtml(profile.email || '')}</div>
 </div>
 <div class="flex items-center gap-2">${statusBadge}<span class="text-xs color-text3">${fmtDate(k.created_at)}</span></div>
 </div>
 <div class="flex gap-2 flex-wrap mb-2 text-xs">
 <span class="badge badge-outline">${escHtml(k.doc_type || k.document_type || 'N/A')}</span>
 <span class="color-text3">Doc #: <b>${escHtml(k.doc_number || k.document_number || 'N/A')}</b></span>
 <span class="color-text3">Name on ID: <b>${escHtml(k.full_name || k.legal_name || 'N/A')}</b></span>
 </div>
 <div class="flex gap-2 flex-wrap mb-3">
 ${k.front_url ? `<button type="button" class="btn btn-ghost btn-sm" style="color:var(--blue)" onclick="openKycDocument(${jsArg(k.front_url)})"><i class="fa-solid fa-image"></i> Front</button>` : ''}
 ${k.back_url ? `<button type="button" class="btn btn-ghost btn-sm" style="color:var(--blue)" onclick="openKycDocument(${jsArg(k.back_url)})"><i class="fa-solid fa-image"></i> Back</button>` : ''}
  ${k.selfie_url ? `<button type="button" class="btn btn-ghost btn-sm" style="color:var(--blue)" onclick="openKycDocument(${jsArg(k.selfie_url)})"><i class="fa-solid fa-user"></i> Selfie</button>` : ''}
  </div>
  ${k.admin_note ? `<div class="text-xs color-text3 mb-3"><b>Note:</b> ${escHtml(k.admin_note)}</div>` : ''}
  ${isPending ? `<div class="flex gap-2">
  <button class="btn btn-primary btn-sm" onclick="adminApproveKyc(${jsArg(k.id)},${jsArg(k.user_id)})"><i class="fa-solid fa-check"></i> Approve</button>
  <button class="btn btn-outline btn-sm" style="color:var(--red);border-color:var(--red)" onclick="adminRejectKyc(${jsArg(k.id)},${jsArg(k.user_id)})"><i class="fa-solid fa-times"></i> Reject</button>
  </div>` : ''}
 </div>`;
 }).join('');
 } catch(e) {
 skeleton?.classList.add('hidden');
 if (list) list.innerHTML = `<div class="text-center color-danger p-3">Error: ${escHtml(e.message || 'Could not load KYC submissions')}</div>`;
 list?.classList.remove('hidden');
 }
}

async function adminApproveKyc(kycId, userId) {
 if (!confirm('Approve this KYC submission?')) return;
 try {
  try {
  await callEdge('admin-kyc', { action: 'approve', kyc_id: kycId, user_id: userId });
  } catch (edgeError) {
  console.warn('admin-kyc approve failed, trying legacy admin-action:', edgeError);
  try {
  await callEdge('admin-action', { action: 'approve_kyc', target_id: kycId, data: { user_id: userId } });
  } catch (legacyEdgeError) {
  console.warn('approve_kyc function failed, using scoped update:', legacyEdgeError);
  await updateWithMissingColumnRetry('kyc_verifications', {
  status: 'approved',
  reviewed_at: new Date().toISOString(),
 }, { id: kycId });
 await updateWithMissingColumnRetry('profiles', {
 kyc_status: 'approved',
 verification_status: 'verified',
  seller_verified: true,
  }, { id: userId });
  }
  }
  toast('KYC Approved OK', 'Seller is now verified.', 'success');
  loadAdminKyc();
  } catch(e) { toast('Error', e.message, 'error'); }
}

async function adminRejectKyc(kycId, userId) {
 const reason = prompt('Reason for rejection (optional):') || '';
 try {
  try {
  await callEdge('admin-kyc', { action: 'reject', kyc_id: kycId, user_id: userId, reason });
  } catch (edgeError) {
  console.warn('admin-kyc reject failed, trying legacy admin-action:', edgeError);
  try {
  await callEdge('admin-action', { action: 'reject_kyc', target_id: kycId, data: { user_id: userId, reason } });
  } catch (legacyEdgeError) {
  console.warn('reject_kyc function failed, using scoped update:', legacyEdgeError);
  await updateWithMissingColumnRetry('kyc_verifications', {
  status: 'rejected',
  admin_note: reason,
 reviewed_at: new Date().toISOString(),
 }, { id: kycId });
 await updateWithMissingColumnRetry('profiles', {
 kyc_status: 'rejected',
 verification_status: 'rejected',
  seller_verified: false,
  }, { id: userId });
  }
  }
  toast('KYC Rejected', 'Seller has been notified.', 'info');
  loadAdminKyc();
  } catch(e) { toast('Error', e.message, 'error'); }
}

// ====================================================
// SELLER KYC SUBMISSION
// ====================================================
async function submitKycLegacy(event) {
 event.preventDefault();
 if (!currentUser) { showModal('auth-modal'); return; }
 const btn = document.getElementById('kyc-submit-btn');
 btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Submitting...';

 try {
 const docType = document.getElementById('kyc-doc-type').value;
 const docNum = document.getElementById('kyc-doc-number').value.trim();
 const fullName = document.getElementById('kyc-full-name').value.trim();
 const frontFile = document.getElementById('kyc-front').files[0];
 const backFile = document.getElementById('kyc-back').files?.[0];
 const selfieFile = document.getElementById('kyc-selfie').files[0];

 if (!docType || !docNum || !fullName || !frontFile || !selfieFile) {
 toast('Missing fields', 'Please fill all required fields', 'warn');
 btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-shield-check"></i> Submit Verification';
 return;
 }

 async function __legacyDuplicate_uploadKycFile_8821(file, label) {
 const ext = file.name.split('.').pop();
 const path = `kyc/${currentUser.id}/${label}_${Date.now()}.${ext}`;
 const { error } = await db.storage.from('uploads').upload(path, file);
 if (error) throw new Error(`Upload ${label} failed`);
 const { data } = db.storage.from('uploads').getPublicUrl(path);
 return data.publicUrl;
 }

 const frontUrl = await uploadKycFile(frontFile, 'front');
 const backUrl = backFile ? await uploadKycFile(backFile, 'back') : null;
 const selfieUrl = await uploadKycFile(selfieFile, 'selfie');

 await db.from('kyc_verifications').insert({
 user_id: currentUser.id,
 doc_type: docType,
 document_type: docType,
 doc_number: docNum,
 document_number: docNum,
 full_name: fullName,
 legal_name: fullName,
 front_url: frontUrl,
 back_url: backUrl,
 selfie_url: selfieUrl,
 status: 'pending'
 });

 toast('KYC Submitted! ', 'Your documents are under review.', 'success');
 await db.from('profiles').update({ kyc_status: 'pending' }).eq('id', currentUser.id).then(() => {}).catch(() => {});
 currentUser.profile = { ...(currentUser.profile || {}), kyc_status: 'pending' };
 closeModal('kyc-modal');
 } catch(e) {
 toast('Submission Error', e.message, 'error');
 }
 btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-shield-check"></i> Submit Verification';
}

async function submitKyc(event) {
 event.preventDefault();
 if (!currentUser) { showModal('auth-modal'); return; }
 const btn = document.getElementById('kyc-submit-btn');
 btn.disabled = true;
 btn.innerHTML = '<span class="spinner"></span> Submitting...';

 try {
 const docType = document.getElementById('kyc-doc-type').value;
 const docNum = document.getElementById('kyc-doc-number').value.trim();
 const fullName = document.getElementById('kyc-full-name').value.trim();
 const frontFile = document.getElementById('kyc-front').files[0];
 const backFile = document.getElementById('kyc-back').files?.[0];
 const selfieFile = document.getElementById('kyc-selfie').files[0];

 if (!docType || !docNum || !fullName || !frontFile || !selfieFile) {
 toast('Missing fields', 'Please fill all required fields', 'warn');
 return;
 }

 const allowedTypes = ['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/jfif', 'image/avif'];
 const allowedExts = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'jfif', 'avif'];
 const maxSize = 10 * 1024 * 1024;
 function validateKycFile(file, label) {
 const rawName = file?.name || '';
 const ext = rawName.includes('.') ? rawName.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
 const looksLikeImage = file?.type?.startsWith('image/') || allowedTypes.includes(file?.type) || allowedExts.includes(ext);
 if (!looksLikeImage) throw new Error(`${label} must be an image file.`);
 if (file.size > maxSize) throw new Error(`${label} must be 10MB or smaller.`);
 return allowedExts.includes(ext) ? ext : 'jpg';
 }

 // ID photos are private: kyc-documents/<user id>/<file>, which admins open through signed links.
 const kycImageTypes = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif' };
 async function uploadKycFile(file, label) {
 const ext = validateKycFile(file, label);
 const path = `${currentUser.id}/${label}_${Date.now()}.${ext}`;
 // The bucket accepts listed image types only, and some phones send photos without one.
 const photo = new Blob([file], { type: kycImageTypes[ext] || 'image/jpeg' });
 const { data, error } = await db.storage.from(KYC_DOCUMENT_BUCKET).upload(path, photo, { contentType: photo.type, upsert: false });
 if (error) throw error;
 return privateStorageObjectUrl(KYC_DOCUMENT_BUCKET, data.path);
 }

 const frontUrl = await uploadKycFile(frontFile, 'front');
 const backUrl = backFile ? await uploadKycFile(backFile, 'back') : null;
 const selfieUrl = await uploadKycFile(selfieFile, 'selfie');

 const insertedKyc = await insertWithMissingColumnRetry('kyc_verifications', {
  user_id: currentUser.id,
  doc_type: docType,
  document_type: docType,
  doc_number: docNum,
  document_number: docNum,
  full_name: fullName,
  legal_name: fullName,
  front_url: frontUrl,
  back_url: backUrl,
  selfie_url: selfieUrl,
  status: 'pending',
  created_at: new Date().toISOString(),
 });

 try {
 await updateWithMissingColumnRetry('profiles', {
 kyc_status: 'pending',
 verification_status: 'pending',
 seller_verified: false,
 }, { id: currentUser.id });
 } catch (profileError) {
 console.warn('Direct profile KYC status update skipped (managed by database trigger/platform operations):', profileError.message || profileError);
 }
 currentUser.profile = { ...(currentUser.profile || {}), kyc_status: 'pending' };

  let autoKycResult = null;
  try {
  autoKycResult = await callEdge('auto-verify-kyc', insertedKyc?.id ? { kyc_id: insertedKyc.id } : {});
  currentUser.profile = {
  ...(currentUser.profile || {}),
  kyc_status: autoKycResult.status || currentUser.profile?.kyc_status || 'pending',
  verification_status: autoKycResult.status === 'rejected' ? 'rejected' : (autoKycResult.verified ? 'verified' : 'pending'),
  seller_verified: !!autoKycResult.verified,
  };
 } catch (autoError) {
 console.warn('Automatic KYC verification unavailable:', autoError);
 }

 document.getElementById('kyc-form')?.reset();
 document.getElementById('kyc-front-label').textContent = 'Tap to upload front of ID';
 document.getElementById('kyc-back-label').textContent = 'Tap to upload back of ID';
 const selfieLabel = document.getElementById('kyc-selfie-label');
 if (selfieLabel) selfieLabel.textContent = 'Take a selfie holding your ID next to your face';
 closeModal('kyc-modal');
  if (autoKycResult?.status === 'rejected') {
  toast('KYC Rejected', autoKycResult.reason || 'Please resubmit clear documents.', 'error', 7000);
  } else if (autoKycResult?.verified) {
  toast('KYC Verified!', 'Your seller account is now verified.', 'success');
  } else if (autoKycResult?.ai_passed) {
  toast('KYC Pre-check Passed', 'Your documents passed AI pre-check and are ready for admin review.', 'success');
  } else {
  toast('KYC Submitted!', 'Seller dashboard access is now open while verification is reviewed.', 'success');
  }
  await showSellerDashboard();
 } catch(e) {
 toast('Submission Error', e.message, 'error');
 } finally {
 btn.disabled = false;
 btn.innerHTML = '<i class="fa-solid fa-shield-check"></i> Submit Verification';
 }
}

// ====================================================
// ADMIN REPORT EXPORT
// ====================================================
async function exportAdminReport() {
 if (!guardAdminPanel()) return;
 toast('Generating...', 'Preparing your CSV report', 'info');
 try {
 const [{ data: sellers }, { data: orders }] = await Promise.all([
  db.from('profiles').select('id,name,email,role,commission_paid,trial_end,created_at').eq('role', 'seller'),
  db.from('orders').select('id,buyer_id,status,total_amount,payment_method,created_at').order('created_at', { ascending: false }).limit(500)
 ]);

 let csv = 'Section,ID,Name,Email,Role,Free Access,Access Expiry,Created\n';
 (sellers || []).forEach(s => {
 csv += `Seller,${s.id},${escHtml(s.name||'')},${s.email||''},${s.role},${s.commission_paid},${s.trial_end||''},${s.created_at}\n`;
 });
 csv += '\nSection,Order ID,Buyer,Status,Total,Payment Method,Created\n';
 (orders || []).forEach(o => {
  csv += `Order,${o.id},${o.buyer_id},${o.status},${o.total_amount||0},${o.payment_method||''},${o.created_at}\n`;
 });

 const blob = new Blob([csv], { type: 'text/csv' });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url; a.download = `buysell_report_${new Date().toISOString().slice(0,10)}.csv`;
 a.click(); URL.revokeObjectURL(url);
 toast('Report Downloaded OK', '', 'success');
 } catch(e) { toast('Export Error', e.message, 'error'); }
}

// ====================================================
// PWA INSTALL BAR
// ====================================================
function dismissInstallBar() {
 document.getElementById('pwa-banner')?.classList.remove('show');
}

async function installPWA() {
 if (typeof window.bsShowPwaInstall === 'function' && window.bsShowPwaInstall()) {
  dismissInstallBar();
  return;
 }
 if (!deferredInstallPrompt) {
  dismissInstallBar();
  toast('Install unavailable', 'Use your browser menu to add BUYSELL to your home screen.', 'info', 5000);
  return;
 }
 deferredInstallPrompt.prompt();
 await deferredInstallPrompt.userChoice.catch(() => null);
 deferredInstallPrompt = null;
 dismissInstallBar();
}

function dismissPWA() {
 dismissInstallBar();
}

// ====================================================
// WISHLIST
// ====================================================

function saveWishlist() {
 appStorage.setItem('bs_wishlist', JSON.stringify(wishlist));
 updateWishlistCount();
 syncWishlistHearts();
}

// The hearts on product cards follow the wishlist, wherever it was changed.
function syncWishlistHearts() {
 document.querySelectorAll('.prod-wish[data-wish-id]').forEach(btn => {
  const saved = wishlist.includes(btn.dataset.wishId);
  if (btn.classList.contains('is-saved') === saved) return;
  btn.classList.toggle('is-saved', saved);
  btn.setAttribute('aria-pressed', String(saved));
  btn.title = saved ? 'Saved to your wishlist' : 'Save to wishlist';
  btn.innerHTML = `<i class="fa-${saved ? 'solid' : 'regular'} fa-heart${saved ? ' prod-wish-pop' : ''}" aria-hidden="true"></i>`;
 });
}

function updateWishlistCount() {
 const countEl = document.getElementById('wishlist-count');
 if (!countEl) return;
 countEl.textContent = wishlist.length;
 countEl.classList.toggle('hidden', wishlist.length === 0);
}

function updateModalWishBtn() {
 const btn = document.getElementById('modal-wishlist-btn');
 const productId = currentProd?.id;
 if (!btn || !productId) return;
 const saved = wishlist.includes(productId);
 btn.innerHTML = saved
 ? '<i class="fa-solid fa-heart" style="color:#ef4444"></i>'
 : '<i class="fa-regular fa-heart"></i>';
 btn.setAttribute('aria-label', saved ? 'Remove from wishlist' : 'Save to wishlist');
}

function toggleWishlist(productId, event) {
 if (event) event.stopPropagation(); // Prevents opening product modal if clicked on a card
 
 const idx = wishlist.indexOf(productId);
 if (idx > -1) {
 wishlist.splice(idx, 1);
 toast('Removed', 'Removed from wishlist', 'info');
 } else {
 wishlist.push(productId);
 toast('Added ', 'Saved to wishlist', 'success');
 }
 
 saveWishlist();
 updateModalWishBtn(); // Update modal heart if open
 
 // Refresh wishlist list if modal is open
 if (document.getElementById('wishlist-modal').classList.contains('open')) {
 showWishlistModal();
 }
}

// The saved products last loaded into the wishlist, newest saved first, so
// removing one or adding all to the cart needs no new request.
let wishlistLoadedItems = [];
let wishlistMissingCount = 0;

function wishlistItemPrice(product) {
 const flash = Boolean(product.flash_price && product.flash_end && new Date(product.flash_end) > new Date());
 return { flash, price: Number(flash ? product.flash_price : product.price) || 0 };
}

function wishlistCartItem(product) {
 const { flash, price } = wishlistItemPrice(product);
 return {
  id: product.id,
  name: product.name,
  price,
  image_url: productThumbnail(product),
  seller_id: product.seller_id,
  profiles: product.profiles,
  shipping_fee: product.shipping_fee,
  shipping_cost: product.shipping_cost,
  is_flash: flash,
 };
}

// Sold out only when the seller says so; no stock figure means it can be ordered.
function wishlistSoldOut(product) {
 return product.stock_quantity !== null && product.stock_quantity !== undefined && Number(product.stock_quantity) <= 0;
}

function setWishlistSummary(text) {
 const summary = document.getElementById('wishlist-summary');
 if (summary) summary.textContent = text;
}

function renderWishlistEmpty(container) {
 setWishlistSummary('Products you save will appear here');
 container.innerHTML = `<div class="wl-empty">
  <span class="wl-empty-icon"><i class="fa-regular fa-heart"></i></span>
  <h3>Nothing saved yet</h3>
  <p>Tap the heart on any product to keep it here for later.</p>
  <button type="button" class="btn btn-primary" onclick="closeModal('wishlist-modal');switchBuyerTab?.('shop')"><i class="fa-solid fa-bag-shopping"></i> Start shopping</button>
 </div>`;
}

function renderWishlistItems() {
 const container = document.getElementById('wishlist-items');
 if (!container) return;
 const items = wishlistLoadedItems;
 if (!items.length && !wishlistMissingCount) {
  renderWishlistEmpty(container);
  return;
 }
 const available = items.filter(product => !wishlistSoldOut(product));
 setWishlistSummary(`${items.length} saved ${items.length === 1 ? 'product' : 'products'}`);

 const toolbar = items.length ? `<div class="wl-toolbar">
  <button type="button" class="wl-text-btn" onclick="clearWishlist()">Clear all</button>
  ${available.length ? `<button type="button" class="btn btn-primary btn-sm" onclick="addAllWishlistToCart()"><i class="fa-solid fa-cart-plus"></i> Add all to cart${available.length > 1 ? ` (${available.length})` : ''}</button>` : ''}
 </div>` : '';

 const missing = wishlistMissingCount ? `<div class="wl-note">
  <i class="fa-solid fa-circle-info"></i>
  <span>${wishlistMissingCount} saved ${wishlistMissingCount === 1 ? 'product is' : 'products are'} no longer for sale.</span>
  <button type="button" class="wl-text-btn" onclick="removeMissingWishlistItems()">Remove</button>
 </div>` : '';

 const cards = items.map(product => {
  const { flash, price } = wishlistItemPrice(product);
  const original = Number(product.original_price) || 0;
  const off = original > price && price > 0 ? Math.round((1 - price / original) * 100) : 0;
  const soldOut = wishlistSoldOut(product);
  const stock = Number(product.stock_quantity);
  const stockNote = soldOut
   ? '<span class="wl-stock is-out">Sold out</span>'
   : Number.isFinite(stock) && product.stock_quantity !== null && stock > 0 && stock <= 5
    ? `<span class="wl-stock is-low">Only ${stock} left</span>`
    : '<span class="wl-stock">In stock</span>';
  const store = product.profiles?.store_name || product.profiles?.name || '';
  const name = product.name || 'Product';
  const id = jsArg(product.id);
  return `<article class="wl-item${soldOut ? ' is-sold-out' : ''}">
   <button type="button" class="wl-media" onclick="openWishlistProduct(${id})" aria-label="View ${escAttr(name)}">
    <img src="${escAttr(productThumbnail(product, 240) || PRODUCT_PLACEHOLDER_IMAGE)}" alt="" loading="lazy">
    ${flash ? '<span class="wl-badge"><i class="fa-solid fa-bolt"></i> Flash</span>' : off >= 5 ? `<span class="wl-badge">-${off}%</span>` : ''}
   </button>
   <div class="wl-info">
    <button type="button" class="wl-name" onclick="openWishlistProduct(${id})">${escHtml(name)}</button>
    ${store ? `<span class="wl-store"><i class="fa-solid fa-store"></i> ${escHtml(store)}</span>` : ''}
    <div class="wl-price"><strong>${fmtN(price)}</strong>${off >= 5 ? `<s>${fmtN(original)}</s>` : ''}</div>
    ${stockNote}
   </div>
   <div class="wl-actions">
    <button type="button" class="btn btn-primary btn-sm wl-cart" onclick="addWishlistItemToCart(${id})" ${soldOut ? 'disabled' : ''}>
     <i class="fa-solid fa-cart-plus"></i><span>${soldOut ? 'Sold out' : 'Add to cart'}</span>
    </button>
    <button type="button" class="wl-remove" onclick="removeFromWishlist(${id})" aria-label="Remove ${escAttr(name)} from wishlist" title="Remove">
     <i class="fa-regular fa-trash-can"></i>
    </button>
   </div>
  </article>`;
 }).join('');

 container.innerHTML = `${toolbar}${missing}<div class="wl-list">${cards}</div>`;
}

async function showWishlistModal() {
 showModal('wishlist-modal');
 const container = document.getElementById('wishlist-items');
 if (!container) return;
 if (!wishlist.length) {
  wishlistLoadedItems = [];
  wishlistMissingCount = 0;
  renderWishlistEmpty(container);
  return;
 }

 setWishlistSummary(`${wishlist.length} saved ${wishlist.length === 1 ? 'product' : 'products'}`);
 container.innerHTML = `<div class="wl-list" aria-busy="true">${'<div class="wl-item wl-skeleton"><span></span><div><i></i><i></i><i></i></div></div>'.repeat(Math.min(wishlist.length, 3))}</div>`;

 try {
  const { data } = await fetchProductRows(q => q.in('id', wishlist).limit(60));
  const rows = await hydrateProductProfiles(data || []);
  // Newest saved first.
  const order = [...wishlist].reverse();
  wishlistLoadedItems = (rows || [])
   .filter(product => product && order.includes(product.id))
   .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  wishlistMissingCount = Math.max(0, wishlist.length - wishlistLoadedItems.length);
  renderWishlistItems();
 } catch (e) {
  console.warn('Wishlist load failed:', e);
  container.innerHTML = `<div class="wl-empty">
   <span class="wl-empty-icon is-error"><i class="fa-solid fa-wifi"></i></span>
   <h3>Couldn't load your saved products</h3>
   <p>Check your connection and try again.</p>
   <button type="button" class="btn btn-primary" onclick="showWishlistModal()"><i class="fa-solid fa-rotate-right"></i> Try again</button>
  </div>`;
 }
}

function openWishlistProduct(id) {
 closeModal('wishlist-modal');
 openProduct(id);
}

function addWishlistItemToCart(id) {
 const product = wishlistLoadedItems.find(item => item.id === id);
 if (!product || wishlistSoldOut(product)) return;
 if (window.BuysellChoices?.needsChoices(product)) {
  toast('Choose your size or option', 'Pick it on the product page, then add it to your cart.', 'info', 3500);
  openWishlistProduct(id);
  return;
 }
 addToCart(wishlistCartItem(product));
}

function addAllWishlistToCart() {
 const available = wishlistLoadedItems.filter(product => !wishlistSoldOut(product));
 if (!available.length) return;
 // Products that need a size or photo choice are chosen on their own page.
 const needChoice = available.filter(product => window.BuysellChoices?.needsChoices(product));
 const ready = available.filter(product => !needChoice.includes(product));
 ready.forEach(product => addToCart(wishlistCartItem(product), { quiet: true }));
 if (!ready.length) {
  toast('Choose sizes or options first', 'Open each saved product to pick your size or the one you want.', 'info', 4500);
  return;
 }
 toast('Added to cart', `${ready.length} saved ${ready.length === 1 ? 'product' : 'products'} added${needChoice.length ? `. ${needChoice.length} need a size or option: open them to choose.` : ''}`, 'success', 4500);
 closeModal('wishlist-modal');
 if (typeof openCart === 'function') openCart();
}

function removeFromWishlist(id) {
 wishlist = wishlist.filter(savedId => savedId !== id);
 wishlistLoadedItems = wishlistLoadedItems.filter(product => product.id !== id);
 saveWishlist();
 updateModalWishBtn();
 renderWishlistItems();
}

function removeMissingWishlistItems() {
 const loaded = new Set(wishlistLoadedItems.map(product => product.id));
 wishlist = wishlist.filter(id => loaded.has(id));
 wishlistMissingCount = 0;
 saveWishlist();
 renderWishlistItems();
}

function clearWishlist() {
 if (!window.confirm('Remove every product from your wishlist?')) return;
 wishlist = [];
 wishlistLoadedItems = [];
 wishlistMissingCount = 0;
 saveWishlist();
 updateModalWishBtn();
 renderWishlistItems();
}

// ====================================================
// COMPARE
// ====================================================
function saveCompare() {
 appStorage.setItem('bs_compare', JSON.stringify(compareList));
 const bar = document.getElementById('compare-bar');
 const countEl = document.getElementById('compare-count');
 if (bar) bar.classList.toggle('hidden', compareList.length === 0);
 if (countEl) countEl.textContent = compareList.length;
}

function clearCompare() { compareList = []; saveCompare(); }

async function showCompareModal() {
 if (compareList.length < 2) { toast('Add more', 'Select at least 2 products to compare', 'warn'); return; }
 showModal('compare-modal');
 const container = document.getElementById('compare-content');
 container.innerHTML = '<div class="text-center p-3"><span class="spinner"></span></div>';
 try {
  const { data: items } = await db.from('products').select('id,name,price,category,condition,location').in('id', compareList.slice(0, 4));
 if (!items || items.length < 2) { container.innerHTML = '<p class="text-center color-text3">Could not load products.</p>'; return; }
 const fields = ['name','price','category','condition','location'];
 let html = '<table class="data-table" style="width:100%"><thead><tr><th>Feature</th>';
 items.forEach(p => { html += `<th style="min-width:140px">${escHtml(p.name)}</th>`; });
 html += '</tr></thead><tbody>';
 fields.forEach(f => {
 html += `<tr><td class="font-bold text-xs">${f.charAt(0).toUpperCase()+f.slice(1)}</td>`;
 items.forEach(p => { html += `<td class="text-sm">${f==='price' ? fmtN(p[f]) : escHtml(String(p[f]||'N/A'))}</td>`; });
 html += '</tr>';
 });
 html += '</tbody></table>';
 container.innerHTML = html;
 } catch(e) { container.innerHTML = '<p class="text-center color-danger">Error</p>'; }
}

// ====================================================
// MESSAGING
// ====================================================
let pendingMessageImage = null;

function extractMessageImageUrl(message = {}) {
 const direct = message.image_url || message.attachment_url || message.media_url || message.file_url;
 if (direct) return sanitizeUrl(direct);
 const meta = typeof message.metadata === 'string'
 ? (() => { try { return JSON.parse(message.metadata); } catch { return {}; } })()
 : (message.metadata || {});
 const metaUrl = meta.image_url || meta.attachment_url || meta.media_url || meta.url;
 if (metaUrl) return sanitizeUrl(metaUrl);
 const content = String(message.content || '');
 const match = content.match(/https?:\/\/[^\s]+?\.(?:jpg|jpeg|png|webp|gif|avif|heic|heif)(?:\?[^\s]*)?/i);
 return match ? sanitizeUrl(match[0]) : '';
}

function messageTextWithoutImageUrl(message = {}) {
 const imageUrl = extractMessageImageUrl(message);
 const content = String(message.content || '').trim();
 return imageUrl ? content.replace(imageUrl, '').trim() : content;
}

function renderMessageBubble(message, { joinPrev = false, joinNext = false } = {}) {
 const isMine = message.sender_id === currentUser?.id;
 const imageUrl = message.localImageUrl || extractMessageImageUrl(message);
 const text = messageTextWithoutImageUrl(message);
 const status = isMine ? (message.status || (message.is_read ? 'read' : 'sent')) : '';
 const tick = {
  sending: ['fa-regular fa-clock', 'Sending'],
  sent: ['fa-solid fa-check', 'Sent'],
  read: ['fa-solid fa-check-double', 'Read'],
  failed: ['fa-solid fa-circle-exclamation', 'Not sent'],
 }[status];
 const classes = ['msg-bubble', isMine ? 'mine' : 'theirs', imageUrl ? 'has-image' : '', text ? '' : 'image-only',
  joinPrev ? 'join-prev' : '', joinNext ? 'join-next' : '', status ? `is-${status}` : ''].filter(Boolean).join(' ');
 const image = imageUrl
  ? `<button type="button" class="msg-image-btn" data-chat-image="${escAttr(imageUrl)}" aria-label="Open photo"><img src="${escAttr(imageUrl)}" alt="Photo" class="msg-image" loading="lazy"></button>`
  : '';
 const body = text ? `<div class="msg-text">${linkifyChatText(text)}</div>` : '';
 const meta = `<span class="msg-meta"><time datetime="${escAttr(message.created_at)}">${formatMsgTime(message.created_at)}</time>${tick ? `<i class="${tick[0]} msg-tick" title="${tick[1]}" aria-label="${tick[1]}"></i>` : ''}</span>`;
 const retry = status === 'failed'
  ? `<button type="button" class="msg-retry" data-chat-retry="${escAttr(message.id)}"><i class="fa-solid fa-rotate-right"></i> Not sent. Tap to retry</button>`
  : '';
 return `<div class="msg-row ${isMine ? 'mine' : 'theirs'}${joinPrev ? ' join-prev' : ''}${joinNext ? ' join-next' : ''}"><div class="${classes}">${image}${body}${meta}</div>${retry}</div>`;
}

// Escapes the text and turns http(s) links into links that open in a new tab.
// Links are found before escaping, since escHtml also escapes "/".
function linkifyChatText(text) {
 const source = String(text || '');
 let html = '';
 let last = 0;
 for (const match of source.matchAll(/https?:\/\/[^\s<>"']+/g)) {
  const url = match[0].replace(/[).,!?;:]+$/, '');
  html += escHtml(source.slice(last, match.index));
  html += `<a href="${escAttr(url)}" target="_blank" rel="noopener noreferrer nofollow">${escHtml(url)}</a>`;
  last = match.index + url.length;
 }
 return html + escHtml(source.slice(last));
}

function messagePreviewText(message = {}) {
 const text = messageTextWithoutImageUrl(message);
 return text || (extractMessageImageUrl(message) ? 'Image' : '');
}

function clearMessageImage() {
 pendingMessageImage = null;
 const input = document.getElementById('msg-image-input');
 const preview = document.getElementById('msg-image-preview');
 if (input) input.value = '';
 if (preview) {
 preview.classList.add('hidden');
 preview.innerHTML = '';
 }
 updateChatSendState();
}

async function openAdminSupportChat(prefill = '') {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 try {
 const { data, error } = await db.from('profiles')
 .select('id,name,email')
 .eq('role', 'admin')
 .neq('id', currentUser.id)
 .limit(1);
 if (error) throw error;
 const admin = data?.[0];
 if (!admin?.id) throw new Error('Admin profile unavailable');
 await openConversation(admin.id, admin.name || admin.email || 'Admin Support');
 const input = document.getElementById('msg-input');
 if (input && prefill && !input.value) {
 input.value = prefill;
 input.focus();
 }
 } catch (_) {
 window.open('https://wa.me/2348116833356?text=Hello%20BUYSELL%20Support', '_blank');
 }
}

function handleMessageImageSelect(input) {
 const file = input?.files?.[0];
 if (!file) { clearMessageImage(); return; }
 const allowedTypes = ['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];
 const allowedExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif'];
 const ext = (file.name || '').includes('.') ? file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
 const looksLikeImage = file.type?.startsWith('image/') || allowedTypes.includes(file.type) || allowedExts.includes(ext);
 if (!looksLikeImage) {
 toast('Invalid image', 'Please choose a JPG, PNG, WebP, GIF, AVIF, or HEIC image.', 'warn');
 clearMessageImage();
 return;
 }
 if (file.size > 8 * 1024 * 1024) {
 toast('Image too large', 'Maximum chat image size is 8MB.', 'warn');
 clearMessageImage();
 return;
 }
 pendingMessageImage = file;
 const preview = document.getElementById('msg-image-preview');
 if (preview) {
 const url = URL.createObjectURL(file);
 preview.innerHTML = `<img src="${escAttr(url)}" alt=""><span>${escHtml(file.name || 'Selected image')}</span><button type="button" onclick="clearMessageImage()" title="Remove image"><i class="fa-solid fa-times"></i></button>`;
 preview.classList.remove('hidden');
 }
 updateChatSendState();
}

function openMessageModal(partnerId, partnerName = 'Seller', productId = null) {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 if (!partnerId) { toast('Seller unavailable', 'This product seller could not be found.', 'error'); return; }
 if (partnerId === currentUser.id) { toast('This is your listing', 'You cannot message yourself about this product.', 'info'); return; }
 const label = partnerName || 'Seller';
 openConversation(partnerId, label, productId);
 const input = document.getElementById('msg-input');
 if (input && productId && !input.value) input.placeholder = `Ask ${label} about this product...`;
}

function getMsgMissingColumn(error) {
 const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
 const quoted = text.match(/'([^']+)' column/i)
 || text.match(/column "([^"]+)"/i)
 || text.match(/column [^.]+\.([a-zA-Z0-9_]+) does not exist/i);
 return quoted?.[1] || '';
}

function isMissingMessagesTable(error) {
 const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`.toLowerCase();
 return text.includes('could not find the table') || text.includes('relation "public.messages" does not exist') || text.includes('messages') && text.includes('schema cache');
}

const MESSAGE_SELECTS = [
 'id,sender_id,receiver_id,body,message,content,image_url,product_id,is_read,created_at',
 'id,sender_id,receiver_id,content,image_url,product_id,is_read,created_at',
 'id,sender_id,receiver_id,message,image_url,product_id,is_read,created_at',
 'id,sender_id,receiver_id,body,image_url,product_id,is_read,created_at',
 'id,sender_id,receiver_id,content,is_read,created_at',
 'id,sender_id,receiver_id,message,is_read,created_at',
 'id,sender_id,receiver_id,body,is_read,created_at',
];

async function queryMessages(buildQuery) {
 let lastError = null;
 for (const columns of MESSAGE_SELECTS) {
  const { data, error } = await buildQuery(columns);
  if (!error) return data || [];
  lastError = error;
  if (isMissingMessagesTable(error)) {
  throw new Error('Messaging database table is missing. Create the messages table in Supabase to enable inbox chat.');
  }
  if (getMsgMissingColumn(error)) continue;
  throw error;
 }
 throw lastError || new Error('Could not load messages.');
}

const CHAT_PROFILE_COLUMNS = ['id', 'name', 'email', 'whatsapp', 'store_name', 'logo_url', 'seller_verified', 'last_seen_at', 'role'];

async function getProfilesByIds(ids) {
 const unique = [...new Set((ids || []).filter(Boolean))];
 if (!unique.length) return {};
 let columns = [...CHAT_PROFILE_COLUMNS];
 while (columns.length > 1) {
  const { data, error } = await db.from('profiles').select(columns.join(',')).in('id', unique);
  if (!error) return Object.fromEntries((data || []).map(p => [p.id, p]));
  const missing = getMsgMissingColumn(error);
  if (!missing || !columns.includes(missing)) return {};
  columns = columns.filter(column => column !== missing);
 }
 return {};
}

function formatMsgTime(date) {
 if (!date) return '';
 return new Date(date).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' });
}

function formatMsgDay(date) {
 if (!date) return '';
 const d = new Date(date);
 const today = new Date();
 const yesterday = new Date();
 yesterday.setDate(today.getDate() - 1);
 if (d.toDateString() === today.toDateString()) return 'Today';
 if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
 return d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

function normalizeMessageRows(rows) {
 return (rows || []).map(m => ({
 ...m,
 content: String(m.content || m.message || m.body || '').trim(),
 created_at: m.created_at || new Date().toISOString(),
 is_read: !!m.is_read,
 })).filter(m => m.sender_id && m.receiver_id);
}

function partnerNameFromProfile(profile, fallback = 'User') {
 return profile?.store_name || profile?.name || profile?.email || fallback;
}

// ====================================================
// CHAT
// ====================================================
// Phones use the inbox page, then a conversation page; computers get one
// two-pane page (chats on the left, the open chat on the right). Messages show
// at once while they send, update live, and carry read ticks.
const CHAT_PAGE_SIZE = 60;
const CHAT_GROUP_MS = 5 * 60 * 1000;

function isChatSplit() {
 return window.matchMedia?.('(min-width: 1024px)').matches === true;
}

function isChatConversationOpen() {
 const modal = document.getElementById('message-modal');
 return Boolean(modal?.classList.contains('open') && !modal.classList.contains('chat-no-selection'));
}

function chatProfile(partnerId) {
 return chatState.profiles[partnerId] || {};
}

function chatPartnerName(partnerId, fallback = 'User') {
 const profile = chatProfile(partnerId);
 if (!profile.store_name && ['admin', 'super_admin'].includes(String(profile.role || ''))) return 'BUYSELL Support';
 return partnerNameFromProfile(profile, fallback);
}

function chatIsVerified(profile = {}) {
 return profile.seller_verified === true || ['admin', 'super_admin'].includes(String(profile.role || ''));
}

// Profiles record last_seen_at every minute while BUYSELL is open.
function chatIsOnline(profile = {}) {
 return Boolean(profile.last_seen_at) && Date.now() - new Date(profile.last_seen_at).getTime() < 150000;
}

function chatPresenceText(profile = {}) {
 if (!profile.last_seen_at) return '';
 const minutes = (Date.now() - new Date(profile.last_seen_at).getTime()) / 60000;
 if (minutes < 2.5) return 'Online';
 if (minutes < 60) return `Active ${Math.max(1, Math.round(minutes))} min ago`;
 if (minutes < 1440) return `Active ${Math.round(minutes / 60)} h ago`;
 return `Last seen ${formatMsgDay(profile.last_seen_at)}`;
}

function chatInitials(name) {
 return String(name || 'U').trim().split(/\s+/).slice(0, 2).map(word => word[0] || '').join('').toUpperCase() || 'U';
}

function chatAvatarTone(id) {
 let hash = 0;
 for (const character of String(id || '')) hash = (hash * 31 + character.charCodeAt(0)) % 997;
 return (hash % 6) + 1;
}

// Store logos that would not load (deleted files): show initials for them instead.
const chatBrokenLogos = new Set();

function chatAvatarFailed(img) {
 chatBrokenLogos.add(img.getAttribute('src'));
 img.replaceWith(document.createTextNode(img.dataset.initials || 'U'));
}

function chatAvatarInner(partnerId, name = chatPartnerName(partnerId)) {
 const profile = chatProfile(partnerId);
 const logo = sanitizeUrl(profile.logo_url || '');
 const online = chatIsOnline(profile) ? '<span class="chat-online" title="Online"></span>' : '';
 return logo && !chatBrokenLogos.has(logo)
  ? `<img src="${escAttr(logo)}" alt="" loading="lazy" data-initials="${escAttr(chatInitials(name))}" onerror="chatAvatarFailed(this)">${online}`
  : `${escHtml(chatInitials(name))}${online}`;
}

function chatListTime(date) {
 if (!date) return '';
 const value = new Date(date);
 const now = new Date();
 if (value.toDateString() === now.toDateString()) return formatMsgTime(date);
 if (formatMsgDay(date) === 'Yesterday') return 'Yesterday';
 if (now - value < 7 * 86400000) return value.toLocaleDateString('en-NG', { weekday: 'short' });
 return value.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

function setupChatUi() {
 if (!chatState.uiReady) {
  chatState.uiReady = true;
  document.addEventListener('click', handleChatClick);
  document.addEventListener('input', event => {
   const search = event.target.closest?.('[data-chat-search]');
   if (!search) return;
   chatState.query = search.value;
   document.querySelectorAll('[data-chat-search]').forEach(other => { if (other !== search) other.value = search.value; });
   renderChatThreads();
  });
  document.addEventListener('keydown', event => {
   if (event.key === 'Escape' && !document.getElementById('chat-lightbox')?.classList.contains('hidden')) closeChatLightbox();
  });
  document.addEventListener('visibilitychange', () => {
   if (!document.hidden && isChatConversationOpen() && currentChatPartner) markChatRead(currentChatPartner);
  });
  // Keep "Online" / "Active 5 min ago" current while a chat is open.
  chatState.presenceTimer = setInterval(() => {
   if (!isChatConversationOpen() || !currentChatPartner || document.hidden) return;
   const partnerId = currentChatPartner;
   getProfilesByIds([partnerId]).then(profiles => {
    Object.assign(chatState.profiles, profiles);
    if (currentChatPartner === partnerId) renderChatHeader();
   }).catch(() => {});
  }, 60000);
 }
 const input = document.getElementById('msg-input');
 if (input && input.dataset.chatReady !== 'true') {
  input.dataset.chatReady = 'true';
  input.addEventListener('input', () => {
   autoSizeChatInput();
   updateChatSendState();
   announceTyping();
  });
 }
 const conversation = document.getElementById('msg-conversation');
 if (conversation && conversation.dataset.chatReady !== 'true') {
  conversation.dataset.chatReady = 'true';
  conversation.addEventListener('scroll', () => {
   chatState.stick = chatNearBottom();
   if (chatState.stick) document.getElementById('msg-jump')?.classList.add('hidden');
  }, { passive: true });
  // Photos load after the first scroll; keep the newest message in view.
  conversation.addEventListener('load', event => {
   if (event.target.tagName === 'IMG' && chatState.stick) conversation.scrollTop = conversation.scrollHeight;
  }, true);
  // So does the message area shrinking (product card, photo preview, a longer reply).
  if (typeof ResizeObserver === 'function') {
   new ResizeObserver(() => {
    if (chatState.stick) conversation.scrollTop = conversation.scrollHeight;
   }).observe(conversation);
  }
 }
}

function handleChatClick(event) {
 const thread = event.target.closest('[data-chat-partner]');
 if (thread) {
  const partnerId = thread.dataset.chatPartner;
  openConversation(partnerId, chatPartnerName(partnerId), thread.dataset.chatProduct || null);
  return;
 }
 const filter = event.target.closest('[data-chat-filter]');
 if (filter) {
  chatState.filter = filter.dataset.chatFilter;
  document.querySelectorAll('[data-chat-filter]').forEach(button => {
   const active = button.dataset.chatFilter === chatState.filter;
   button.classList.toggle('active', active);
   button.setAttribute('aria-pressed', String(active));
  });
  renderChatThreads();
  return;
 }
 const older = event.target.closest('[data-chat-older]');
 if (older) {
  loadOlderChatMessages(older);
  return;
 }
 const image = event.target.closest('[data-chat-image]');
 if (image) {
  openChatLightbox(image.dataset.chatImage);
  return;
 }
 const retry = event.target.closest('[data-chat-retry]');
 if (retry) {
  const entry = chatState.messages.find(message => message.id === retry.dataset.chatRetry);
  if (entry) deliverChatMessage(entry);
  return;
 }
 const lightbox = event.target.closest('#chat-lightbox');
 if (lightbox && (event.target === lightbox || event.target.closest('.chat-lightbox__close'))) closeChatLightbox();
}

function openChatLightbox(url) {
 const box = document.getElementById('chat-lightbox');
 if (!box) {
  window.open(url, '_blank', 'noopener');
  return;
 }
 box.querySelector('img').src = url;
 box.classList.remove('hidden');
 box.querySelector('.chat-lightbox__close')?.focus({ preventScroll: true });
}

function closeChatLightbox() {
 const box = document.getElementById('chat-lightbox');
 if (!box) return;
 box.classList.add('hidden');
 box.querySelector('img').removeAttribute('src');
}

function autoSizeChatInput() {
 const input = document.getElementById('msg-input');
 if (!input) return;
 input.style.height = 'auto';
 input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
}

function updateChatSendState() {
 const ready = Boolean(document.getElementById('msg-input')?.value.trim() || pendingMessageImage);
 document.getElementById('msg-send-btn')?.classList.toggle('ready', ready);
}

async function loadChatThreads() {
 if (!currentUser) return [];
 const me = currentUser.id;
 const data = await queryMessages((columns) => db.from('messages')
  .select(columns)
  .or(`sender_id.eq.${me},receiver_id.eq.${me}`)
  .order('created_at', { ascending: false })
  .limit(400));
 const threads = new Map();
 normalizeMessageRows(data).forEach(message => {
  const partnerId = message.sender_id === me ? message.receiver_id : message.sender_id;
  let thread = threads.get(partnerId);
  if (!thread) {
   thread = { id: partnerId, last: message, unread: 0, productId: '' };
   threads.set(partnerId, thread);
  }
  if (!thread.productId && message.product_id) thread.productId = message.product_id;
  if (message.receiver_id === me && !message.is_read) thread.unread += 1;
 });
 Object.assign(chatState.profiles, await getProfilesByIds([...threads.keys()]));
 chatState.threads = [...threads.values()];
 chatState.threadsLoaded = true;
 return chatState.threads;
}

function refreshChatThreads() {
 clearTimeout(chatState.refreshTimer);
 chatState.refreshTimer = setTimeout(() => {
  const listVisible = document.getElementById('inbox-modal')?.classList.contains('open')
   || (document.getElementById('message-modal')?.classList.contains('open') && isChatSplit());
  if (!currentUser || !listVisible) return;
  loadChatThreads().then(() => renderChatThreads()).catch(error => console.warn('Chats could not refresh:', error));
 }, 400);
}

function renderChatListState(icon, title, text = '') {
 return `<div class="chat-list-state">${icon ? `<i class="${icon}" aria-hidden="true"></i>` : '<span class="spinner"></span>'}${title ? `<strong>${escHtml(title)}</strong>` : ''}${text ? `<span>${escHtml(text)}</span>` : ''}</div>`;
}

function renderChatThreads() {
 const lists = [document.getElementById('inbox-list'), document.getElementById('chat-sidebar-list')].filter(Boolean);
 if (!lists.length) return;
 const me = currentUser?.id;
 const query = chatState.query.trim().toLowerCase();
 const visible = chatState.threads.filter(thread => {
  if (chatState.filter === 'unread' && !thread.unread) return false;
  if (!query) return true;
  return chatPartnerName(thread.id).toLowerCase().includes(query) || messagePreviewText(thread.last).toLowerCase().includes(query);
 });
 let html;
 if (!chatState.threadsLoaded) html = renderChatListState('', '');
 else if (!chatState.threads.length) html = renderChatListState('fa-regular fa-comments', 'No chats yet', 'Message a seller from any product page and the chat will show up here.');
 else if (!visible.length) html = renderChatListState('fa-solid fa-magnifying-glass', query ? 'No chats match' : 'No unread chats', query ? `Nothing for “${chatState.query.trim()}”.` : 'You are all caught up.');
 else html = visible.map(thread => {
  const profile = chatProfile(thread.id);
  const name = chatPartnerName(thread.id);
  const fromMe = thread.last.sender_id === me;
  const hasImage = Boolean(thread.last.localImageUrl || extractMessageImageUrl(thread.last));
  const preview = messageTextWithoutImageUrl(thread.last) || (hasImage ? 'Photo' : '');
  const active = thread.id === currentChatPartner && isChatSplit() && isChatConversationOpen();
  return `<button type="button" class="chat-thread${thread.unread ? ' unread' : ''}${active ? ' active' : ''}" data-chat-partner="${escAttr(thread.id)}" data-chat-product="${escAttr(thread.productId || '')}"${active ? ' aria-current="true"' : ''}>
   <span class="chat-avatar chat-avatar--${chatAvatarTone(thread.id)}" aria-hidden="true">${chatAvatarInner(thread.id, name)}</span>
   <span class="chat-thread__main">
    <span class="chat-thread__top"><span class="chat-thread__name">${escHtml(name)}</span>${chatIsVerified(profile) ? '<i class="fa-solid fa-circle-check chat-verified" title="Verified by BUYSELL"></i>' : ''}<time datetime="${escAttr(thread.last.created_at)}">${escHtml(chatListTime(thread.last.created_at))}</time></span>
    <span class="chat-thread__bottom"><span class="chat-thread__preview">${fromMe ? '<span class="chat-you">You:</span> ' : ''}${hasImage ? '<i class="fa-solid fa-image" aria-hidden="true"></i> ' : ''}${escHtml(preview)}</span>${thread.unread ? `<span class="chat-unread" aria-label="${thread.unread} unread">${thread.unread > 99 ? '99+' : thread.unread}</span>` : ''}</span>
   </span>
  </button>`;
 }).join('');
 lists.forEach(list => { list.innerHTML = html; });
}

// Moves a conversation to the top of the chat list after a new message.
function bumpChatThread(message) {
 const me = currentUser?.id;
 const partnerId = message.sender_id === me ? message.receiver_id : message.sender_id;
 let thread = chatState.threads.find(entry => entry.id === partnerId);
 if (!thread) thread = { id: partnerId, last: message, unread: 0, productId: message.product_id || '' };
 thread.last = message;
 chatState.threads = [thread, ...chatState.threads.filter(entry => entry !== thread)];
 renderChatThreads();
}

async function showInbox() {
 setupChatUi();
 if (isChatSplit()) {
  closeModal('inbox-modal');
  leaveTypingChannel();
  showModal('message-modal', { page: 'conversation' });
  document.getElementById('message-modal')?.classList.add('chat-no-selection');
 } else {
  showModal('inbox-modal', { page: 'messages' });
 }
 if (!currentUser) {
  const html = renderChatListState('fa-regular fa-comments', 'Sign in to see your messages');
  ['inbox-list', 'chat-sidebar-list'].forEach(id => { const list = document.getElementById(id); if (list) list.innerHTML = html; });
  return;
 }
 renderChatThreads();
 try {
  await loadChatThreads();
  renderChatThreads();
 } catch (error) {
  console.warn('Inbox unavailable:', error);
  const html = renderChatListState('fa-solid fa-triangle-exclamation', 'Messages could not load', error.message || 'Please try again.');
  ['inbox-list', 'chat-sidebar-list'].forEach(id => { const list = document.getElementById(id); if (list) list.innerHTML = html; });
 }
}

function openInbox() {
 return showInbox();
}

async function fetchConversation(partnerId, before = null) {
 const me = currentUser.id;
 const data = await queryMessages((columns) => {
  let query = db.from('messages').select(columns)
   .or(`and(sender_id.eq.${me},receiver_id.eq.${partnerId}),and(sender_id.eq.${partnerId},receiver_id.eq.${me})`)
   .order('created_at', { ascending: false })
   .limit(CHAT_PAGE_SIZE);
  if (before) query = query.lt('created_at', before);
  return query;
 });
 // Newest page first from the server, shown oldest to newest.
 return normalizeMessageRows(data).reverse();
}

async function openConversation(partnerId, partnerName, productId = null) {
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 if (!partnerId) return;
 setupChatUi();
 markConversationNotificationsRead(partnerId);
 const switching = partnerId !== currentChatPartner || !chatState.messages.length;
 currentChatPartner = partnerId;
 currentChatProductId = productId || null;
 chatState.partnerName = partnerName || chatPartnerName(partnerId);
 chatState.metaNote = '';
 chatState.partnerTypingUntil = 0;
 chatState.quickMode = 'general';
 closeModal('inbox-modal');
 showModal('message-modal', { page: 'conversation' });
 document.getElementById('message-modal')?.classList.remove('chat-no-selection');
 renderChatHeader();
 setMessageQuickReplies();
 joinTypingChannel(partnerId);
 const conversation = document.getElementById('msg-conversation');
 if (switching) {
  chatState.messages = chatState.messages.filter(message => message.local && message.receiver_id === partnerId);
  chatState.hasOlder = false;
  conversation.innerHTML = renderChatListState('', '');
 }
 renderMessageProductCard(currentChatProductId);
 if (isChatSplit()) {
  if (chatState.threadsLoaded) renderChatThreads();
  else loadChatThreads().then(() => renderChatThreads()).catch(() => {});
 }
 getProfilesByIds([partnerId]).then(profiles => {
  Object.assign(chatState.profiles, profiles);
  if (currentChatPartner === partnerId) renderChatHeader();
 }).catch(() => {});
 try {
  const messages = await fetchConversation(partnerId);
  if (currentChatPartner !== partnerId) return;
  // Keep any message still being sent from this page.
  const pending = chatState.messages.filter(message => message.local && message.receiver_id === partnerId);
  chatState.messages = [...messages, ...pending];
  chatState.hasOlder = messages.length === CHAT_PAGE_SIZE;
  renderChatMessages();
  scrollChatToLatest(false);
  updateQuickRepliesVisibility();
  if (!document.hidden) markChatRead(partnerId);
 } catch (error) {
  console.warn('Conversation unavailable:', error);
  if (currentChatPartner === partnerId) {
   conversation.innerHTML = renderChatListState('fa-solid fa-triangle-exclamation', 'This chat could not load', error.message || 'Please try again.');
  }
 }
}

function renderChatHeader() {
 const partnerId = currentChatPartner;
 if (!partnerId) return;
 const profile = chatProfile(partnerId);
 const known = Boolean(chatState.profiles[partnerId]);
 const name = known ? chatPartnerName(partnerId, chatState.partnerName) : (chatState.partnerName || 'User');
 const nameEl = document.getElementById('msg-partner-name');
 if (nameEl) nameEl.textContent = name;
 const avatar = document.getElementById('msg-partner-avatar');
 if (avatar) {
  avatar.className = `message-avatar chat-avatar chat-avatar--${chatAvatarTone(partnerId)}`;
  avatar.innerHTML = chatAvatarInner(partnerId, name);
 }
 document.getElementById('msg-partner-verified')?.classList.toggle('hidden', !chatIsVerified(profile));
 const meta = document.getElementById('msg-partner-meta');
 if (meta) {
  const typing = Date.now() < chatState.partnerTypingUntil;
  meta.classList.toggle('is-typing', typing);
  meta.classList.toggle('is-online', !typing && chatIsOnline(profile));
  meta.textContent = typing
   ? 'typing…'
   : chatState.metaNote || chatPresenceText(profile) || (known ? (profile.store_name ? 'Seller on BUYSELL' : 'BUYSELL member') : '');
 }
 const storeButton = document.getElementById('msg-store-btn');
 if (storeButton) {
  const hasStore = Boolean(profile.store_name) || ['seller', 'both'].includes(String(profile.role || ''));
  storeButton.classList.toggle('hidden', !hasStore);
  storeButton.onclick = () => {
   closeModal('message-modal');
   viewStorefront(partnerId);
  };
 }
}

function chatJoins(first, second) {
 return Boolean(first && second)
  && first.sender_id === second.sender_id
  && formatMsgDay(first.created_at) === formatMsgDay(second.created_at)
  && Math.abs(new Date(second.created_at) - new Date(first.created_at)) < CHAT_GROUP_MS;
}

function renderChatMessages() {
 const conversation = document.getElementById('msg-conversation');
 if (!conversation) return;
 const messages = chatState.messages;
 if (!messages.length) {
  const name = document.getElementById('msg-partner-name')?.textContent || 'them';
  conversation.innerHTML = `<div class="chat-start"><span class="chat-start__icon"><i class="fa-regular fa-comments"></i></span><strong>Say hello to ${escHtml(name)}</strong><span>Ask about price, condition or delivery. Pay only through BUYSELL checkout to stay protected.</span></div>`;
  return;
 }
 let html = chatState.hasOlder ? '<button type="button" class="chat-older" data-chat-older>Load earlier messages</button>' : '';
 let lastDay = '';
 messages.forEach((message, index) => {
  const day = formatMsgDay(message.created_at);
  if (day !== lastDay) {
   html += `<div class="msg-day-divider"><span>${escHtml(day)}</span></div>`;
   lastDay = day;
  }
  html += renderMessageBubble(message, {
   joinPrev: chatJoins(messages[index - 1], message),
   joinNext: chatJoins(message, messages[index + 1]),
  });
 });
 conversation.innerHTML = html;
}

async function loadOlderChatMessages(button) {
 const partnerId = currentChatPartner;
 const oldest = chatState.messages.find(message => !message.local);
 if (!partnerId || !oldest || chatState.loadingOlder) return;
 chatState.loadingOlder = true;
 if (button) {
  button.disabled = true;
  button.textContent = 'Loading…';
 }
 try {
  const older = await fetchConversation(partnerId, oldest.created_at);
  if (currentChatPartner !== partnerId) return;
  const conversation = document.getElementById('msg-conversation');
  const fromBottom = conversation.scrollHeight - conversation.scrollTop;
  const known = new Set(chatState.messages.map(message => message.id));
  chatState.messages = [...older.filter(message => !known.has(message.id)), ...chatState.messages];
  chatState.hasOlder = older.length === CHAT_PAGE_SIZE;
  renderChatMessages();
  conversation.scrollTop = conversation.scrollHeight - fromBottom;
 } catch (error) {
  toast('Could not load earlier messages', error.message || 'Please try again.', 'error');
  if (button) {
   button.disabled = false;
   button.textContent = 'Load earlier messages';
  }
 } finally {
  chatState.loadingOlder = false;
 }
}

async function markChatRead(partnerId) {
 if (!currentUser || !partnerId) return;
 const unread = chatState.messages.filter(message => message.sender_id === partnerId && !message.is_read);
 const thread = chatState.threads.find(entry => entry.id === partnerId);
 if (!unread.length && !thread?.unread) return;
 unread.forEach(message => { message.is_read = true; });
 if (thread) thread.unread = 0;
 renderChatThreads();
 const { error } = await db.from('messages').update({ is_read: true })
  .eq('receiver_id', currentUser.id)
  .eq('sender_id', partnerId)
  .eq('is_read', false);
 if (error) console.warn('Could not mark the chat read:', error.message || error);
 updateInboxCount();
}

function chatNearBottom() {
 const conversation = document.getElementById('msg-conversation');
 return !conversation || conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight < 140;
}

function scrollChatToLatest(smooth = false) {
 const conversation = document.getElementById('msg-conversation');
 if (conversation) conversation.scrollTo({ top: conversation.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
 chatState.stick = true;
 document.getElementById('msg-jump')?.classList.add('hidden');
}

// "typing…" travels over a Realtime broadcast channel for the two people.
function joinTypingChannel(partnerId) {
 leaveTypingChannel();
 if (!db || typeof db.channel !== 'function' || !currentUser) return;
 const key = [currentUser.id, partnerId].sort().join(':');
 chatState.typingChannel = db.channel(`typing:${key}`, { config: { broadcast: { self: false } } })
  .on('broadcast', { event: 'typing' }, ({ payload }) => {
   if (payload?.from !== currentChatPartner) return;
   chatState.partnerTypingUntil = Date.now() + 4000;
   renderChatHeader();
   clearTimeout(chatState.typingTimer);
   chatState.typingTimer = setTimeout(renderChatHeader, 4100);
  })
  .subscribe();
}

function leaveTypingChannel() {
 if (chatState.typingChannel && db?.removeChannel) db.removeChannel(chatState.typingChannel);
 chatState.typingChannel = null;
 chatState.partnerTypingUntil = 0;
}

function announceTyping() {
 if (!chatState.typingChannel || !currentUser || Date.now() - chatState.lastTypingSent < 2500) return;
 if (!document.getElementById('msg-input')?.value.trim()) return;
 chatState.lastTypingSent = Date.now();
 chatState.typingChannel.send({ type: 'broadcast', event: 'typing', payload: { from: currentUser.id } }).catch?.(() => {});
}

function resetChatState() {
 leaveTypingChannel();
 Object.assign(chatState, { profiles: {}, threads: [], threadsLoaded: false, messages: [], hasOlder: false, partnerName: '', metaNote: '' });
}

async function renderMessageProductCard(productId) {
 const card = document.getElementById('msg-product-card');
 if (!card) return;
 card.classList.add('hidden');
 card.innerHTML = '';
 if (!productId) return;
 try {
  const { data: product } = await db.from('products')
   .select('id,name,price,image_url,images,video_url,videos,stock_quantity,status')
   .eq('id', productId)
   .maybeSingle();
  if (!product || currentChatProductId !== productId) return;
  const soldOut = Number(product.stock_quantity) === 0 || (product.status && product.status !== 'active');
  card.innerHTML = `<img src="${escAttr(productThumbnail(product, 160) || PRODUCT_PLACEHOLDER_IMAGE)}" alt="" loading="lazy">
   <div class="msg-product-card__text"><span class="msg-product-card__label">Chatting about</span><strong>${escHtml(product.name || 'Product')}</strong><span class="msg-product-card__price">${fmtN(product.price || 0)}${soldOut ? ' <em>· Sold out</em>' : ''}</span></div>
   <button type="button" class="chat-pill-btn" onclick="openProduct(${jsArg(product.id)})">View</button>`;
  card.classList.remove('hidden');
 } catch (_) {}
}

function insertQuickMessage(text) {
 const input = document.getElementById('msg-input');
 if (!input) return;
 input.value = text;
 input.dispatchEvent(new Event('input'));
 input.focus();
}

function setMessageQuickReplies(mode = 'general') {
 chatState.quickMode = mode;
 const quickRow = document.querySelector('#message-modal .msg-quick-row');
 if (!quickRow) return;
 const replies = mode === 'dropship'
  ? [
    'Please confirm the supplier and MOQ.',
    'Please send my final sourcing quote.',
    'What is the delivery timeline for this request?'
   ]
  : ['Is this still available?', 'Can you send more details?', 'What is your best price?'];
 quickRow.replaceChildren();
 replies.forEach(reply => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = mode === 'dropship' ? reply.replace('Please ', '').replace(' for this request?', '') : reply;
  button.addEventListener('click', () => insertQuickMessage(reply));
  quickRow.appendChild(button);
 });
 updateQuickRepliesVisibility();
}

// Suggested first messages, until you have written in this chat.
function updateQuickRepliesVisibility() {
 const quickRow = document.querySelector('#message-modal .msg-quick-row');
 if (!quickRow) return;
 const hasWritten = chatState.messages.some(message => message.sender_id === currentUser?.id);
 quickRow.classList.toggle('hidden', hasWritten && chatState.quickMode !== 'dropship');
}

function handleMessageKey(event) {
 if (event.key === 'Enter' && !event.shiftKey) {
 event.preventDefault();
 sendMessage();
 }
}

async function getAuthenticatedMessageClient() {
 const client = window.BUYSELL_AUTH?.supabase || initSupabaseClient() || db;
 if (!client?.auth || typeof client.from !== 'function') {
  throw new Error('Messaging is unavailable because the database connection is not ready.');
 }

 const { data, error } = await client.auth.getSession();
 const session = data?.session;
 if (error || !session?.access_token || !session.user?.id) {
  clearAuthenticatedSessionUi();
  throw new Error('Your sign-in session has expired. Please sign in again, then send your message.');
 }

 // Always use the same authenticated client that supplied the current token.
 // This prevents a stale legacy client from inserting as the anonymous role.
 db = client;
 supabase = client;
 if (currentUser?.id !== session.user.id) {
  await hydrateAuthenticatedUser(session.user, { force: true });
 }
 return client;
}

function isMessageRlsError(error) {
 const text = `${error?.message || ''} ${error?.details || ''}`.toLowerCase();
 return text.includes('row-level security') || text.includes('violates row level security');
}

async function sendMessageThroughVerifiedEndpoint(payload) {
 // The endpoint independently verifies the user's JWT before performing the
 // insert with server credentials. The browser never receives that credential.
 return callEdge('send-message', {
  receiver_id: payload.receiver_id,
  content: payload.content,
  product_id: payload.product_id || '',
 });
}

// Shows the message at once, then saves it; a failed send stays in the chat
// with "Tap to retry".
async function sendMessage() {
 if (!currentChatPartner) return;
 if (!currentUser) await ensureCurrentUser();
 if (!currentUser) { showModal('auth-modal'); toggleAuth('login'); return; }
 const input = document.getElementById('msg-input');
 const text = input.value.trim();
 const imageFile = pendingMessageImage;
 if (!text && !imageFile) return;
 if (currentUser.id === currentChatPartner) {
  toast('Message not sent', 'You cannot message yourself.', 'error');
  return;
 }
 const entry = {
  id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  local: true,
  sender_id: currentUser.id,
  receiver_id: currentChatPartner,
  product_id: currentChatProductId,
  text,
  content: text,
  file: imageFile || null,
  localImageUrl: imageFile ? URL.createObjectURL(imageFile) : '',
  created_at: new Date().toISOString(),
  is_read: false,
  status: 'sending',
 };
 input.value = '';
 autoSizeChatInput();
 clearMessageImage();
 chatState.messages.push(entry);
 renderChatMessages();
 scrollChatToLatest(true);
 updateQuickRepliesVisibility();
 await deliverChatMessage(entry);
}

async function deliverChatMessage(entry) {
 entry.status = 'sending';
 renderChatMessages();
 try {
  const messageClient = await getAuthenticatedMessageClient();
  let imageUrl = entry.uploadedImageUrl || '';
  if (entry.file && !imageUrl) {
   const ext = (entry.file.name || '').includes('.') ? entry.file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : 'jpg';
   const path = `chat/${currentUser.id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext || 'jpg'}`;
   const uploaded = await uploadToFirstAvailableBucket(['chat', 'uploads', 'products'], path, entry.file, {
    contentType: entry.file.type || undefined,
    upsert: false,
   }, messageClient);
   imageUrl = uploaded.publicUrl;
   entry.uploadedImageUrl = imageUrl;
  }

  // The image link also goes in the text, for older message tables.
  const content = imageUrl ? [entry.text, imageUrl].filter(Boolean).join('\n') : String(entry.text);
  const payload = {
   sender_id: entry.sender_id,
   receiver_id: entry.receiver_id,
   content,
   is_read: false,
  };
  if (imageUrl) {
   payload.image_url = imageUrl;
   payload.attachment_url = imageUrl;
   payload.attachment_type = 'image';
   payload.metadata = { image_url: imageUrl, attachment_type: 'image' };
  }
  if (entry.product_id) payload.product_id = entry.product_id;

  let saved = null;
  let delivered = false;
  for (let attempt = 0; attempt < 8; attempt++) {
   const { data, error } = await messageClient.from('messages').insert(payload).select('id,created_at');
   if (!error) {
    saved = data?.[0] || null;
    delivered = true;
    break;
   }
   const errText = (error?.message || '').toLowerCase();
   const isForeignKeyViolation = errText.includes('foreign key') || errText.includes('fkey');
   const missing = missingColumn(error);
   if (missing === 'product_id' || isForeignKeyViolation) {
    // The product was removed: keep the chat, drop the product link.
    delete payload.product_id;
    continue;
   }
   if (missing && Object.prototype.hasOwnProperty.call(payload, missing)) {
    delete payload[missing];
    continue;
   }
   if (isMissingMessagesTable(error)) {
    throw new Error('Messaging database table is missing. Create the messages table in Supabase to send chats.');
   }
   if (isMessageRlsError(error)) {
    const result = await sendMessageThroughVerifiedEndpoint(payload);
    saved = result?.message || null;
    delivered = true;
    break;
   }
   throw error;
  }
  if (!delivered) throw new Error('Could not save message.');

  delete entry.status;
  entry.content = content;
  entry.file = null;
  if (saved?.id) {
   // Live updates may already have shown it from another tab.
   const duplicate = chatState.messages.find(message => message.id === saved.id && message !== entry);
   if (duplicate) chatState.messages = chatState.messages.filter(message => message !== entry);
   entry.id = saved.id;
   entry.created_at = saved.created_at || entry.created_at;
  }
  entry.local = false;
  bumpChatThread(entry);
 } catch (error) {
  entry.status = 'failed';
  toast('Message not sent', error.message || 'Could not send message', 'error');
 }
 renderChatMessages();
 if (chatState.stick) scrollChatToLatest(false);
}
async function updateInboxCount() {
 const badge = document.getElementById('inbox-count');
 if (!badge) return;
 if (!currentUser) {
 badge.textContent = '0';
 badge.classList.add('hidden');
 return;
 }
 try {
 const { count, error } = await db.from('messages')
 .select('id', { count: 'exact', head: true })
 .eq('receiver_id', currentUser.id)
 .eq('is_read', false);
  if (error) throw error;
 const unread = count || 0;
 badge.textContent = unread > 99 ? '99+' : String(unread);
 badge.classList.toggle('hidden', unread === 0);
 } catch (e) {
  if (isMissingMessagesTable(e)) console.warn('Inbox count unavailable:', e);
  badge.classList.add('hidden');
 }
}

function setupMessageRealtime() {
 if (!currentUser || messageChannel) return;
 messageChannel = db.channel(`messages-${currentUser.id}`)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, handleMessageChange)
  .subscribe();
}

// New messages are added to the open chat in place; read receipts update the ticks.
function handleMessageChange(payload) {
 const me = currentUser?.id;
 const row = payload.new || payload.old || {};
 if (!me || (row.sender_id !== me && row.receiver_id !== me)) return;
 updateInboxCount();
 refreshChatThreads();
 const partnerId = row.sender_id === me ? row.receiver_id : row.sender_id;
 const inThisChat = isChatConversationOpen() && partnerId === currentChatPartner;

 if (payload.eventType === 'UPDATE' && payload.new) {
  const shown = chatState.messages.find(message => message.id === payload.new.id);
  if (shown && Boolean(payload.new.is_read) !== Boolean(shown.is_read)) {
   shown.is_read = Boolean(payload.new.is_read);
   if (inThisChat) renderChatMessages();
  }
  return;
 }
 if (payload.eventType !== 'INSERT' || !payload.new) return;
 const [message] = normalizeMessageRows([payload.new]);
 if (!message) return;
 if (!inThisChat) {
  if (message.receiver_id === me) toast('New message', messagePreviewText(message) || 'You have a new message', 'info', 5000);
  return;
 }
 if (chatState.messages.some(shown => shown.id === message.id)) return;
 // Your own message from this page is already shown and gets its id when saved.
 if (message.sender_id === me && chatState.messages.some(shown => shown.local)) return;
 const wasNearBottom = chatNearBottom();
 chatState.messages.push(message);
 if (message.sender_id === partnerId) {
  chatState.partnerTypingUntil = 0;
  renderChatHeader();
 }
 renderChatMessages();
 if (wasNearBottom) scrollChatToLatest(true);
 else document.getElementById('msg-jump')?.classList.remove('hidden');
 if (message.receiver_id === me && !document.hidden) markChatRead(partnerId);
}

// ====================================================
// COUPONS
// ====================================================
async function createCoupon() {
 if (!currentUser) return;
 const code = document.getElementById('coupon-new-code')?.value.trim().toUpperCase();
 const type = document.getElementById('coupon-type')?.value || 'percent';
 const value = parseFloat(document.getElementById('coupon-value')?.value) || 0;
 const minOrder = parseFloat(document.getElementById('coupon-min')?.value) || 0;
 const maxUses = parseInt(document.getElementById('coupon-max')?.value) || 100;
 const days = parseInt(document.getElementById('coupon-days')?.value) || 30;
 if (!code || !value) { toast('Missing info', 'Enter a code and discount value', 'warn'); return; }
 try {
 const expires = new Date(Date.now() + days * 86400000).toISOString();
 await callEdge('manage-coupon', {
 action: 'create',
 data: {
 code,
 discount_type: type,
 discount_value: value,
 min_order: minOrder,
 max_uses: maxUses,
 expires_at: expires,
 },
 });
 toast('Coupon Created! ', `Code: ${code}`, 'success');
 loadSellerCoupons();
 document.getElementById('coupon-new-code').value = '';
 document.getElementById('coupon-value').value = '';
 } catch(e) { toast('Error', e.message, 'error'); }
}

async function loadSellerCoupons() {
 if (!currentUser) return;
 const list = document.getElementById('seller-coupons-list');
 if (!list) return;
 list.innerHTML = '<p class="color-text3 text-sm">Loading coupons...</p>';
 try {
 const result = await callEdge('manage-coupon', { action: 'list' });
 const coupons = result.coupons || [];
 if (!coupons.length) { list.innerHTML = '<p class="color-text3 text-sm">No coupons yet.</p>'; return; }
 list.innerHTML = coupons.map(c => {
 const discount = c.discount_type === 'percent' ? `${fmtNum(c.discount_value)}%` : fmtN(c.discount_value);
 const min = Number(c.min_order || 0) > 0 ? `, min ${fmtN(c.min_order)}` : '';
 const usage = `${fmtNum(c.used_count || 0)}/${fmtNum(c.max_uses || 0)} used`;
 const expiry = c.expires_at ? `Expires ${fmtDate(c.expires_at)}` : 'No expiry';
 return `
 <div class="flex justify-between items-center p-2" style="border-bottom:1px solid var(--border);gap:12px">
 <div style="min-width:0">
 <div><span class="font-bold">${escHtml(c.code)}</span> - ${discount} off${min}</div>
 <div class="text-xs color-text3">${usage} - ${expiry}</div>
 </div>
 <button class="btn btn-ghost btn-sm" onclick="deleteCoupon(${jsArg(c.id)})" style="color:var(--red)" title="Delete coupon"><i class="fa-solid fa-trash"></i></button>
 </div>`;
 }).join('');
 } catch(e) {
 list.innerHTML = '<p class="color-red text-sm">Could not load coupons.</p>';
 toast('Error', e.message, 'error');
 }
}

async function deleteCoupon(couponId) {
 if (!couponId || !confirm('Delete this coupon?')) return;
 try {
 await callEdge('manage-coupon', { action: 'delete', coupon_id: couponId });
 toast('Coupon Deleted', '', 'success');
 loadSellerCoupons();
 } catch(e) { toast('Error', e.message, 'error'); }
}

function applyCoupon() {
 const code = document.getElementById('coupon-code')?.value.trim().toUpperCase();
 if (!code) return;
 toast('Coupon Applied', `Code "${code}" will be validated at checkout`, 'success');
}

function removeCoupon() {
 const el = document.getElementById('coupon-code');
 if (el) el.value = '';
 toast('Coupon Removed', '', 'info');
}

// ====================================================
// FLASH SALES
// ====================================================

async function __legacyDuplicate_loadFlashSaleProducts_9673() {
 if (!currentUser) return;
 
 const selectEl = document.getElementById('flash-product');
 if (!selectEl) return;
 
 // Clear existing options first
 selectEl.innerHTML = '<option value="">Loading...</option>';
 
 try {
 const { data: products, error } = await db.from('products')
 .select('id, name, price')
 .eq('seller_id', sellerStoreId())
 .eq('status', 'active');

 if (error) throw error;

 // Check if products exist and is an array
 if (!products || products.length === 0) {
 selectEl.innerHTML = '<option value="">No active products found</option>';
 return;
 }
 
 // Map the data
 const options = products.map(p => 
 `<option value="${p.id}">${escHtml(p.name)} (${fmtN(p.price)})</option>`
 ).join('');
 
 selectEl.innerHTML = '<option value="">Select a product...</option>' + options;
 
 } catch(e) {
 console.error("Flash Sale Load Error:", e);
 selectEl.innerHTML = '<option value="">Error loading products</option>';
 toast('Error', 'Could not load products for flash sales', 'error');
 }
}

async function createFlashSale() {
 if (!currentUser) return;
 
 const productId = document.getElementById('flash-product')?.value;
 const flashPrice = parseFloat(document.getElementById('flash-price')?.value) || 0;
 const hours = parseInt(document.getElementById('flash-hours')?.value) || 24;
 
 if (!productId || !flashPrice) { 
 toast('Missing info', 'Select a product and set a sale price', 'warn'); 
 return; 
 }

 const btn = event.target.closest('button');
 const oldHtml = btn.innerHTML;
 btn.disabled = true;
 btn.innerHTML = '<span class="spinner"></span> Saving...';

 try {
 // 1. Calculate end time
 const flashEnd = new Date(Date.now() + hours * 3600000).toISOString();
 
 // 2. Update the database. Team members go through the server, which
 // checks their role; owners update their own product directly.
 if (isTeamStore()) {
 await callEdge('manage-product', { action: 'flash_sale', product_id: productId, data: { flash_price: flashPrice, hours } });
 } else {
 const { error } = await db.from('products')
 .update({
 flash_price: flashPrice,
 flash_end: flashEnd
 })
 .eq('id', productId)
 .eq('seller_id', currentUser.id);

 if (error) throw error;
 }

 toast('Flash Sale Live! Flash', `Sale ends in ${hours} hours`, 'success');
 
 // 3. Clear the form
 document.getElementById('flash-price').value = '';
 
 // 4. IMPORTANT: Refresh product state so the UI updates globally
 await loadProducts(); // Refresh buyer view
 await loadSellerProds(); // Refresh seller dashboard list

 } catch(e) { 
 toast('Error', e.message, 'error'); 
 } finally {
 btn.disabled = false;
 btn.innerHTML = oldHtml;
 }
}

// ====================================================
// AD SYSTEM
// ====================================================
// Ad variables hoisted to top of file
adPopupAds = adPopupAds || [];
sponsoredAdObserver = sponsoredAdObserver || null;

function resetAdForm() {
 document.getElementById('ad-title').value = '';
 document.getElementById('ad-desc').value = '';
 document.getElementById('ad-link').value = `${PUBLIC_SITE_URL}/`;
 document.getElementById('ad-media-file').value = '';
 document.getElementById('ad-media-preview-container')?.classList.add('hidden');
 document.getElementById('ad-media-zone')?.classList.remove('has-file');
 const label = document.querySelector('#ad-media-zone .upload-label');
 if (label) label.textContent = 'Click to upload Media (Image or Video)';
}

async function insertAdminAdvertisement(adData) {
 const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
 const base = {
  title: adData.title,
  description: adData.description,
  media_url: adData.media_url,
  media_type: adData.media_type,
  cta_text: adData.cta_text,
  cta_link: adData.cta_link,
  status: 'active',
  payment_status: 'admin_free',
  payment_ref: `ADMIN-FREE-${Date.now()}`,
  expires_at: expiresAt,
  };
  const variants = [
  { ...base, advertiser_id: currentUser.id },
  ];
  let lastError = null;
  for (const row of variants) {
   const payload = { ...row };
   for (let attempt = 0; attempt < 10; attempt++) {
    const { error } = await db.from('advertisements').insert(payload);
    if (!error) return;
    lastError = error;
    const missingColumn = String(error.message || '').match(/(?:column [^']*'|Could not find the ')([^']+)'|column [\w.]+\.([\w]+)/i)?.slice(1).find(Boolean);
    if (!missingColumn || !(missingColumn in payload)) break;
    delete payload[missingColumn];
   }
  }
  throw lastError || new Error('Could not create admin advertisement');
}

function normalizeAdUrl(url) {
 const raw = String(url || '').trim();
 if (!raw) return '';
 const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
 try {
 const parsed = new URL(withProtocol);
 return parsed.href;
 } catch {
 return '';
 }
}

function getAdLink(ad) {
 return ad.cta_link || ad.target_url || ad.link_url || '#';
}

function getAdSellerId(ad) {
 return ad?.seller_id || ad?.advertiser_id || ad?.user_id || ad?.profile_id || '';
}

function openAdDestination(adId, event) {
 event?.preventDefault?.();
 const ad = adPopupAds.find(a => a.id === adId) || adPopupAds[adPopupIndex];
 if (!ad) return;
 trackAdStat(ad.id, 'click');
 const sellerId = getAdSellerId(ad);
 if (sellerId) {
 viewStorefront(sellerId);
 return;
 }
 const link = getAdLink(ad);
 if (link && link !== '#') window.open(link, '_blank', 'noopener');
}

async function loadFlashSaleProducts() {
 if (!currentUser) return;
 
 const selectEl = document.getElementById('flash-product');
 if (!selectEl) return;
 
 selectEl.innerHTML = '<option value="">Loading products...</option>';
 
 try {
 const { data: products, error } = await db.from('products')
 .select('id, name, price')
 .eq('seller_id', sellerStoreId())
 .eq('status', 'active'); // Only load active products
 
 if (error) throw error;
 
 if (!products || products.length === 0) {
 selectEl.innerHTML = '<option value="">No active products found</option>';
 return;
 }
 
 // Build the dropdown options
 selectEl.innerHTML = '<option value="">Select a product...</option>' + 
 products.map(p => 
 `<option value="${p.id}">${escHtml(p.name)} (${fmtN(p.price)})</option>`
 ).join('');
 
 } catch(e) {
 selectEl.innerHTML = '<option value="">Error loading products</option>';
 toast('Error', 'Could not load products for flash sales', 'error');
 }
}

async function loadSellerAds() {
 if (!currentUser) return;
 const tbody = document.getElementById('ad-table-body');
 if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;color:var(--text3)">Loading ads...</td></tr>';
 try {
  let { data, error } = await db.from('advertisements')
   .select('id,title,description,media_url,media_type,cta_text,cta_link,status,expires_at,created_at,payment_status')
   .eq('advertiser_id', currentUser.id)
  .order('created_at', { ascending: false });
 if (error) throw error;
 const ads = data || [];
 const activeAds = ads.filter(a => a.status === 'active' && (!a.expires_at || new Date(a.expires_at) > new Date()));
 const totalViews = ads.reduce((sum, a) => sum + Number(a.views || 0), 0);
 const totalClicks = ads.reduce((sum, a) => sum + Number(a.clicks || 0), 0);
 document.getElementById('ad-active-count').textContent = activeAds.length;
 document.getElementById('ad-total-views').textContent = fmtNum(totalViews);
 document.getElementById('ad-total-clicks').textContent = fmtNum(totalClicks);
 renderSellerAdsTable(ads);
 } catch (e) {
 if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:2rem;color:var(--red)">Could not load ads: ${escHtml(e.message || 'Unknown error')}</td></tr>`;
 }
}

function renderSellerAdsTable(ads) {
 const tbody = document.getElementById('ad-table-body');
 if (!tbody) return;
 if (!ads.length) {
 tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;color:var(--text3)">No ads yet. Create one above to start promoting.</td></tr>';
 return;
 }
 tbody.innerHTML = ads.map(ad => {
 const status = ad.status || 'pending';
 const badge = status === 'active' ? 'badge-green' : status === 'rejected' ? 'badge-red' : status === 'expired' ? 'badge-red' : 'badge-gold';
 const expires = ad.expires_at ? fmtDate(ad.expires_at) : 'After approval';
 const media = ad.media_url
 ? (ad.media_type === 'video'
 ? (adVideoPosterUrl(ad.media_url)
  ? `<img src="${escAttr(adVideoPosterUrl(ad.media_url))}" alt="" style="width:58px;height:44px;object-fit:cover;border-radius:6px">`
  : '<span style="display:inline-flex;align-items:center;justify-content:center;width:58px;height:44px;border-radius:6px;background:#0f3d24;color:#fff"><i class="fa-solid fa-film"></i></span>')
 : `<img src="${escAttr(ad.media_url)}" alt="" style="width:58px;height:44px;object-fit:cover;border-radius:6px">`)
 : '<span class="text-xs color-text3">No media</span>';
 return `<tr>
 <td>${media}</td>
 <td><div class="font-600 text-sm">${escHtml(ad.title || 'Untitled ad')}</div><div class="text-xs color-text3">${escHtml(ad.cta_text || 'Learn More')}</div></td>
 <td>${fmtNum(ad.views || 0)}</td>
 <td>${fmtNum(ad.clicks || 0)}</td>
 <td><span class="badge ${badge}">${escHtml(status)}</span></td>
 <td class="text-xs">${expires}</td>
 </tr>`;
 }).join('');
}

async function syncUserNotificationToken() {
 if (notificationSyncPromise) return notificationSyncPromise;
 notificationSyncPromise = syncUserNotificationTokenInner().finally(() => {
  notificationSyncPromise = null;
 });
 return notificationSyncPromise;
}

// Keeps this device's alert sign-up current on every visit: browsers expire
// them, and a new server key needs a fresh one. Only where alerts are allowed.
function refreshDevicePushSubscription() {
 if (!currentUser || !('Notification' in window) || Notification.permission !== 'granted') return;
 syncUserNotificationToken().catch(error => {
  console.warn('[PUSH ENGINE] Could not refresh this device\'s alert sign-up:', error?.message || error);
 });
}

async function syncUserNotificationTokenInner() {
 if (!currentUser) throw new Error('Sign in before enabling notifications.');
 if (!window.isSecureContext) throw new Error('Open the live HTTPS site before enabling notifications.');
 if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
  throw new Error('Notifications are not supported on this device.');
 }

 try {
 if (Notification.permission !== 'granted') {
 throw new Error('Notification permission was not granted.');
 }

 const registration = await ensurePushServiceWorkerRegistration();
 let subscription = await registration.pushManager.getSubscription();
 // Must match the VAPID_PUBLIC_KEY Supabase secret (its private half signs the alerts).
 const VAPID_PUBLIC_KEY = "BIeTiMqQjXEO-bqeFPeVha5KSHG0tL_1HUNG8L80mrX7gO3BKRWZD2it97tEXmA6IOxwjII_wZVExSNGvmv2Cng";
 const vapidKeyBytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
 const storedVapidKey = appStorage.getItem('bs_vapid_public_key') || '';

 if (subscription && (storedVapidKey !== VAPID_PUBLIC_KEY || !pushSubscriptionUsesKey(subscription, vapidKeyBytes))) {
  await subscription.unsubscribe();
  subscription = null;
  }

 // If no active device subscription vector exists, create a new one
 if (!subscription) {
 subscription = await registration.pushManager.subscribe({
 userVisibleOnly: true,
  applicationServerKey: vapidKeyBytes
  });
  }
 appStorage.setItem('bs_vapid_public_key', VAPID_PUBLIC_KEY);

 const subscriptionJson = subscription.toJSON ? subscription.toJSON() : JSON.parse(JSON.stringify(subscription));
 let saved = false;
 let lastError = null;

 try {
 const { error: tableError } = await db.from('push_subscriptions').upsert({
 user_id: currentUser.id,
 endpoint: subscription.endpoint,
 subscription: subscriptionJson,
 user_agent: navigator.userAgent,
 updated_at: new Date().toISOString()
 }, { onConflict: 'endpoint' });
 if (tableError) throw tableError;
 saved = true;
 } catch (tableErr) {
 lastError = tableErr;
 console.warn('[PUSH ENGINE] Multi-device subscription table unavailable:', tableErr.message || tableErr);
 }

 try {
  const { error: profileError } = await db.from('profiles').update({
  push_subscription_token: JSON.stringify(subscriptionJson)
  }).eq('id', currentUser.id);
 if (profileError) throw profileError;
 saved = true;
 } catch (profileErr) {
 lastError = profileErr;
 console.warn('[PUSH ENGINE] Legacy profile subscription save unavailable:', profileErr.message || profileErr);
 }

 if (!saved) throw lastError || new Error('Unable to save notification subscription.');

 console.log('[PUSH ENGINE] Device token synchronized securely with database schema keys.');
 return subscriptionJson;
 } catch (err) {
 console.warn('[PUSH ENGINE] Registration token sync failed: ', err.message || err);
 throw err;
 }
}

function waitForActiveDocument() {
 return new Promise((resolve, reject) => {
  if (isDocumentReadyForServiceWorker()) {
  resolve();
  return;
  }

  const startedAt = Date.now();
  const cleanup = () => {
  document.removeEventListener('readystatechange', check);
  document.removeEventListener('visibilitychange', check);
  window.removeEventListener('pageshow', check);
  };
  const check = () => {
  if (isDocumentReadyForServiceWorker()) {
  cleanup();
  resolve();
  } else if (Date.now() - startedAt > 5000) {
  cleanup();
  reject(new Error('Page is not ready for push setup yet. Please try again after the page finishes loading.'));
  }
  };

  document.addEventListener('readystatechange', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  setTimeout(check, 80);
  setTimeout(check, 1200);
  setTimeout(check, 5000);
 });
}

function isDocumentReadyForServiceWorker() {
 return document.readyState === 'complete'
  && !document.hidden
  && document.visibilityState !== 'prerender'
  && document.visibilityState !== 'unloaded';
}

function isInvalidDocumentStateError(error) {
 return /invalid state|document is not active|document is in an invalid state/i.test(String(error?.message || error || ''));
}

async function ensurePushServiceWorkerRegistration() {
 if (!('serviceWorker' in navigator)) throw new Error('Service workers are not supported on this device.');
 if (!pushServiceWorkerRegistrationPromise) {
  pushServiceWorkerRegistrationPromise = registerPushServiceWorkerWithRetry().finally(() => {
   pushServiceWorkerRegistrationPromise = null;
  });
 }
 return pushServiceWorkerRegistrationPromise;
}

async function resetPushServiceWorkerScope() {
 const registration = await navigator.serviceWorker.getRegistration('/').catch(() => null);
 if (registration) await registration.unregister().catch(() => false);
 if ('caches' in window) {
  const cacheNames = await caches.keys().catch(() => []);
  await Promise.all(cacheNames.map(name => caches.delete(name).catch(() => false)));
 }
 await delay(400);
}

async function registerPushServiceWorkerWithRetry(attempt = 1) {
 try {
  await waitForActiveDocument();
  const swVersionKey = 'bs_push_sw_version';
  const existing = await navigator.serviceWorker.getRegistration('/');
  const shouldRefreshWorker = existing && appStorage.getItem(swVersionKey) !== SERVICE_WORKER_APP_VERSION;
  if (shouldRefreshWorker) {
   await existing.unregister().catch(() => false);
   await delay(400);
  }

  const activeRegistration = shouldRefreshWorker ? null : existing;
  const registration = activeRegistration || await navigator.serviceWorker.register('/sw.js', {
   scope: '/',
   updateViaCache: 'none'
  });
  if (registration.waiting) registration.waiting.postMessage?.({ type: 'SKIP_WAITING' });
  const readyRegistration = registration.active ? registration : await navigator.serviceWorker.ready;
  appStorage.setItem(swVersionKey, SERVICE_WORKER_APP_VERSION);
  return readyRegistration;
 } catch (error) {
  const message = String(error?.message || error || '');
  const invalidDocumentState = isInvalidDocumentStateError(error);
  const aborted = error?.name === 'AbortError' || /aborted/i.test(message);
  if (invalidDocumentState && attempt < 3) {
   await delay(900 * attempt);
   return registerPushServiceWorkerWithRetry(attempt + 1);
  }
  if (aborted && attempt < 3) {
   await resetPushServiceWorkerScope();
   await delay(700 * attempt);
   return registerPushServiceWorkerWithRetry(attempt + 1);
  }
  throw error;
 }
}

async function loadServiceProviderReviews(providerId) {
 const { data: bookings, error: bookingError } = await db.from('service_bookings')
 .select('id,client_id,client:client_id(name,email)')
 .eq('provider_id', providerId)
 .limit(DASHBOARD_PAGE_SIZE);
 if (bookingError || !bookings?.length) return [];
 const bookingIds = bookings.map(booking => booking.id).filter(Boolean);
 if (!bookingIds.length) return [];
 const clientByBooking = new Map(bookings.map(booking => [booking.id, booking.client || {}]));
 const { data: reviews, error: reviewError } = await db.from('reviews')
 .select('id,booking_id,rating,comment,review_text,created_at,type')
 .in('booking_id', bookingIds)
 .order('created_at', { ascending: false })
 .limit(DASHBOARD_PAGE_SIZE);
 if (reviewError) return [];
 return (reviews || [])
 .filter(review => !review.type || review.type === 'service')
 .map(review => ({ ...review, client: clientByBooking.get(review.booking_id) || {} }));
}

function pushSubscriptionUsesKey(subscription, expectedKey) {
 const currentKey = subscription?.options?.applicationServerKey;
 if (!currentKey) return true;

 const currentBytes = new Uint8Array(currentKey);
 if (currentBytes.length !== expectedKey.length) return false;

 for (let i = 0; i < currentBytes.length; i++) {
 if (currentBytes[i] !== expectedKey[i]) return false;
 }

 return true;
}

function urlBase64ToUint8Array(base64String) {
 const padding = '='.repeat((4 - base64String.length % 4) % 4);
 const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
 const rawData = window.atob(base64);
 const outputArray = new Uint8Array(rawData.length);

 for (let i = 0; i < rawData.length; ++i) {
 outputArray[i] = rawData.charCodeAt(i);
 }

 return outputArray;
}

function fireNotificationFunction(fnName, payload) {
 return callEdge(fnName, payload).catch(error => {
 console.warn(`[PUSH ENGINE] ${fnName} notification skipped:`, error.message || error);
 });
}

async function notifyProductIfActive(productRecord, oldRecord = null) {
 if (!productRecord || productRecord.status !== 'active') return;
 await fireNotificationFunction('notify-new-product', {
 type: oldRecord ? 'UPDATE' : 'INSERT',
 record: productRecord,
 old_record: oldRecord,
 });
}

async function fetchProductForNotification(productId) {
 if (!productId) return null;
 const { data, error } = await db.from('products').select(PRODUCT_LIST_COLUMNS.join(',')).eq('id', productId).maybeSingle();
 if (error) {
 console.warn('[PUSH ENGINE] Could not load product for notification:', error.message || error);
 return null;
 }
 return data || null;
}

async function notifyOrderIfConfirmed(orderId, oldStatus = null) {
 if (!orderId) return;
 try {
  const { data: order } = await runSelectWithColumnFallback('orders', ORDER_LIST_COLUMNS, q => q.eq('id', orderId).maybeSingle());
  if (!order || order.status !== 'confirmed') return;
  await fireNotificationFunction('notify-seller-order', {
   type: oldStatus ? 'UPDATE' : 'INSERT',
   record: order,
   old_record: oldStatus ? { ...order, status: oldStatus } : null,
  });
 } catch(error) {
  console.warn('[PUSH ENGINE] Could not load order for notification:', error?.message || error || 'not found');
 }
}

async function loadActiveAds() {
 try {
 document.getElementById('ad-popup-overlay')?.classList.add('hidden');
 if (adSkipTimer) { clearInterval(adSkipTimer); adSkipTimer = null; }
 const { data, error } = await db.from('advertisements')
  .select('id,title,description,media_url,media_type,cta_text,cta_link,advertiser_id,status,expires_at,created_at')
 .eq('status', 'active')
 .gt('expires_at', new Date().toISOString())
 .order('created_at', { ascending: false })
 .limit(5);
 if (error) throw error;
 adPopupAds = (data || []).filter(ad => ad.media_url || ad.title);
 adPopupIndex = 0;
 loadActivePromotions().catch(() => {});
 if (products.length) renderProducts(filteredProducts);
 } catch (e) {
 console.warn('Could not load active ads:', e);
 loadActivePromotions().catch(() => {});
 }
}

async function trackAdStat(adId, type) {
 if (!adId) return;
 try {
 await fetch(`${EDGE_URL}/update-ad-stats`, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
 body: JSON.stringify({ adId, type }),
 });
 } catch (e) {
 console.warn('Ad tracking failed:', e);
 }
}

async function initiateAdPayment() {
 if (!currentUser) { showModal('auth-modal'); return; }
 const adminAd = isAdminEmail(currentUser.email) || isPlatformProfile(currentUser.profile || {});
 if (!adminAd && !isFlutterwaveReady()) return;

 const title = document.getElementById('ad-title')?.value.trim();
 const desc = document.getElementById('ad-desc')?.value.trim();
 const cta = document.getElementById('ad-cta-select')?.value || 'Learn More';
 const link = normalizeAdUrl(document.getElementById('ad-link')?.value);
 const file = document.getElementById('ad-media-file')?.files?.[0];

 // --- VALIDATION BLOCK ---
 if (!title) { toast('Missing title', 'Enter an ad title', 'warn'); return; }
 if (title.length > 80) { toast('Title too long', 'Keep the title under 80 characters.', 'warn'); return; }
 if (!desc) { toast('Missing description', 'Add a short description for your ad.', 'warn'); return; }
 if (desc.length > 180) { toast('Description too long', 'Keep the description under 180 characters.', 'warn'); return; }
 if (!link) { toast('Invalid link', 'Enter a valid destination link.', 'warn'); return; }
 if (!file) { toast('Media needed', 'Upload an image or video for the ad.', 'warn'); return; }

 // Allow ALL images and ALL video formats
 const isImage = file.type.startsWith('image/');
 const isVideo = file.type.startsWith('video/');
 
 if (!isImage && !isVideo) {
 toast('Unsupported file', 'Please upload a valid image or video file.', 'warn');
 return;
 }

 // Cloudinary's free plan refuses images over 10 MB.
 const maxSize = isVideo ? 50 * 1024 * 1024 : PRODUCT_MAX_IMAGE_SIZE;
 if (file.size > maxSize) {
 toast('File too large', isVideo ? 'Please keep ad videos under 50MB.' : 'Please keep ad images under 8MB.', 'warn');
 return;
 }
 // ---

 const btn = document.getElementById('ad-pay-btn');
 btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Processing...';

 try {
 // To Cloudinary, not Supabase Storage: see adVideoPosterUrl.
 const { url: mediaUrl } = await uploadProductMediaToCloudinary(file, isVideo ? 'video' : 'image');

   const adData = {
   title,
   description: desc || '',
   media_url: mediaUrl,
  media_type: isVideo ? 'video' : 'image',
  cta_text: cta,
  cta_link: link
   };

  if (adminAd) {
  await insertAdminAdvertisement({ ...adData, advertiser_type: 'admin' });
  toast('Admin Ad Published', 'Advertisement is live for 30 days with no payment needed.', 'success');
  resetAdForm();
  loadSellerAds();
  btn.disabled = false;
  updatePlatformSellerDashboardChrome();
  return;
  }

  // Initialize Flutterwave payment
 const reference = 'ad_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
 openFlutterwaveTransaction({
 tx_ref: reference,
 amount: AD_PRICE_KOBO / 100,
 currency: 'NGN',
 payment_options: 'card,banktransfer,ussd',
 customer: {
 email: currentUser.email,
 phone_number: currentUser.profile?.whatsapp || '',
 name: currentUser.profile?.name || currentUser.email,
 },
 metadata: { user_id: currentUser.id, type: 'advertisement' },
 callback: async (response) => {
 try {
 const paidReference = await resolveFlutterwaveReference(response, reference);
 await callEdge('verify-flutterwave-ad-payment', {
 transaction_id: response.transaction_id || response.id,
 tx_ref: paidReference,
 expected_amount: AD_PRICE_KOBO / 100,
 currency: 'NGN',
 adData
 });
 
 toast('Ad Submitted', 'Payment verified. Your ad is now waiting for admin approval.', 'success');
 
  resetAdForm();
 
 loadSellerAds();
 } catch (err) {
 toast('Verification Failed', err.message || 'Contact support', 'error');
 } finally {
  btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-credit-card"></i> Pay & Submit Ad';
 }
 },
 onclose: () => {
 btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-credit-card"></i> Pay & Submit Ad';
 toast('Payment Cancelled', 'Your ad was not submitted.', 'info');
 }
 });
 } catch(e) {
  toast('Error', e.message, 'error');
  btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-credit-card"></i> Pay & Submit Ad';
  updatePlatformSellerDashboardChrome();
  }
}
function closeAdPopup() {
 document.getElementById('ad-popup-overlay')?.classList.add('hidden');
 if (adSkipTimer) { clearInterval(adSkipTimer); adSkipTimer = null; }
}

function skipAd() {
 closeAdPopup();
}

function renderAdPopup() {
 closeAdPopup();
 if (products.length) renderProducts(filteredProducts);
}

// ====================================================
// NOTIFICATIONS
// ====================================================
function updateNotificationButtonState() {
 const btn = document.getElementById('nav-notify-btn');
 const icon = document.getElementById('nav-notify-icon');
 if (!btn || !icon) return;

 if (notificationCenter.available) {
  const unread = notificationCenter.unread;
  btn.classList.remove('enabled', 'blocked');
  icon.className = unread ? 'fa-solid fa-bell' : 'fa-regular fa-bell';
  btn.title = 'Notifications';
  btn.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
  btn.setAttribute('aria-expanded', String(isNotificationPanelOpen()));
  btn.setAttribute('aria-controls', 'notify-panel');
  return;
 }

 btn.classList.remove('enabled', 'blocked');
 if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
 btn.title = 'Notifications are not supported on this device';
 btn.setAttribute('aria-label', 'Notifications are not supported on this device');
 icon.className = 'fa-solid fa-bell-slash';
 return;
 }

  if (Notification.permission === 'granted') {
  btn.classList.add('enabled');
  btn.title = 'Notifications enabled. Click to send a test push.';
  btn.setAttribute('aria-label', 'Send test notification');
  icon.className = 'fa-solid fa-bell';
 } else if (Notification.permission === 'denied') {
 btn.classList.add('blocked');
 btn.title = 'Notifications blocked. Enable them in browser site settings.';
 btn.setAttribute('aria-label', 'Notifications blocked');
 icon.className = 'fa-solid fa-bell-slash';
 } else {
 btn.title = 'Enable notifications';
 btn.setAttribute('aria-label', 'Enable notifications');
 icon.className = 'fa-regular fa-bell';
 }
}

async function handleNotificationBellClick() {
 if (currentUser && notificationCenter.available) {
  if (isNotificationPanelOpen()) closeNotificationPanel();
  else openNotificationPanel();
  return;
 }
 if (!('Notification' in window)) { toast('Not Supported', "Your browser doesn't support notifications", 'warn'); return; }
 if (!currentUser) { toast('Sign In Required', 'Please sign in before enabling notifications.', 'warn'); return; }
 if (Notification.permission === 'granted') {
  await testNotification();
  return;
 }
 await requestNotificationPermission();
}

async function requestNotificationPermission() {
 if (!('Notification' in window)) { toast('Not Supported', "Your browser doesn't support notifications", 'warn'); return; }
 if (!currentUser) { toast('Sign In Required', 'Please sign in before enabling notifications.', 'warn'); return; }
 const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
 if (perm === 'granted') {
 try {
 await syncUserNotificationToken();
  } catch (error) {
  document.querySelectorAll('[data-free-shipping-status]').forEach(node => { node.className = 'badge badge-red'; node.textContent = 'Unavailable'; });
  updateNotificationButtonState();
  toast('Notifications Not Saved', friendlyNotificationError(error), 'error');
  return;
  }
 updateNotificationButtonState();
 toast('Notifications Enabled', 'This device will receive alerts', 'success');
 } else {
 updateNotificationButtonState();
 toast('Denied', 'Notifications were blocked on this device', 'warn');
 }
}

async function testNotification() {
 if (!('Notification' in window)) { toast('Not Supported', "Your browser doesn't support notifications", 'warn'); return; }
 if (!currentUser) { toast('Sign In Required', 'Please sign in before testing notifications.', 'warn'); return; }
 if (Notification.permission !== 'granted') {
 await requestNotificationPermission();
 if (Notification.permission !== 'granted') return;
 }

 try {
  await syncUserNotificationToken();
  const result = await callEdge('test-push-notification', {
   title: 'BUYSELL Nigeria',
   body: `Background notifications are active for this device. ${new Date().toLocaleTimeString()}`,
   // A relative target keeps device notifications on the installed site's
   // origin and avoids depending on a server-side site-url setting.
   url: '/?view=shop',
  });
  toast('Push Sent', `Sent to ${result?.sent || 1} device(s). Check your browser or system notification area.`, 'success', 6500);
  return;
  } catch (serverError) {
   console.warn('[PUSH ENGINE] Server push test failed, falling back to local notification:', serverError.message || serverError);
  }

  try {
   const registration = await ensurePushServiceWorkerRegistration();
   await registration.showNotification('BUYSELL Nigeria', {
   body: 'Local notification works. Server push still needs configuration.',
  icon: '/brand/png/buysell_icon_green.png',
  badge: '/brand/png/buysell_icon_green.png',
  data: { url: '/?view=shop' },
   tag: 'buysell-test-notification',
    });
    toast('Local Notification Sent', 'Device notifications work. Server push may still need Edge Function configuration.', 'info', 6500);
   } catch (error) {
    if (showForegroundNotification('BUYSELL Nigeria', 'Local notification works. Keep this page open for foreground alerts.')) {
     toast('Local Notification Sent', 'Browser notifications work here. Background push may need a page refresh.', 'info', 6500);
     return;
    }
    toast('Test Failed', friendlyNotificationError(error), 'error');
   }
}

async function testLocalNotification() {
 if (!('Notification' in window)) { toast('Not Supported', "Your browser doesn't support notifications", 'warn'); return; }
 if (Notification.permission !== 'granted') {
 await requestNotificationPermission();
  return;
 }

  try {
   await syncUserNotificationToken();
   const registration = await ensurePushServiceWorkerRegistration();
 await registration.showNotification('BUYSELL Nigeria', {
 body: 'Notifications are working on this device.',
 icon: '/brand/png/buysell_icon_green.png',
 badge: '/brand/png/buysell_icon_green.png',
  data: { url: '/?view=shop' },
 tag: 'buysell-test-notification',
  });
  toast('Sent!', 'Check your notification area', 'success');
  } catch (error) {
  if (showForegroundNotification('BUYSELL Nigeria', 'Notifications are working on this device.')) {
   toast('Sent!', 'Check your notification area', 'success');
   return;
  }
  toast('Test Failed', friendlyNotificationError(error), 'error');
  }
}

function showForegroundNotification(title, body) {
 try {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const notification = new Notification(title, {
   body,
   icon: '/brand/png/buysell_icon_green.png',
   badge: '/brand/png/buysell_icon_green.png',
   tag: 'buysell-test-notification'
  });
  notification.onclick = () => {
   window.focus();
   location.hash = '#';
  };
  return true;
 } catch (error) {
  console.warn('[PUSH ENGINE] Foreground notification fallback failed:', error.message || error);
  return false;
 }
}

function friendlyNotificationError(error) {
 if (isInvalidDocumentStateError(error)) {
  return 'The browser page is not ready for background notifications yet. Refresh once and try again.';
 }
 return error?.message || 'Could not show a test notification.';
}

// ====================================================
// NOTIFICATION CENTER
// ====================================================
// The bell lists each person's order updates and messages from
// public.notifications (supabase/migrations/20261102000000_notification_center.sql),
// updated live, with their alert settings. Until that migration runs, the bell
// keeps its older job of turning on phone alerts.
const NOTIFICATION_LIST_LIMIT = 50;
const NOTIFICATION_COLUMNS = 'id,kind,title,body,data,item_count,read_at,created_at';

function setupNotificationCenter() {
 if (!currentUser || notificationCenter.userId === currentUser.id) return;
 teardownNotificationCenter();
 notificationCenter.userId = currentUser.id;
 const userId = currentUser.id;
 loadNotifications().then(() => {
  if (!notificationCenter.available || notificationCenter.userId !== userId) return;
  openNotificationFromUrl();
  if (db && typeof db.channel === 'function') {
   notificationCenter.channel = db.channel(`notifications-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, handleNotificationChange)
    .subscribe();
  }
 });
}

function teardownNotificationCenter() {
 if (notificationCenter.channel && db?.removeChannel) db.removeChannel(notificationCenter.channel);
 closeNotificationPanel();
 Object.assign(notificationCenter, { available: null, items: [], unread: 0, filter: 'all', view: 'list', channel: null, userId: null, loaded: false });
 renderNotificationBadge();
}

async function loadNotifications() {
 if (!currentUser || !db) return;
 const userId = currentUser.id;
 const [list, unread, settings] = await Promise.all([
  db.from('notifications').select(NOTIFICATION_COLUMNS).order('created_at', { ascending: false }).limit(NOTIFICATION_LIST_LIMIT),
  db.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
  db.from('notification_settings').select('orders,messages,products').maybeSingle(),
 ]).catch(error => [{ error }, {}, {}]);
 if (notificationCenter.userId && notificationCenter.userId !== userId) return;
 if (list.error) {
  // The notification center is not set up in this database yet.
  notificationCenter.available = false;
  renderNotificationBadge();
  return;
 }
 notificationCenter.available = true;
 notificationCenter.loaded = true;
 notificationCenter.items = list.data || [];
 notificationCenter.unread = Number.isFinite(unread.count) ? unread.count : notificationCenter.items.filter(item => !item.read_at).length;
 if (settings.data) notificationCenter.settings = { ...notificationCenter.settings, ...settings.data };
 renderNotificationBadge();
 renderNotificationPanel();
}

async function refreshUnreadNotificationCount() {
 const { count, error } = await db.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
 if (!error && Number.isFinite(count)) notificationCenter.unread = count;
 renderNotificationBadge();
}

function handleNotificationChange(payload) {
 const row = payload.new;
 if (!row?.id || row.user_id !== currentUser?.id) return;
 const previous = notificationCenter.items.find(item => item.id === row.id);
 const isNew = payload.eventType === 'INSERT' || Boolean(previous && row.created_at !== previous.created_at);
 notificationCenter.items = [row, ...notificationCenter.items.filter(item => item.id !== row.id)]
  .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  .slice(0, NOTIFICATION_LIST_LIMIT);
 refreshUnreadNotificationCount();
 renderNotificationPanel();
 // New messages already show a toast (setupMessageRealtime).
 if (isNew && row.kind === 'order' && !row.read_at && !isNotificationPanelOpen()) {
  toast(row.title, row.body, 'info', 6500);
 }
}

function renderNotificationBadge() {
 const count = notificationCenter.available ? notificationCenter.unread : 0;
 const label = count > 99 ? '99+' : String(count);
 const bell = document.getElementById('nav-notify-btn');
 if (bell) {
  let badge = document.getElementById('notify-count');
  if (!badge) {
   badge = document.createElement('span');
   badge.id = 'notify-count';
   badge.className = 'cart-badge hidden';
   badge.setAttribute('aria-hidden', 'true');
   bell.appendChild(badge);
  }
  badge.textContent = label;
  badge.classList.toggle('hidden', !count);
 }
 // On phones the bell joins the header once the notification center is live.
 document.body.classList.toggle('has-notify-center', Boolean(notificationCenter.available));
 const drawerItem = document.querySelector('.buyer-sidebar-item[onclick*="handleNotificationBellClick"]');
 if (drawerItem && !drawerItem.querySelector('.notify-count-pill')) {
  drawerItem.insertAdjacentHTML('beforeend', '<span class="notify-count-pill hidden" aria-hidden="true"></span>');
 }
 const drawerBadge = drawerItem?.querySelector('.notify-count-pill');
 if (drawerBadge) {
  drawerBadge.textContent = label;
  drawerBadge.classList.toggle('hidden', !count);
 }
 const navItem = document.querySelector('[data-notify-nav]');
 navItem?.classList.toggle('hidden', !notificationCenter.available);
 const navBadge = document.getElementById('notify-nav-badge');
 if (navBadge) {
  navBadge.textContent = label;
  navBadge.classList.toggle('hidden', !count);
 }
 updateNotificationButtonState();
}

function ensureNotificationPanel() {
 let panel = document.getElementById('notify-panel');
 if (panel) return panel;
 const backdrop = document.createElement('div');
 backdrop.id = 'notify-backdrop';
 backdrop.className = 'notify-backdrop hidden';
 backdrop.addEventListener('click', () => closeNotificationPanel());
 panel = document.createElement('section');
 panel.id = 'notify-panel';
 panel.className = 'notify-panel hidden';
 panel.setAttribute('role', 'dialog');
 panel.setAttribute('aria-labelledby', 'notify-panel-title');
 panel.innerHTML = `
  <div class="notify-panel__head">
   <h2 id="notify-panel-title">Notifications</h2>
   <div class="notify-panel__tools">
    <button type="button" class="notify-icon-btn" data-notify-action="settings" aria-label="Notification settings"><i class="fa-solid fa-gear"></i></button>
    <button type="button" class="notify-icon-btn" data-notify-action="close" aria-label="Close notifications"><i class="fa-solid fa-xmark"></i></button>
   </div>
  </div>
  <div class="notify-panel__body"></div>`;
 panel.addEventListener('click', handleNotificationPanelClick);
 panel.addEventListener('change', handleNotificationSettingChange);
 document.body.append(backdrop, panel);
 return panel;
}

function isNotificationPanelOpen() {
 return document.getElementById('notify-panel')?.classList.contains('hidden') === false;
}

function openNotificationPanel() {
 if (!currentUser) { showModal('auth-modal'); toggleAuth?.('login'); return; }
 const panel = ensureNotificationPanel();
 notificationCenter.view = 'list';
 renderNotificationPanel();
 panel.classList.remove('hidden');
 document.getElementById('notify-backdrop')?.classList.remove('hidden');
 document.addEventListener('keydown', handleNotificationPanelKeydown);
 document.addEventListener('pointerdown', handleNotificationPanelOutside, true);
 panel.querySelector('.notify-filters button, .notify-icon-btn')?.focus({ preventScroll: true });
 updateNotificationButtonState();
 loadNotifications();
}

function closeNotificationPanel({ restoreFocus = false } = {}) {
 const panel = document.getElementById('notify-panel');
 if (!panel || panel.classList.contains('hidden')) return;
 panel.classList.add('hidden');
 document.getElementById('notify-backdrop')?.classList.add('hidden');
 document.removeEventListener('keydown', handleNotificationPanelKeydown);
 document.removeEventListener('pointerdown', handleNotificationPanelOutside, true);
 updateNotificationButtonState();
 if (restoreFocus) document.getElementById('nav-notify-btn')?.focus({ preventScroll: true });
}

function handleNotificationPanelKeydown(event) {
 if (event.key === 'Escape') closeNotificationPanel({ restoreFocus: true });
}

function handleNotificationPanelOutside(event) {
 const target = event.target;
 if (target.closest?.('#notify-panel, #nav-notify-btn, [data-notify-nav]')) return;
 closeNotificationPanel();
}

function notificationIcon(item) {
 const data = item.data || {};
 if (item.kind === 'message') return ['fa-comment-dots', 'blue'];
 if (item.kind === 'product') return ['fa-tag', 'gold'];
 if (item.kind !== 'order') return ['fa-bell', 'green'];
 if (data.sourcing_request_id) return data.status === 'cancelled' ? ['fa-circle-xmark', 'red'] : ['fa-boxes-packing', 'gold'];
 if (data.audience === 'seller' && data.status === 'confirmed') return ['fa-sack-dollar', 'gold'];
 return {
  pending: ['fa-hourglass-half', 'gold'],
  confirmed: ['fa-circle-check', 'green'],
  picked_up: ['fa-box', 'green'],
  shipped: ['fa-box', 'green'],
  in_transit: ['fa-truck-fast', 'green'],
  out_for_delivery: ['fa-truck', 'green'],
  delivered: ['fa-house-circle-check', 'green'],
  cancelled: ['fa-circle-xmark', 'red'],
  refunded: ['fa-rotate-left', 'gold'],
 }[data.status] || ['fa-receipt', 'green'];
}

function notificationTitle(item) {
 const partner = item.data?.partner_name;
 return item.kind === 'message' && item.item_count > 1 && partner
  ? `${item.item_count} new messages from ${partner}`
  : item.title;
}

function notificationTime(value) {
 const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
 if (seconds < 60) return 'Just now';
 if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
 if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
 if (seconds < 172800) return 'Yesterday';
 return new Date(value).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

// Whether this device can show alerts, and what to offer if not.
function notificationDeviceStatus() {
 const isApple = /iphone|ipad|ipod/i.test(navigator.userAgent);
 const installed = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
 if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
  return isApple && !installed
   ? { state: 'install', text: 'On iPhone, tap Share, then Add to Home Screen. Open BUYSELL from there to turn on alerts.' }
   : { state: 'unsupported', text: 'This browser cannot show alerts. Open BUYSELL in Chrome to get them.' };
 }
 if (Notification.permission === 'granted') return { state: 'on', text: 'Alerts are on for this device.' };
 if (Notification.permission === 'denied') return { state: 'blocked', text: 'Alerts are blocked. Allow notifications for this site in your browser settings.' };
 return { state: 'off', text: 'Get alerts on this device even when BUYSELL is closed.' };
}

function renderNotificationPanel() {
 const panel = document.getElementById('notify-panel');
 const body = panel?.querySelector('.notify-panel__body');
 if (!body) return;
 panel.classList.toggle('is-settings', notificationCenter.view === 'settings');
 panel.querySelector('#notify-panel-title').textContent = notificationCenter.view === 'settings' ? 'Notification settings' : 'Notifications';
 if (notificationCenter.view === 'settings') {
  body.innerHTML = renderNotificationSettings();
  return;
 }
 const filters = [['all', 'All'], ['order', 'Orders'], ['message', 'Messages']];
 const items = notificationCenter.items.filter(item => notificationCenter.filter === 'all' || item.kind === notificationCenter.filter);
 const device = notificationDeviceStatus();
 const deviceBanner = device.state === 'on' ? '' : `
  <div class="notify-push${device.state === 'off' ? '' : ' notify-push--muted'}">
   <i class="fa-solid ${device.state === 'off' ? 'fa-bell' : 'fa-circle-info'}" aria-hidden="true"></i>
   <p>${escHtml(device.text)}</p>
   ${device.state === 'off' ? '<button type="button" data-notify-action="enable-push">Turn on</button>' : ''}
  </div>`;
 const empty = {
  all: ['You are all caught up', 'Order updates and messages will show up here.'],
  order: ['No order updates yet', 'Payment, pickup and delivery updates will show up here.'],
  message: ['No new messages', 'Messages from buyers and sellers will show up here.'],
 }[notificationCenter.filter];
 const list = !notificationCenter.loaded
  ? '<div class="notify-empty"><span class="spinner"></span></div>'
  : items.length
   ? `<ul class="notify-list">${items.map(item => {
    const [icon, tone] = notificationIcon(item);
    const unread = !item.read_at;
    return `<li><button type="button" class="notify-item${unread ? ' unread' : ''}" data-notify-id="${escAttr(item.id)}">
     <span class="notify-item__icon notify-item__icon--${tone}" aria-hidden="true"><i class="fa-solid ${icon}"></i></span>
     <span class="notify-item__text">
      <span class="notify-item__title">${escHtml(notificationTitle(item))}</span>
      ${item.body ? `<span class="notify-item__body">${escHtml(item.body)}</span>` : ''}
      <span class="notify-item__meta">${escHtml(notificationTime(item.created_at))}</span>
     </span>
     ${unread ? '<span class="notify-item__dot"><span class="sr-only">Unread</span></span>' : ''}
    </button></li>`;
   }).join('')}</ul>`
   : `<div class="notify-empty"><i class="fa-solid fa-bell" aria-hidden="true"></i><strong>${empty[0]}</strong><span>${empty[1]}</span></div>`;
 body.innerHTML = `
  <div class="notify-toolbar">
   <div class="notify-filters" role="group" aria-label="Show">
    ${filters.map(([value, label]) => `<button type="button" data-notify-filter="${value}" class="${notificationCenter.filter === value ? 'active' : ''}" aria-pressed="${notificationCenter.filter === value}">${label}</button>`).join('')}
   </div>
   <button type="button" class="notify-link" data-notify-action="read-all"${notificationCenter.unread ? '' : ' disabled'}>Mark all read</button>
  </div>
  ${deviceBanner}
  ${list}`;
}

function renderNotificationSettings() {
 const device = notificationDeviceStatus();
 const deviceAction = device.state === 'on'
  ? '<button type="button" class="notify-small-btn" data-notify-action="test-push">Send a test alert</button>'
  : device.state === 'off' ? '<button type="button" class="notify-small-btn" data-notify-action="enable-push">Turn on</button>' : '';
 const toggles = [
  ['orders', 'Order updates', 'Payment, pickup and delivery of your orders, and new orders for your store'],
  ['messages', 'Messages', 'When a buyer, seller or BUYSELL sends you a message'],
  ['products', 'New products and deals', 'New listings and offers on BUYSELL'],
 ];
 return `
  <div class="notify-settings">
   <button type="button" class="notify-back" data-notify-action="list"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Back</button>
   <h3>This device</h3>
   <div class="notify-device notify-device--${device.state}">
    <i class="fa-solid ${device.state === 'on' ? 'fa-circle-check' : 'fa-mobile-screen'}" aria-hidden="true"></i>
    <p>${escHtml(device.text)}</p>
    ${deviceAction}
   </div>
   <h3>Send me alerts for</h3>
   ${toggles.map(([key, label, hint]) => `
    <label class="notify-toggle">
     <span><strong>${label}</strong><small>${hint}</small></span>
     <input type="checkbox" role="switch" data-notify-setting="${key}"${notificationCenter.settings[key] !== false ? ' checked' : ''}>
    </label>`).join('')}
   <p class="notify-note">These choices apply to all your devices. Everything still shows in this list.</p>
  </div>`;
}

async function handleNotificationPanelClick(event) {
 const filter = event.target.closest('[data-notify-filter]');
 if (filter) {
  notificationCenter.filter = filter.dataset.notifyFilter;
  renderNotificationPanel();
  return;
 }
 const item = event.target.closest('[data-notify-id]');
 if (item) {
  openNotification(item.dataset.notifyId);
  return;
 }
 const action = event.target.closest('[data-notify-action]')?.dataset.notifyAction;
 if (action === 'close') closeNotificationPanel({ restoreFocus: true });
 else if (action === 'settings' || action === 'list') {
  notificationCenter.view = action;
  renderNotificationPanel();
  document.querySelector('#notify-panel .notify-panel__body button')?.focus({ preventScroll: true });
 } else if (action === 'read-all') markNotificationsRead(query => query.is('read_at', null), () => true);
 else if (action === 'enable-push') {
  await requestNotificationPermission();
  renderNotificationPanel();
 } else if (action === 'test-push') testNotification();
}

async function handleNotificationSettingChange(event) {
 const input = event.target.closest('[data-notify-setting]');
 if (!input || !currentUser) return;
 const key = input.dataset.notifySetting;
 const previous = notificationCenter.settings[key] !== false;
 notificationCenter.settings[key] = input.checked;
 const { error } = await db.from('notification_settings').upsert({
  user_id: currentUser.id,
  ...notificationCenter.settings,
  updated_at: new Date().toISOString(),
 }, { onConflict: 'user_id' });
 if (error) {
  notificationCenter.settings[key] = previous;
  input.checked = previous;
  toast('Not saved', 'Your notification settings could not be saved. Please try again.', 'error');
 }
}

// Marks notifications read here and in the database. `narrow` adds filters to
// the database update; `matches` picks the same rows from the loaded list.
async function markNotificationsRead(narrow, matches) {
 if (!currentUser || !notificationCenter.available) return;
 const readAt = new Date().toISOString();
 let changed = 0;
 notificationCenter.items.forEach(item => {
  if (!item.read_at && matches(item)) {
   item.read_at = readAt;
   changed += 1;
  }
 });
 if (changed) {
  notificationCenter.unread = Math.max(0, notificationCenter.unread - changed);
  renderNotificationBadge();
  renderNotificationPanel();
 }
 const { error } = await narrow(db.from('notifications').update({ read_at: readAt }).is('read_at', null));
 if (error) console.warn('[NOTIFICATIONS] Could not mark notifications read:', error.message || error);
 refreshUnreadNotificationCount();
}

function markConversationNotificationsRead(partnerId) {
 if (!partnerId) return;
 markNotificationsRead(
  query => query.eq('kind', 'message').eq('data->>partner_id', String(partnerId)),
  item => item.kind === 'message' && item.data?.partner_id === String(partnerId),
 );
}

function markOrderNotificationsRead(orderId) {
 if (!orderId) return;
 markNotificationsRead(
  query => query.eq('kind', 'order').eq('data->>order_id', String(orderId)),
  item => item.kind === 'order' && item.data?.order_id === String(orderId),
 );
}

// Opens what a notification is about: the chat, the buyer's order tracking, or
// the seller's orders.
async function openNotification(id) {
 let item = notificationCenter.items.find(entry => entry.id === id);
 if (!item) {
  const { data } = await db.from('notifications').select(NOTIFICATION_COLUMNS).eq('id', id).maybeSingle();
  item = data;
 }
 if (!item) return;
 closeNotificationPanel();
 markNotificationsRead(query => query.eq('id', item.id), entry => entry.id === item.id);
 const data = item.data || {};
 if (data.sourcing_request_id) {
  await showSellerDashboard();
  if (data.audience === 'admin') {
   showDash('admin');
   switchAdminTab('dropship-requests');
  } else {
   showDash('dropshipping');
   switchSourcingTab('requests');
  }
  return;
 }
 if (item.kind === 'message' && data.partner_id) {
  openConversation(data.partner_id, data.partner_name || 'Chat');
  return;
 }
 if (item.kind === 'order') {
  if (data.audience === 'seller') {
   await showSellerDashboard();
   showDash('orders');
   return;
  }
  showBuyerView?.();
  switchBuyerTab?.('orders');
  if (data.order_id) openOrderTracking(data.order_id);
 }
}

// Phone alerts open /?view=shop&notification=<id>.
function openNotificationFromUrl() {
 const url = new URL(window.location.href);
 const id = url.searchParams.get('notification');
 if (!id) return;
 url.searchParams.delete('notification');
 window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
 openNotification(id);
}

// ====================================================
// SERVICE REVIEWS
// ====================================================
let svcRating = 0;
function setSvcRating(n) {
 svcRating = n;
 document.querySelectorAll('#svc-star-row .star-btn').forEach((btn, i) => {
 btn.classList.toggle('active', i < n);
 btn.style.color = i < n ? '#f59e0b' : '#d1d5db';
 });
}

async function submitServiceReview() {
 if (!currentUser) { showModal('auth-modal'); return; }
 const bookingId = document.getElementById('svc-review-booking-id')?.value;
 const text = document.getElementById('svc-review-text')?.value.trim();
 if (!svcRating) { toast('Rate the service', 'Please select a star rating', 'warn'); return; }
 try {
 await db.from('reviews').insert({
 reviewer_id: currentUser.id,
 booking_id: bookingId || null,
 rating: svcRating,
 comment: text,
 type: 'service'
 });
 toast('Review Submitted! ', 'Thank you for your feedback', 'success');
 closeModal('service-review-modal');
 svcRating = 0;
 } catch(e) { toast('Error', e.message, 'error'); }
}

// ====================================================
// PROVIDER BOOKINGS
// ====================================================
async function loadProviderBookings() {
 if (!currentUser) return;
 const container = document.getElementById('spd-bookings-list');
 if (!container) return;
 container.innerHTML = '<div class="text-center p-3"><span class="spinner"></span></div>';
 try {
 const { data: bookings } = await db.from('service_bookings')
 .select('*, client:client_id(name, email)')
 .eq('provider_id', currentUser.id)
 .order('created_at', { ascending: false });
 if (!bookings || !bookings.length) {
 container.innerHTML = '<p class="text-center color-text3 p-3">No bookings yet.</p>';
 return;
 }
 container.innerHTML = bookings.map(b => `
 <div class="card card-pad mb-2">
 <div class="flex justify-between items-center">
 <div><div class="font-bold text-sm">${escHtml(b.client?.name || 'Client')}</div><div class="text-xs color-text3">${fmtDate(b.created_at)}</div></div>
 <span class="badge badge-${b.status==='completed'?'green':b.status==='cancelled'?'red':'gold'}">${b.status}</span>
 </div>
 ${b.notes ? `<div class="text-xs color-text3 mt-1">${escHtml(b.notes)}</div>` : ''}
 </div>`).join('');
 } catch(e) { container.innerHTML = '<p class="text-center color-text3 p-3">Could not load bookings.</p>'; }
}

// ====================================================
// VOICE INPUT
// ====================================================

// ====================================================
// LANGUAGE
// ====================================================
function setLanguage(lang) {
 appStorage.setItem('bs_lang', lang);
 toast('Language', `Switched to ${lang === 'en' ? 'English' : lang === 'pcm' ? 'Pidgin' : lang === 'ha' ? 'Hausa' : lang === 'yo' ? 'Yoruba' : lang === 'ig' ? 'Igbo' : lang}`, 'info');
}
// ==========================================
// BULLETPROOF AUTH HEADER SYNC
// ==========================================
// =================================================================
// BUYSELL NIGERIA UNIFIED AUTH HEADER SYNCHRONIZATION ENGINE
// =================================================================

window.openPromoInfoModal = openPromoInfoModal;
window.updateHeroCarouselPromos = updateHeroCarouselPromos;
window.updateDealBoardPromos = updateDealBoardPromos;
