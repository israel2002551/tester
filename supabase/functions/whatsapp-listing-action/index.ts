import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { commissionForSellerPrice } from "../_shared/commission.ts";
import { cleanListingText } from "./priceText.ts";
import { cityBySlug, importedLocation, sellerLocation } from "../_shared/places.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-whatsapp-ingest-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PRODUCT_COLUMNS = "id,seller_id,name,description,price,original_price,shipping_fee,shipping_cost,category,condition,location,images,videos,image_url,video_url,has_video,stock_quantity,status,created_at,negotiable";
// The marketplace's categories, each with its own page (src/lib/categoryData.js).
// "other" is for what the importer cannot place.
const NATIVE_CATEGORIES = new Set([
  "electronics", "fashion", "home", "phones", "beauty", "sports", "arts", "dropship",
  "toys & games", "musical instruments", "services", "vehicles", "other",
]);
const NATIVE_CONDITIONS = new Set(["new", "used-like-new", "used-good"]);
// Shop cards say "Only N left" at 5 or fewer, so imported listings start above that.
const IMPORTED_STOCK_QUANTITY = 10;
// The lowest seller price an import may have. On 22 December 2026 every
// import under N100 was a non-product or a misread price (sale posts,
// payment screenshots, "Valid 13th-19th" read as N20, a bed frame at N70),
// and the cheapest real item was N400 earrings.
const MIN_IMPORT_SOURCE_PRICE = 200;
// Where the approved groups' sellers are. On 22 December 2026 almost every
// imported listing that named a place was in Benin City, in every group, and
// most named none. A listing with no usable place gets this city
// (../_shared/places.js). WHATSAPP_GROUP_CITY can name another city's slug.
const GROUP_CITY = cityBySlug(Deno.env.get("WHATSAPP_GROUP_CITY") || "") || cityBySlug("benin-city");
// These were the original Bot 2 allow-listed groups. Keep them valid while
// their settings are being migrated to whatsapp_group_settings in this project.
const LEGACY_LISTED_GROUPS = new Set([
  "120363405967163832@g.us",
  "2348115894343-1610476263@g.us",
  "120363423548052642@g.us",
  "120363420805394892@g.us",
  "120363418168443320@g.us",
  "120363426664187889@g.us",
  "120363409064832008@g.us",
  "120363405923643530@g.us",
  "120363176089818281@g.us",
  "120363272312108397@g.us",
  "120363422514509383@g.us",
  "120363304586013963@g.us",
  "120363425601990856@g.us",
  "120363408122221974@g.us",
]);

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function value(value: unknown, max = 0) {
  const text = typeof value === "string" ? value.trim() : "";
  return max ? text.slice(0, max) : text;
}

function finiteNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function validGroupJid(input: unknown) {
  return /^[0-9-]{10,80}@g\.us$/.test(value(input, 100));
}

// WhatsApp names many group members by a private ID (…@lid) instead of their
// number. Earlier listings saved that ID's digits as the seller's phone, and
// wa.me links reject them, so only a real number is ever stored or passed on.
function privateIdDigits(senderJid: string) {
  return senderJid.endsWith("@lid") ? senderJid.split("@")[0].replace(/\D/g, "") : "";
}

function cleanSenderPhone(senderJid: string, phone: unknown) {
  const digits = value(phone, 30).replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return digits === privateIdDigits(senderJid) ? null : digits;
}

// The seller's real WhatsApp number for a listing, or "" when WhatsApp hides it.
function sellerPhoneOf(meta: { sender_jid?: unknown; sender_phone?: unknown }) {
  const senderJid = value(meta.sender_jid, 200);
  const stored = cleanSenderPhone(senderJid, meta.sender_phone);
  if (stored) return stored;
  return /@(s\.whatsapp\.net|c\.us)$/.test(senderJid) ? senderJid.split("@")[0].split(":")[0].replace(/\D/g, "") : "";
}

