import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import {
  GMAIL_ACCOUNT,
  buildReplyRaw,
  emailAddress,
  getHeader,
  gmailGetThread,
  gmailSend,
  googleAccessToken,
  latestOutbound,
  verifyGmailSentBody,
} from "../_shared/followup-batch-gmail.ts";
import { prepareEmailTracking } from "../_shared/recruiting-email-tracking.ts";
import { syncRecruitingThreadLabels } from "../_shared/recruiting-gmail-labels.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const sha256Hex = async (value: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function verifyWorkerCall(req: Request) {
  const id = req.headers.get("x-campaign-call-id") || "";
  const token = req.headers.get("x-campaign-call-token") || "";
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{64}$/.test(token)) {
    throw new Error("Unauthorized");
  }
  const body = await req.text();
  if (body.length > 4096) throw new Error("Unauthorized");
  const { data: accepted, error } = await supabase.rpc("consume_recruiting_campaign_worker_call", {
    p_call_id: id,
    p_token_hash: await sha256Hex(token),
    p_body_hash: await sha256Hex(body),
  });
  if (error || accepted !== true) throw new Error("Unauthorized");
  return JSON.parse(body || "{}");
}

function findNewExternalReply(thread: any, lastOutboundMessage: any): any | null {
  const messages = Array.isArray(thread?.messages) ? thread.messages : [];
  const lastSentAt = Number(lastOutboundMessage?.internalDate || 0);
  return (
    messages.find((message: any) => {
      const from = emailAddress(getHeader(message?.payload?.headers || [], "From"));
      if (!from || from === GMAIL_ACCOUNT) return false;
      if (from === "notification@mailsuite.com" || from.includes("mailtrack")) return false;
      return Number(message?.internalDate || 0) > lastSentAt;
    }) || null
  );
}

