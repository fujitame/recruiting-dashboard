const HUMAN_EVENTS = new Set([
  'engaged_3s',
  'scroll_50',
  'youtube_click',
  'resume_click',
  'contact_click',
]);

const ROLE_LABELS = {
  head_coach: 'HC',
  assistant_coach: 'AC',
  other: 'スタッフ',
};

const CONTACT_STATUS_LABELS = {
  not_contacted: '未連絡',
  draft_ready: '下書き準備済',
  contacted: '送信済（返信待ち）',
  follow_up_due: 'Follow-up予定',
  responded: '返信あり',
  no_response: '無返信終了',
  not_a_fit: '対象外',
  closed: 'クローズ',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function formatJstDate(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function formatJstDateTime(ms) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms)) + ' JST';
}

function formatRole(role) {
  return ROLE_LABELS[role] || role || 'コーチ';
}

function formatContactStatus(status) {
  return CONTACT_STATUS_LABELS[status] || status || '不明';
}

const US_TZ_LABELS = {
  'America/Los_Angeles': 'US/Los_Angeles',
  'America/New_York': 'US/New_York',
  'America/Chicago': 'US/Chicago',
  'America/Denver': 'US/Denver',
  'America/Phoenix': 'US/Phoenix',
  'Pacific/Honolulu': 'US/Honolulu',
  'America/Anchorage': 'US/Anchorage',
  'America/Detroit': 'US/Detroit',
  'America/Indiana/Indianapolis': 'US/Indianapolis',
  'Asia/Tokyo': 'JP/Tokyo',
};

function formatRegionLang(tz, lang) {
  const cleanTz = String(tz || '').trim();
  const cleanLang = String(lang || '').trim();
  const regionLabel = cleanTz ? (US_TZ_LABELS[cleanTz] || cleanTz) : '';
  const langShort = cleanLang ? cleanLang.split('-')[0].toLowerCase() : '';
  if (regionLabel && langShort) return `${regionLabel} (${langShort})`;
  if (regionLabel) return regionLabel;
  if (langShort) return `言語:${langShort}`;
  return '地域不明';
}

function formatReferrerLabel(referrers) {
  const list = Array.from(referrers || []).filter(Boolean);
  if (!list.length) return '直接';
  const host = String(list[0]).toLowerCase();
  if (host.includes('worksmobile.com')) return `LINE WORKS (${list[0]})`;
  if (host === 'mail.google.com') return 'Gmail (mail.google.com)';
  if (host.includes('outlook.') || host === 'mail.live.com') return `Outlook (${list[0]})`;
  if (host.includes('instagram.com')) return `Instagram (${list[0]})`;
  if (host === 't.co' || host.endsWith('x.com') || host.endsWith('twitter.com')) return `X (${list[0]})`;
  if (host.includes('google.')) return `Google (${list[0]})`;
  if (host === 'fujitame.github.io') return 'サイト内遷移 (fujitame.github.io)';
  return list[0];
}

