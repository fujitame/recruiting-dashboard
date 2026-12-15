import { createClient } from "npm:@supabase/supabase-js@2.117.3";

const ALLOWED_ORIGIN = "https://fujitame.github.io";
const DEFAULT_OWNER_USER_ID = "47e7c1a9-a806-4f65-b5ed-2b9b124ef337";
const MAX_BODY_BYTES = 4096;
const MAX_DWELL_MS = 86_400_000;

const ALLOWED_EVENT_TYPES = new Set([
  "page_view",
  "engaged_3s",
  "scroll_50",
  "youtube_click",
  "resume_click",
  "contact_click",
  "page_leave",
]);

const HUMAN_SIGNAL_EVENTS = new Set([
  "engaged_3s",
  "scroll_50",
  "youtube_click",
  "resume_click",
  "contact_click",
]);

const BOT_UA_RE = /bot|crawler|spider|scan|safelinks|headless|preview|barracuda|proofpoint|mimecast|defender|urldefense|wget|curl|python-requests|go-http-client|libwww-perl/i;

const CACHE_HEADERS: Record<string, string> = {
  "cache-control": "no-store, max-age=0",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": ALLOWED_ORIGIN,
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "vary": "Origin",
  ...CACHE_HEADERS,
};

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const encoder = new TextEncoder();

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function cleanOptionalText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function cleanSafeTargetUrl(value: unknown, maxLen: number): string | null {
  const text = cleanOptionalText(value, maxLen);
  if (!text) return null;
  if (/^(?:https?:\/\/|mailto:|tel:|\/)/i.test(text)) {
    return text.slice(0, maxLen);
  }
  return null;
}

function isAutomatedRequest(req: Request, userAgent: string): boolean {
  if (BOT_UA_RE.test(userAgent)) return true;
  if (req.headers.get("purpose") === "prefetch") return true;
  if (req.headers.get("sec-purpose")?.toLowerCase().includes("prefetch")) return true;
  return false;
}

Deno.serve(async (req: Request) => {
  const reqOrigin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: reqOrigin === ALLOWED_ORIGIN ? 204 : 403,
      headers: CORS_HEADERS,
    });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: CORS_HEADERS });
  }

  if (reqOrigin !== ALLOWED_ORIGIN) {
    return new Response(null, { status: 403, headers: CACHE_HEADERS });
  }

  if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) {
    return new Response(null, { status: 413, headers: CORS_HEADERS });
  }

  try {
    const rawBody = await req.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return new Response(null, { status: 413, headers: CORS_HEADERS });
    }

    const body = JSON.parse(rawBody);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return new Response(null, { status: 400, headers: CORS_HEADERS });
    }

    const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) {
      return new Response(null, { status: 400, headers: CORS_HEADERS });
    }

    const eventType = typeof body.event_type === "string" ? body.event_type.trim() : "";
    if (!ALLOWED_EVENT_TYPES.has(eventType)) {
      return new Response(null, { status: 400, headers: CORS_HEADERS });
    }

    let trackingToken: string | null = null;
    if (body.tracking_token !== undefined && body.tracking_token !== null && body.tracking_token !== "") {
      if (typeof body.tracking_token !== "string") {
        return new Response(null, { status: 400, headers: CORS_HEADERS });
      }
      const trimmedToken = body.tracking_token.trim();
      if (!/^[A-Za-z0-9._-]{1,128}$/.test(trimmedToken)) {
        return new Response(null, { status: 400, headers: CORS_HEADERS });
      }
      trackingToken = trimmedToken;
    }

    let dwellMs: number | null = null;
    if (body.dwell_ms !== undefined && body.dwell_ms !== null) {
      if (typeof body.dwell_ms !== "number" || !Number.isFinite(body.dwell_ms)) {
        return new Response(null, { status: 400, headers: CORS_HEADERS });
      }
      const rounded = Math.round(body.dwell_ms);
      if (rounded < 0 || rounded > MAX_DWELL_MS) {
        return new Response(null, { status: 400, headers: CORS_HEADERS });
      }
      dwellMs = rounded;
    }

    const targetLabel = cleanOptionalText(body.target_label, 200);
    const targetUrl = cleanSafeTargetUrl(body.target_url, 500);
    const referrer = cleanSafeTargetUrl(body.referrer, 500);
    const utmSource = cleanOptionalText(body.utm_source, 120);
    const utmCampaign = cleanOptionalText(body.utm_campaign, 120);
    const rawTimezone = cleanOptionalText(body.client_timezone, 100);
    const clientTimezone = rawTimezone && /^[A-Za-z0-9_+\/-]{1,100}$/.test(rawTimezone) ? rawTimezone : null;
    const rawLanguage = cleanOptionalText(body.client_language, 32);
    const clientLanguage = rawLanguage && /^[A-Za-z0-9_-]{1,32}$/.test(rawLanguage) ? rawLanguage : null;
    const userAgent = cleanOptionalText(req.headers.get("user-agent"), 500) || "";

    let ownerUserId = DEFAULT_OWNER_USER_ID;
    let campaignDeliveryId: string | null = null;
    let universityId: number | null = null;
    let contactId: string | null = null;

    if (trackingToken && /^[0-9a-f]{64}$/i.test(trackingToken)) {
      const tokenHash = await sha256Hex(trackingToken.toLowerCase());
      const { data: tracked } = await db
        .from("recruiting_email_tracking")
        .select("owner_user_id, campaign_delivery_id, university_id, contact_id")
        .eq("token_hash", tokenHash)
        .maybeSingle();

      if (tracked) {
        ownerUserId = tracked.owner_user_id || DEFAULT_OWNER_USER_ID;
        campaignDeliveryId = tracked.campaign_delivery_id || null;
        universityId = typeof tracked.university_id === "number" ? tracked.university_id : null;
        contactId = tracked.contact_id || null;
      }
    }

    const automated = isAutomatedRequest(req, userAgent);
    const isLikelyHuman = !automated && (
      HUMAN_SIGNAL_EVENTS.has(eventType) ||
      (eventType === "page_leave" && dwellMs !== null && dwellMs >= 3000)
    );

    const { error } = await db.from("profile_page_events").insert({
      owner_user_id: ownerUserId,
      session_id: sessionId,
      tracking_token: trackingToken,
      campaign_delivery_id: campaignDeliveryId,
      university_id: universityId,
      contact_id: contactId,
      event_type: eventType,
      target_label: targetLabel,
      target_url: targetUrl,
      dwell_ms: dwellMs,
      referrer,
      user_agent: userAgent || null,
      utm_source: utmSource,
      utm_campaign: utmCampaign,
      client_timezone: clientTimezone,
      client_language: clientLanguage,
      is_likely_human: isLikelyHuman,
    });

    if (error) {
      return new Response(null, { status: 503, headers: CORS_HEADERS });
    }

    return new Response(null, { status: 204, headers: CORS_HEADERS });
  } catch {
    return new Response(null, { status: 400, headers: CORS_HEADERS });
  }
});