async function updateScheduleStatus(
  id: string,
  fields: Record<string, unknown>,
) {
  const { error } = await supabase
    .from("recruiting_conversation_followup_schedules")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    console.error("Failed to update schedule status", id, error);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST required" }, 405);

  try {
    await verifyWorkerCall(req);
  } catch {
    return json({ ok: false, error: "Unauthorized" }, 403);
  }

  const { data: items, error: claimError } = await supabase.rpc(
    "claim_due_conversation_followup_schedules",
    { p_limit: 10 },
  );
  if (claimError) {
    return json({ ok: false, error: claimError.message }, 500);
  }

  const claimed = Array.isArray(items) ? items : [];
  let sent = 0;
  let held = 0;
  let unknown = 0;
  let deferred = 0;

  for (let idx = 0; idx < claimed.length; idx++) {
    const item = claimed[idx];
    let transportStarted = false;
    let sentMessageId: string | null = null;
    let sentThreadId: string | null = null;
    let trackingId: string | null = null;

    try {
      const { data: contact, error: contactError } = await supabase
        .from("recruiting_contacts")
        .select("id, owner_user_id, university_id, coach_email, contact_status, gmail_thread_id, contact_count")
        .eq("id", item.contact_id)
        .eq("owner_user_id", item.owner_user_id)
        .maybeSingle();

      if (contactError) throw contactError;
      if (!contact || contact.contact_status !== "responded" || contact.gmail_thread_id !== item.gmail_thread_id) {
        await updateScheduleStatus(item.id, {
          status: "held",
          error_message: "Contact status or thread changed before send",
        });
        held++;
        continue;
      }

      let token: string;
      try {
        token = await googleAccessToken();
      } catch (authError) {
        await updateScheduleStatus(item.id, {
          status: "scheduled",
          processing_started_at: null,
          error_message:
            "OAuth retry pending: " +
            (authError instanceof Error ? authError.message : String(authError)),
        });
        deferred++;
        continue;
      }

      const thread = await gmailGetThread(item.gmail_thread_id, token);
      const messages = Array.isArray(thread?.messages) ? thread.messages : [];
      if (!messages.length) {
        await updateScheduleStatus(item.id, {
          status: "held",
          error_message: "Gmail thread contains no messages",
        });
        held++;
        continue;
      }

      const outbound = latestOutbound(thread);
      const newReply = outbound ? findNewExternalReply(thread, outbound) : null;
      if (newReply) {
        await updateScheduleStatus(item.id, {
          status: "held",
          error_message: "New coach reply detected in Gmail thread before send",
        });
        held++;
        continue;
      }

      const refMessage = outbound || messages[messages.length - 1];
      const refHeaders = refMessage?.payload?.headers || [];
      const messageId = getHeader(refHeaders, "Message-ID");
      const references = getHeader(refHeaders, "References");

      const tracking = await prepareEmailTracking({
        contactId: item.contact_id,
        ownerId: item.owner_user_id,
        stage: "conversation_follow_up",
        body: item.body,
      });
      trackingId = tracking.id;

      const ccList = Array.isArray(item.cc_emails)
        ? item.cc_emails.map((v: unknown) => String(v || "").trim()).filter(Boolean)
        : [];

      const raw = buildReplyRaw({
        to: item.recipient_email,
        cc: ccList,
        subject: item.subject,
        body: tracking.plain,
        htmlBody: tracking.html,
        messageId,
        references,
        transportMessageId: `<conv-fu-${item.id}@recruiting-crm.local>`,
      });

      const { data: started, error: gateError } = await supabase.rpc(
        "mark_conversation_followup_transport_started",
        { p_id: item.id },
      );
      if (gateError || started !== true) {
        await supabase
          .from("recruiting_email_tracking")
          .delete()
          .eq("id", tracking.id)
          .eq("status", "prepared");
        await updateScheduleStatus(item.id, {
          status: "held",
          error_message: gateError?.message || "Transport gate rejected",
        });
        held++;
        continue;
      }

      transportStarted = true;
      const gmailResult = await gmailSend(raw, item.gmail_thread_id, token);
      sentMessageId = gmailResult.id;
      sentThreadId = gmailResult.threadId || item.gmail_thread_id;
      const sentAt = new Date().toISOString();

      await updateScheduleStatus(item.id, {
        gmail_message_id: sentMessageId,
        sent_thread_id: sentThreadId,
        tracking_id: trackingId,
      });

      await supabase
        .from("recruiting_email_tracking")
        .update({
          status: "send_unknown",
          gmail_message_id: sentMessageId,
          sent_at: sentAt,
        })
        .eq("id", trackingId);

      await verifyGmailSentBody(sentMessageId!, tracking.plain, token);

      await supabase
        .from("recruiting_email_tracking")
        .update({ status: "sent" })
        .eq("id", trackingId);

      const { error: contactUpdateError } = await supabase
        .from("recruiting_contacts")
        .update({
          last_contact_at: sentAt,
          contact_count: Number(contact.contact_count || 0) + 1,
          next_action: "返信送信済み — Coachからの次の返信を確認",
          updated_at: sentAt,
        })
        .eq("id", contact.id)
        .eq("owner_user_id", contact.owner_user_id);

      if (contactUpdateError) throw contactUpdateError;

      const ccLabel = ccList.length ? ` / CC: ${ccList.join(", ")}` : " / CC: なし";
      const { error: historyError } = await supabase.from("recruiting_contact_history").insert({
        owner_user_id: item.owner_user_id,
        contact_id: item.contact_id,
        event_type: "conversation_follow_up_sent",
        event_at: sentAt,
        note: `個別フォローアップ予約送信: ${item.subject}${ccLabel}`,
        from_status: "responded",
        to_status: "responded",
        gmail_message_id: sentMessageId,
        gmail_message_at: sentAt,
      });
      if (historyError) {
        console.warn("Conversation follow-up history insert failed:", historyError);
      }

      await updateScheduleStatus(item.id, {
        status: "sent",
        sent_at: sentAt,
        gmail_message_id: sentMessageId,
        sent_thread_id: sentThreadId,
        tracking_id: trackingId,
        error_message: null,
      });

      try {
        await syncRecruitingThreadLabels(sentThreadId!, "Recruiting/Waiting Coach");
      } catch (labelErr) {
        console.warn("Label sync skipped after send:", labelErr);
      }

      sent++;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (transportStarted) {
        if (trackingId) {
          await supabase
            .from("recruiting_email_tracking")
            .update({
              status: "send_unknown",
              ...(sentMessageId ? { gmail_message_id: sentMessageId, sent_at: new Date().toISOString() } : {}),
            })
            .eq("id", trackingId);
        }
        await updateScheduleStatus(item.id, {
          status: "send_unknown",
          ...(sentMessageId ? { gmail_message_id: sentMessageId } : {}),
          ...(sentThreadId ? { sent_thread_id: sentThreadId } : {}),
          ...(trackingId ? { tracking_id: trackingId } : {}),
          error_message: reason,
        });
        unknown++;
      } else {
        if (trackingId) {
          await supabase
            .from("recruiting_email_tracking")
            .delete()
            .eq("id", trackingId)
            .eq("status", "prepared");
        }
        await updateScheduleStatus(item.id, {
          status: "held",
          error_message: reason,
        });
        held++;
      }
    }

    if (idx < claimed.length - 1) {
      await wait(2000);
    }
  }

  return json({
    ok: true,
    claimed: claimed.length,
    sent,
    held,
    send_unknown: unknown,
    deferred,
  });
});