function formatDeviceLabel(ua) {
  const s = String(ua || '');
  if (!s) return '端末不明';
  if (/iPhone/i.test(s)) return 'iPhone';
  if (/iPad/i.test(s)) return 'iPad';
  if (/Android/i.test(s)) return /Chrome|CriOS/i.test(s) ? 'Android/Chrome' : 'Android';
  if (/Macintosh|Mac OS X/i.test(s)) {
    if (/Edg\//i.test(s)) return 'Mac/Edge';
    if (/Chrome\//i.test(s)) return 'Mac/Chrome';
    if (/Firefox\//i.test(s)) return 'Mac/Firefox';
    if (/Safari\//i.test(s)) return 'Mac/Safari';
    return 'Mac';
  }
  if (/Windows/i.test(s)) {
    if (/Edg\//i.test(s)) return 'Windows/Edge';
    if (/Chrome\//i.test(s)) return 'Windows/Chrome';
    if (/Firefox\//i.test(s)) return 'Windows/Firefox';
    return 'Windows';
  }
  if (/Linux/i.test(s)) return /Chrome\//i.test(s) ? 'Linux/Chrome' : 'Linux';
  return '端末不明';
}

function directSessionClues(s) {
  const regionLang = formatRegionLang(s.client_timezone, s.client_language);
  const referrerLabel = formatReferrerLabel(s.referrers);
  const deviceLabel = formatDeviceLabel(s.user_agent);
  return {
    regionLang,
    referrerLabel,
    deviceLabel,
    summary: `${regionLang} / ${referrerLabel} / ${deviceLabel}`,
  };
}

function isTestEvent(ev, universitiesById) {
  if (ev.university_id != null) {
    const uni = universitiesById.get(Number(ev.university_id));
    if (uni?.is_test === true) return true;
  }
  if (/^(?:e2e_|test_|selftest_)/i.test(String(ev.session_id || ''))) return true;
  if (/^(?:e2e_test|test)$/i.test(String(ev.utm_source || ''))) return true;
  return false;
}

function groupSessions(events, universitiesById) {
  const map = new Map();
  for (const ev of events) {
    if (!ev || !ev.session_id || isTestEvent(ev, universitiesById)) continue;
    const createdMs = new Date(ev.created_at).getTime();
    if (!Number.isFinite(createdMs)) continue;

    let sess = map.get(ev.session_id);
    if (!sess) {
      sess = {
        session_id: ev.session_id,
        tracking_token: ev.tracking_token || null,
        university_id: ev.university_id != null ? Number(ev.university_id) : null,
        contact_id: ev.contact_id || null,
        campaign_delivery_id: ev.campaign_delivery_id || null,
        first_at: createdMs,
        last_at: createdMs,
        dwell_ms: 0,
        youtube_clicks: [],
        resume_clicks: [],
        contact_clicks: [],
        has_engaged_3s: false,
        has_scroll_50: false,
        flagged_human: false,
        referrers: new Set(),
        user_agent: ev.user_agent || '',
        client_timezone: ev.client_timezone || '',
        client_language: ev.client_language || '',
      };
      map.set(ev.session_id, sess);
    }

    if (createdMs < sess.first_at) sess.first_at = createdMs;
    if (createdMs > sess.last_at) sess.last_at = createdMs;
    if (!sess.tracking_token && ev.tracking_token) sess.tracking_token = ev.tracking_token;
    if (sess.university_id == null && ev.university_id != null) sess.university_id = Number(ev.university_id);
    if (!sess.contact_id && ev.contact_id) sess.contact_id = ev.contact_id;
    if (!sess.campaign_delivery_id && ev.campaign_delivery_id) sess.campaign_delivery_id = ev.campaign_delivery_id;
    if (!sess.user_agent && ev.user_agent) sess.user_agent = ev.user_agent;
    if (!sess.client_timezone && ev.client_timezone) sess.client_timezone = ev.client_timezone;
    if (!sess.client_language && ev.client_language) sess.client_language = ev.client_language;
    if (typeof ev.dwell_ms === 'number' && Number.isFinite(ev.dwell_ms) && ev.dwell_ms > sess.dwell_ms) {
      sess.dwell_ms = ev.dwell_ms;
    }
    if (ev.is_likely_human === true) sess.flagged_human = true;
    if (ev.referrer) {
      try {
        const u = new URL(ev.referrer);
        sess.referrers.add(u.hostname || ev.referrer);
      } catch {
        sess.referrers.add(String(ev.referrer).slice(0, 80));
      }
    }

    const clickItem = {
      type: ev.event_type,
      label: ev.target_label || ev.event_type,
      url: ev.target_url || '',
    };
    if (ev.event_type === 'engaged_3s') sess.has_engaged_3s = true;
    else if (ev.event_type === 'scroll_50') sess.has_scroll_50 = true;
    else if (ev.event_type === 'youtube_click') sess.youtube_clicks.push(clickItem);
    else if (ev.event_type === 'resume_click') sess.resume_clicks.push(clickItem);
    else if (ev.event_type === 'contact_click') sess.contact_clicks.push(clickItem);
  }

  for (const sess of map.values()) {
    sess.is_human = Boolean(
      sess.has_engaged_3s ||
      sess.has_scroll_50 ||
      sess.youtube_clicks.length > 0 ||
      sess.resume_clicks.length > 0 ||
      sess.contact_clicks.length > 0 ||
      sess.dwell_ms >= 3000 ||
      sess.flagged_human
    );
  }
  return Array.from(map.values());
}

function summarizeActions(sessions) {
  const parts = [];
  const yt = sessions.reduce((n, s) => n + s.youtube_clicks.length, 0);
  const res = sessions.reduce((n, s) => n + s.resume_clicks.length, 0);
  const con = sessions.reduce((n, s) => n + s.contact_clicks.length, 0);
  const sc = sessions.some((s) => s.has_scroll_50);
  if (yt > 0) parts.push(`YouTube(${yt})`);
  if (res > 0) parts.push(`Resume(${res})`);
  if (con > 0) parts.push(`Contact(${con})`);
  if (sc) parts.push('50%スクロール');
  return parts.length ? parts.join(' / ') : 'ページ閲覧(3秒以上)';
}

function collectClickLabels(sessions) {
  const labels = [];
  const seen = new Set();
  for (const s of sessions) {
    for (const c of [...s.youtube_clicks, ...s.resume_clicks, ...s.contact_clicks]) {
      const text = `${c.type === 'youtube_click' ? 'YouTube' : c.type === 'resume_click' ? 'Resume' : 'Contact'}: ${c.label}`;
      if (!seen.has(text)) {
        seen.add(text);
        labels.push(text);
      }
    }
  }
  return labels;
}

export function buildProfileDailyReport({
  events7d = [],
  universitiesById = new Map(),
  contactsById = new Map(),
  now = new Date(),
  isTest = false,
}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  const cutoff24h = nowMs - 24 * 3600 * 1000;
  const cutoff7d = nowMs - 7 * 24 * 3600 * 1000;
  const jstDate = formatJstDate(nowDate);

  const allSessions = groupSessions(events7d, universitiesById)
    .filter((s) => s.last_at >= cutoff7d && s.last_at <= nowMs + 60_000);

  const sessions7dHuman = allSessions.filter((s) => s.is_human);
  const sessions24h = allSessions.filter((s) => s.last_at >= cutoff24h);
  const human24h = sessions24h.filter((s) => s.is_human);
  const scanner24h = sessions24h.filter((s) => !s.is_human);

  const schoolVisits7d = new Map();
  const coachVisits7d = new Map();
  for (const s of sessions7dHuman) {
    if (s.university_id != null) {
      schoolVisits7d.set(s.university_id, (schoolVisits7d.get(s.university_id) || 0) + 1);
    }
    if (s.contact_id) {
      coachVisits7d.set(s.contact_id, (coachVisits7d.get(s.contact_id) || 0) + 1);
    }
  }

  const uniqueSchools24h = new Set(human24h.filter((s) => s.university_id != null).map((s) => s.university_id));
  const youtube24h = human24h.reduce((n, s) => n + s.youtube_clicks.length, 0);
  const resume24h = human24h.reduce((n, s) => n + s.resume_clicks.length, 0);
  const contact24h = human24h.reduce((n, s) => n + s.contact_clicks.length, 0);
  const avgDwellSec24h = human24h.length
    ? Math.round(human24h.reduce((n, s) => n + s.dwell_ms, 0) / human24h.length / 1000)
    : 0;

  const uniqueSchools7d = new Set(sessions7dHuman.filter((s) => s.university_id != null).map((s) => s.university_id));
  const youtube7d = sessions7dHuman.reduce((n, s) => n + s.youtube_clicks.length, 0);
  const resume7d = sessions7dHuman.reduce((n, s) => n + s.resume_clicks.length, 0);

  const summary_24h = {
    human_sessions: human24h.length,
    scanner_sessions: scanner24h.length,
    unique_schools: uniqueSchools24h.size,
    youtube_clicks: youtube24h,
    resume_clicks: resume24h,
    contact_clicks: contact24h,
    avg_dwell_sec: avgDwellSec24h,
  };

  const summary_7d = {
    human_sessions: sessions7dHuman.length,
    unique_schools: uniqueSchools7d.size,
    youtube_clicks: youtube7d,
    resume_clicks: resume7d,
  };

  // Group 24h attributed human sessions by school + contact
  const attributedGroups = new Map();
  const directHuman24h = [];

  for (const s of human24h) {
    if (s.university_id == null) {
      directHuman24h.push(s);
      continue;
    }
    const key = `${s.university_id}:${s.contact_id || 'unknown'}`;
    let g = attributedGroups.get(key);
    if (!g) {
      const uni = universitiesById.get(s.university_id);
      const contact = s.contact_id ? contactsById.get(s.contact_id) : null;
      g = {
        key,
        university_id: s.university_id,
        school_name: uni?.name || `School #${s.university_id}`,
        contact_id: s.contact_id,
        coach_name: contact?.coach_name || '担当未特定',
        coach_role: contact ? formatRole(contact.coach_role) : '—',
        contact_status: contact ? formatContactStatus(contact.contact_status) : '—',
        sessions: [],
        max_dwell_ms: 0,
        last_at: 0,
        youtube_clicks: 0,
        resume_clicks: 0,
        contact_clicks: 0,
      };
      attributedGroups.set(key, g);
    }
    g.sessions.push(s);
    if (s.dwell_ms > g.max_dwell_ms) g.max_dwell_ms = s.dwell_ms;
    if (s.last_at > g.last_at) g.last_at = s.last_at;
    g.youtube_clicks += s.youtube_clicks.length;
    g.resume_clicks += s.resume_clicks.length;
    g.contact_clicks += s.contact_clicks.length;
  }

  const attributedRows = Array.from(attributedGroups.values()).map((g) => {
    const visits7d = g.contact_id
      ? (coachVisits7d.get(g.contact_id) || g.sessions.length)
      : (schoolVisits7d.get(g.university_id) || g.sessions.length);
    const schoolTotal7d = schoolVisits7d.get(g.university_id) || g.sessions.length;
    const isRevisit = visits7d >= 2 || schoolTotal7d >= 2;
    const reasons = [];
    if (g.youtube_clicks > 0) reasons.push(`YouTube×${g.youtube_clicks}`);
    if (g.resume_clicks > 0) reasons.push(`Resume×${g.resume_clicks}`);
    if (g.max_dwell_ms >= 30_000) reasons.push(`長時間滞在(${Math.round(g.max_dwell_ms / 1000)}秒)`);
    if (isRevisit) reasons.push(`再訪(7日計${Math.max(visits7d, schoolTotal7d)}回)`);
    return {
      ...g,
      dwell_sec: Math.round(g.max_dwell_ms / 1000),
      actions_label: summarizeActions(g.sessions),
      click_labels: collectClickLabels(g.sessions),
      last_at_jst: formatJstDateTime(g.last_at),
      visits_24h: g.sessions.length,
      visits_7d: Math.max(visits7d, schoolTotal7d),
      is_revisit: isRevisit,
      hot_reasons: reasons,
      is_hot: reasons.length > 0,
      hot_score: (g.youtube_clicks * 100) + (g.resume_clicks * 80) + (g.max_dwell_ms >= 30_000 ? 40 : 0) + (isRevisit ? 20 : 0),
    };
  });

  attributedRows.sort((a, b) => (b.hot_score - a.hot_score) || (b.last_at - a.last_at));
  const hotRows = attributedRows.filter((r) => r.is_hot);

  // Direct / unattributed 24h details
  const directRefs = new Map();
  for (const s of directHuman24h) {
    for (const ref of s.referrers) {
      directRefs.set(ref, (directRefs.get(ref) || 0) + 1);
    }
  }
  const topReferrers = Array.from(directRefs.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([host, cnt]) => `${host} (${cnt})`);
  const directClickLabels = collectClickLabels(directHuman24h);
  const directSorted24h = [...directHuman24h].sort((a, b) => b.last_at - a.last_at);
  const directHotSessions = directSorted24h.filter((s) => s.youtube_clicks.length > 0 || s.resume_clicks.length > 0 || s.dwell_ms >= 30_000);

  const subject = `${isTest ? '[TEST] ' : ''}[Profile Daily Report] ${jstDate}（実閲覧 ${summary_24h.unique_schools}校 / 動画 ${summary_24h.youtube_clicks}件）`;

  // Plain text build
  const lines = [];
  lines.push(`${isTest ? '[TEST] ' : ''}Akihiro Recruiting Profile 日次レポート (${jstDate} 08:00 JST)`);
  lines.push(`集計対象：直近24時間 (${formatJstDateTime(cutoff24h)} 〜 ${formatJstDateTime(nowMs)})`);
  lines.push('');
  lines.push('=== 1. 本日のサマリー（直近24時間） ===');
  if (summary_24h.human_sessions === 0) {
    lines.push('本日の実閲覧（人間アクセス）は 0件 でした（配信・計測は正常稼働中）。');
  }
  lines.push(`- 実閲覧セッション: ${summary_24h.human_sessions}件（スキャナ／Bot疑い除外: ${summary_24h.scanner_sessions}件）`);
  lines.push(`- ユニーク校数: ${summary_24h.unique_schools}校`);
  lines.push(`- YouTubeクリック: ${summary_24h.youtube_clicks}件 / Resumeクリック: ${summary_24h.resume_clicks}件 / 連絡先クリック: ${summary_24h.contact_clicks}件`);
  lines.push(`- 平均滞在時間: ${summary_24h.avg_dwell_sec}秒`);
  lines.push(`[比較: 直近7日間累計] 実閲覧 ${summary_7d.human_sessions}件 / ユニーク ${summary_7d.unique_schools}校 / YouTube ${summary_7d.youtube_clicks}件 / Resume ${summary_7d.resume_clicks}件`);
  lines.push('');
  lines.push('=== 2. 高温度ハイライト（優先チェック対象） ===');
  if (!hotRows.length && !directHotSessions.length) {
    lines.push('該当なし（YouTube・Resumeクリック、30秒以上滞在、再訪なし）');
  } else {
    for (const r of hotRows) {
      const clicked = r.click_labels.length ? r.click_labels.join(', ') : r.actions_label;
      lines.push(`★ ${r.school_name} | ${r.coach_name} (${r.coach_role}) | 滞在 ${r.dwell_sec}秒 | 操作: ${clicked} | 最終: ${r.last_at_jst} | CRM: ${r.contact_status} [${r.hot_reasons.join(', ')}]`);
    }
    for (const s of directHotSessions) {
      const clicked = collectClickLabels([s]).join(', ') || summarizeActions([s]);
      const clues = directSessionClues(s);
      lines.push(`★ 直接/未紐づけ [${clues.summary}] | 滞在 ${Math.round(s.dwell_ms / 1000)}秒 | 操作: ${clicked} | 最終: ${formatJstDateTime(s.last_at)}`);
    }
  }
  lines.push('');
  lines.push('=== 3. 学校・HC/AC別 実閲覧一覧（直近24時間） ===');
  if (!attributedRows.length) {
    lines.push('トークン紐づけ済みの実閲覧はありません。');
  } else {
    for (const r of attributedRows) {
      lines.push(`- ${r.school_name} / ${r.coach_name} (${r.coach_role}) | ${r.last_at_jst} | 滞在 ${r.dwell_sec}秒 | ${r.actions_label} | 24h ${r.visits_24h}回 (7日計 ${r.visits_7d}回) | CRM: ${r.contact_status}`);
    }
  }
  lines.push('');
  lines.push('=== 4. 直接アクセス・その他（トークン未紐づけ） ===');
  lines.push(`- 実閲覧件数: ${directHuman24h.length}件`);
  lines.push(`- 主なリファラー: ${topReferrers.length ? topReferrers.join(', ') : '直接流入（リファラーなし）'}`);
  lines.push(`- クリックされたリンク: ${directClickLabels.length ? directClickLabels.join(', ') : 'なし'}`);
  if (directSorted24h.length) {
    for (const s of directSorted24h) {
      const clues = directSessionClues(s);
      const clicked = collectClickLabels([s]).join(', ') || summarizeActions([s]);
      lines.push(`  • ${formatJstDateTime(s.last_at)} | ${clues.regionLang} | 流入: ${clues.referrerLabel} | 端末: ${clues.deviceLabel} | 滞在 ${Math.round(s.dwell_ms / 1000)}秒 | ${clicked}`);
    }
  }

  const plain = lines.join('\n');

  // HTML build (30-second scannable layout)
  const hotHtmlRows = [
    ...hotRows.map((r) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;">${escapeHtml(r.school_name)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(r.coach_name)} <span style="color:#64748b;font-size:12px;">(${escapeHtml(r.coach_role)})</span></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${r.dwell_sec}秒</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(r.click_labels.join(', ') || r.actions_label)}<br><span style="color:#b45309;font-size:11px;font-weight:600;">${escapeHtml(r.hot_reasons.join(' / '))}</span></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;font-size:12px;">${escapeHtml(r.last_at_jst)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;">${escapeHtml(r.contact_status)}</td>
      </tr>`),
    ...directHotSessions.map((s) => {
      const clues = directSessionClues(s);
      return `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;"><strong>直接/未紐づけ</strong><br><span style="font-size:11px;color:#0f172a;">${escapeHtml(clues.regionLang)}</span></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;">${escapeHtml(clues.referrerLabel)}<br><span style="color:#64748b;font-size:11px;">${escapeHtml(clues.deviceLabel)}</span></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${Math.round(s.dwell_ms / 1000)}秒</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(collectClickLabels([s]).join(', ') || summarizeActions([s]))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;font-size:12px;">${escapeHtml(formatJstDateTime(s.last_at))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;">—</td>
      </tr>`;
    }),
  ].join('');

  const schoolHtmlRows = attributedRows.map((r) => `
    <tr>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;">${escapeHtml(r.school_name)}</td>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(r.coach_name)} (${escapeHtml(r.coach_role)})</td>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;font-size:12px;">${escapeHtml(r.last_at_jst)}</td>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${r.dwell_sec}秒</td>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(r.actions_label)}</td>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${r.visits_24h}回 <span style="color:#64748b;font-size:11px;">(7日:${r.visits_7d}回)</span></td>
      <td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;">${escapeHtml(r.contact_status)}</td>
    </tr>`).join('');

  const html = `<!doctype html>
<html lang="ja">
<body style="margin:0;padding:16px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#1e293b;line-height:1.5;">
  <div style="max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
    <div style="background:#0f172a;color:#ffffff;padding:16px 20px;">
      <div style="font-size:12px;color:#94a3b8;font-weight:600;">AKIHIRO RECRUITING PROFILE · DAILY ANALYTICS</div>
      <h1 style="margin:4px 0 0;font-size:18px;">${isTest ? '[TEST] ' : ''}${escapeHtml(jstDate)} 日次アクセスレポート（08:00 JST）</h1>
      <div style="margin-top:4px;font-size:12px;color:#cbd5e1;">直近24時間：${escapeHtml(formatJstDateTime(cutoff24h))} 〜 ${escapeHtml(formatJstDateTime(nowMs))}</div>
    </div>

    <div style="padding:18px 20px;">
      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;border-left:4px solid #2563eb;padding-left:8px;">1. 本日のサマリー（直近24時間）</h2>
      ${summary_24h.human_sessions === 0 ? '<p style="margin:0 0 10px;padding:8px 12px;background:#f1f5f9;border-radius:6px;font-size:13px;color:#334155;">本日の実閲覧（人間アクセス）は <strong>0件</strong> でした（計測ジョブは正常稼働中）。</p>' : ''}
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px;">
        <tr>
          <td style="padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;"><strong>実閲覧</strong><br><span style="font-size:18px;font-weight:700;color:#0f172a;">${summary_24h.human_sessions}</span> 件<br><span style="font-size:11px;color:#64748b;">Bot疑い除外: ${summary_24h.scanner_sessions}件</span></td>
          <td style="padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;"><strong>ユニーク校</strong><br><span style="font-size:18px;font-weight:700;color:#0f172a;">${summary_24h.unique_schools}</span> 校</td>
          <td style="padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;"><strong>YouTube / Resume</strong><br><span style="font-size:18px;font-weight:700;color:#dc2626;">${summary_24h.youtube_clicks}</span> / <span style="font-size:18px;font-weight:700;color:#2563eb;">${summary_24h.resume_clicks}</span> 件<br><span style="font-size:11px;color:#64748b;">連絡先クリック: ${summary_24h.contact_clicks}件</span></td>
          <td style="padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;"><strong>平均滞在時間</strong><br><span style="font-size:18px;font-weight:700;color:#0f172a;">${summary_24h.avg_dwell_sec}</span> 秒</td>
        </tr>
      </table>
      <div style="font-size:12px;color:#475569;margin-bottom:18px;">
        <strong>直近7日間累計：</strong> 実閲覧 ${summary_7d.human_sessions}件 ／ ユニーク ${summary_7d.unique_schools}校 ／ YouTube ${summary_7d.youtube_clicks}件 ／ Resume ${summary_7d.resume_clicks}件
      </div>

      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;border-left:4px solid #f59e0b;padding-left:8px;">2. 高温度ハイライト（優先チェック対象）</h2>
      ${hotHtmlRows ? `
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
        <thead>
          <tr style="background:#fffbeb;text-align:left;font-size:12px;color:#92400e;">
            <th style="padding:7px 10px;border-bottom:2px solid #fde68a;">学校名</th>
            <th style="padding:7px 10px;border-bottom:2px solid #fde68a;">コーチ</th>
            <th style="padding:7px 10px;border-bottom:2px solid #fde68a;">滞在</th>
            <th style="padding:7px 10px;border-bottom:2px solid #fde68a;">押下リンク・理由</th>
            <th style="padding:7px 10px;border-bottom:2px solid #fde68a;">最終時刻</th>
            <th style="padding:7px 10px;border-bottom:2px solid #fde68a;">CRMステータス</th>
          </tr>
        </thead>
        <tbody>${hotHtmlRows}</tbody>
      </table>` : '<p style="margin:0 0 18px;font-size:13px;color:#64748b;">該当なし（YouTube・Resumeクリック、30秒以上滞在、再訪なし）</p>'}

      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;border-left:4px solid #0d9488;padding-left:8px;">3. 学校・HC/AC別 実閲覧一覧（直近24時間）</h2>
      ${schoolHtmlRows ? `
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;font-size:12px;color:#334155;">
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">学校名</th>
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">コーチ</th>
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">最新時刻</th>
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">滞在</th>
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">アクション</th>
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">回数</th>
            <th style="padding:7px 10px;border-bottom:2px solid #cbd5e1;">CRM</th>
          </tr>
        </thead>
        <tbody>${schoolHtmlRows}</tbody>
      </table>` : '<p style="margin:0 0 18px;font-size:13px;color:#64748b;">トークン紐づけ済みの実閲覧はありません。</p>'}

      <h2 style="margin:0 0 10px;font-size:15px;color:#0f172a;border-left:4px solid #64748b;padding-left:8px;">4. 直接アクセス・その他（トークン未紐づけ）</h2>
      <ul style="margin:0 0 10px;padding-left:18px;font-size:13px;color:#334155;">
        <li>実閲覧件数：<strong>${directHuman24h.length}件</strong></li>
        <li>主なリファラー：${escapeHtml(topReferrers.length ? topReferrers.join(', ') : '直接流入（リファラーなし）')}</li>
        <li>クリックされたリンク：${escapeHtml(directClickLabels.length ? directClickLabels.join(', ') : 'なし')}</li>
      </ul>
      ${directSorted24h.length ? `
      <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;font-size:11.5px;color:#334155;">
            <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">時刻</th>
            <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">地域・言語</th>
            <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">流入元</th>
            <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">端末</th>
            <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">滞在</th>
            <th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;">アクション</th>
          </tr>
        </thead>
        <tbody>${directSorted24h.map((s) => {
          const clues = directSessionClues(s);
          const clicked = collectClickLabels([s]).join(', ') || summarizeActions([s]);
          return `
          <tr>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${escapeHtml(formatJstDateTime(s.last_at))}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${escapeHtml(clues.regionLang)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(clues.referrerLabel)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${escapeHtml(clues.deviceLabel)}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${Math.round(s.dwell_ms / 1000)}秒</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(clicked)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>` : ''}
    </div>
  </div>
</body>
</html>`;

  return {
    jstDate,
    subject,
    plain,
    html,
    summary_24h,
    summary_7d,
    hot_count: hotRows.length + directHotSessions.length,
    attributed_count: attributedRows.length,
    direct_count: directHuman24h.length,
  };
}
