'use strict';

(function (root) {
  const supabaseCfg = root.RecruitingSupabaseConfig || {};
  const SUPABASE_URL = supabaseCfg.url || '';
  const SUPABASE_KEY = supabaseCfg.anonKey || '';
  const BOT_WINDOW_MS = 60 * 1000;
  const REVISIT_GAP_MS = 30 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;

  const REGION_LABELS = Object.freeze({
    ca: '1. カリフォルニア州',
    west: '2. 西部',
    fl: '3. フロリダ州',
    tx: '4. テキサス州',
    east: '5. 東部',
    midwest: '6. 中西部',
    other_public: '7. その他州立',
  });

  const REGION_FALLBACK_TIMEZONE = Object.freeze({
    ca: 'America/Los_Angeles',
    west: 'America/Los_Angeles',
    fl: 'America/New_York',
    tx: 'America/Chicago',
    east: 'America/New_York',
    midwest: 'America/Chicago',
    other_public: 'America/New_York',
  });

  const DIVISION_OPTIONS = ['NCAA D1', 'NCAA D2', 'NAIA', 'NCAA D3'];

  const CONTACT_STATUS_LABELS = (typeof window !== 'undefined' && window.RecruitingStatus?.contactLabels) || {
    not_contacted: '未連絡',
    draft_ready: '未連絡',
    deferred: '宛先・情報要確認',
    contacted: '送信済・返信待',
    follow_up_due: '要Follow-up',
    responded: '返信あり',
    no_response: '返信なし（Follow-up完了）',
    not_a_fit: '対象外',
    closed: '対応終了',
    partial: '一部コーチ未連絡',
    unverified: '未確認',
  };

  const PIPELINE_STAGE_LABELS = {
    none: '未設定',
    id_camp_candidate: 'IDキャンプ候補',
    id_camp_scheduled: 'IDキャンプ予定',
    id_camp_attended: 'IDキャンプ参加済',
    offer_candidate: 'オファー検討中',
    offer_received: 'オファー受領',
  };

  const STAGE_LABELS = {
    initial: '初回メール',
    follow_up_1: 'Follow-up 1',
    follow_up_2: 'Follow-up 2',
    reply: '個別返信',
    conversation_follow_up: 'AI Follow-up',
  };

  function isTestUniversityId(id) {
    const n = Number(id);
    return n >= 900 && n <= 999;
  }

  function candidateRegion(u) {
    const cat = String(u?.cat ?? u?.region_code ?? '');
    if (cat === 'top') {
      const legacyTopRegion = {
        52: 'ca',
        53: 'east',
        54: 'midwest',
        55: 'east',
        56: 'east',
      };
      return legacyTopRegion[Number(u?.id)] || 'east';
    }
    const map = {
      ca: 'ca',
      'naia-ca': 'ca',
      west: 'west',
      'naia-west': 'west',
      fl: 'fl',
      'naia-fl': 'fl',
      tx: 'tx',
      'naia-tx': 'tx',
      pa: 'east',
      nj: 'east',
      ny: 'east',
      east: 'east',
      midwest: 'midwest',
      test: 'test',
    };
    return map[cat] || cat;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function formatJstYmd(ms) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
  }

  function shiftJstYmd(ymd, deltaDays) {
    const [y, m, d] = ymd.split('-').map(Number);
    const utcMs = Date.UTC(y, m - 1, d) + deltaDays * DAY_MS;
    const dt = new Date(utcMs);
    return (
      dt.getUTCFullYear() +
      '-' +
      String(dt.getUTCMonth() + 1).padStart(2, '0') +
      '-' +
      String(dt.getUTCDate()).padStart(2, '0')
    );
  }

  function jstStartMs(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return NaN;
    return Date.parse(ymd + 'T00:00:00+09:00');
  }

  function jstEndMs(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return NaN;
    return Date.parse(ymd + 'T23:59:59.999+09:00');
  }

  function formatJstShort(ms) {
    if (!Number.isFinite(ms)) return '—';
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.month}/${map.day} ${map.hour}:${map.minute}`;
  }

  function formatJstDateOnly(ms) {
    if (!Number.isFinite(ms)) return '—';
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(new Date(ms));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.month}/${map.day}`;
  }

  function formatDisplayRange(startYmd, endYmd) {
    const fmt = (ymd) => {
      const [, m, d] = String(ymd || '').split('-');
      return m && d ? `${Number(m)}/${Number(d)}` : ymd;
    };
    return `${fmt(startYmd)}〜${fmt(endYmd)}`;
  }

  function formatElapsedShort(deltaMs) {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) return '0分';
    const totalMinutes = Math.max(1, Math.round(deltaMs / 60000));
    if (totalMinutes < 60) return `${totalMinutes}分`;
    const totalHours = Math.round(totalMinutes / 60);
    if (totalHours < 48) return `${totalHours}時間`;
    const days = Math.round(totalHours / 24);
    return `${days}日`;
  }

  function getLocalTimeInfo(ms, timeZone) {
    if (!Number.isFinite(ms) || !timeZone) return null;
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hour: 'numeric',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(new Date(ms));
      const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      const hour = Number(map.hour);
      const isLateNight = Number.isFinite(hour) && hour >= 0 && hour < 6;
      return {
        hour,
        label: `${String(hour).padStart(2, '0')}:${map.minute}`,
        timeZone,
        isLateNight,
      };
    } catch {
      return null;
    }
  }

  function formatRoleLabel(role) {
    if (role === 'head_coach') return 'HC';
    if (role === 'assistant_coach') return 'AC';
    return 'Coach';
  }

  function contactStatusLabel(status) {
    return CONTACT_STATUS_LABELS[status] || status || '未設定';
  }

  function extractReplyBody(rawText) {
    const raw = String(rawText || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return '';
    // Handle single-line legacy prefix "件名: ... / ..."
    const withoutSlashSubject = raw.replace(/^件名:\s*[^/\n]+\s*\/\s*/i, '');
    const lines = withoutSlashSubject.split('\n');
    const bodyLines = [];
    let inHeader = true;
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (inHeader) {
        if (!line) continue;
        if (/^(Gmail返信|件名|Subject|From|To|Cc|Date)\s*[:：]/i.test(line)) {
          continue;
        }
        line = line.replace(/^(予約送信前にGmail返信を検出|Follow-up前にGmail返信を検出|Gmail\s*返信を検出)\s*[:：]\s*/i, '');
        inHeader = false;
      }
      if (/^(On .+wrote:|-----+\s*Original Message|From:\s|Sent:\s|>{1,}|_{5,})/i.test(line)) {
        break;
      }
      if (!line) {
        if (bodyLines.length) bodyLines.push('');
        continue;
      }
      if (bodyLines.length > 0 && /^(Best(\s+regards)?|Regards|Sincerely|Thanks|Thank you|Cheers|Warm regards|Respectfully|Go\s+[A-Z]|Sent from my|Head Coach|Assistant Coach|Men'?s Soccer|Cell|Phone|Tel|Office|Email)\b[,:\s-]*$/i.test(line)) {
        break;
      }
      if (bodyLines.length > 0 && /^(Best(\s+regards)?|Regards|Sincerely|Warm regards|Cheers),?\s*$/i.test(line)) {
        break;
      }
      if (bodyLines.length > 0 && /^(Sent from my|Head Coach|Assistant Coach|Director of Soccer|Recruiting Coordinator)\b/i.test(line) && line.length < 60) {
        break;
      }
      bodyLines.push(line);
    }
    const joined = bodyLines.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined || joined === '(本文を取得できませんでした)') return '';
    return joined;
  }

  function summarizeReplyNote(rawNote, fallbackResponse, interestReason) {
    const body = extractReplyBody(rawNote) || extractReplyBody(fallbackResponse);
    if (!body) {
      const reason = String(interestReason || '').replace(/\s+/g, ' ').trim();
      if (reason) return reason.length <= 140 ? reason : reason.slice(0, 139) + '…';
      return '返信あり（要旨未記録）';
    }

    // Split into sentences and remove pure greetings / pleasantries if substantive content exists
    const rawSentences = body
      .split(/(?<=[.!?。！？])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // Strip leading "Hi Name," from the first sentence if attached without a sentence terminator
    const normalizedSentences = rawSentences.map((s, idx) =>
      idx === 0 ? s.replace(/^(Hi|Hello|Dear|Hey)\s+[^,.!?]{1,40}[,!]\s*/i, '').trim() : s
    ).filter(Boolean);

    const isGreetingOrPleasantry = (s) =>
      /^(hi|hello|dear|hey)\b[^.!?]{0,40}[,!.]?$/i.test(s) ||
      /^(i\s+)?hope\s+(this|you|all)[^.!?]{0,80}[.!]?$/i.test(s) ||
      /^(thanks|thank you)(\s+so\s+much|\s+very\s+much)?\s+(for\s+(reaching out|your email|writing|contacting|sharing|the update|getting back))[^.!?]{0,80}[.!]?$/i.test(s);

    const substantive = normalizedSentences.filter((s) => !isGreetingOrPleasantry(s));
    const candidates = substantive.length ? substantive : normalizedSentences;

    const keyPattern = /\b(roster|spot|spots|scholarship|budget|offer|camp|id camp|visit|call|zoom|phone|meet|video|film|highlight|schedule|spring|fall 2027|transfer|portal|questionnaire|recruit|recruiting|interested|evaluate|evaluating|watch|watched|transcript|gpa|credits|not recruiting|full|filled|closed|unable|unfortunately|forward|assistant|staff|next step|please send|let me know|available|looking for|need)\b/i;

    let selected = [];
    if (candidates.length <= 2) {
      selected = candidates;
    } else {
      const scored = candidates.map((s, idx) => {
        const matches = s.match(new RegExp(keyPattern.source, 'gi')) || [];
        return { s, idx, score: matches.length * 10 + (s.length >= 25 ? 2 : 0) };
      });
      const topIndices = scored
        .sort((a, b) => b.score - a.score || a.idx - b.idx)
        .slice(0, 2)
        .map((x) => x.idx)
        .sort((a, b) => a - b);
      selected = topIndices.map((idx) => candidates[idx]);
    }

    const combined = selected.join(' ').replace(/\s+/g, ' ').trim();
    if (combined.length <= 140) return combined;
    return combined.slice(0, 139) + '…';
  }

  function buildJapaneseReplySummary(englishBody, savedSummaryJa, interestReason) {
    const saved = String(savedSummaryJa || '').replace(/\s+/g, ' ').trim();
    if (saved) {
      return saved.length <= 120 ? saved : saved.slice(0, 119) + '…';
    }
    const text = String(englishBody || '').replace(/\s+/g, ' ').trim();
    if (!text || text === '返信あり（要旨未記録）') {
      const reason = String(interestReason || '').replace(/\s+/g, ' ').trim();
      if (reason && /[ぁ-んァ-ヶ一-龠]/.test(reason)) {
        return reason.length <= 120 ? reason : reason.slice(0, 119) + '…';
      }
      return '返信あり（要旨未記録）';
    }
    if (/[ぁ-んァ-ヶ一-龠]/.test(text)) {
      return text.length <= 120 ? text : text.slice(0, 119) + '…';
    }

    const rules = [
      { re: /\b(not recruiting|no roster spots?|roster is full|filled our|closed our|unable to|unfortunately)\b/i, ja: '現時点では募集枠なし・見送り' },
      { re: /\b(watch(?:ed)?|view(?:ed)?|saw)\b[^.!?]{0,40}\b(video|highlight|film|clips?)\b/i, ja: '映像を確認' },
      { re: /\b(interested|good fit|great fit|strong fit|evaluat(?:e|ing)|learn more)\b/i, ja: '評価・関心あり' },
      { re: /\b(fall\s*2027|2027|roster|spot|spots|position|need)\b/i, ja: '2027年秋の枠・ロスターに言及' },
      { re: /\b(spring\s*(?:match\s*)?schedule|match\s*schedule|game\s*schedule|schedule)\b/i, ja: '試合日程の共有依頼' },
      { re: /\b(transcript|gpa|credits?|academic|eligib(?:le|ility))\b/i, ja: '成績証明・単位情報の依頼' },
      { re: /\b(full[\s-]*match|game\s*film|more\s*video|recent\s*film)\b/i, ja: 'フル試合映像の依頼' },
      { re: /\b(id\s*camp|idcamp|camp)\b/i, ja: 'IDキャンプ案内・打診' },
      { re: /\b(visit|campus)\b/i, ja: 'キャンパス訪問の案内' },
      { re: /\b(call|zoom|phone|meet(?:ing)?|chat|talk|connect)\b/i, ja: '面談・通話の提案' },
      { re: /\b(questionnaire|recruiting\s*form|fill\s*out)\b/i, ja: 'アンケート記入の依頼' },
      { re: /\b(scholarship|budget|tuition|aid|cost|financial)\b/i, ja: '奨学金・費用面に言及' },
      { re: /\b(transfer|portal)\b/i, ja: '編入・ポータルに言及' },
      { re: /\b(forward(?:ed)?|pass(?:ed)?\s+(?:along|on)|assistant|recruiting\s*coordinator|staff)\b/i, ja: '担当スタッフへ共有' },
      { re: /\b(keep\s+(?:me|us)\s+posted|follow\s*up|stay\s+in\s+touch)\b/i, ja: '継続連絡を希望' },
    ];

    const matched = [];
    for (const r of rules) {
      if (r.re.test(text) && !matched.includes(r.ja)) {
        matched.push(r.ja);
      }
    }
    if (matched.length) {
      const joined = matched.join('・');
      return joined.length <= 120 ? joined : joined.slice(0, 119) + '…';
    }
    const reason = String(interestReason || '').replace(/\s+/g, ' ').trim();
    if (reason && /[ぁ-んァ-ヶ一-龠]/.test(reason)) {
      return reason.length <= 120 ? reason : reason.slice(0, 119) + '…';
    }
    return '英語返信を受領（詳細は原文参照）';
  }

  function buildReportModel({
    universities = [],
    favIds = [],
    contacts = [],
    history = [],
    pipeline = [],
    tracking = [],
    signals = [],
    deliveries = [],
    profileEvents = [],
    replyDrafts = [],
    schoolReports = [],
    filters = {},
    nowMs = Date.now(),
  }) {
    const startYmd = filters.startDate || shiftJstYmd(formatJstYmd(nowMs), -6);
    const endYmd = filters.endDate || formatJstYmd(nowMs);
    const todayYmd = formatJstYmd(nowMs);
    const startMs = jstStartMs(startYmd);
    const endMs = jstEndMs(endYmd);
    const regionFilter = filters.region || 'all';
    const divFilter = filters.division || 'all';
    const favOnly = Boolean(filters.favOnly);
    const excludeBotOpens = filters.excludeBotOpens !== false;

    const favSet = new Set((favIds || []).map((id) => Number(id)));
    const pipelineByUni = new Map();
    for (const p of pipeline || []) {
      if (p?.university_id != null) {
        pipelineByUni.set(Number(p.university_id), p);
      }
    }

    const replyAnalysisJaByContact = new Map();
    for (const rd of replyDrafts || []) {
      const cid = String(rd?.contact_id || '');
      const sumJa = String(rd?.draft?.analysis?.summary_ja || '').replace(/\s+/g, ' ').trim();
      if (cid && sumJa && !replyAnalysisJaByContact.has(cid)) {
        replyAnalysisJaByContact.set(cid, sumJa);
      }
    }

    const reportSlugByUni = new Map();
    for (const sr of schoolReports || []) {
      const uid = Number(sr?.university_id);
      const slug = String(sr?.slug || '').trim();
      if (uid && slug && !reportSlugByUni.has(uid)) {
        reportSlugByUni.set(uid, slug);
      }
    }

    // Build university lookup (exclude inactive / test schools)
    const uniMap = new Map();
    for (const u of universities || []) {
      const id = Number(u.id);
      if (!id || u.is_active === false || u.is_test === true || isTestUniversityId(id)) continue;
      const region = candidateRegion(u);
      uniMap.set(id, {
        id,
        name: u.name || `University #${id}`,
        region,
        regionLabel: REGION_LABELS[region] || region || '—',
        division: u.division || u.div || '—',
        conference: u.conference || u.conf || '—',
        fav: favSet.has(id),
        reportSlug: reportSlugByUni.get(id) || '',
        timezone: REGION_FALLBACK_TIMEZONE[region] || 'America/New_York',
      });
    }

    // Contacts lookup
    const contactById = new Map();
    const contactsByUni = new Map();
    for (const c of contacts || []) {
      const uniId = Number(c.university_id);
      if (!uniMap.has(uniId)) continue;
      contactById.set(String(c.id), c);
      if (!contactsByUni.has(uniId)) contactsByUni.set(uniId, []);
      contactsByUni.get(uniId).push(c);
    }

    // Map deliveries by tracking_id and gmail_message_id so we merge cleanly and grab school_timezone
    const deliveryByTrackingId = new Map();
    const deliveryById = new Map();
    for (const d of deliveries || []) {
      if (d?.status !== 'sent') continue;
      const uniId = Number(d.university_id);
      if (!uniMap.has(uniId)) continue;
      deliveryById.set(String(d.id), d);
      if (d.tracking_id) deliveryByTrackingId.set(String(d.tracking_id), d);
      if (d.school_timezone) {
        uniMap.get(uniId).timezone = d.school_timezone;
      }
    }

    // Collect sent emails per school (within selected period AND all-time sent timestamps for reference)
    const sentEmailsByUni = new Map();
    const trackingById = new Map();
    const seenTrackingDeliveryIds = new Set();
    const seenGmailMessageIds = new Set();

    function addSentEmail(uniId, item) {
      if (!uniMap.has(uniId)) return;
      if (!sentEmailsByUni.has(uniId)) sentEmailsByUni.set(uniId, []);
      sentEmailsByUni.get(uniId).push(item);
    }

    for (const t of tracking || []) {
      if (t?.is_test || t?.status !== 'sent') continue;
      const contact = t.contact_id ? contactById.get(String(t.contact_id)) : null;
      const uniId = Number(t.university_id || contact?.university_id);
      if (!uniMap.has(uniId)) continue;
      const del = deliveryByTrackingId.get(String(t.id)) || (t.campaign_delivery_id ? deliveryById.get(String(t.campaign_delivery_id)) : null);
      const sentMs = Date.parse(t.sent_at || del?.sent_at || t.created_at);
      if (!Number.isFinite(sentMs)) continue;
      if (del) seenTrackingDeliveryIds.add(String(del.id));
      if (t.gmail_message_id) seenGmailMessageIds.add(String(t.gmail_message_id));

      const rec = {
        ...t,
        _uniId: uniId,
        _sentMs: sentMs,
        _contact: contact,
        _timezone: del?.school_timezone || uniMap.get(uniId).timezone,
      };
      trackingById.set(String(t.id), rec);

      addSentEmail(uniId, {
        source: 'tracking',
        id: String(t.id),
        uniId,
        sentMs,
        stage: t.stage || del?.stage || 'initial',
        recipientEmail: t.recipient_email || contact?.coach_email || '',
        contactId: t.contact_id || null,
        coachName: contact?.coach_name || '',
        coachRole: contact?.coach_role || '',
      });
    }

    for (const d of deliveries || []) {
      if (d?.status !== 'sent') continue;
      if (seenTrackingDeliveryIds.has(String(d.id))) continue;
      if (d.tracking_id && trackingById.has(String(d.tracking_id))) continue;
      if (d.gmail_message_id && seenGmailMessageIds.has(String(d.gmail_message_id))) continue;
      const uniId = Number(d.university_id);
      if (!uniMap.has(uniId)) continue;
      const sentMs = Date.parse(d.sent_at || d.created_at);
      if (!Number.isFinite(sentMs)) continue;
      const firstContactId = Array.isArray(d.contact_ids) && d.contact_ids.length ? String(d.contact_ids[0]) : null;
      const contact = firstContactId ? contactById.get(firstContactId) : null;
      addSentEmail(uniId, {
        source: 'delivery',
        id: String(d.id),
        uniId,
        sentMs,
        stage: d.stage || 'initial',
        recipientEmail: d.recipient_email || contact?.coach_email || '',
        contactId: firstContactId,
        coachName: contact?.coach_name || '',
        coachRole: contact?.coach_role || '',
      });
    }

    // Helper: check if school matches UI filters
    function matchesFilters(uni) {
      if (regionFilter !== 'all' && uni.region !== regionFilter) return false;
      if (divFilter !== 'all' && uni.division !== divFilter) return false;
      if (favOnly && !uni.fav) return false;
      return true;
    }

    // Extract reaction events across tracking, engagement signals, and attributed profile_page_events
    const allEventsByUni = new Map();
    let unattributedProfileEventsCount = 0;

    function pushEvent(uniId, ev) {
      if (!uniMap.has(uniId)) return;
      if (!Number.isFinite(ev.tsMs)) return;
      if (ev.tsMs < startMs || ev.tsMs > endMs) return;
      if (!allEventsByUni.has(uniId)) allEventsByUni.set(uniId, []);
      allEventsByUni.get(uniId).push(ev);
    }

    function isWithinBotWindow(eventMs, refSentMs) {
      if (!Number.isFinite(eventMs) || !Number.isFinite(refSentMs)) return false;
      const diff = eventMs - refSentMs;
      return diff >= -5000 && diff <= BOT_WINDOW_MS;
    }

    function resolveActorInfo(uniId, contactId, recipientEmail) {
      const uniList = contactsByUni.get(uniId) || [];
      const emailNorm = String(recipientEmail || '').trim().toLowerCase();
      const matched = uniList
        .filter(
          (c) =>
            (contactId && String(c.id) === String(contactId)) ||
            (emailNorm && String(c.coach_email || '').trim().toLowerCase() === emailNorm)
        )
        .sort((a, b) => {
          const ra = a.coach_role === 'head_coach' ? 0 : a.coach_role === 'assistant_coach' ? 1 : 2;
          const rb = b.coach_role === 'head_coach' ? 0 : b.coach_role === 'assistant_coach' ? 1 : 2;
          return ra - rb;
        });
      const roles = Array.from(new Set(matched.map((c) => formatRoleLabel(c.coach_role))));
      const isShared = matched.length > 1;
      let actorRole = 'Coach';
      let actorRoleType = 'other';
      if (isShared) {
        actorRole = `${roles.join('／') || 'Coach'}（共有）`;
        actorRoleType = 'shared';
      } else if (roles.length === 1) {
        actorRole = roles[0];
        actorRoleType = roles[0] === 'HC' ? 'hc' : roles[0] === 'AC' ? 'ac' : 'other';
      }
      const actorCoachNames = matched.map((c) => c.coach_name).filter(Boolean).join(' / ');
      return { actorRole, actorRoleType, actorCoachNames };
    }

    function addTimestampCandidates(t, rawStart, rawEnd, meta) {
      const timestamps = [];
      const t1 = rawStart ? Date.parse(rawStart) : NaN;
      const t2 = rawEnd ? Date.parse(rawEnd) : NaN;
      if (Number.isFinite(t1)) timestamps.push(t1);
      if (Number.isFinite(t2) && (!Number.isFinite(t1) || Math.abs(t2 - t1) >= 1000)) {
        timestamps.push(t2);
      }
      const actor = resolveActorInfo(t._uniId, t.contact_id, t.recipient_email || t._contact?.coach_email);
      for (const tsMs of timestamps) {
        const within1Min = isWithinBotWindow(tsMs, t._sentMs);
        const isBot = Boolean(meta.automatedFlag || within1Min);
        const botReason = meta.automatedFlag
          ? '自動アクセス判定'
          : within1Min
            ? `送信後${Math.max(0, Math.round((tsMs - t._sentMs) / 1000))}秒（1分以内）`
            : '';
        pushEvent(t._uniId, {
          uniId: t._uniId,
          tsMs,
          sentMs: t._sentMs,
          kind: meta.kind,
          category: meta.category, // 'open' | 'link' | 'profile' | 'video' | 'resume'
          targetName: meta.targetName || meta.label,
          isRevisitEligible: meta.isRevisitEligible,
          label: meta.label,
          detail: meta.detail,
          isBot,
          botReason,
          stage: t.stage || 'initial',
          coachName: t._contact?.coach_name || '',
          actorRole: actor.actorRole,
          actorRoleType: actor.actorRoleType,
          actorCoachNames: actor.actorCoachNames,
          recipientEmail: t.recipient_email || '',
          localTime: getLocalTimeInfo(tsMs, t._timezone),
        });
      }
    }

    // 1. From recruiting_email_tracking
    for (const t of trackingById.values()) {
      addTimestampCandidates(t, t.first_open_at, t.last_open_at, {
        kind: 'open_pixel',
        category: 'open',
        targetName: '開封ピクセル',
        isRevisitEligible: false,
        automatedFlag: false,
        label: '開封ピクセル（画像取得）',
        detail: `画像取得${t.open_signals > 1 ? `（計${t.open_signals}回記録）` : ''}`,
      });
      addTimestampCandidates(t, t.first_profile_at, t.last_profile_at, {
        kind: 'profile_link',
        category: 'link',
        targetName: 'Profile',
        isRevisitEligible: true,
        automatedFlag: false,
        label: 'Profileリンク反応',
        detail: `Profileリンク取得${t.profile_signals > 1 ? `（計${t.profile_signals}回記録）` : ''}`,
      });
      addTimestampCandidates(t, t.first_youtube_at, t.last_youtube_at, {
        kind: 'youtube_link',
        category: 'link',
        targetName: 'YouTube',
        isRevisitEligible: true,
        automatedFlag: false,
        label: 'YouTubeリンク反応',
        detail: `メール内YouTubeリンク取得${t.youtube_signals > 1 ? `（計${t.youtube_signals}回記録）` : ''}`,
      });
      addTimestampCandidates(t, t.first_automated_profile_at, t.last_automated_profile_at, {
        kind: 'automated_profile',
        category: 'link',
        targetName: 'Profile',
        isRevisitEligible: true,
        automatedFlag: true,
        label: 'Profile自動アクセス',
        detail: '自動スキャン/ボット判定',
      });
      addTimestampCandidates(t, t.first_automated_youtube_at, t.last_automated_youtube_at, {
        kind: 'automated_youtube',
        category: 'link',
        targetName: 'YouTube',
        isRevisitEligible: true,
        automatedFlag: true,
        label: 'YouTube自動アクセス',
        detail: '自動スキャン/ボット判定',
      });
    }

    // 2. From recruiting_email_engagement_signals
    for (const s of signals || []) {
      const t = trackingById.get(String(s.tracking_id));
      if (!t) continue;
      const slotName = s.video_slot === 'secondary' ? '夏季映像' : s.video_slot === 'primary' ? 'メイン映像' : '';
      const videoTarget = slotName ? `動画(${slotName})` : '動画';
      const eventMetaMap = {
        resume_click: {
          category: 'resume',
          targetName: 'Resume PDF',
          label: 'Resume PDFダウンロード',
          detail: 'Profile上でResume PDFをクリック',
        },
        video_30s: {
          category: 'video',
          targetName: videoTarget,
          label: '動画累計30秒以上再生',
          detail: `${slotName ? slotName + '：' : ''}表示中に累計30秒以上再生`,
        },
        video_start: {
          category: 'video',
          targetName: videoTarget,
          label: '動画再生開始',
          detail: `${slotName ? slotName + '：' : ''}再生開始`,
        },
        profile_active_15s: {
          category: 'profile',
          targetName: 'Profile',
          label: 'Profile 15秒以上滞在',
          detail: '操作後、Profileを15秒以上表示',
        },
        profile_interaction: {
          category: 'profile',
          targetName: 'Profile',
          label: 'Profile操作あり',
          detail: 'Profileページ上で操作を検知',
        },
        profile_youtube_click: {
          category: 'link',
          targetName: 'YouTube(Profile内)',
          label: 'Profile内YouTube遷移',
          detail: `${slotName ? slotName + '：' : ''}ProfileからYouTubeを開く操作`,
        },
      };
      const meta = eventMetaMap[s.event];
      if (!meta) continue;
      addTimestampCandidates(t, s.first_at, s.last_at, {
        kind: s.event,
        category: meta.category,
        targetName: meta.targetName,
        isRevisitEligible: true,
        automatedFlag: false,
        label: meta.label,
        detail: `${meta.detail}${s.signals > 1 ? `（計${s.signals}回記録）` : ''}`,
      });
    }

    // 3. From profile_page_events (if attributed to a university/contact/delivery)
    for (const pe of profileEvents || []) {
      const delivery = pe.campaign_delivery_id ? deliveryById.get(String(pe.campaign_delivery_id)) : null;
      const contact = pe.contact_id ? contactById.get(String(pe.contact_id)) : null;
      const uniId = Number(pe.university_id || delivery?.university_id || contact?.university_id);
      if (!uniId || !uniMap.has(uniId)) {
        if (!/^(?:e2e_|test_|selftest_)/i.test(String(pe.session_id || ''))) {
          unattributedProfileEventsCount++;
        }
        continue;
      }
      const tsMs = Date.parse(pe.created_at);
      if (!Number.isFinite(tsMs)) continue;
      // Find nearest prior sent timestamp for this school
      const sentList = (sentEmailsByUni.get(uniId) || []).filter((x) => x.sentMs <= tsMs + 5000).sort((a, b) => b.sentMs - a.sentMs);
      const refSentMs = delivery ? Date.parse(delivery.sent_at || delivery.created_at) : sentList[0]?.sentMs;
      const within1Min = isWithinBotWindow(tsMs, refSentMs);
      const isPageViewBot = pe.event_type === 'page_view' && !pe.is_likely_human && (pe.dwell_ms == null || pe.dwell_ms < 3000);
      const isBot = Boolean(within1Min || (isPageViewBot && !pe.is_likely_human));
      const peMap = {
        resume_click: { category: 'resume', targetName: 'Resume PDF', label: 'Resume PDFダウンロード', revisit: true },
        youtube_click: { category: 'link', targetName: 'YouTube(Profile内)', label: 'Profile内YouTube遷移', revisit: true },
        contact_click: { category: 'profile', targetName: '連絡先', label: '連絡先クリック', revisit: true },
        engaged_3s: { category: 'profile', targetName: 'Profile', label: 'Profile 3秒以上滞在', revisit: true },
        scroll_50: { category: 'profile', targetName: 'Profile', label: 'Profile 50%スクロール', revisit: true },
        page_view: { category: 'profile', targetName: 'Profile', label: 'Profileページ閲覧', revisit: !isPageViewBot },
        page_leave: { category: 'profile', targetName: 'Profile', label: 'Profile滞在終了', revisit: (pe.dwell_ms || 0) >= 3000 },
      };
      const mapped = peMap[pe.event_type];
      if (!mapped) continue;
      const actor = resolveActorInfo(
        uniId,
        pe.contact_id || (Array.isArray(delivery?.contact_ids) && delivery.contact_ids.length === 1 ? delivery.contact_ids[0] : null),
        delivery?.recipient_email || contact?.coach_email
      );
      pushEvent(uniId, {
        uniId,
        tsMs,
        sentMs: refSentMs,
        kind: `ppe_${pe.event_type}`,
        category: mapped.category,
        targetName: mapped.targetName,
        isRevisitEligible: mapped.revisit,
        label: mapped.label,
        detail: pe.target_label ? `${pe.target_label}${pe.dwell_ms ? `（${Math.round(pe.dwell_ms / 1000)}秒）` : ''}` : (pe.dwell_ms ? `滞在 ${Math.round(pe.dwell_ms / 1000)}秒` : 'Profileイベント'),
        isBot,
        botReason: within1Min ? '送信後1分以内' : isPageViewBot ? '非人間/短時間閲覧' : '',
        stage: delivery?.stage || 'initial',
        coachName: contact?.coach_name || '',
        actorRole: actor.actorRole,
        actorRoleType: actor.actorRoleType,
        actorCoachNames: actor.actorCoachNames,
        recipientEmail: delivery?.recipient_email || contact?.coach_email || '',
        localTime: getLocalTimeInfo(tsMs, uniMap.get(uniId).timezone),
      });
    }

    // Collect replies per university within period
    const repliesByUni = new Map();
    for (const h of history || []) {
      if (h?.event_type !== 'reply_received') continue;
      const contact = contactById.get(String(h.contact_id));
      if (!contact) continue;
      const uniId = Number(contact.university_id);
      if (!uniMap.has(uniId)) continue;
      const replyMs = Date.parse(h.gmail_message_at || h.event_at);
      if (!Number.isFinite(replyMs) || replyMs < startMs || replyMs > endMs) continue;
      if (!repliesByUni.has(uniId)) repliesByUni.set(uniId, []);
      const summaryEn = summarizeReplyNote(h.note, contact.coach_response, contact.interest_reason);
      const summaryJa = buildJapaneseReplySummary(
        summaryEn,
        replyAnalysisJaByContact.get(String(contact.id)),
        contact.interest_reason
      );
      repliesByUni.get(uniId).push({
        uniId,
        replyMs,
        contact,
        coachName: contact.coach_name || '担当コーチ',
        coachRole: formatRoleLabel(contact.coach_role),
        summary: summaryJa,
        summaryJa,
        summaryEn,
        crmStatus: contactStatusLabel(contact.contact_status),
      });
    }

    // Classify every filtered university
    const sentSchools = [];
    const repliedList = [];
    const strongList = [];
    const normalList = [];
    const noReactionList = [];
    const activityLog = [];

    let excludedBotEventsTotal = 0;

    for (const uni of uniMap.values()) {
      if (!matchesFilters(uni)) continue;

      const uniSentAll = (sentEmailsByUni.get(uni.id) || []).slice().sort((a, b) => a.sentMs - b.sentMs);
      const uniSentInPeriod = uniSentAll.filter((s) => s.sentMs >= startMs && s.sentMs <= endMs);
      const uniReplies = (repliesByUni.get(uni.id) || []).slice().sort((a, b) => b.replyMs - a.replyMs);
      const uniAllEvents = (allEventsByUni.get(uni.id) || []).slice().sort((a, b) => a.tsMs - b.tsMs);

      const validEvents = uniAllEvents.filter((e) => !e.isBot);
      const botEvents = uniAllEvents.filter((e) => e.isBot);
      excludedBotEventsTotal += botEvents.length;

      const activeEvents = excludeBotOpens ? validEvents : uniAllEvents;
      for (const ev of activeEvents) {
        activityLog.push({
          ...ev,
          universityName: uni.name,
          reportSlug: uni.reportSlug,
          division: uni.division,
          regionLabel: uni.regionLabel,
          fav: uni.fav,
        });
      }

      const hasSentInPeriod = uniSentInPeriod.length > 0;
      const hasReplyInPeriod = uniReplies.length > 0;
      const hasValidEvents = validEvents.length > 0;

      if (!hasSentInPeriod && !hasReplyInPeriod && !hasValidEvents) {
        continue;
      }

      if (hasSentInPeriod) {
        sentSchools.push(uni);
      }

      // Compute revisit detection strictly on valid (non-bot) eligible events
      const revisitEligible = validEvents
        .filter((e) => e.isRevisitEligible)
        .sort((a, b) => a.tsMs - b.tsMs);

      const visitClusters = [];
      for (const e of revisitEligible) {
        const dest = e.targetName || e.label || '不明';
        const role = e.actorRole || 'Coach';
        if (!visitClusters.length || e.tsMs - visitClusters[visitClusters.length - 1].tsMs >= REVISIT_GAP_MS) {
          visitClusters.push({ tsMs: e.tsMs, targets: [dest], roles: [role] });
        } else {
          const cur = visitClusters[visitClusters.length - 1];
          if (!cur.targets.includes(dest)) cur.targets.push(dest);
          if (!cur.roles.includes(role)) cur.roles.push(role);
        }
      }
      const hasRevisit = visitClusters.length >= 2;
      const earliestRefSentMs = (uniSentInPeriod[0] || uniSentAll[0])?.sentMs;
      const allRevisitTargets = [];
      const allRevisitRoles = [];
      const revisitStepLabels = [];
      if (hasRevisit) {
        for (const cluster of visitClusters) {
          for (const role of cluster.roles) {
            if (!allRevisitRoles.includes(role)) allRevisitRoles.push(role);
          }
          for (const tgt of cluster.targets) {
            if (!allRevisitTargets.includes(tgt)) allRevisitTargets.push(tgt);
          }
        }
        const showPerClusterRole = allRevisitRoles.length > 1;
        for (const cluster of visitClusters) {
          const priorSent = uniSentAll.filter((s) => s.sentMs <= cluster.tsMs + 5000);
          const ref = priorSent.length ? priorSent[0].sentMs : earliestRefSentMs;
          const elapsed = Number.isFinite(ref) ? formatElapsedShort(cluster.tsMs - ref) : formatJstShort(cluster.tsMs);
          const targetDesc = showPerClusterRole
            ? `${cluster.roles.join('・')}:${cluster.targets.join('・')}`
            : cluster.targets.join('・');
          revisitStepLabels.push(`${elapsed}(${targetDesc})`);
        }
      }
      const revisitSummary = hasRevisit
        ? `再訪${visitClusters.length}回（${allRevisitRoles.join('・')} / ${allRevisitTargets.join('・')}）: 送信後${revisitStepLabels.join(', ')}`
        : '';

      const hasResume = validEvents.some((e) => e.category === 'resume');
      const hasVideo30s = validEvents.some((e) => e.kind === 'video_30s');
      const hasVideoStart = validEvents.some((e) => e.kind === 'video_start');
      const profileEventCount = validEvents.filter((e) => e.category === 'profile').length;
      const linkEventCount = validEvents.filter((e) => e.category === 'link').length;
      const profileLinkCount = validEvents.filter((e) => e.kind === 'profile_link').length;
      const youtubeLinkCount = validEvents.filter((e) => e.kind === 'youtube_link').length;
      const profileYoutubeLinkCount = validEvents.filter(
        (e) => e.kind === 'profile_youtube_click' || e.kind === 'ppe_youtube_click'
      ).length;
      const openEventCount = validEvents.filter((e) => e.category === 'open').length;
      const hasLateNightAccess = validEvents.some((e) => e.localTime?.isLateNight);

      const nonOpenValidTimestamps = visitClusters.length
        ? visitClusters.map((c) => c.tsMs)
        : validEvents.filter((e) => e.category !== 'open').map((e) => e.tsMs);
      const visitDateYmds = Array.from(new Set(nonOpenValidTimestamps.map((ms) => formatJstYmd(ms))));
      const isMultiDayRevisit = hasRevisit && visitDateYmds.length >= 2;
      const accessedToday = visitDateYmds.includes(todayYmd);
      const accessedProfile = profileEventCount > 0 || profileLinkCount > 0 || profileYoutubeLinkCount > 0;
      const accessedYoutube = youtubeLinkCount > 0 || profileYoutubeLinkCount > 0 || hasVideoStart || hasVideo30s;
      const hasProfileOrYoutubeAccess = profileEventCount > 0 || linkEventCount > 0 || hasVideoStart;

      const latestReactionMs = validEvents.length
        ? Math.max(...validEvents.map((e) => e.tsMs))
        : null;

      // Coach summary for the school
      const uniContacts = (contactsByUni.get(uni.id) || []).slice().sort((a, b) => {
        const ra = a.coach_role === 'head_coach' ? 0 : a.coach_role === 'assistant_coach' ? 1 : 2;
        const rb = b.coach_role === 'head_coach' ? 0 : b.coach_role === 'assistant_coach' ? 1 : 2;
        return ra - rb;
      });
      const coachSummary = uniContacts.length
        ? uniContacts.map((c) => `${formatRoleLabel(c.coach_role)} ${c.coach_name}`).join(' / ')
        : '—';
      const coachContactLine = uniContacts
        .map((c) => [formatRoleLabel(c.coach_role), String(c.coach_name || '').trim(), String(c.coach_email || '').trim()].filter(Boolean).join(' '))
        .filter(Boolean)
        .join(' / ');

      const pipe = pipelineByUni.get(uni.id);
      const stageLabel = pipe?.recruiting_stage && pipe.recruiting_stage !== 'none'
        ? (PIPELINE_STAGE_LABELS[pipe.recruiting_stage] || pipe.recruiting_stage)
        : '';

      if (hasReplyInPeriod) {
        const latestReply = uniReplies[0];
        repliedList.push({
          uni,
          replyMs: latestReply.replyMs,
          replyDateText: formatJstShort(latestReply.replyMs),
          replyDateShort: formatJstDateOnly(latestReply.replyMs),
          coachName: `${latestReply.coachName}（${latestReply.coachRole}）`,
          coachDisplayForLine: `${latestReply.coachName} (${latestReply.coachRole})`,
          summary: latestReply.summaryJa,
          summaryJa: latestReply.summaryJa,
          summaryEn: latestReply.summaryEn,
          crmStatus: stageLabel ? `${latestReply.crmStatus} / ${stageLabel}` : latestReply.crmStatus,
          replyCount: uniReplies.length,
        });
      } else if (hasResume || hasVideo30s || hasRevisit) {
        const roleTagFor = (evs) => {
          const roles = Array.from(new Set(evs.map((e) => e.actorRole).filter(Boolean)));
          return roles.length ? `[${roles.join('・')}] ` : '';
        };
        const video30sEvents = validEvents.filter((e) => e.kind === 'video_30s');
        const videoStartEvents = validEvents.filter((e) => e.kind === 'video_start');
        const resumeEvents = validEvents.filter((e) => e.category === 'resume');
        const profileOpEvents = validEvents.filter((e) => e.category === 'profile');
        const profileLinkEvents = validEvents.filter((e) => e.kind === 'profile_link');
        const youtubeLinkEvents = validEvents.filter((e) => e.kind === 'youtube_link');
        const profileYoutubeLinkEvents = validEvents.filter(
          (e) => e.kind === 'profile_youtube_click' || e.kind === 'ppe_youtube_click'
        );

        const allReactingRoles = Array.from(new Set(validEvents.map((e) => e.actorRole).filter(Boolean)));
        const reactingRoleBadge = allReactingRoles.length ? allReactingRoles.join('・') : 'Coach';
        const reactingRoleType = allReactingRoles.some((r) => r.includes('共有'))
          ? 'shared'
          : allReactingRoles.length > 1
            ? 'both'
            : allReactingRoles[0] === 'HC'
              ? 'hc'
              : allReactingRoles[0] === 'AC'
                ? 'ac'
                : 'other';

        const signalParts = [];
        const lineSignalParts = [];
        if (hasVideo30s) {
          const tag = roleTagFor(video30sEvents);
          signalParts.push(`${tag}動画累計30秒以上再生`);
          lineSignalParts.push(`${tag}動画30秒以上再生`);
        } else if (hasVideoStart) {
          const tag = roleTagFor(videoStartEvents);
          signalParts.push(`${tag}動画再生開始`);
          lineSignalParts.push(`${tag}動画再生開始`);
        }
        if (hasResume) {
          const tag = roleTagFor(resumeEvents);
          signalParts.push(`${tag}Resume PDFダウンロード`);
          lineSignalParts.push(`${tag}Resume DL`);
        }
        if (hasRevisit) {
          lineSignalParts.push(revisitSummary);
        }
        if (profileEventCount > 0) {
          signalParts.push(`${roleTagFor(profileOpEvents)}Profile操作(${profileEventCount}回)`);
        }
        if (profileLinkCount > 0) {
          signalParts.push(`${roleTagFor(profileLinkEvents)}Profileリンク(${profileLinkCount}回)`);
        }
        if (youtubeLinkCount > 0) {
          signalParts.push(`${roleTagFor(youtubeLinkEvents)}YouTubeリンク(${youtubeLinkCount}回)`);
        }
        if (profileYoutubeLinkCount > 0) {
          signalParts.push(`${roleTagFor(profileYoutubeLinkEvents)}Profile内YouTubeリンク(${profileYoutubeLinkCount}回)`);
        }

        const badgeReasons = [];
        if (hasResume) badgeReasons.push('Resume DL');
        if (hasVideo30s) badgeReasons.push('動画30秒以上');
        if (hasRevisit) badgeReasons.push('時間差再訪');

        strongList.push({
          uni,
          coachSummary,
          coachContactLine,
          reactingRoleBadge,
          reactingRoleType,
          badgeLabel: `🔥 強い反応（${badgeReasons.join('・')}）`,
          signalParts,
          lineSummary: lineSignalParts.join('、'),
          revisitSummary,
          hasLateNightAccess,
          latestReactionMs,
          latestReactionText: formatJstShort(latestReactionMs),
          profileEventCount,
          linkEventCount,
          accessedProfile,
          accessedYoutube,
          hasResume,
          hasVideo30s,
          hasRevisit,
          isMultiDayRevisit,
          accessedToday,
        });
      } else if (hasValidEvents) {
        normalList.push({
          uni,
          coachSummary,
          hasLateNightAccess,
          latestReactionMs,
          latestReactionText: formatJstShort(latestReactionMs),
          profileEventCount,
          linkEventCount,
          openEventCount,
          hasVideoStart,
          hasProfileOrYoutubeAccess,
        });
      } else if (hasSentInPeriod) {
        const latestSent = uniSentInPeriod[uniSentInPeriod.length - 1];
        const refNowMs = Math.min(nowMs, endMs);
        const zeroReactionDays = Math.max(0, Math.floor((refNowMs - latestSent.sentMs) / DAY_MS));
        const targetCoaches = uniSentInPeriod
          .map((s) => {
            if (s.coachName) return `${formatRoleLabel(s.coachRole)} ${s.coachName}`;
            return s.recipientEmail || 'コーチ';
          })
          .filter((v, idx, arr) => arr.indexOf(v) === idx)
          .join(' / ');
        const crmStatuses = uniContacts
          .map((c) => `${formatRoleLabel(c.coach_role)}: ${contactStatusLabel(c.contact_status)}`)
          .join(' / ');
        const botOnlyNote = botEvents.length ? `（1分以内自動アクセス${botEvents.length}件除外）` : '';

        noReactionList.push({
          uni,
          sentMs: latestSent.sentMs,
          sentText: formatJstShort(latestSent.sentMs),
          sentStage: STAGE_LABELS[latestSent.stage] || latestSent.stage,
          zeroReactionDays,
          targetCoaches: targetCoaches || coachSummary,
          crmNote: (crmStatuses || '送信済み') + botOnlyNote,
        });
      }
    }

    // Sort outputs
    strongList.sort((a, b) => (b.latestReactionMs || 0) - (a.latestReactionMs || 0) || a.uni.name.localeCompare(b.uni.name, 'en'));
    repliedList.sort((a, b) => (b.replyMs || 0) - (a.replyMs || 0) || a.uni.name.localeCompare(b.uni.name, 'en'));
    normalList.sort((a, b) => (b.latestReactionMs || 0) - (a.latestReactionMs || 0) || a.uni.name.localeCompare(b.uni.name, 'en'));
    noReactionList.sort((a, b) => b.zeroReactionDays - a.zeroReactionDays || b.sentMs - a.sentMs || a.uni.name.localeCompare(b.uni.name, 'en'));
    activityLog.sort((a, b) => b.tsMs - a.tsMs || a.universityName.localeCompare(b.universityName, 'en'));

    // Division breakdown of sent schools
    const divCounts = { 'NCAA D1': 0, 'NCAA D2': 0, NAIA: 0, 'NCAA D3': 0 };
    for (const u of sentSchools) {
      if (Object.prototype.hasOwnProperty.call(divCounts, u.division)) {
        divCounts[u.division]++;
      }
    }

    const totalSent = sentSchools.length;
    const totalReplied = repliedList.length;
    const totalStrong = strongList.length;
    const totalNormal = normalList.length;
    const totalEngagedAny = totalReplied + totalStrong + totalNormal;
    const replyRate = totalSent > 0 ? Math.round((totalReplied / totalSent) * 1000) / 10 : 0;

    return {
      period: {
        startYmd,
        endYmd,
        todayYmd,
        displayRange: formatDisplayRange(startYmd, endYmd),
        startMs,
        endMs,
      },
      kpis: {
        totalSent,
        divCounts,
        totalReplied,
        replyRate,
        totalStrong,
        totalNormal,
        totalEngagedAny,
        totalNoReaction: noReactionList.length,
        excludedBotEventsTotal,
        unattributedProfileEventsCount,
      },
      strongList,
      repliedList,
      normalList,
      noReactionList,
      activityLog,
    };
  }

  function circledNumber(n) {
    const glyphs = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
    return n >= 1 && n <= 20 ? glyphs[n - 1] : `(${n})`;
  }

  function formatStrongActivitySentence(item) {
    const targetLabel = item.accessedProfile && item.accessedYoutube
      ? 'Profile・YouTube'
      : item.accessedProfile
        ? 'Profile'
        : item.accessedYoutube
          ? 'YouTube'
          : 'ProfileやYouTube';

    if (item.hasRevisit) {
      let timing = '時間をあけて複数回訪問してもらっている';
      if (item.isMultiDayRevisit && item.accessedToday) {
        timing = '本日含め複数回訪問してもらっている';
      } else if (!item.isMultiDayRevisit && item.accessedToday) {
        timing = '本日複数回訪問してもらっている';
      } else if (item.isMultiDayRevisit && !item.accessedToday) {
        timing = '日を跨いで複数回訪問してもらっている';
      }

      if (item.hasResume) {
        return `${targetLabel}に${timing}ほか、ProfileページからResumeもダウンロードしてもらえているようです。`;
      }
      if (item.hasVideo30s) {
        return `${targetLabel}に${timing}ほか、動画もしっかり視聴してもらえているようです。`;
      }
      return `${targetLabel}に${timing}ようです。`;
    }

    const todayPrefix = item.accessedToday ? '本日' : '';
    if (item.hasResume && item.hasVideo30s) {
      return `${todayPrefix}${targetLabel}を訪問し、動画の視聴に加えてProfileページからResumeもダウンロードしてもらえているようです。`;
    }
    if (item.hasResume) {
      if (!item.accessedProfile && !item.accessedYoutube) {
        return `${todayPrefix}ProfileページからResumeをダウンロードしてもらえているようです。`;
      }
      return `${todayPrefix}${targetLabel}を訪問のうえ、ProfileページからResumeをダウンロードしてもらえているようです。`;
    }
    if (item.hasVideo30s) {
      return `${todayPrefix}${targetLabel}にアクセスし、動画もしっかり視聴してもらえているようです。`;
    }
    return `${todayPrefix}${targetLabel}にアクセスしてもらえているようです。`;
  }

  function formatStrongReactionLineText(model) {
    const period = model?.period || {};
    const strongList = model?.strongList || [];
    const recentNormal = (model?.normalList || []).filter((x) => x.hasProfileOrYoutubeAccess);
    const todayYmd = period.todayYmd || period.endYmd || '';

    let normalTimingPhrase = '直近で';
    if (recentNormal.length) {
      const normalYmds = recentNormal
        .map((item) => (Number.isFinite(item.latestReactionMs) ? formatJstYmd(item.latestReactionMs) : ''))
        .filter(Boolean);
      if (todayYmd && normalYmds.length) {
        const twoDaysAgo = shiftJstYmd(todayYmd, -2);
        const sevenDaysAgo = shiftJstYmd(todayYmd, -7);
        if (normalYmds.every((d) => d >= twoDaysAgo && d <= todayYmd)) {
          normalTimingPhrase = 'ここ1〜2日で';
        } else if (normalYmds.every((d) => d >= sevenDaysAgo && d <= todayYmd)) {
          normalTimingPhrase = 'ここ数日で';
        } else if (period.displayRange) {
          normalTimingPhrase = `${period.displayRange}に`;
        }
      } else if (period.displayRange) {
        normalTimingPhrase = `${period.displayRange}に`;
      }
    }

    if (strongList.length > 0) {
      const lines = ['現在、多くの学校にアプローチメールを送っています。'];
      if (strongList.some((x) => x.hasRevisit)) {
        lines.push(
          '以下の学校から返事が来たわけではないですが、ProfileやYouTubeに時間をあけて複数回アクセスいただいているのが確認できています。もしよければ、Withyou側も相手が忘れないうちにフォローお願いできますでしょうか？'
        );
      } else {
        lines.push(
          '以下の学校から返事が来たわけではないですが、ProfileやYouTubeでの動画視聴やResumeのダウンロードなど、強い反応が確認できています。もしよければ、Withyou側も相手が忘れないうちにフォローお願いできますでしょうか？'
        );
      }

      strongList.forEach((item, idx) => {
        const div = item.uni?.division && item.uni.division !== '—' ? item.uni.division : '';
        const conf = item.uni?.conference && item.uni.conference !== '—' ? item.uni.conference : '';
        const metaParen = div && conf ? ` (${div} / ${conf})` : div ? ` (${div})` : conf ? ` (${conf})` : '';
        lines.push('');
        lines.push(`${circledNumber(idx + 1)}${item.uni.name}${metaParen}`);
        if (item.coachContactLine) {
          lines.push(item.coachContactLine);
        }
        lines.push(formatStrongActivitySentence(item));
      });

      if (recentNormal.length > 0) {
        lines.push('');
        lines.push(
          `また、以下の学校は日を跨いで複数回ではないですが、${normalTimingPhrase}メール経由でProfileやYouTubeにアクセスいただいているのは確認できています。`
        );
        lines.push(recentNormal.map((x) => x.uni.name).join('、'));
        if (strongList.length >= 2) {
          lines.push(`これらの学校についても①〜${circledNumber(strongList.length)}同様のまとめが必要であれば送付可能です。`);
        } else {
          lines.push('これらの学校についても①同様のまとめが必要であれば送付可能です。');
        }
      }

      lines.push('');
      lines.push('それでは、引き続きよろしくお願いします。');
      return lines.join('\n');
    }

    if (recentNormal.length > 0) {
      return [
        '現在、多くの学校にアプローチメールを送っています。',
        `まだ複数回の再訪まで至った学校はありませんが、${normalTimingPhrase}以下の学校からメール経由でProfileやYouTubeにアクセスいただいているのが確認できています。`,
        '',
        recentNormal.map((x) => x.uni.name).join('、'),
        'これらの学校についてもコーチ情報等のまとめが必要であれば送付可能です。',
        '',
        'それでは、引き続きよろしくお願いします。',
      ].join('\n');
    }

    return [
      '現在、多くの学校にアプローチメールを送っています。',
      `該当期間（${period.displayRange || '指定期間'}）において、未返信校からのProfileやYouTubeへのアクセスはまだ確認できていません。`,
      '',
      '動きがありましたらまた共有いたします。引き続きよろしくお願いします。',
    ].join('\n');
  }

  function formatRepliedLineText(model) {
    const { period, repliedList } = model;
    const lines = [`【${period.displayRange} 大学返信のご報告（${repliedList.length}校）】`];
    if (!repliedList.length) {
      lines.push('・該当期間・条件におけるコーチからの返信はありません。');
    } else {
      for (const item of repliedList) {
        lines.push(
          `・${item.uni.name} (${item.uni.division})｜返信日：${item.replyDateShort}｜担当：${item.coachDisplayForLine}`
        );
        lines.push(`  要旨：${item.summaryJa}（現在：${item.crmStatus}）`);
        if (item.summaryEn && item.summaryEn !== item.summaryJa) {
          lines.push(`  原文：${item.summaryEn}`);
        }
      }
    }
    lines.push(
      '上記について直近の返信状況を共有いたします。今後の進め方や条件面でアドバイスがあればよろしくお願いいたします。'
    );
    return lines.join('\n');
  }

  function filterNoReactionList(list, opts = {}) {
    const query = String(opts.query || '').trim().toLowerCase();
    const uniId = opts.uniId != null && opts.uniId !== '' && opts.uniId !== 'all' ? Number(opts.uniId) : null;
    const stage = opts.stage && opts.stage !== 'all' ? String(opts.stage) : null;
    const minDays = Number(opts.minDays || 0);
    const checkedOnly = Boolean(opts.checkedOnly);
    const checkedIds = opts.checkedIds instanceof Set ? opts.checkedIds : new Set(opts.checkedIds || []);

    return (list || []).filter((item) => {
      if (uniId != null && Number(item.uni.id) !== uniId) return false;
      if (stage && item.sentStage !== stage) return false;
      if (minDays > 0 && Number(item.zeroReactionDays || 0) < minDays) return false;
      if (checkedOnly && !checkedIds.has(Number(item.uni.id))) return false;
      if (query) {
        const hay = [
          item.uni.name,
          item.uni.conference,
          item.uni.regionLabel,
          item.targetCoaches,
          item.crmNote,
          item.sentStage,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function filterActivityLog(list, opts = {}) {
    const query = String(opts.query || '').trim().toLowerCase();
    const uniId = opts.uniId != null && opts.uniId !== '' && opts.uniId !== 'all' ? Number(opts.uniId) : null;
    const role = opts.role && opts.role !== 'all' ? String(opts.role) : null;
    const action = opts.action && opts.action !== 'all' ? String(opts.action) : null;
    const checkedOnly = Boolean(opts.checkedOnly);
    const checkedIds = opts.checkedIds instanceof Set ? opts.checkedIds : new Set(opts.checkedIds || []);

    return (list || []).filter((ev) => {
      if (uniId != null && Number(ev.uniId) !== uniId) return false;
      if (role && ev.actorRoleType !== role) return false;
      if (action && ev.label !== action) return false;
      if (checkedOnly && !checkedIds.has(Number(ev.uniId))) return false;
      if (query) {
        const hay = [
          ev.universityName,
          ev.actorCoachNames,
          ev.actorRole,
          ev.label,
          ev.detail,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  const engine = {
    BOT_WINDOW_MS,
    REVISIT_GAP_MS,
    REGION_LABELS,
    DIVISION_OPTIONS,
    isTestUniversityId,
    candidateRegion,
    formatJstYmd,
    shiftJstYmd,
    jstStartMs,
    jstEndMs,
    formatJstShort,
    formatDisplayRange,
    formatElapsedShort,
    getLocalTimeInfo,
    buildReportModel,
    filterNoReactionList,
    filterActivityLog,
    formatStrongReactionLineText,
    formatRepliedLineText,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = engine;
  } else {
    root.ReactionReportEngine = engine;
  }

  // Browser UI Controller
  if (typeof document === 'undefined') return;
  const fixtureMode = !document.getElementById('gate') && Boolean(root.REACTION_REPORT_FIXTURE_DATA);
  if (!fixtureMode && (!root.supabase || !SUPABASE_URL || !SUPABASE_KEY)) return;

  const client = fixtureMode ? null : root.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const appEl = document.getElementById('report-app');
  const gateEl = document.getElementById('gate');
  const statusEl = document.getElementById('report-status');
  const previewBannerEl = document.getElementById('print-preview-banner');
  const toastEl = document.getElementById('toast');

  const todayJst = formatJstYmd(Date.now());
  const uiState = {
    activePreset: '7d',
    startDate: shiftJstYmd(todayJst, -6),
    endDate: todayJst,
    region: 'all',
    division: 'all',
    favOnly: false,
    excludeBotOpens: true,
    showStrongPreview: false,
    showRepliedPreview: false,
    includeNoReactionInPrint: false,
    includeActivityLogInPrint: false,
    noReactionExpanded: false,
    activityLogExpanded: false,
    printPreviewMode: false,
    noReactionSearch: '',
    noReactionUniId: 'all',
    noReactionStage: 'all',
    noReactionMinDays: 0,
    noReactionCheckedOnly: false,
    noReactionCheckedIds: new Set(),
    activityLogSearch: '',
    activityLogUniId: 'all',
    activityLogRole: 'all',
    activityLogAction: 'all',
    activityLogCheckedOnly: false,
    activityLogCheckedIds: new Set(),
  };

  let rawData = null;
  let lastModel = null;
  let loadEpoch = 0;
  let toastTimer = null;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  async function copyToClipboard(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast(successMsg);
    } catch (err) {
      console.warn('Clipboard copy failed:', err);
      showToast('コピーに失敗しました。文面プレビューから手動コピーしてください。');
    }
  }

  async function fetchAllPaginated(queryFactory) {
    const rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await queryFactory(offset, offset + pageSize - 1);
      if (error) throw error;
      const chunk = data || [];
      rows.push(...chunk);
      if (chunk.length < pageSize) break;
    }
    return rows;
  }

  async function fetchRawDataReadOnly(userId) {
    const [
      universitiesRes,
      recordsRes,
      contacts,
      history,
      pipelineRes,
      tracking,
      signals,
      deliveries,
      profileEvents,
      replyDrafts,
      schoolReports,
    ] = await Promise.all([
      client
        .from('recruiting_universities')
        .select('id,name,region_code,division,conference,is_test,is_active')
        .eq('is_active', true)
        .order('id', { ascending: true }),
      client
        .from('recruiting_records')
        .select('content')
        .eq('id', 'akihiro_dashboard')
        .maybeSingle(),
      fetchAllPaginated((from, to) =>
        client
          .from('recruiting_contacts')
          .select('id,university_id,coach_role,coach_name,coach_email,contact_status,last_contact_at,coach_response,interest_level,interest_reason,updated_at')
          .eq('owner_user_id', userId)
          .order('id')
          .range(from, to)
      ),
      fetchAllPaginated((from, to) =>
        client
          .from('recruiting_contact_history')
          .select('id,contact_id,event_type,event_at,gmail_message_at,note')
          .eq('owner_user_id', userId)
          .eq('event_type', 'reply_received')
          .order('event_at', { ascending: false })
          .order('id')
          .range(from, to)
      ),
      client
        .from('recruiting_school_pipeline')
        .select('university_id,recruiting_stage,stage_note')
        .eq('owner_user_id', userId),
      fetchAllPaginated((from, to) =>
        client
          .from('recruiting_email_tracking')
          .select(
            'id,contact_id,university_id,recipient_email,stage,is_test,status,sent_at,created_at,campaign_delivery_id,gmail_message_id,' +
            'first_open_at,last_open_at,open_signals,first_profile_at,last_profile_at,profile_signals,' +
            'first_automated_profile_at,last_automated_profile_at,first_youtube_at,last_youtube_at,youtube_signals,' +
            'first_automated_youtube_at,last_automated_youtube_at'
          )
          .eq('owner_user_id', userId)
          .eq('is_test', false)
          .eq('status', 'sent')
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to)
      ),
      fetchAllPaginated((from, to) =>
        client
          .from('recruiting_email_engagement_signals')
          .select('tracking_id,event,video_slot,first_at,last_at,signals')
          .order('last_at', { ascending: false })
          .order('tracking_id')
          .order('event')
          .order('video_slot')
          .range(from, to)
      ),
      fetchAllPaginated((from, to) =>
        client
          .from('recruiting_campaign_deliveries')
          .select('id,university_id,stage,recipient_email,contact_ids,status,sent_at,created_at,school_timezone,tracking_id,gmail_message_id')
          .eq('owner_user_id', userId)
          .eq('status', 'sent')
          .order('sent_at', { ascending: false })
          .order('id')
          .range(from, to)
      ),
      fetchAllPaginated((from, to) =>
        client
          .from('profile_page_events')
          .select('id,created_at,session_id,campaign_delivery_id,university_id,contact_id,event_type,target_label,dwell_ms,is_likely_human')
          .eq('owner_user_id', userId)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to)
      ).catch((err) => {
        console.warn('profile_page_events read skipped:', err);
        return [];
      }),
      client
        .from('recruiting_reply_drafts')
        .select('contact_id,draft,updated_at')
        .eq('owner_user_id', userId)
        .order('updated_at', { ascending: false })
        .then((res) => (res.error ? [] : res.data || []))
        .catch(() => []),
      client
        .from('recruiting_school_reports')
        .select('university_id,slug')
        .eq('owner_user_id', userId)
        .then((res) => (res.error ? [] : res.data || []))
        .catch(() => []),
    ]);

    if (universitiesRes.error) throw universitiesRes.error;
    if (pipelineRes.error) throw pipelineRes.error;

    const favIds = Array.isArray(recordsRes.data?.content?.favs)
      ? recordsRes.data.content.favs
      : [];

    return {
      universities: universitiesRes.data || [],
      favIds,
      contacts,
      history,
      pipeline: pipelineRes.data || [],
      tracking,
      signals,
      deliveries,
      profileEvents: profileEvents || [],
      replyDrafts: replyDrafts || [],
      schoolReports: schoolReports || [],
    };
  }

  function renderSchoolName(name, reportSlug) {
    if (!reportSlug) return escapeHtml(name);
    return `<a class="school-report-link" href="school-report.html?school=${encodeURIComponent(reportSlug)}" target="_blank" rel="noopener noreferrer" title="個別評価シートを開く">${escapeHtml(name)}</a>`;
  }

  function divBadgeClass(division) {
    if (division === 'NCAA D1') return 'badge-d1';
    if (division === 'NCAA D2') return 'badge-d2';
    if (division === 'NAIA') return 'badge-naia';
    return 'badge-d3';
  }

  function applyBodyPrintPreviewState() {
    document.body.classList.toggle('print-preview-mode', uiState.printPreviewMode);
    if (previewBannerEl) previewBannerEl.hidden = !uiState.printPreviewMode;
  }

  function triggerSingleSectionPrint(modeClass) {
    const cleanup = () => {
      document.body.classList.remove(modeClass);
      window.removeEventListener('afterprint', cleanup);
    };
    document.body.classList.remove('print-only-no-reaction', 'print-only-activity-log');
    document.body.classList.add(modeClass);
    window.addEventListener('afterprint', cleanup);
    setTimeout(cleanup, 2500);
    window.print();
  }

  function renderReport() {
    if (!rawData || !appEl) return;

    const model = buildReportModel({
      ...rawData,
      filters: uiState,
      nowMs: Date.now(),
    });
    lastModel = model;

    if (
      uiState.noReactionUniId !== 'all' &&
      !model.noReactionList.some((x) => String(x.uni.id) === String(uiState.noReactionUniId))
    ) {
      uiState.noReactionUniId = 'all';
    }
    if (
      uiState.activityLogUniId !== 'all' &&
      !model.activityLog.some((x) => String(x.uniId) === String(uiState.activityLogUniId))
    ) {
      uiState.activityLogUniId = 'all';
    }

    const noReactionUniOptions = model.noReactionList
      .slice()
      .sort((a, b) => a.uni.name.localeCompare(b.uni.name, 'en'));
    const noReactionStages = Array.from(new Set(model.noReactionList.map((x) => x.sentStage).filter(Boolean)));

    const logUniMap = new Map();
    const logActionSet = new Set();
    for (const ev of model.activityLog) {
      const uid = Number(ev.uniId);
      if (!logUniMap.has(uid)) {
        logUniMap.set(uid, { id: uid, name: ev.universityName, count: 0 });
      }
      logUniMap.get(uid).count++;
      if (ev.label) logActionSet.add(ev.label);
    }
    const logUniOptions = Array.from(logUniMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const logActions = Array.from(logActionSet);

    const strongLineText = formatStrongReactionLineText(model);
    const repliedLineText = formatRepliedLineText(model);
    const { kpis, period } = model;
    const pct = (n) => (kpis.totalSent > 0 ? Math.min(100, Math.round((n / kpis.totalSent) * 1000) / 10) : 0);

    const filterSummaryParts = [
      `対象期間: ${period.startYmd} 〜 ${period.endYmd} (JST)`,
      `地区: ${uiState.region === 'all' ? '全地域' : REGION_LABELS[uiState.region] || uiState.region}`,
      `区分: ${uiState.division === 'all' ? '全区分' : uiState.division}`,
      uiState.favOnly ? '★お気に入りのみ' : '全候補校',
      uiState.excludeBotOpens ? '1分以内Bot除外ON' : '1分以内Bot除外OFF',
    ];

    appEl.innerHTML = `
      <header class="report-header screen-only">
        <div class="report-header-inner">
          <div class="header-left">
            <a class="back-btn" href="index.html">← Dashboardへ戻る</a>
            <div class="header-title-wrap">
              <h1>送信反応レポート (Reaction Report)</h1>
              <p class="header-subtitle">期間指定・30分以上時間差再訪検知・Withyou報告用テキスト・A4縦PDF印刷</p>
            </div>
          </div>
          <div class="header-actions">
            <button type="button" id="toggle-print-preview" class="btn btn-header-toggle ${uiState.printPreviewMode ? 'active' : ''}">
              🖨️ 印刷レイアウト確認
            </button>
            <button type="button" id="print-pdf-btn" class="btn btn-primary">
              🖨️ A4 PDF印刷 / 保存
            </button>
          </div>
        </div>
      </header>

      <main class="report-main">
        <div class="print-doc-header">
          <h2>Akihiro Recruiting — 送信反応レポート (${escapeHtml(period.displayRange)})</h2>
          <p class="print-doc-meta">${escapeHtml(filterSummaryParts.join(' ｜ '))} ｜ 出力日時: ${escapeHtml(formatJstShort(Date.now()))} JST</p>
        </div>

        <section class="filter-bar screen-only" aria-label="レポート条件設定">
          <div class="filter-row">
            <div class="preset-group" role="group" aria-label="期間プリセット">
              <button type="button" class="preset-btn ${uiState.activePreset === '7d' ? 'active' : ''}" data-preset="7d">直近7日間</button>
              <button type="button" class="preset-btn ${uiState.activePreset === 'yearend' ? 'active' : ''}" data-preset="yearend">12/14〜12/21 年末フォロー週</button>
              <button type="button" class="preset-btn ${uiState.activePreset === '30d' ? 'active' : ''}" data-preset="30d">直近30日間</button>
            </div>
            <div class="date-range-group">
              <label for="filter-start-date">開始日</label>
              <input id="filter-start-date" type="date" value="${escapeHtml(uiState.startDate)}">
              <span>〜</span>
              <label for="filter-end-date">終了日</label>
              <input id="filter-end-date" type="date" value="${escapeHtml(uiState.endDate)}">
            </div>
          </div>

          <div class="filter-row">
            <div class="filter-select-group">
              <label for="filter-region">地区</label>
              <select id="filter-region">
                <option value="all" ${uiState.region === 'all' ? 'selected' : ''}>全地域</option>
                ${Object.entries(REGION_LABELS)
                  .map(([val, label]) => `<option value="${escapeHtml(val)}" ${uiState.region === val ? 'selected' : ''}>${escapeHtml(label)}</option>`)
                  .join('')}
              </select>
            </div>

            <div class="filter-select-group">
              <label for="filter-division">区分</label>
              <select id="filter-division">
                <option value="all" ${uiState.division === 'all' ? 'selected' : ''}>全区分</option>
                ${DIVISION_OPTIONS.map(
                  (d) => `<option value="${escapeHtml(d)}" ${uiState.division === d ? 'selected' : ''}>${escapeHtml(d)}</option>`
                ).join('')}
              </select>
            </div>

            <label class="filter-checkbox">
              <input id="filter-fav-only" type="checkbox" ${uiState.favOnly ? 'checked' : ''}>
              ★ お気に入りのみ
            </label>

            <label class="filter-checkbox">
              <input id="filter-exclude-bot" type="checkbox" ${uiState.excludeBotOpens ? 'checked' : ''}>
              ✔ 送信後1分以内の機械的開封を除外
            </label>

            <span class="filter-meta-note">除外中Bot/自動ログ: ${kpis.excludedBotEventsTotal}件</span>
          </div>
        </section>

        <div class="disclaimer-box">
          <strong>計測の限界に関する注記（v4.3準拠）：</strong>
          ここでの反応は「採用意向」の証明ではありません。画像取得・リンク取得にはセキュリティスキャナーの自動アクセスや、CC（Withyou）・転送先・身内確認が含まれ得ます。未検知は未読の証明ではなく、計測対応前の送信や外部宛先紐付けのないProfile閲覧（期間全体で未紐付${kpis.unattributedProfileEventsCount}件）は大学別に遡れません。
        </div>

        <!-- ① サマリーKPI & ファネル -->
        <section class="report-section section-summary" aria-label="期間内サマリーKPIと反応ファネル">
          <div class="section-head">
            <div class="section-title-group">
              <h2>① 期間内サマリーKPI ＆ 反応ファネル</h2>
              <p class="section-sub">${escapeHtml(period.startYmd)} 〜 ${escapeHtml(period.endYmd)}（JST）・学校単位集計</p>
            </div>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card">
              <div class="kpi-label">期間内 送信校数</div>
              <div class="kpi-value">${kpis.totalSent}<small>校</small></div>
              <div class="kpi-sub">D1: ${kpis.divCounts['NCAA D1']} / D2: ${kpis.divCounts['NCAA D2']} / NAIA: ${kpis.divCounts.NAIA}${kpis.divCounts['NCAA D3'] ? ` / D3: ${kpis.divCounts['NCAA D3']}` : ''}</div>
            </div>
            <div class="kpi-card kpi-replied">
              <div class="kpi-label">📩 返信あり</div>
              <div class="kpi-value">${kpis.totalReplied}<small>校</small></div>
              <div class="kpi-sub">返信率 ${kpis.replyRate}%</div>
            </div>
            <div class="kpi-card kpi-strong">
              <div class="kpi-label">🔥 強い反応（未返信）</div>
              <div class="kpi-value">${kpis.totalStrong}<small>校</small></div>
              <div class="kpi-sub">Withyou最優先共有対象</div>
            </div>
            <div class="kpi-card kpi-normal">
              <div class="kpi-label">👀 反応あり（未返信）</div>
              <div class="kpi-value">${kpis.totalNormal}<small>校</small></div>
              <div class="kpi-sub">経過観察（単発閲覧・開封等）</div>
            </div>
          </div>

          <div class="funnel-box">
            <h3>反応ファネル（送信校数ベース）</h3>
            <div class="funnel-rows">
              <div class="funnel-row">
                <span class="funnel-label">送信済（対象校）</span>
                <div class="funnel-track"><div class="funnel-fill fill-sent" style="width:${kpis.totalSent ? 100 : 0}%"></div></div>
                <span class="funnel-stat">${kpis.totalSent}校 (100%)</span>
              </div>
              <div class="funnel-row">
                <span class="funnel-label">反応あり計（返信含む）</span>
                <div class="funnel-track"><div class="funnel-fill fill-engaged" style="width:${pct(kpis.totalEngagedAny)}%"></div></div>
                <span class="funnel-stat">${kpis.totalEngagedAny}校 (${pct(kpis.totalEngagedAny)}%)</span>
              </div>
              <div class="funnel-row">
                <span class="funnel-label">🔥 強い反応（未返信 ${kpis.totalStrong}校）</span>
                <div class="funnel-track"><div class="funnel-fill fill-strong" style="width:${pct(kpis.totalStrong)}%"></div></div>
                <span class="funnel-stat">${kpis.totalStrong}校 (${pct(kpis.totalStrong)}%)</span>
              </div>
              <div class="funnel-row">
                <span class="funnel-label">📩 返信あり</span>
                <div class="funnel-track"><div class="funnel-fill fill-replied" style="width:${pct(kpis.totalReplied)}%"></div></div>
                <span class="funnel-stat">${kpis.totalReplied}校 (${pct(kpis.totalReplied)}%)</span>
              </div>
            </div>
          </div>
        </section>

        <!-- ② 最優先：強い反応あり・未返信リスト -->
        <section class="report-section section-strong" aria-label="強い反応あり・未返信リスト">
          <div class="section-head">
            <div class="section-title-group">
              <h2>② 🔥 最優先：強い反応あり・未返信リスト <span class="section-count-pill">${model.strongList.length}校</span></h2>
              <p class="section-sub">Resume PDF DL / 動画累計30秒以上再生 / 30分以上あけた時間差再訪（2回以上）</p>
            </div>
            <div class="section-actions screen-only">
              <button type="button" id="toggle-strong-preview" class="btn btn-sm ${uiState.showStrongPreview ? 'btn-primary' : ''}">
                👁️ 文面プレビュー
              </button>
              <button type="button" id="copy-strong-line" class="btn btn-sm btn-copy">
                📋 Withyou報告用テキストをコピー (LINE用)
              </button>
            </div>
          </div>

          <div id="strong-line-preview" class="line-preview-box screen-only" ${uiState.showStrongPreview ? '' : 'hidden'}>
            <div class="line-preview-header">
              <span>LINE報告用テキストプレビュー（強い反応・未返信）</span>
            </div>
            <pre class="line-preview-text">${escapeHtml(strongLineText)}</pre>
          </div>

          ${
            model.strongList.length
              ? `<div class="table-wrap">
                  <table class="report-table">
                    <thead>
                      <tr>
                        <th>大学名・コーチ</th>
                        <th>判定バッジ</th>
                        <th>検知シグナル・アクセス内訳</th>
                        <th>最終反応日時 (JST)</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${model.strongList
                        .map(
                          (item) => `
                        <tr>
                          <td>
                            <div class="school-cell-title">${item.uni.fav ? '<span class="fav-star">★</span>' : ''}${renderSchoolName(item.uni.name, item.uni.reportSlug)}</div>
                            <div class="school-cell-meta">
                              <span class="badge ${divBadgeClass(item.uni.division)}">${escapeHtml(item.uni.division)}</span>
                              ${escapeHtml(item.uni.conference)} · ${escapeHtml(item.uni.regionLabel)}
                            </div>
                            <div class="coach-sub">${escapeHtml(item.coachSummary)}</div>
                          </td>
                          <td>
                            <span class="rank-badge rank-strong">${escapeHtml(item.badgeLabel)}</span>
                            <br><span class="role-badge role-${escapeHtml(item.reactingRoleType)}">反応: ${escapeHtml(item.reactingRoleBadge)}</span>
                            ${item.hasLateNightAccess ? '<br><span class="night-badge">※深夜帯アクセス含む</span>' : ''}
                          </td>
                          <td>
                            <ul class="signal-list">
                              ${item.signalParts.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
                            </ul>
                            ${item.revisitSummary ? `<span class="revisit-pill">${escapeHtml(item.revisitSummary)}</span>` : ''}
                          </td>
                          <td style="white-space:nowrap"><strong>${escapeHtml(item.latestReactionText)}</strong></td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
              : '<div class="empty-state">指定期間・条件で「強い反応（未返信）」に該当する学校はありません。</div>'
          }
        </section>

        <!-- ③ 期間内に返信があった学校 -->
        <section class="report-section section-replied" aria-label="期間内に返信があった学校">
          <div class="section-head">
            <div class="section-title-group">
              <h2>③ 📩 期間内に返信があった学校 <span class="section-count-pill">${model.repliedList.length}校</span></h2>
              <p class="section-sub">期間内に受信したコーチからの返信（CRM連絡履歴・返信日時ベース）</p>
            </div>
            <div class="section-actions screen-only">
              <button type="button" id="toggle-replied-preview" class="btn btn-sm ${uiState.showRepliedPreview ? 'btn-primary' : ''}">
                👁️ 文面プレビュー
              </button>
              <button type="button" id="copy-replied-line" class="btn btn-sm btn-copy">
                📋 Withyou報告用テキストをコピー (LINE用)
              </button>
            </div>
          </div>

          <div id="replied-line-preview" class="line-preview-box screen-only" ${uiState.showRepliedPreview ? '' : 'hidden'}>
            <div class="line-preview-header">
              <span>LINE報告用テキストプレビュー（大学返信のご報告）</span>
            </div>
            <pre class="line-preview-text">${escapeHtml(repliedLineText)}</pre>
          </div>

          ${
            model.repliedList.length
              ? `<div class="table-wrap">
                  <table class="report-table">
                    <thead>
                      <tr>
                        <th>大学名・区分</th>
                        <th>返信日 (JST)</th>
                        <th>コーチ名・役職</th>
                        <th>返信の要旨</th>
                        <th>現在のCRMステータス</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${model.repliedList
                        .map(
                          (item) => `
                        <tr>
                          <td>
                            <div class="school-cell-title">${item.uni.fav ? '<span class="fav-star">★</span>' : ''}${renderSchoolName(item.uni.name, item.uni.reportSlug)}</div>
                            <div class="school-cell-meta">
                              <span class="badge ${divBadgeClass(item.uni.division)}">${escapeHtml(item.uni.division)}</span>
                              ${escapeHtml(item.uni.regionLabel)}
                            </div>
                          </td>
                          <td style="white-space:nowrap"><strong>${escapeHtml(item.replyDateText)}</strong></td>
                          <td>${escapeHtml(item.coachName)}</td>
                          <td>
                            <div><strong>${escapeHtml(item.summaryJa)}</strong></div>
                            ${item.summaryEn && item.summaryEn !== item.summaryJa ? `<div class="school-cell-meta">原文: ${escapeHtml(item.summaryEn)}</div>` : ''}
                          </td>
                          <td><span class="rank-badge rank-replied">${escapeHtml(item.crmStatus)}</span></td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
              : '<div class="empty-state">指定期間・条件で返信があった学校はありません。</div>'
          }
        </section>

        <!-- ⑤ 期間内「反応なし」・未返信の学校一覧 -->
        <section class="report-section section-no-reaction ${uiState.includeNoReactionInPrint ? 'include-in-print' : ''}" aria-label="期間内反応なし・未返信の学校一覧">
          <div class="page-break-indicator">──── Page Break（別ページ：反応なし・未返信一覧） ────</div>
          <div class="section-head">
            <div class="section-title-group">
              <h2>⑤ ⚪ 期間内「反応なし」・未返信の学校一覧 <span id="no-reaction-count-pill" class="section-count-pill">${model.noReactionList.length}校</span></h2>
              <p class="section-sub">期間内に送信記録があり、有効な反応がゼロ（または1分以内Botのみ）の学校</p>
            </div>
            <div class="section-actions screen-only">
              <label class="filter-checkbox">
                <input id="print-include-no-reaction" type="checkbox" ${uiState.includeNoReactionInPrint ? 'checked' : ''}>
                ✔ 印刷に含める
              </label>
              <button type="button" id="print-only-no-reaction" class="btn btn-sm">🖨️ この一覧のみ印刷</button>
              <button type="button" id="toggle-no-reaction-body" class="btn btn-sm">
                ${uiState.noReactionExpanded ? '▲ 折りたたむ' : '▼ 一覧を表示'}
              </button>
            </div>
          </div>

          <div class="collapsible-body" ${uiState.noReactionExpanded ? '' : 'hidden'}>
            ${
              model.noReactionList.length
                ? `<div class="section-filter-bar screen-only">
                    <input type="search" id="no-reaction-search" class="section-filter-input" value="${escapeHtml(uiState.noReactionSearch)}" placeholder="大学名・コーチ名・備考で検索…">
                    <select id="no-reaction-uni" class="section-filter-select" aria-label="大学を選択">
                      <option value="all" ${uiState.noReactionUniId === 'all' ? 'selected' : ''}>大学：すべて (${noReactionUniOptions.length}校)</option>
                      ${noReactionUniOptions
                        .map((item) => `<option value="${item.uni.id}" ${String(uiState.noReactionUniId) === String(item.uni.id) ? 'selected' : ''}>${escapeHtml(item.uni.name)}</option>`)
                        .join('')}
                    </select>
                    <select id="no-reaction-stage" class="section-filter-select" aria-label="送信段階で絞り込む">
                      <option value="all" ${uiState.noReactionStage === 'all' ? 'selected' : ''}>段階：すべて</option>
                      ${noReactionStages
                        .map((st) => `<option value="${escapeHtml(st)}" ${uiState.noReactionStage === st ? 'selected' : ''}>${escapeHtml(st)}</option>`)
                        .join('')}
                    </select>
                    <select id="no-reaction-min-days" class="section-filter-select" aria-label="経過日数で絞り込む">
                      <option value="0" ${Number(uiState.noReactionMinDays) === 0 ? 'selected' : ''}>経過日数：すべて</option>
                      <option value="3" ${Number(uiState.noReactionMinDays) === 3 ? 'selected' : ''}>3日以上経過</option>
                      <option value="7" ${Number(uiState.noReactionMinDays) === 7 ? 'selected' : ''}>7日以上経過</option>
                      <option value="14" ${Number(uiState.noReactionMinDays) === 14 ? 'selected' : ''}>14日以上経過</option>
                    </select>
                    <label class="filter-checkbox">
                      <input id="no-reaction-checked-only" type="checkbox" ${uiState.noReactionCheckedOnly ? 'checked' : ''}>
                      ✔ チェック校のみ (<span id="no-reaction-checked-count">${uiState.noReactionCheckedIds.size}</span>)
                    </label>
                    <button type="button" id="no-reaction-clear" class="btn btn-sm">条件クリア</button>
                    <span id="no-reaction-count-info" class="section-filter-info"></span>
                  </div>
                  <div id="no-reaction-table-wrap"></div>`
                : '<div class="empty-state">指定期間・条件で「反応なし・未返信」の学校はありません。</div>'
            }
          </div>
        </section>

        <!-- ④ 日別・時系列アクティビティログ -->
        <section class="report-section section-activity-log ${uiState.includeActivityLogInPrint ? 'include-in-print' : ''}" aria-label="日別・時系列アクティビティログ">
          <div class="page-break-indicator">──── Page Break（別ページ：日別・時系列アクティビティログ） ────</div>
          <div class="section-head">
            <div class="section-title-group">
              <h2>④ 📅 日別・時系列アクティビティログ <span id="activity-log-count-pill" class="section-count-pill">${model.activityLog.length}件</span></h2>
              <p class="section-sub">期間内の検知ログ（新しい順・1分以内Bot除外OFF時は機械的アクセスをグレー表示）</p>
            </div>
            <div class="section-actions screen-only">
              <label class="filter-checkbox">
                <input id="print-include-activity-log" type="checkbox" ${uiState.includeActivityLogInPrint ? 'checked' : ''}>
                ✔ 印刷に含める
              </label>
              <button type="button" id="print-only-activity-log" class="btn btn-sm">🖨️ このログのみ印刷</button>
              <button type="button" id="toggle-activity-log-body" class="btn btn-sm">
                ${uiState.activityLogExpanded ? '▲ 折りたたむ' : '▼ ログを表示'}
              </button>
            </div>
          </div>

          <div class="collapsible-body" ${uiState.activityLogExpanded ? '' : 'hidden'}>
            ${
              model.activityLog.length
                ? `<div class="section-filter-bar screen-only">
                    <input type="search" id="activity-log-search" class="section-filter-input" value="${escapeHtml(uiState.activityLogSearch)}" placeholder="大学名・コーチ・アクションで検索…">
                    <select id="activity-log-uni" class="section-filter-select" aria-label="大学を選択">
                      <option value="all" ${uiState.activityLogUniId === 'all' ? 'selected' : ''}>大学：すべて (${logUniOptions.length}校)</option>
                      ${logUniOptions
                        .map((u) => `<option value="${u.id}" ${String(uiState.activityLogUniId) === String(u.id) ? 'selected' : ''}>${escapeHtml(u.name)} (${u.count}件)</option>`)
                        .join('')}
                    </select>
                    <select id="activity-log-role" class="section-filter-select" aria-label="HC・ACで絞り込む">
                      <option value="all" ${uiState.activityLogRole === 'all' ? 'selected' : ''}>HC/AC：すべて</option>
                      <option value="hc" ${uiState.activityLogRole === 'hc' ? 'selected' : ''}>HCのみ</option>
                      <option value="ac" ${uiState.activityLogRole === 'ac' ? 'selected' : ''}>ACのみ</option>
                      <option value="shared" ${uiState.activityLogRole === 'shared' ? 'selected' : ''}>HC／AC（共有）</option>
                    </select>
                    <select id="activity-log-action" class="section-filter-select" aria-label="アクション種別で絞り込む">
                      <option value="all" ${uiState.activityLogAction === 'all' ? 'selected' : ''}>アクション種別：すべて</option>
                      ${logActions
                        .map((act) => `<option value="${escapeHtml(act)}" ${uiState.activityLogAction === act ? 'selected' : ''}>${escapeHtml(act)}</option>`)
                        .join('')}
                    </select>
                    <label class="filter-checkbox">
                      <input id="activity-log-checked-only" type="checkbox" ${uiState.activityLogCheckedOnly ? 'checked' : ''}>
                      ✔ チェック校のみ (<span id="activity-log-checked-count">${uiState.activityLogCheckedIds.size}</span>)
                    </label>
                    <button type="button" id="activity-log-clear" class="btn btn-sm">条件クリア</button>
                    <span id="activity-log-count-info" class="section-filter-info"></span>
                  </div>
                  <div id="activity-log-table-wrap"></div>`
                : '<div class="empty-state">指定期間・条件でのアクティビティログはありません。</div>'
            }
          </div>
        </section>
      </main>
    `;

    renderNoReactionTable(model);
    renderActivityLogTable(model);
    wireEvents(strongLineText, repliedLineText);
    applyBodyPrintPreviewState();
  }

  function renderNoReactionTable(model) {
    const wrap = document.getElementById('no-reaction-table-wrap');
    if (!wrap || !model) return;
    const filtered = filterNoReactionList(model.noReactionList, {
      query: uiState.noReactionSearch,
      uniId: uiState.noReactionUniId,
      stage: uiState.noReactionStage,
      minDays: uiState.noReactionMinDays,
      checkedOnly: uiState.noReactionCheckedOnly,
      checkedIds: uiState.noReactionCheckedIds,
    });

    const pill = document.getElementById('no-reaction-count-pill');
    if (pill) {
      pill.textContent =
        filtered.length === model.noReactionList.length
          ? `${model.noReactionList.length}校`
          : `${filtered.length} / ${model.noReactionList.length}校`;
    }
    const info = document.getElementById('no-reaction-count-info');
    if (info) info.textContent = `表示中 ${filtered.length}校 / 全${model.noReactionList.length}校`;
    const checkedCountEl = document.getElementById('no-reaction-checked-count');
    if (checkedCountEl) checkedCountEl.textContent = String(uiState.noReactionCheckedIds.size);

    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty-state">絞り込み条件に一致する学校はありません。</div>';
      return;
    }

    const allVisibleChecked = filtered.every((item) => uiState.noReactionCheckedIds.has(Number(item.uni.id)));

    wrap.innerHTML = `
      <div class="table-wrap">
        <table class="report-table">
          <thead>
            <tr>
              <th>
                <input id="no-reaction-select-all" type="checkbox" class="row-select-cb screen-only" ${allVisibleChecked ? 'checked' : ''} title="表示中の大学をすべて選択/解除">
                大学名・区分・地区
              </th>
              <th>送信日時 (JST)</th>
              <th>反応ゼロ経過日数</th>
              <th>宛先コーチ・役職</th>
              <th>備考・CRM状態</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (item) => `
              <tr>
                <td>
                  <div class="school-cell-title">
                    <input type="checkbox" class="row-select-cb screen-only" data-nr-uni-id="${item.uni.id}" ${uiState.noReactionCheckedIds.has(Number(item.uni.id)) ? 'checked' : ''} aria-label="${escapeHtml(item.uni.name)}を選択">
                    ${item.uni.fav ? '<span class="fav-star">★</span>' : ''}${renderSchoolName(item.uni.name, item.uni.reportSlug)}
                  </div>
                  <div class="school-cell-meta">
                    <span class="badge ${divBadgeClass(item.uni.division)}">${escapeHtml(item.uni.division)}</span>
                    ${escapeHtml(item.uni.regionLabel)}
                  </div>
                </td>
                <td style="white-space:nowrap">
                  <strong>${escapeHtml(item.sentText)}</strong>
                  <div class="school-cell-meta">${escapeHtml(item.sentStage)}</div>
                </td>
                <td style="white-space:nowrap">
                  <span class="days-badge ${item.zeroReactionDays >= 3 ? 'warn' : ''}">${item.zeroReactionDays}日経過</span>
                </td>
                <td>${escapeHtml(item.targetCoaches)}</td>
                <td>${escapeHtml(item.crmNote)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    const setMembership = (set, uid, add) => {
      if (add) {
        set.add(uid);
        return set;
      }
      return new Set(Array.from(set).filter((x) => x !== uid));
    };

    document.getElementById('no-reaction-select-all')?.addEventListener('change', (e) => {
      for (const item of filtered) {
        uiState.noReactionCheckedIds = setMembership(uiState.noReactionCheckedIds, Number(item.uni.id), e.target.checked);
      }
      renderNoReactionTable(model);
    });

    wrap.querySelectorAll('input[data-nr-uni-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        uiState.noReactionCheckedIds = setMembership(uiState.noReactionCheckedIds, Number(cb.dataset.nrUniId), cb.checked);
        if (uiState.noReactionCheckedOnly) renderNoReactionTable(model);
        else {
          const countEl = document.getElementById('no-reaction-checked-count');
          if (countEl) countEl.textContent = String(uiState.noReactionCheckedIds.size);
        }
      });
    });
  }

  function renderActivityLogTable(model) {
    const wrap = document.getElementById('activity-log-table-wrap');
    if (!wrap || !model) return;
    const filtered = filterActivityLog(model.activityLog, {
      query: uiState.activityLogSearch,
      uniId: uiState.activityLogUniId,
      role: uiState.activityLogRole,
      action: uiState.activityLogAction,
      checkedOnly: uiState.activityLogCheckedOnly,
      checkedIds: uiState.activityLogCheckedIds,
    });

    const pill = document.getElementById('activity-log-count-pill');
    if (pill) {
      pill.textContent =
        filtered.length === model.activityLog.length
          ? `${model.activityLog.length}件`
          : `${filtered.length} / ${model.activityLog.length}件`;
    }
    const info = document.getElementById('activity-log-count-info');
    if (info) info.textContent = `表示中 ${filtered.length}件 / 全${model.activityLog.length}件`;
    const checkedCountEl = document.getElementById('activity-log-checked-count');
    if (checkedCountEl) checkedCountEl.textContent = String(uiState.activityLogCheckedIds.size);

    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty-state">絞り込み条件に一致するアクティビティログはありません。</div>';
      return;
    }

    const visibleUniIds = Array.from(new Set(filtered.map((ev) => Number(ev.uniId))));
    const allVisibleChecked = visibleUniIds.length > 0 && visibleUniIds.every((uid) => uiState.activityLogCheckedIds.has(uid));

    wrap.innerHTML = `
      <div class="table-wrap">
        <table class="report-table">
          <thead>
            <tr>
              <th>日時 (JST)</th>
              <th>
                <input id="activity-log-select-all" type="checkbox" class="row-select-cb screen-only" ${allVisibleChecked ? 'checked' : ''} title="表示中の大学をすべて選択/解除">
                大学名・区分
              </th>
              <th>HC / AC</th>
              <th>アクション種別</th>
              <th>詳細内容（現地時刻・経過など）</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (ev) => `
              <tr class="${ev.isBot ? 'bot-row' : ''}">
                <td style="white-space:nowrap">${escapeHtml(formatJstShort(ev.tsMs))}</td>
                <td>
                  <input type="checkbox" class="row-select-cb screen-only" data-log-uni-id="${ev.uniId}" ${uiState.activityLogCheckedIds.has(Number(ev.uniId)) ? 'checked' : ''} aria-label="${escapeHtml(ev.universityName)}を選択">
                  <span class="school-cell-title">${ev.fav ? '<span class="fav-star">★</span>' : ''}${renderSchoolName(ev.universityName, ev.reportSlug)}</span>
                  <span class="badge ${divBadgeClass(ev.division)}">${escapeHtml(ev.division)}</span>
                </td>
                <td style="white-space:nowrap">
                  <span class="role-badge role-${escapeHtml(ev.actorRoleType || 'other')}">${escapeHtml(ev.actorRole || 'Coach')}</span>
                  ${ev.actorCoachNames ? `<div class="school-cell-meta">${escapeHtml(ev.actorCoachNames)}</div>` : ''}
                </td>
                <td>
                  ${
                    ev.isBot
                      ? `<span class="bot-badge">🤖 機械的開封 (${escapeHtml(ev.label)})</span>`
                      : `<strong>${escapeHtml(ev.label)}</strong>`
                  }
                </td>
                <td>
                  ${escapeHtml(ev.detail)}
                  ${ev.botReason ? ` · ${escapeHtml(ev.botReason)}` : ''}
                  ${ev.localTime ? ` · 現地 ${escapeHtml(ev.localTime.label)}${ev.localTime.isLateNight ? '（深夜帯）' : ''}` : ''}
                  ${Number.isFinite(ev.sentMs) ? ` · 送信後 ${escapeHtml(formatElapsedShort(ev.tsMs - ev.sentMs))}` : ''}
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    const setLogMembership = (set, uid, add) => {
      if (add) {
        set.add(uid);
        return set;
      }
      return new Set(Array.from(set).filter((x) => x !== uid));
    };

    document.getElementById('activity-log-select-all')?.addEventListener('change', (e) => {
      for (const uid of visibleUniIds) {
        uiState.activityLogCheckedIds = setLogMembership(uiState.activityLogCheckedIds, uid, e.target.checked);
      }
      renderActivityLogTable(model);
    });

    wrap.querySelectorAll('input[data-log-uni-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        uiState.activityLogCheckedIds = setLogMembership(uiState.activityLogCheckedIds, Number(cb.dataset.logUniId), cb.checked);
        // Sync all rows of the same university and update checked count
        renderActivityLogTable(model);
      });
    });
  }

  function wireEvents(strongLineText, repliedLineText) {
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset;
        const today = formatJstYmd(Date.now());
        uiState.activePreset = preset;
        if (preset === '7d') {
          uiState.startDate = shiftJstYmd(today, -6);
          uiState.endDate = today;
        } else if (preset === 'yearend') {
          uiState.startDate = '2026-12-14';
          uiState.endDate = '2026-12-21';
        } else if (preset === '30d') {
          uiState.startDate = shiftJstYmd(today, -29);
          uiState.endDate = today;
        }
        renderReport();
      });
    });

    document.getElementById('filter-start-date')?.addEventListener('change', (e) => {
      if (e.target.value) {
        uiState.startDate = e.target.value;
        uiState.activePreset = 'custom';
        renderReport();
      }
    });
    document.getElementById('filter-end-date')?.addEventListener('change', (e) => {
      if (e.target.value) {
        uiState.endDate = e.target.value;
        uiState.activePreset = 'custom';
        renderReport();
      }
    });
    document.getElementById('filter-region')?.addEventListener('change', (e) => {
      uiState.region = e.target.value;
      renderReport();
    });
    document.getElementById('filter-division')?.addEventListener('change', (e) => {
      uiState.division = e.target.value;
      renderReport();
    });
    document.getElementById('filter-fav-only')?.addEventListener('change', (e) => {
      uiState.favOnly = e.target.checked;
      renderReport();
    });
    document.getElementById('filter-exclude-bot')?.addEventListener('change', (e) => {
      uiState.excludeBotOpens = e.target.checked;
      renderReport();
    });

    document.getElementById('toggle-strong-preview')?.addEventListener('click', () => {
      uiState.showStrongPreview = !uiState.showStrongPreview;
      renderReport();
    });
    document.getElementById('copy-strong-line')?.addEventListener('click', () => {
      copyToClipboard(strongLineText, '強い反応（未返信）のWithyou報告テキストをコピーしました');
    });

    document.getElementById('toggle-replied-preview')?.addEventListener('click', () => {
      uiState.showRepliedPreview = !uiState.showRepliedPreview;
      renderReport();
    });
    document.getElementById('copy-replied-line')?.addEventListener('click', () => {
      copyToClipboard(repliedLineText, '大学返信のWithyou報告テキストをコピーしました');
    });

    document.getElementById('print-include-no-reaction')?.addEventListener('change', (e) => {
      uiState.includeNoReactionInPrint = e.target.checked;
      renderReport();
    });
    document.getElementById('toggle-no-reaction-body')?.addEventListener('click', () => {
      uiState.noReactionExpanded = !uiState.noReactionExpanded;
      renderReport();
    });
    document.getElementById('print-only-no-reaction')?.addEventListener('click', () => {
      triggerSingleSectionPrint('print-only-no-reaction');
    });

    document.getElementById('print-include-activity-log')?.addEventListener('change', (e) => {
      uiState.includeActivityLogInPrint = e.target.checked;
      renderReport();
    });
    document.getElementById('toggle-activity-log-body')?.addEventListener('click', () => {
      uiState.activityLogExpanded = !uiState.activityLogExpanded;
      renderReport();
    });
    document.getElementById('print-only-activity-log')?.addEventListener('click', () => {
      triggerSingleSectionPrint('print-only-activity-log');
    });

    document.getElementById('toggle-print-preview')?.addEventListener('click', () => {
      uiState.printPreviewMode = !uiState.printPreviewMode;
      renderReport();
    });
    document.getElementById('print-pdf-btn')?.addEventListener('click', () => {
      window.print();
    });

    // Section 5 (No-reaction) filters
    document.getElementById('no-reaction-search')?.addEventListener('input', (e) => {
      uiState.noReactionSearch = e.target.value;
      renderNoReactionTable(lastModel);
    });
    document.getElementById('no-reaction-uni')?.addEventListener('change', (e) => {
      uiState.noReactionUniId = e.target.value;
      renderNoReactionTable(lastModel);
    });
    document.getElementById('no-reaction-stage')?.addEventListener('change', (e) => {
      uiState.noReactionStage = e.target.value;
      renderNoReactionTable(lastModel);
    });
    document.getElementById('no-reaction-min-days')?.addEventListener('change', (e) => {
      uiState.noReactionMinDays = Number(e.target.value || 0);
      renderNoReactionTable(lastModel);
    });
    document.getElementById('no-reaction-checked-only')?.addEventListener('change', (e) => {
      uiState.noReactionCheckedOnly = e.target.checked;
      renderNoReactionTable(lastModel);
    });
    document.getElementById('no-reaction-clear')?.addEventListener('click', () => {
      uiState.noReactionSearch = '';
      uiState.noReactionUniId = 'all';
      uiState.noReactionStage = 'all';
      uiState.noReactionMinDays = 0;
      uiState.noReactionCheckedOnly = false;
      const searchEl = document.getElementById('no-reaction-search');
      if (searchEl) searchEl.value = '';
      const uniEl = document.getElementById('no-reaction-uni');
      if (uniEl) uniEl.value = 'all';
      const stEl = document.getElementById('no-reaction-stage');
      if (stEl) stEl.value = 'all';
      const mdEl = document.getElementById('no-reaction-min-days');
      if (mdEl) mdEl.value = '0';
      const coEl = document.getElementById('no-reaction-checked-only');
      if (coEl) coEl.checked = false;
      renderNoReactionTable(lastModel);
    });

    // Section 4 (Activity log) filters
    document.getElementById('activity-log-search')?.addEventListener('input', (e) => {
      uiState.activityLogSearch = e.target.value;
      renderActivityLogTable(lastModel);
    });
    document.getElementById('activity-log-uni')?.addEventListener('change', (e) => {
      uiState.activityLogUniId = e.target.value;
      renderActivityLogTable(lastModel);
    });
    document.getElementById('activity-log-role')?.addEventListener('change', (e) => {
      uiState.activityLogRole = e.target.value;
      renderActivityLogTable(lastModel);
    });
    document.getElementById('activity-log-action')?.addEventListener('change', (e) => {
      uiState.activityLogAction = e.target.value;
      renderActivityLogTable(lastModel);
    });
    document.getElementById('activity-log-checked-only')?.addEventListener('change', (e) => {
      uiState.activityLogCheckedOnly = e.target.checked;
      renderActivityLogTable(lastModel);
    });
    document.getElementById('activity-log-clear')?.addEventListener('click', () => {
      uiState.activityLogSearch = '';
      uiState.activityLogUniId = 'all';
      uiState.activityLogRole = 'all';
      uiState.activityLogAction = 'all';
      uiState.activityLogCheckedOnly = false;
      const searchEl = document.getElementById('activity-log-search');
      if (searchEl) searchEl.value = '';
      const uniEl = document.getElementById('activity-log-uni');
      if (uniEl) uniEl.value = 'all';
      const roleEl = document.getElementById('activity-log-role');
      if (roleEl) roleEl.value = 'all';
      const actEl = document.getElementById('activity-log-action');
      if (actEl) actEl.value = 'all';
      const coEl = document.getElementById('activity-log-checked-only');
      if (coEl) coEl.checked = false;
      renderActivityLogTable(lastModel);
    });
  }

  document.getElementById('preview-print-btn')?.addEventListener('click', () => {
    window.print();
  });
  document.getElementById('preview-exit-btn')?.addEventListener('click', () => {
    uiState.printPreviewMode = false;
    renderReport();
  });

  function clearSessionView() {
    loadEpoch++;
    rawData = null;
    if (appEl) {
      appEl.replaceChildren();
      appEl.hidden = true;
    }
    if (previewBannerEl) previewBannerEl.hidden = true;
    document.body.classList.remove('print-preview-mode');
    if (gateEl) gateEl.hidden = false;
    if (statusEl) statusEl.hidden = true;
  }

  async function loadAndRender(session) {
    const token = ++loadEpoch;
    if (gateEl) gateEl.hidden = true;
    if (appEl) appEl.hidden = true;
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = '送信・返信・反応データを読み込んでいます（読み取り専用）…';
    }
    try {
      const data = await fetchRawDataReadOnly(session.user.id);
      if (token !== loadEpoch) return;
      rawData = data;
      if (statusEl) statusEl.hidden = true;
      if (appEl) appEl.hidden = false;
      renderReport();
    } catch (err) {
      if (token !== loadEpoch) return;
      console.error('Reaction report read failed:', err);
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = 'データを読み込めませんでした。再読み込みするか、ログイン状態を確認してください。';
      }
    }
  }

  if (fixtureMode) {
    rawData = root.REACTION_REPORT_FIXTURE_DATA;
    if (statusEl) statusEl.hidden = true;
    if (appEl) appEl.hidden = false;
    renderReport();
    return;
  }

  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('login-submit');
      const errEl = document.getElementById('login-error');
      if (btn) btn.disabled = true;
      if (errEl) errEl.textContent = '';
      try {
        const email = document.getElementById('email')?.value.trim() || '';
        const password = document.getElementById('password')?.value || '';
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error && errEl) {
          errEl.textContent = 'ログインできませんでした。メールアドレス・パスワードを確認してください。';
        }
      } finally {
        const pw = document.getElementById('password');
        if (pw) pw.value = '';
        if (btn) btn.disabled = false;
      }
    });
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session) {
      clearSessionView();
    } else if (event === 'SIGNED_IN') {
      setTimeout(() => loadAndRender(session), 0);
    }
  });

  client.auth.getSession().then(({ data, error }) => {
    if (error || !data?.session) {
      clearSessionView();
    } else {
      loadAndRender(data.session);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
