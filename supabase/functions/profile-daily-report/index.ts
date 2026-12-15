import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { googleAccessToken, buildReplyRaw, gmailSend } from "../_shared/followup-batch-gmail.ts";
import { buildProfileDailyReport } from "../_shared/profile-daily-report.js";

const REPORT_RECIPIENT = "fujitame@gmail.com";
const DEFAULT_OWNER_USER_ID = "47e7c1a9-a806-4f65-b5ed-2b9b124ef337";
const WORKER_SECRET = Deno.env.get("FOLLOWUP_BATCH_WORKER_SECRET") || "";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  const providedSecret = req.headers.get("x-profile-report-secret") || "";
  if (!WORKER_SECRET || providedSecret !== WORKER_SECRET) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  try {
    const rawBody = await req.text();
    if (rawBody.length > 4096) {
      return json({ ok: false, error: "Payload too large" }, 413);
    }
    const payload = rawBody.trim() ? JSON.parse(rawBody) : {};
    const isTest = payload?.test === true;
    const dryRun = payload?.dry_run === true;

    const now = new Date();
    const cutoff7dIso = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();

    const { data: events7d, error: eventsError } = await db
      .from("profile_page_events")
      .select("id, created_at, session_id, tracking_token, campaign_delivery_id, university_id, contact_id, event_type, target_label, target_url, dwell_ms, referrer, user_agent, client_timezone, client_language, utm_source, utm_campaign, is_likely_human")
      .eq("owner_user_id", DEFAULT_OWNER_USER_ID)
      .gte("created_at", cutoff7dIso)
      .order("created_at", { ascending: true })
      .limit(5000);

    if (eventsError) {
      return json({ ok: false, error: eventsError.message }, 500);
    }

    const rows = events7d || [];
    const uniIds = Array.from(new Set(rows.map((r) => r.university_id).filter((id): id is number => typeof id === "number")));
    const contactIds = Array.from(new Set(rows.map((r) => r.contact_id).filter((id): id is string => typeof id === "string" && id.length > 0)));

    const universitiesById = new Map<number, any>();
    if (uniIds.length > 0) {
      const { data: unis, error: uniError } = await db
        .from("recruiting_universities")
        .select("id, name, is_test")
        .in("id", uniIds);
      if (uniError) return json({ ok: false, error: uniError.message }, 500);
      for (const u of unis || []) universitiesById.set(Number(u.id), u);
    }

    const contactsById = new Map<string, any>();
    if (contactIds.length > 0) {
      const { data: contacts, error: contactError } = await db
        .from("recruiting_contacts")
        .select("id, university_id, coach_name, coach_role, contact_status")
        .eq("owner_user_id", DEFAULT_OWNER_USER_ID)
        .in("id", contactIds);
      if (contactError) return json({ ok: false, error: contactError.message }, 500);
      for (const c of contacts || []) contactsById.set(c.id, c);
    }

    const report = buildProfileDailyReport({
      events7d: rows,
      universitiesById,
      contactsById,
      now,
      isTest,
    });

    if (dryRun) {
      return json({
        ok: true,
        dry_run: true,
        is_test: isTest,
        recipient: REPORT_RECIPIENT,
        subject: report.subject,
        plain: report.plain,
        summary_24h: report.summary_24h,
        summary_7d: report.summary_7d,
      });
    }

    const accessToken = await googleAccessToken();
    const rawMime = buildReplyRaw({
      to: REPORT_RECIPIENT,
      subject: report.subject,
      body: report.plain,
      htmlBody: report.html,
      messageId: "",
      references: "",
    });
    const sent = await gmailSend(rawMime, null, accessToken);

    return json({
      ok: true,
      is_test: isTest,
      recipient: REPORT_RECIPIENT,
      subject: report.subject,
      summary_24h: report.summary_24h,
      summary_7d: report.summary_7d,
      gmail_message_id: sent?.id || null,
      gmail_thread_id: sent?.threadId || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ ok: false, error: message }, 500);
  }
});