function configuredAdminEmails() {
  return String(Deno.env.get("WHATSAPP_ADMIN_EMAILS") || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * This function is deployed without Supabase's global JWT verification because
 * ingestion and seller management use their own high-entropy credentials.
 * Dashboard actions therefore verify the caller's user JWT explicitly before
 * using the service client.
 */
async function requireDashboardAdmin(admin: ReturnType<typeof createClient>, req: Request) {
  const authorization = req.headers.get("authorization") || "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!accessToken) return null;

  const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
  const user = authData?.user;
  if (authError || !user) return null;

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role,accounts")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw new Error("Could not verify the administrator account.");

  const role = value(profile?.role, 40).toLowerCase();
  const accountType = value(profile?.accounts, 40).toLowerCase();
  const email = value(user.email, 320).toLowerCase();
  const isTrustedRole = role === "admin" || role === "super_admin" || accountType === "admin";
  if (!isTrustedRole && !configuredAdminEmails().includes(email)) return null;
  return { id: user.id, email };
}

// BUYSELL's Cloudinary accounts: tlulgsk1 holds the older media, dgxodmnp the
// newer uploads (from 2026-11-21). Media from either, or from the account the
// secrets name, is accepted, so switching accounts never drops an import.
function allowedCloudNames() {
  const extra = value(Deno.env.get("CLOUDINARY_ALLOWED_CLOUD_NAMES"), 500).split(",");
  return [...new Set(["tlulgsk1", "dgxodmnp", value(Deno.env.get("CLOUDINARY_CLOUD_NAME"), 120), ...extra]
    .map((name) => name.trim())
    .filter(Boolean))];
}

function safeUrl(input: unknown, allowedClouds: string[] = []) {
  const text = value(input, 2_000);
  try {
    const url = new URL(text);
    if (url.protocol !== "https:") return "";
    if (allowedClouds.length && url.hostname !== "res.cloudinary.com") return "";
    if (allowedClouds.length && !allowedClouds.some((cloud) => url.pathname.startsWith(`/${cloud}/`))) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function requireCollectorSecret(req: Request) {
  const ingestSecret = Deno.env.get("WHATSAPP_INGEST_SECRET") || "";
  return Boolean(ingestSecret && req.headers.get("x-whatsapp-ingest-secret") === ingestSecret);
}

function queuePayload(input: unknown, cloudName: string[]) {
  const raw = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const rawMedia = Array.isArray(raw.media) ? raw.media : [];
  const media = rawMedia.slice(0, 30).map((item) => {
    const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const type = value(row.type, 10) === "video" ? "video" : "image";
    const url = safeUrl(row.url, cloudName);
    const visionUrls = (Array.isArray(row.vision_urls) ? row.vision_urls : [])
      .slice(0, 6)
      .map((url) => safeUrl(url, cloudName))
      .filter(Boolean);
    return { url, type, vision_urls: visionUrls };
  }).filter((item) => item.url);

  return {
    text: value(raw.text, 12_000),
    audio_transcript: value(raw.audio_transcript, 12_000),
    media,
  };
}

function queueResult(input: unknown) {
  const raw = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const itemCount = finiteNumber(raw.item_count);
  return {
    message: value(raw.message, 1_000),
    item_count: itemCount === null ? 0 : Math.max(0, Math.min(Math.floor(itemCount), 100)),
  };
}

async function collectorGroupIsApproved(admin: ReturnType<typeof createClient>, groupJid: string) {
  if (LEGACY_LISTED_GROUPS.has(groupJid)) return true;
  const { data, error } = await admin
    .from("whatsapp_group_settings")
    .select("id")
    .eq("group_jid", groupJid)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error("Could not verify the WhatsApp group configuration.");
  return Boolean(data);
}

async function queueListingJob(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  if (!requireCollectorSecret(req)) return json({ error: "Unauthorized ingestion queue request." }, 401);

  const groupJid = value(body.group_jid, 200);
  const senderJid = value(body.sender_jid, 200);
  const senderPhone = cleanSenderPhone(senderJid, body.sender_phone);
  const dedupeKey = value(body.dedupe_key, 300);
  const rawMessageIds = Array.isArray(body.message_ids) ? body.message_ids : [];
  const messageIds = [...new Set(rawMessageIds.map((id) => value(id, 300)).filter(Boolean))].slice(0, 100);
  const cloudName = allowedCloudNames();
  const payload = queuePayload(body.payload, cloudName);

  if (!validGroupJid(groupJid) || !senderJid || dedupeKey.length < 16 || messageIds.length === 0) {
    return json({ error: "Queue source, sender, group, and message identifiers are required." }, 400);
  }
  if (!(await collectorGroupIsApproved(admin, groupJid))) {
    return json({ error: "This WhatsApp group is not approved for BUYSELL imports." }, 403);
  }

  const { data: existing, error: existingError } = await admin
    .from("whatsapp_ingestion_jobs")
    .select("id,state")
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();
  if (existingError) throw new Error("Could not check the incoming queue job.");

  const write = {
    group_jid: groupJid,
    sender_jid: senderJid,
    sender_phone: senderPhone,
    message_ids: messageIds,
    payload,
    state: "queued",
    available_at: new Date().toISOString(),
    lease_until: null,
    lock_token: null,
    locked_by: null,
    last_error: null,
  };

  if (existing) {
    if (existing.state === "completed") {
      return json({ queued: false, duplicate: true, job_id: existing.id, state: existing.state });
    }
    const { data, error } = await admin
      .from("whatsapp_ingestion_jobs")
      .update(write)
      .eq("id", existing.id)
      .select("id,state")
      .single();
    if (error || !data) throw new Error(error?.message || "Could not refresh the queued WhatsApp post.");
    return json({ queued: true, updated: true, job_id: data.id, state: data.state });
  }

  const { data, error } = await admin
    .from("whatsapp_ingestion_jobs")
    .insert({ ...write, dedupe_key: dedupeKey })
    .select("id,state")
    .single();
  if (error || !data) throw new Error(error?.message || "Could not queue the WhatsApp post.");
  return json({ queued: true, job_id: data.id, state: data.state });
}

async function claimListingJobs(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  if (!requireCollectorSecret(req)) return json({ error: "Unauthorized ingestion queue request." }, 401);
  const workerId = value(body.worker_id, 120);
  const limit = Math.max(1, Math.min(Math.floor(finiteNumber(body.limit) || 1), 5));
  const leaseSeconds = Math.max(60, Math.min(Math.floor(finiteNumber(body.lease_seconds) || 900), 3600));
  const { data, error } = await admin.rpc("claim_whatsapp_ingestion_jobs", {
    p_worker_id: workerId,
    p_limit: limit,
    p_lease_seconds: leaseSeconds,
  });
  if (error) throw new Error(error.message || "Could not claim WhatsApp queue jobs.");
  const jobs = (Array.isArray(data) ? data : []).map((j: Record<string, unknown>) => ({
    id: j.id,
    dedupe_key: j.dedupe_key,
    group_jid: j.group_jid,
    sender_jid: j.sender_jid,
    sender_phone: j.sender_phone ?? null,
    message_ids: j.message_ids,
    payload: j.payload,
    lock_token: j.lock_token,
    attempts: j.attempts,
    max_attempts: j.max_attempts,
  }));
  return json({ jobs });
}

async function finishListingJob(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  if (!requireCollectorSecret(req)) return json({ error: "Unauthorized ingestion queue request." }, 401);
  const jobId = value(body.job_id, 80);
  const lockToken = value(body.lock_token, 80);
  const state = value(body.state, 30);
  if (!jobId || !lockToken || !["completed", "needs_price", "retry", "failed"].includes(state)) {
    return json({ error: "A claimed job and valid completion state are required." }, 400);
  }

  const retryInSeconds = Math.max(30, Math.min(Math.floor(finiteNumber(body.retry_in_seconds) || 60), 86_400));
  const update: Record<string, unknown> = {
    state,
    lease_until: null,
    lock_token: null,
    locked_by: null,
    last_error: state === "retry" || state === "failed" ? value(body.error, 2_000) || "The listing worker could not finish this job." : null,
    result: queueResult(body.result),
  };
  if (state === "retry") {
    update.available_at = new Date(Date.now() + retryInSeconds * 1_000).toISOString();
  }

  const { data, error } = await admin
    .from("whatsapp_ingestion_jobs")
    .update(update)
    .eq("id", jobId)
    .eq("lock_token", lockToken)
    .eq("state", "processing")
    .select("id,state,attempts,max_attempts")
    .maybeSingle();
  if (error) throw new Error(error.message || "Could not finish the WhatsApp queue job.");
  if (!data) return json({ error: "This job lease has expired or was replaced by a newer post." }, 409);
  return json({ job: data });
}

// Bot 2's WhatsApp session (Baileys auth state). Values arrive already
// encrypted by the collector; this function only stores opaque ciphertext.
function authSessionId(input: unknown) {
  const id = value(input, 64);
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : "";
}

function authKey(input: unknown) {
  const key = typeof input === "string" ? input : "";
  return key.length >= 1 && key.length <= 400 && !/[\u0000-\u001f]/.test(key) ? key : "";
}

async function authStateAction(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>, action: string) {
  if (!requireCollectorSecret(req)) return json({ error: "Unauthorized session store request." }, 401);
  const sessionId = authSessionId(body.session_id);
  if (!sessionId) return json({ error: "A valid session_id is required." }, 400);

  if (action === "auth_state_list") {
    // Whole-session load at collector startup, paged by key order.
    const after = typeof body.after === "string" ? body.after : "";
    let query = admin
      .from("whatsapp_auth_state")
      .select("key,value")
      .eq("session_id", sessionId)
      .order("key", { ascending: true })
      .limit(500);
    if (after) query = query.gt("key", after);
    const { data, error } = await query;
    if (error) throw new Error("Could not load the WhatsApp session.");
    const rows = data || [];
    return json({
      values: Object.fromEntries(rows.map((row) => [row.key, row.value])),
      next: rows.length === 500 ? rows[rows.length - 1].key : null,
    });
  }

  if (action === "auth_state_get") {
    const rawKeys = Array.isArray(body.keys) ? body.keys : [];
    const keys = [...new Set(rawKeys.map(authKey).filter(Boolean))];
    if (keys.length === 0 || keys.length > 200 || keys.length !== rawKeys.length) {
      return json({ error: "Between 1 and 200 valid keys are required." }, 400);
    }
    const { data, error } = await admin
      .from("whatsapp_auth_state")
      .select("key,value")
      .eq("session_id", sessionId)
      .in("key", keys);
    if (error) throw new Error("Could not load the WhatsApp session.");
    return json({ values: Object.fromEntries((data || []).map((row) => [row.key, row.value])) });
  }

  if (action === "auth_state_set") {
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    if (rawEntries.length === 0 || rawEntries.length > 100) return json({ error: "Between 1 and 100 entries are required." }, 400);
    const upserts = new Map<string, string>();
    const deletes = new Set<string>();
    for (const item of rawEntries) {
      const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
      const key = authKey(row.key);
      if (!key) return json({ error: "Every entry needs a valid key." }, 400);
      if (row.value === null) {
        upserts.delete(key);
        deletes.add(key);
      } else if (typeof row.value === "string" && row.value.length > 0 && row.value.length <= 1_048_576) {
        deletes.delete(key);
        upserts.set(key, row.value);
      } else {
        return json({ error: "Entry values must be encrypted strings or null." }, 400);
      }
    }
    if (upserts.size) {
      const now = new Date().toISOString();
      const { error } = await admin.from("whatsapp_auth_state").upsert(
        [...upserts].map(([key, stored]) => ({ session_id: sessionId, key, value: stored, updated_at: now })),
        { onConflict: "session_id,key" },
      );
      if (error) throw new Error("Could not save the WhatsApp session.");
    }
    if (deletes.size) {
      const { error } = await admin
        .from("whatsapp_auth_state")
        .delete()
        .eq("session_id", sessionId)
        .in("key", [...deletes]);
      if (error) throw new Error("Could not update the WhatsApp session.");
    }
    return json({ saved: upserts.size, removed: deletes.size });
  }

  const { error } = await admin.from("whatsapp_auth_state").delete().eq("session_id", sessionId);
  if (error) throw new Error("Could not clear the WhatsApp session.");
  return json({ cleared: true });
}

function nativeCategory(input: unknown) {
  const raw = value(input, 80).toLowerCase();
  const aliases: Record<string, string> = {
    "phones & tablets": "phones",
    "computers & laptops": "electronics",
    "home & furniture": "home",
    "beauty & health": "beauty",
    "arts & crafts": "arts",
    "arts and crafts": "arts",
    "services & classes": "services",
    toys: "toys & games",
    "toys and games": "toys & games",
    "musical instrument": "musical instruments",
    "health & beauty": "beauty",
    furniture: "home",
    "kitchen & appliances": "home",
    "home appliances": "home",
    laptops: "electronics",
    computers: "electronics",
    gaming: "electronics",
    "sports & fitness": "sports",
    "sports & outdoors": "sports",
    clothing: "fashion",
    shoes: "fashion",
    bags: "fashion",
    watches: "fashion",
    jewelry: "fashion",
    jewellery: "fashion",
    accessories: "fashion",
  };
  const mapped = aliases[raw] || raw;
  return NATIVE_CATEGORIES.has(mapped) ? mapped : "other";
}

function nativeCondition(_input?: unknown) {
  // All products ingested via the WhatsApp bot are marked as brand new
  return "new";
}

async function sha256(input: string) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function listingState(meta: Record<string, unknown>, product: Record<string, unknown>) {
  if (meta.deleted_at) return "deleted";
  if (meta.sold_at || Number(product.stock_quantity) === 0) return "sold";
  return product.status === "active" ? "live" : "pending";
}

function productResponse(product: Record<string, unknown>, meta: Record<string, unknown>) {
  return {
    product: {
      id: product.id,
      name: product.name,
      description: product.description,
      price: product.price,
      // What the seller asked for. `price` is what buyers pay: this plus BUYSELL's commission.
      your_price: meta.source_price ?? null,
      category: product.category,
      condition: product.condition,
      location: product.location,
      status: product.status,
      stock_quantity: product.stock_quantity,
      negotiable: product.negotiable,
      image_url: product.image_url,
    },
    listing_state: listingState(meta, product),
  };
}

async function managedListing(admin: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const productId = value(body.product_id, 80);
  const token = value(body.manage_token, 200);
  if (!productId || !token) throw new Error("This management link is incomplete.");

  const hash = await sha256(token);
  const { data: meta, error: metaError } = await admin
    .from("whatsapp_listing_meta")
    .select("product_id,source_price,sold_at,deleted_at")
    .eq("product_id", productId)
    .eq("manage_token_hash", hash)
    .maybeSingle();
  if (metaError) throw new Error("Could not verify this management link.");
  if (!meta) return null;

  const { data: product, error: productError } = await admin
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("id", productId)
    .maybeSingle();
  if (productError) throw new Error("Could not load this listing.");
  if (!product) return null;
  return { meta, product };
}

async function ingest(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  const ingestSecret = Deno.env.get("WHATSAPP_INGEST_SECRET") || "";
  if (!ingestSecret || req.headers.get("x-whatsapp-ingest-secret") !== ingestSecret) {
    return json({ error: "Unauthorized ingestion request." }, 401);
  }

  const sellerId = value(Deno.env.get("WHATSAPP_LISTINGS_SELLER_ID"), 80)
    || value(body.seller_id, 80)
    || "e525b6d9-4f81-4522-822d-119151671dba";
  if (!sellerId) return json({ error: "WHATSAPP_LISTINGS_SELLER_ID is not configured." }, 500);

  const sourceMessageId = value(body.source_message_id, 300);
  const manageToken = value(body.manage_token, 200);
  const groupJid = value(body.group_jid, 200);
  const senderJid = value(body.sender_jid, 200);
  const rawTitle = value(body.title, 300);
  const price = finiteNumber(body.price);
  if (!sourceMessageId || !manageToken || !groupJid || !senderJid || rawTitle.length < 3) {
    return json({ error: "Listing source, seller, management token, and title are required." }, 400);
  }
  if (price === null || price <= 0 || price > 99_995_000) {
    return json({ error: "A fixed source price between ₦1 and ₦99,995,000 is required for a marketplace listing." }, 400);
  }
  if (price < MIN_IMPORT_SOURCE_PRICE) {
    // Answered as "not created" rather than an error: the collector retries
    // a post whose import fails (reading it again each time) and would not
    // confirm the post's other items to the seller.
    console.info(`Skipped a WhatsApp import priced ₦${price}, under ₦${MIN_IMPORT_SOURCE_PRICE}.`);
    return json({ created: false, product_id: null, skipped: "price_below_minimum", minimum_price: MIN_IMPORT_SOURCE_PRICE });
  }
  // Captions like "19000 boxed" become the title; the price must not.
  const cleanTitle = cleanListingText(rawTitle, price);
  const title = cleanTitle.length >= 3 ? cleanTitle : "Marketplace Item";

  const { data: existing, error: existingError } = await admin
    .from("whatsapp_listing_meta")
    .select("product_id")
    .eq("source_message_id", sourceMessageId)
    .maybeSingle();
  if (existingError) throw new Error("Could not check the incoming message.");
  if (existing) return json({ created: false, product_id: existing.product_id });

  if (!validGroupJid(groupJid)) return json({ error: "The incoming WhatsApp group ID is invalid." }, 400);
  if (!(await collectorGroupIsApproved(admin, groupJid))) {
    return json({ error: "This WhatsApp group is not approved for BUYSELL imports." }, 403);
  }

  const cloudName = allowedCloudNames();
  const rawMedia = Array.isArray(body.media) ? body.media : [];
  const media = rawMedia.slice(0, 30).map((item) => {
    const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
    return {
      url: safeUrl(row.url, cloudName),
      type: value(row.type, 10) === "video" ? "video" : "image",
    };
  }).filter((item) => item.url);
  const images = media.filter((item) => item.type === "image").map((item) => item.url);
  const videos = media.filter((item) => item.type === "video").map((item) => item.url);
  const rawDescription = value(body.description, 2_000);
  const description = cleanListingText(rawDescription, price);
  const brand = value(body.brand, 80);
  const rawSpecs = value(body.specs, 500);
  const specs = cleanListingText(rawSpecs, price);
  const detailLines = [description, brand ? `Brand: ${brand}` : "", specs ? `Details: ${specs}` : ""].filter(Boolean);
  const shippingFee = Math.max(0, finiteNumber(Deno.env.get("WHATSAPP_LISTING_SHIPPING_FEE")) ?? 2_500);

  // Bot 2 writes straight to the public products table instead of going
  // through manage-product, so BUYSELL's commission (8%, 6% or 4% by price,
  // ../_shared/commission.ts) is added here, once.
  const priceMarkup = commissionForSellerPrice(price);
  const marketplacePrice = price + priceMarkup;
  const productPayload = {
    seller_id: sellerId,
    name: title,
    description: detailLines.join("\n\n").slice(0, 2_000),
    price: marketplacePrice,
    // The source price is private metadata. Showing it as a crossed-out
    // marketplace price would imply a discount that does not exist.
    original_price: marketplacePrice,
    shipping_fee: shippingFee,
    shipping_cost: shippingFee,
    category: nativeCategory(body.category),
    condition: "new",
    // The collector's guess is often caption text, not a place ("black and white").
    location: importedLocation(value(body.location, 300), GROUP_CITY),
    images,
    videos,
    image_url: images[0] || null,
    video_url: videos[0] || null,
    has_video: videos.length > 0,
    stock_quantity: Math.max(IMPORTED_STOCK_QUANTITY, Math.trunc(finiteNumber(body.stock_quantity) || 0)),
    negotiable: body.negotiable === true,
    // Imported listings are not public until a BUYSELL admin reviews them.
    status: "pending",
  };

  const { data: product, error: productError } = await admin
    .from("products")
    .insert(productPayload)
    .select("id,name,price,status")
    .single();
  if (productError || !product) throw new Error(productError?.message || "Could not create the marketplace product.");

  const { error: metaError } = await admin.from("whatsapp_listing_meta").insert({
    product_id: product.id,
    source_message_id: sourceMessageId,
    group_jid: groupJid,
    sender_jid: senderJid,
    sender_phone: cleanSenderPhone(senderJid, body.sender_phone),
    manage_token_hash: await sha256(manageToken),
    source_price: price,
    price_markup: priceMarkup,
  });
  if (metaError) {
    // The source-message unique index handles reconnect/replay races. Remove
    // the just-created product so it cannot become an orphaned duplicate.
    await admin.from("products").delete().eq("id", product.id);
    if (metaError.code === "23505") {
      const { data: duplicate } = await admin
        .from("whatsapp_listing_meta")
        .select("product_id")
        .eq("source_message_id", sourceMessageId)
        .maybeSingle();
      return json({ created: false, product_id: duplicate?.product_id || null });
    }
    throw new Error(metaError.message || "Could not secure the seller management link.");
  }

  // This is intentionally stored separately from the public marketplace price.
  // BOGO and seller payouts must be based on the exact verified WhatsApp source
  // price, which must never be exposed through the public products query.
  const { error: sellerPriceError } = await admin.from("product_seller_pricing").upsert({
    product_id: product.id,
    seller_price: price,
    source: "whatsapp_verified",
    recorded_by: null,
  }, { onConflict: "product_id" });
  if (sellerPriceError) {
    // product deletion cascades to the private WhatsApp metadata row, so a
    // retry never leaves a public listing without an authoritative base price.
    await admin.from("products").delete().eq("id", product.id);
    throw new Error(sellerPriceError.message || "Could not save the verified seller price.");
  }

  const siteUrl = value(Deno.env.get("PUBLIC_SITE_URL"), 500).replace(/\/+$/, "");
  return json({
    created: true,
    product_id: product.id,
    product,
    public_url: siteUrl ? `${siteUrl}/product?id=${encodeURIComponent(product.id)}` : "",
  });
}

async function sellerCommand(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  const ingestSecret = Deno.env.get("WHATSAPP_INGEST_SECRET") || "";
  if (!ingestSecret || req.headers.get("x-whatsapp-ingest-secret") !== ingestSecret) {
    return json({ error: "Unauthorized seller command." }, 401);
  }
  const senderJid = value(body.sender_jid, 200);
  const command = value(body.command, 20).toUpperCase();
  if (!senderJid || !["SOLD", "DELETE"].includes(command)) return json({ error: "Unsupported seller command." }, 400);

  const { data: rows, error } = await admin
    .from("whatsapp_listing_meta")
    .select("product_id")
    .eq("sender_jid", senderJid)
    .is("sold_at", null)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error("Could not find the seller's listing.");
  const productId = rows?.[0]?.product_id;
  if (!productId) return json({ found: false });

  const { data: product, error: productError } = await admin
    .from("products")
    .select("id,name")
    .eq("id", productId)
    .maybeSingle();
  if (productError || !product) return json({ found: false });

  const productUpdate = command === "SOLD" ? { status: "paused", stock_quantity: 0 } : { status: "paused" };
  const { error: updateError } = await admin.from("products").update(productUpdate).eq("id", productId);
  if (updateError) throw new Error("Could not update the marketplace listing.");
  const timeField = command === "SOLD" ? { sold_at: new Date().toISOString() } : { deleted_at: new Date().toISOString() };
  const { error: metaUpdateError } = await admin.from("whatsapp_listing_meta").update(timeField).eq("product_id", productId);
  if (metaUpdateError) throw new Error("Could not record the seller command.");
  return json({ found: true, product: { id: product.id, name: product.name }, command });
}

type SellerListing = { meta: Record<string, any>; product: Record<string, any> };

// Saves a seller's edit, "sold" or "delete" on one of their listings, from a
// per-item management link or their catalog. Returns an error response, or
// null once the change is saved.
async function changeListing(admin: ReturnType<typeof createClient>, listing: SellerListing, body: Record<string, unknown>) {
  if (listing.meta.deleted_at) return json({ error: "This listing has already been removed." }, 410);

  const mode = value(body.mode, 20);
  if (mode === "sold" || mode === "delete") {
    const productUpdate = mode === "sold" ? { status: "paused", stock_quantity: 0 } : { status: "paused" };
    const { error: productError } = await admin.from("products").update(productUpdate).eq("id", listing.product.id);
    if (productError) throw new Error("Could not update this listing.");
    const metaUpdate = mode === "sold" ? { sold_at: new Date().toISOString() } : { deleted_at: new Date().toISOString() };
    const { error: metaError } = await admin.from("whatsapp_listing_meta").update(metaUpdate).eq("product_id", listing.product.id);
    if (metaError) throw new Error("Could not update this listing.");
  } else {
    if (listing.meta.sold_at) return json({ error: "Sold listings cannot be edited." }, 409);
    const updates = body.updates && typeof body.updates === "object" ? body.updates as Record<string, unknown> : {};
    const patch: Record<string, unknown> = {};
    // Prices stay out of the name and description, as for a new import.
    const sourcePrice = ("price" in updates ? finiteNumber(updates.price) : null) ?? finiteNumber(listing.meta.source_price);
    if ("title" in updates) {
      const title = cleanListingText(value(updates.title, 300), sourcePrice);
      if (title.length < 3) return json({ error: "Title must be at least 3 characters, not counting the price." }, 400);
      patch.name = title;
    }
    if ("description" in updates) patch.description = cleanListingText(value(updates.description, 2_000), sourcePrice);
    if ("location" in updates) patch.location = sellerLocation(value(updates.location, 300), GROUP_CITY);
    if ("category" in updates) patch.category = nativeCategory(updates.category);
    if ("condition" in updates) patch.condition = nativeCondition(updates.condition);
    let revisedSourcePrice: number | null = null;
    let revisedPriceMarkup = 0;
    if ("price" in updates) {
      const price = finiteNumber(updates.price);
      if (price === null || price <= 0 || price > 100_000_000) return json({ error: "Enter a valid price in naira." }, 400);
      // The management page edits the seller/source price; the commission is
      // added once, as for a new import.
      revisedSourcePrice = price;
      revisedPriceMarkup = commissionForSellerPrice(price);
      patch.price = price + revisedPriceMarkup;
      patch.original_price = patch.price;
    }
    if (!Object.keys(patch).length) return json({ error: "No valid changes were provided." }, 400);
    const { error } = await admin.from("products").update(patch).eq("id", listing.product.id);
    if (error) throw new Error("Could not save your changes.");
    if (revisedSourcePrice !== null) {
      const { error: sellerPriceError } = await admin.from("product_seller_pricing").upsert({
        product_id: listing.product.id,
        seller_price: revisedSourcePrice,
        source: "whatsapp_verified",
        recorded_by: null,
      }, { onConflict: "product_id" });
      if (sellerPriceError) throw new Error("Could not save the verified seller price.");
      const { error: metaError } = await admin.from("whatsapp_listing_meta").update({
        source_price: revisedSourcePrice,
        price_markup: revisedPriceMarkup,
      }).eq("product_id", listing.product.id);
      if (metaError) throw new Error("Could not save the WhatsApp price details.");
    }
  }
  return null;
}

async function manageUpdate(admin: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const listing = await managedListing(admin, body);
  if (!listing) return json({ error: "This management link is invalid or has expired." }, 404);
  const failure = await changeListing(admin, listing, body);
  if (failure) return failure;
  const refreshed = await managedListing(admin, body);
  if (!refreshed) throw new Error("Could not reload this listing.");
  return json(productResponse(refreshed.product, refreshed.meta));
}

// ---- Seller catalogs: one private link per WhatsApp seller, listing every
// item the bot collected from them (the page is /manage?catalog=<token>).

const CATALOG_LIMIT = 1000;

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// An HMAC of the seller's WhatsApp ID, so the bot can send the same link every
// time while whatsapp_seller_catalogs keeps only its hash.
async function catalogToken(senderJid: string) {
  const secret = Deno.env.get("WHATSAPP_INGEST_SECRET") || "";
  if (!secret) throw new Error("WHATSAPP_INGEST_SECRET is not configured.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`seller-catalog:v1:${senderJid}`));
  return base64url(new Uint8Array(signature).slice(0, 24));
}

// For the collector: the link it sends a seller after taking their items.
async function sellerCatalogLink(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  if (!requireCollectorSecret(req)) return json({ error: "Unauthorized catalog request." }, 401);
  const senderJid = value(body.sender_jid, 200);
  if (!senderJid) return json({ error: "The seller's WhatsApp ID is required." }, 400);

  const token = await catalogToken(senderJid);
  const { error } = await admin.from("whatsapp_seller_catalogs").upsert(
    { sender_jid: senderJid, token_hash: await sha256(token), updated_at: new Date().toISOString() },
    { onConflict: "sender_jid" },
  );
  if (error) throw new Error("Could not save the seller's catalog link.");

  const siteUrl = value(Deno.env.get("PUBLIC_SITE_URL"), 500).replace(/\/+$/, "");
  return json({
    catalog_token: token,
    catalog_url: siteUrl ? `${siteUrl}/manage?catalog=${encodeURIComponent(token)}` : "",
  });
}

// The seller a catalog link belongs to, or "" when the link is wrong.
async function catalogSender(admin: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const token = value(body.catalog_token, 200);
  if (token.length < 20) return "";
  const { data, error } = await admin
    .from("whatsapp_seller_catalogs")
    .select("sender_jid")
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  if (error) throw new Error("Could not open this link.");
  return value(data?.sender_jid, 200);
}

function catalogItem(product: Record<string, any>, meta: Record<string, any>) {
  const images = (Array.isArray(product.images) ? product.images : [])
    .filter((url: unknown) => typeof url === "string" && url);
  if (!images.length && typeof product.image_url === "string" && product.image_url) images.push(product.image_url);
  return {
    id: product.id,
    name: product.name,
    description: product.description || "",
    // What buyers pay, and what the seller asked for (buyers pay this plus BUYSELL's commission).
    price: product.price,
    your_price: meta.source_price ?? null,
    category: product.category,
    location: product.location || "",
    images: images.slice(0, 12),
    has_video: product.has_video === true,
    listing_state: listingState(meta, product),
    created_at: meta.created_at,
  };
}

async function catalogGet(admin: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const senderJid = await catalogSender(admin, body);
  if (!senderJid) return json({ error: "This link is wrong or no longer works." }, 404);

  const { data, error } = await admin
    .from("whatsapp_listing_meta")
    .select("product_id,source_price,sold_at,deleted_at,created_at,products(id,name,description,price,category,location,status,stock_quantity,image_url,images,has_video)")
    .eq("sender_jid", senderJid)
    .order("created_at", { ascending: false })
    .limit(CATALOG_LIMIT);
  if (error) throw new Error("Could not load your items.");

  const rows = data || [];
  const items = rows.flatMap((row: Record<string, any>) => {
    const product = Array.isArray(row.products) ? row.products[0] : row.products;
    return product ? [catalogItem(product, row)] : [];
  });
  return json({ items, limited: rows.length >= CATALOG_LIMIT });
}

// One of the seller's listings, or null if the product isn't theirs.
async function sellerListing(admin: ReturnType<typeof createClient>, senderJid: string, productId: string): Promise<SellerListing | null> {
  if (!productId) return null;
  const { data: meta, error } = await admin
    .from("whatsapp_listing_meta")
    .select("product_id,source_price,sold_at,deleted_at,created_at")
    .eq("product_id", productId)
    .eq("sender_jid", senderJid)
    .maybeSingle();
  if (error) throw new Error("Could not find this item.");
  if (!meta) return null;

  const { data: product, error: productError } = await admin
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("id", productId)
    .maybeSingle();
  if (productError) throw new Error("Could not load this item.");
  return product ? { meta, product } : null;
}

async function catalogUpdate(admin: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const senderJid = await catalogSender(admin, body);
  if (!senderJid) return json({ error: "This link is wrong or no longer works." }, 404);

  const productId = value(body.product_id, 80);
  const listing = await sellerListing(admin, senderJid, productId);
  if (!listing) return json({ error: "This item is not one of yours." }, 404);
  const failure = await changeListing(admin, listing, body);
  if (failure) return failure;

  const refreshed = await sellerListing(admin, senderJid, productId);
  if (!refreshed) throw new Error("Could not reload this item.");
  return json({ item: catalogItem(refreshed.product, refreshed.meta) });
}

async function approvedGroupsForCollector(admin: ReturnType<typeof createClient>, req: Request) {
  const ingestSecret = Deno.env.get("WHATSAPP_INGEST_SECRET") || "";
  if (!ingestSecret || req.headers.get("x-whatsapp-ingest-secret") !== ingestSecret) {
    return json({ error: "Unauthorized group configuration request." }, 401);
  }
  const { data, error } = await admin
    .from("whatsapp_group_settings")
    .select("group_jid")
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not load approved WhatsApp groups.");
  return json({ groups: (data || []).map((row) => row.group_jid) });
}

async function adminDashboardAction(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  const administrator = await requireDashboardAdmin(admin, req);
  if (!administrator) return json({ error: "Administrator access is required." }, 403);

  const command = value(body.command, 40);
  if (command === "list_groups") {
    const { data, error } = await admin
      .from("whatsapp_group_settings")
      .select("id,group_jid,display_name,is_active,created_at,updated_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error("Could not load WhatsApp groups.");
    return json({ groups: data || [] });
  }

  if (command === "add_group") {
    const groupJid = value(body.group_jid, 100);
    const displayName = value(body.display_name, 120);
    if (!validGroupJid(groupJid)) {
      return json({ error: "Enter a valid WhatsApp group ID ending in @g.us." }, 400);
    }
    const { data, error } = await admin
      .from("whatsapp_group_settings")
      .insert({ group_jid: groupJid, display_name: displayName, created_by: administrator.id })
      .select("id,group_jid,display_name,is_active,created_at,updated_at")
      .single();
    if (error?.code === "23505") return json({ error: "This WhatsApp group is already configured." }, 409);
    if (error) throw new Error(error.message || "Could not save this WhatsApp group.");
    return json({ group: data }, 201);
  }

  if (command === "set_group_active") {
    const groupId = value(body.group_id, 80);
    if (!groupId) return json({ error: "A group ID is required." }, 400);
    const { data, error } = await admin
      .from("whatsapp_group_settings")
      .update({ is_active: body.is_active === true })
      .eq("id", groupId)
      .select("id,group_jid,display_name,is_active,created_at,updated_at")
      .maybeSingle();
    if (error) throw new Error("Could not update this WhatsApp group.");
    if (!data) return json({ error: "WhatsApp group not found." }, 404);
    return json({ group: data });
  }

  if (command === "delete_group") {
    const groupId = value(body.group_id, 80);
    if (!groupId) return json({ error: "A group ID is required." }, 400);
    const { error } = await admin.from("whatsapp_group_settings").delete().eq("id", groupId);
    if (error) throw new Error("Could not remove this WhatsApp group.");
    return json({ removed: true });
  }

  if (command === "list_listings") {
    const { data, error } = await admin
      .from("whatsapp_listing_meta")
      .select("product_id,group_jid,source_price,price_markup,sold_at,deleted_at,created_at,products(id,name,price,category,condition,location,status,stock_quantity,image_url)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Could not load WhatsApp listings.");
    const listings = (data || []).map((row) => ({
      product_id: row.product_id,
      group_jid: row.group_jid,
      source_price: row.source_price,
      price_markup: row.price_markup,
      sold_at: row.sold_at,
      deleted_at: row.deleted_at,
      created_at: row.created_at,
      product: Array.isArray(row.products) ? row.products[0] || null : row.products || null,
    }));
    // All imports waiting for review, not just the 100 shown: the number on
    // the "Activate all pending" button.
    const pendingIds = await pendingWhatsAppListingIds(admin).catch(() => null);
    return json({ listings, pending_count: pendingIds ? pendingIds.length : null });
  }

  // Make every import waiting for review live at once. The database function
  // switches off the per-product "New product live" notification for the
  // batch (20261204010000_bulk_activate_whatsapp_listings.sql), and buyers
  // get one notification instead.
  if (command === "activate_all") {
    const ids = await pendingWhatsAppListingIds(admin);
    let activated = 0;
    for (let start = 0; start < ids.length; start += 200) {
      const { data, error } = await admin.rpc("buysell_activate_whatsapp_listings", { p_product_ids: ids.slice(start, start + 200) });
      if (error) {
        if (/buysell_activate_whatsapp_listings/.test(error.message || "")) {
          throw new Error("Bulk activation is not set up yet: run the migration 20261204010000_bulk_activate_whatsapp_listings.sql.");
        }
        throw new Error(activated ? `Activated ${activated}, then stopped: ${error.message}` : "Could not activate the pending listings.");
      }
      activated += Number(data) || 0;
    }
    if (activated) await notifyBuyersOfBatch(ids);
    return json({ activated, pending: ids.length });
  }

  if (command === "update_listing") {
    const productId = value(body.product_id, 80);
    const mode = value(body.mode, 20);
    if (!productId || !["activate", "pause", "remove"].includes(mode)) {
      return json({ error: "A valid listing action is required." }, 400);
    }

    const { data: meta, error: metaError } = await admin
      .from("whatsapp_listing_meta")
      .select("product_id,sold_at,deleted_at,products(stock_quantity,price)")
      .eq("product_id", productId)
      .maybeSingle();
    if (metaError) throw new Error("Could not find this WhatsApp listing.");
    if (!meta) return json({ error: "WhatsApp listing not found." }, 404);
    if (mode === "activate" && (meta.sold_at || meta.deleted_at)) {
      return json({ error: "Sold or removed listings cannot be reactivated." }, 409);
    }

    const linkedProduct = Array.isArray(meta.products) ? meta.products[0] : meta.products;
    // The database refuses a live listing at N0 (products_live_needs_price).
    if (mode === "activate" && !(Number(linkedProduct?.price) > 0)) {
      return json({ error: "This listing has no price. Set one before activating it." }, 409);
    }
    const currentStock = Number(linkedProduct?.stock_quantity) || 0;
    const productPatch = mode === "activate"
      ? { status: "active", stock_quantity: Math.max(IMPORTED_STOCK_QUANTITY, currentStock), condition: "new" }
      : { status: "paused" };
    const { error: productError } = await admin.from("products").update(productPatch).eq("id", productId);
    if (productError) throw new Error("Could not update the marketplace product.");

    if (mode === "remove") {
      const { error: removeError } = await admin
        .from("whatsapp_listing_meta")
        .update({ deleted_at: new Date().toISOString() })
        .eq("product_id", productId);
      if (removeError) throw new Error("Could not mark the WhatsApp listing as removed.");
    }
    return json({ updated: true, mode });
  }

  return json({ error: "Unknown administrator action." }, 400);
}

// Bot 2 fills in the real numbers of sellers WhatsApp named only by a private
// ID, from the member lists of its groups.
//   mode "missing": the private IDs that still have no real number
//   mode "save":    phones: [{ sender_jid, phone }] for those sellers
async function sellerPhones(admin: ReturnType<typeof createClient>, req: Request, body: Record<string, unknown>) {
  if (!requireCollectorSecret(req)) return json({ error: "Unauthorized seller phone request." }, 401);
  const mode = value(body.mode, 20);

  if (mode === "missing") {
    const { data, error } = await admin
      .from("whatsapp_listing_meta")
      .select("sender_jid,sender_phone")
      .like("sender_jid", "%@lid")
      .limit(20_000);
    if (error) throw new Error("Could not list the sellers without a number.");
    const missing = new Set<string>();
    for (const row of data || []) {
      if (!sellerPhoneOf(row)) missing.add(String(row.sender_jid));
    }
    return json({ sender_jids: [...missing].slice(0, 1_000) });
  }

  if (mode !== "save") return json({ error: "Unknown seller phone mode." }, 400);
  let updated = 0;
  for (const entry of (Array.isArray(body.phones) ? body.phones : []).slice(0, 1_000)) {
    const row = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const senderJid = value(row.sender_jid, 200);
    const idDigits = privateIdDigits(senderJid);
    const phone = cleanSenderPhone(senderJid, row.phone);
    if (!/^\d{5,25}$/.test(idDigits) || !phone) continue;
    // Only listings without a real number: none saved, or just the private ID's digits.
    const { data, error } = await admin
      .from("whatsapp_listing_meta")
      .update({ sender_phone: phone })
      .eq("sender_jid", senderJid)
      .or(`sender_phone.is.null,sender_phone.eq.${idDigits}`)
      .select("product_id");
    if (error) throw new Error("Could not save the sellers' numbers.");
    updated += (data || []).length;
  }
  return json({ updated });
}

// "Sandals x2" plus what the buyer chose (size, photo, note) and a link to
// each photo they picked, for the admin's sale alert.
function saleProductLine(item: any) {
  const name = String(item?.name || item?.title || "Marketplace Product");
  const qty = Math.floor(Number(item?.qty || item?.quantity || 1));
  const lines = [qty > 1 ? `${name} x${qty}` : name];
  const summary = typeof item?.choice_summary === "string" ? item.choice_summary.trim() : "";
  if (summary) lines.push(`🎯 *Buyer chose:* ${summary}`);
  const choices = Array.isArray(item?.choices) ? item.choices : [];
  choices.forEach((choice: any) => {
    const photo = typeof choice?.option_image === "string" ? choice.option_image.trim() : "";
    if (photo.startsWith("https://") && choice?.option) {
      lines.push(`🖼️ *Option ${choice.option} photo:* ${photo}`);
    }
  });
  return lines.join("\n");
}

// WhatsApp imports waiting for review: not sold or removed, product pending.
async function pendingWhatsAppListingIds(admin: ReturnType<typeof createClient>) {
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("whatsapp_listing_meta")
      .select("product_id,products!inner(status)")
      .is("sold_at", null)
      .is("deleted_at", null)
      .eq("products.status", "pending")
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error("Could not list the pending WhatsApp listings.");
    (data || []).forEach((row: any) => { if (row.product_id) ids.push(String(row.product_id)); });
    if (!data || data.length < 1000) break;
  }
  return ids;
}

// One "N new products are live" push for a bulk activation (notify-new-product
// builds it from the products themselves). A failed notification does not undo
// the activation.
async function notifyBuyersOfBatch(productIds: string[]) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/notify-new-product`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
      body: JSON.stringify({ type: "BULK", product_ids: productIds }),
    });
    if (!response.ok) console.warn("Batch notification failed:", response.status, (await response.text()).slice(0, 200));
  } catch (error) {
    console.warn("Batch notification failed:", error instanceof Error ? error.message : error);
  }
}

async function orderWhatsAppSales(admin: ReturnType<typeof createClient>, req: Request, _body: Record<string, unknown>) {
  const ingestSecret = Deno.env.get("WHATSAPP_INGEST_SECRET") || "";
  if (!ingestSecret || req.headers.get("x-whatsapp-ingest-secret") !== ingestSecret) {
    return json({ error: "Unauthorized." }, 401);
  }

  const { data: orders, error: ordersError } = await admin
    .from("orders")
    .select("id,items,total_amount,status,delivery_name,delivery_phone,delivery_address,created_at")
    .in("status", ["confirmed", "delivered", "shipped"])
    .order("created_at", { ascending: false })
    .limit(30);

  if (ordersError) throw new Error("Could not load orders.");

  const allProductIds = new Set<string>();
  (orders || []).forEach((order: any) => {
    const items = Array.isArray(order?.items) ? order.items : [];
    items.forEach((item: any) => {
      const pid = String(item?.id || item?.product_id || "");
      if (pid) allProductIds.add(pid);
    });
  });

  if (allProductIds.size === 0) return json({ sales: [] });

  const { data: metaList, error: metaError } = await admin
    .from("whatsapp_listing_meta")
    .select("product_id,group_jid,sender_jid,sender_phone,source_price,created_at")
    .in("product_id", Array.from(allProductIds));

  if (metaError || !metaList || metaList.length === 0) return json({ sales: [] });

  const metaMap = new Map((metaList as any[]).map((m: any) => [m.product_id, m]));
  const groupJids = Array.from(new Set((metaList as any[]).map((m: any) => m.group_jid)));
  const { data: groupSettings } = await admin
    .from("whatsapp_group_settings")
    .select("group_jid,display_name")
    .in("group_jid", groupJids);

  const groupNameMap = new Map((groupSettings || []).map((g: any) => [g.group_jid, g.display_name]));

  const sales: Array<Record<string, unknown>> = [];
  (orders || []).forEach((order: any) => {
    const items = Array.isArray(order?.items) ? order.items : [];
    items.forEach((item: any) => {
      const pid = String(item?.id || item?.product_id || "");
      const meta = metaMap.get(pid);
      if (meta) {
        sales.push({
          order_id: order.id,
          product_id: pid,
          // Bot 1 prints product_name as is, so the size and photo the buyer
          // chose ride along with it.
          product_name: saleProductLine(item),
          choice_summary: typeof item?.choice_summary === "string" ? item.choice_summary : "",
          paid_price: item?.price || order.total_amount,
          group_jid: meta.group_jid,
          group_name: groupNameMap.get(meta.group_jid) || "WhatsApp Seller Group",
          // "" when WhatsApp hides the seller's number (never their private ID's digits).
          seller_phone: sellerPhoneOf(meta),
          source_price: meta.source_price,
          delivery_name: order.delivery_name || "Customer",
          delivery_phone: order.delivery_phone || "",
          delivery_address: order.delivery_address || "",
          order_created_at: order.created_at,
        });
      }
    });
  });

  return json({ sales });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) throw new Error("Supabase service configuration is missing.");
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const action = value(body.action, 40);
    const admin = createClient(supabaseUrl, serviceKey);

    if (action === "ingest") return await ingest(admin, req, body);
    if (action === "queue_enqueue") return await queueListingJob(admin, req, body);
    if (action === "queue_claim") return await claimListingJobs(admin, req, body);
    if (action === "queue_finish") return await finishListingJob(admin, req, body);
    if (action === "seller_command") return await sellerCommand(admin, req, body);
    if (action === "collector_groups") return await approvedGroupsForCollector(admin, req);
    if (action === "order_whatsapp_sales") return await orderWhatsAppSales(admin, req, body);
    if (action === "seller_phones") return await sellerPhones(admin, req, body);
    if (action === "admin") return await adminDashboardAction(admin, req, body);
    if (action === "auth_state_list" || action === "auth_state_get" || action === "auth_state_set" || action === "auth_state_clear") {
      return await authStateAction(admin, req, body, action);
    }
    if (action === "manage_get") {
      const listing = await managedListing(admin, body);
      return listing ? json(productResponse(listing.product, listing.meta)) : json({ error: "This management link is invalid or has expired." }, 404);
    }
    if (action === "manage_update") return await manageUpdate(admin, body);
    if (action === "seller_catalog_link") return await sellerCatalogLink(admin, req, body);
    if (action === "catalog_get") return await catalogGet(admin, body);
    if (action === "catalog_update") return await catalogUpdate(admin, body);
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("whatsapp-listing-action error:", error);
    return json({ error: error instanceof Error ? error.message : "Could not process the WhatsApp listing request." }, 400);
  }
});
