import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import webPush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function handleOptions(req: Request) {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return null;
}

function json(body: Record<string, unknown> | any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function fail(error: any) {
  console.error("Function error:", error);
  return json({ error: error instanceof Error ? error.message : String(error) }, 500);
}

const siteUrl = Deno.env.get("SITE_URL") ?? "https://buysell-markerplace.com";
const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "BEL_hMw0i1uDcH_jt52ReK7GbXtLW4IvVK_7pW5fGSl-2f7inbRJgednd3R8YRXas-xNles0ezQfXMkopIhuKok";
const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "mailto:info@buysell-markerplace.com";

function parsePushSubscription(token: unknown) {
  if (!token) return null;
  if (typeof token === "object") return token;
  if (typeof token !== "string") return null;

  try {
    return JSON.parse(token);
  } catch {
    return null;
  }
}

type ProfileTarget = {
  id: string;
  push_subscription_token?: unknown;
};

type PushTarget = {
  user_id: string;
  endpoint?: string;
  subscription: any;
};

async function getPushTargetsForProfiles(admin: ReturnType<typeof createClient>, profiles: ProfileTarget[]) {
  const targets: PushTarget[] = [];
  const seen = new Set<string>();
  const userIds = profiles.map((profile) => profile.id).filter(Boolean);

  if (userIds.length) {
    const { data: rows, error: tableError } = await admin
      .from("push_subscriptions")
      .select("user_id,endpoint,subscription")
      .in("user_id", userIds);

    if (!tableError) {
      for (const row of rows || []) {
        const subscription = parsePushSubscription(row.subscription);
        const endpoint = row.endpoint || subscription?.endpoint;
        if (subscription && endpoint && !seen.has(endpoint)) {
          seen.add(endpoint);
          targets.push({ user_id: row.user_id, endpoint, subscription });
        }
      }
    } else {
      console.warn("push_subscriptions lookup failed:", tableError.message);
    }
  }

  for (const profile of profiles) {
    const subscription = parsePushSubscription(profile.push_subscription_token);
    const endpoint = subscription?.endpoint;
    if (subscription && endpoint && !seen.has(endpoint)) {
      seen.add(endpoint);
      targets.push({ user_id: profile.id, endpoint, subscription });
    }
  }

  return targets;
}

async function sendPushNotification(subscription: any, payload: Record<string, unknown>) {
  if (!vapidPrivateKey) {
    throw new Error("VAPID_PRIVATE_KEY is not configured.");
  }

  webPush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  return await webPush.sendNotification(subscription, JSON.stringify(payload));
}

// Users who turned off new-product alerts in their notification settings.
// Before the notification center migration runs there is no settings table,
// so nobody has. Kept in this file so the function deploys from the dashboard.
async function usersWithProductAlertsOff(admin: { from: (table: string) => any }) {
  const { data, error } = await admin.from("notification_settings").select("user_id").eq("products", false);
  if (error) return new Set<string>();
  return new Set<string>((data || []).map((row: { user_id: unknown }) => String(row.user_id)));
}

// "12 new products are live": for products made live together, named from
// the first two of them; null when none of the IDs is a live product.
async function notificationForBatch(admin: { from: (table: string) => any }, productIds: unknown) {
  const ids = (Array.isArray(productIds) ? productIds : [])
    .map((id) => String(id))
    .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    .slice(0, 2000);
  if (!ids.length) return null;
  let live = 0;
  const sample: Array<{ name: string; image_url: string | null }> = [];
  for (let start = 0; start < ids.length; start += 200) {
    const { data, error } = await admin.from("products").select("id,name,image_url").in("id", ids.slice(start, start + 200)).eq("status", "active");
    if (error) throw error;
    live += (data || []).length;
    for (const row of data || []) if (sample.length < 2) sample.push({ name: String(row.name || "New item"), image_url: row.image_url || null });
  }
  if (!live) return null;
  const names = sample.map((item) => item.name).join(", ");
  const image = sample.find((item) => item.image_url)?.image_url || undefined;
  return {
    source: "buysell-web-push",
    title: live === 1 ? `New Product Live: ${sample[0].name}` : `${live} new products are live`,
    body: live === 1 ? "Tap to see it on BUYSELL." : `${names}${live > sample.length ? " and more" : ""}. Tap to shop them.`,
    icon: image || `${siteUrl}/favicon.ico`,
    image,
    url: `${siteUrl}/?view=shop`,
    tag: "new-products-batch",
  };
}

serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const payload = await req.json();
    const { type, record, old_record } = payload;

    // A bulk activation (whatsapp-listing-action "activate_all") sends one
    // notification for the batch instead of one per product. Only BUYSELL's
    // server may ask, and the text comes from the products themselves.
    let batchNotification: Record<string, unknown> | null = null;
    if (type === "BULK") {
      if (!serviceRoleKey || req.headers.get("authorization") !== `Bearer ${serviceRoleKey}`) {
        return json({ error: "Not allowed." }, 403);
      }
      batchNotification = await notificationForBatch(admin, payload.product_ids);
      if (!batchNotification) return json({ message: "No live products in this batch. Skipping notification." });
    } else {
      if (record?.status !== "active") {
        return json({ message: "Product is not active. Skipping notification." });
      }

      if (type === "UPDATE" && old_record?.status === "active") {
        return json({ message: "Product status was already active. Skipping notification." });
      }
    }

    const { id, name, price, image_url, description } = record || {};

    const { data: profiles, error: profileError } = await admin
      .from("profiles")
      .select("id,name,role,accounts,push_subscription_token");

    if (profileError) throw profileError;

    // Skip anyone who turned off new-product alerts in their notification settings.
    const productAlertsOff = await usersWithProductAlertsOff(admin);
    const buyers = (profiles || []).filter((profile) => {
      const role = String(profile.role || "buyer");
      const accounts = String(profile.accounts || "");
      const isBuyer = role === "buyer" || role === "both" || accounts === "buyer" || accounts === "both";
      return isBuyer && !productAlertsOff.has(String(profile.id));
    });

    if (buyers.length === 0) {
      return json({ message: "No buyer profiles found to notify." });
    }

    const formattedPrice = new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0,
    }).format(price || 0);

    const notificationPayload = batchNotification || {
      source: "buysell-web-push",
      title: `New Product Live: ${name || "New item"}`,
      body: `${formattedPrice}${description ? ` - ${String(description).slice(0, 90)}` : ""}`,
      icon: image_url || `${siteUrl}/favicon.ico`,
      image: image_url || undefined,
      url: id ? `${siteUrl}/?view=shop&product=${encodeURIComponent(String(id))}` : `${siteUrl}/?view=shop`,
      tag: id ? `product-${id}` : "new-product",
    };

    const targets = await getPushTargetsForProfiles(admin, buyers);
    if (targets.length === 0) {
      return json({ message: "No buyer push subscriptions found to notify." });
    }

    const results: any[] = [];
    const failures: any[] = [];

    for (const target of targets) {
      try {
        await sendPushNotification(target.subscription, notificationPayload);
        results.push({ user_id: target.user_id, endpoint: target.endpoint });
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        failures.push({ user_id: target.user_id, endpoint: target.endpoint, error: errorMessage });

        const statusCode = Number((error as any)?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          if (target.endpoint) {
            await admin.from("push_subscriptions").delete().eq("endpoint", target.endpoint);
          }
          await admin.from("profiles").update({ push_subscription_token: null }).eq("id", target.user_id);
        }
      }
    }

    return json({
      success: true,
      sent: results.length,
      failed: failures.length,
      targets: targets.length,
      skipped: Math.max(0, buyers.length - new Set(targets.map((target) => target.user_id)).size),
      failures,
    });
  } catch (error) {
    return fail(error);
  }
});
