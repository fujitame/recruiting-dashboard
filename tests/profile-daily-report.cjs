const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

// Load ESM module via vm-friendly export transform (works without package.json type=module)
const src = fs
  .readFileSync(path.resolve(__dirname, '../supabase/functions/_shared/profile-daily-report.js'), 'utf8')
  .replace(/export function buildProfileDailyReport/, 'function buildProfileDailyReport') +
  '\nmodule.exports = { buildProfileDailyReport };';

const mod = { exports: {} };
const fn = new vm.Script(src, { filename: 'profile-daily-report.js' });
const ctx = vm.createContext({ module: mod, exports: mod.exports, Intl, Date, Map, Set, URL, Math, Number, String, Array, Boolean });
fn.runInContext(ctx);
const { buildProfileDailyReport } = mod.exports;

const now = new Date('2026-12-09T23:00:00Z'); // 2026-12-10 08:00 JST

// 1. 0-visit day still emits clean summary + 7d totals
const zeroReport = buildProfileDailyReport({
  events7d: [],
  universitiesById: new Map(),
  contactsById: new Map(),
  now,
  isTest: false,
});
assert.equal(zeroReport.subject, '[Profile Daily Report] 2026-12-10（実閲覧 0校 / 動画 0件）');
assert.match(zeroReport.plain, /実閲覧（人間アクセス）は 0件/);
assert.match(zeroReport.html, /0件/);

// 2. Full scenario: bot scanner, test school exclusion, hot highlight (youtube + revisit + >=30s), direct visit
const universitiesById = new Map([
  [174, { id: 174, name: 'SNHU', is_test: false }],
  [175, { id: 175, name: 'Point Park University', is_test: false }],
  [900, { id: 900, name: 'TEST University Alpha', is_test: true }],
]);
const contactsById = new Map([
  ['c1', { id: 'c1', university_id: 174, coach_name: 'Josh Taylor', coach_role: 'head_coach', contact_status: 'contacted' }],
  ['c2', { id: 'c2', university_id: 175, coach_name: 'Cameron Williams', coach_role: 'head_coach', contact_status: 'not_contacted' }],
]);

const events7d = [
  // Prior day SNHU visit (creates 7d revisit signal for c1)
  { created_at: '2026-12-07T15:00:00Z', session_id: 's_snhu_old', university_id: 174, contact_id: 'c1', event_type: 'engaged_3s', dwell_ms: 8000, is_likely_human: true },
  // Today SNHU human revisit + YouTube + Resume click + 45s dwell
  { created_at: '2026-12-09T14:00:00Z', session_id: 's_snhu_new', tracking_token: 't1', university_id: 174, contact_id: 'c1', event_type: 'page_view', dwell_ms: 0, is_likely_human: false },
  { created_at: '2026-12-09T14:00:03Z', session_id: 's_snhu_new', tracking_token: 't1', university_id: 174, contact_id: 'c1', event_type: 'engaged_3s', dwell_ms: 3000, is_likely_human: true },
  { created_at: '2026-12-09T14:00:15Z', session_id: 's_snhu_new', tracking_token: 't1', university_id: 174, contact_id: 'c1', event_type: 'youtube_click', target_label: 'youtube_primary', target_url: 'https://youtu.be/kG2G7fUz1SI', dwell_ms: 15000, is_likely_human: true },
  { created_at: '2026-12-09T14:00:45Z', session_id: 's_snhu_new', tracking_token: 't1', university_id: 174, contact_id: 'c1', event_type: 'page_leave', dwell_ms: 45000, is_likely_human: true },
  // Today Point Park human 10s visit (not hot, should appear in Section 3 only)
  { created_at: '2026-12-09T16:00:00Z', session_id: 's_ppu', tracking_token: 't2', university_id: 175, contact_id: 'c2', event_type: 'engaged_3s', dwell_ms: 10000, is_likely_human: true },
  // Today scanner/bot single page_view (should be counted in scanner_sessions only)
  { created_at: '2026-12-09T17:00:00Z', session_id: 's_bot', tracking_token: 't3', university_id: 175, contact_id: 'c2', event_type: 'page_view', dwell_ms: 0, is_likely_human: false },
  // Today direct human visits (no token) with region/lang, referrer & UA clues
  { created_at: '2026-12-09T18:00:00Z', session_id: 's_direct', tracking_token: null, university_id: null, contact_id: null, event_type: 'resume_click', target_label: 'Download Resume', target_url: 'https://fujitame.github.io/profile/Akihiro_Fujikawa_Resume.pdf', dwell_ms: 12000, referrer: 'https://www.instagram.com/', user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', client_timezone: 'America/Los_Angeles', client_language: 'en-US', is_likely_human: true },
  { created_at: '2026-12-09T18:10:00Z', session_id: 's_direct_works', tracking_token: null, university_id: null, contact_id: null, event_type: 'engaged_3s', dwell_ms: 42000, referrer: 'https://talk.worksmobile.com/', user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', client_timezone: 'Asia/Tokyo', client_language: 'ja', is_likely_human: true },
  { created_at: '2026-12-09T18:20:00Z', session_id: 's_direct_gmail', tracking_token: null, university_id: null, contact_id: null, event_type: 'engaged_3s', dwell_ms: 8000, referrer: 'https://mail.google.com/', user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', client_timezone: 'America/New_York', client_language: 'en', is_likely_human: true },
  { created_at: '2026-12-09T18:30:00Z', session_id: 's_direct_plain', tracking_token: null, university_id: null, contact_id: null, event_type: 'engaged_3s', dwell_ms: 5000, is_likely_human: true },
  // Test school event (must be excluded)
  { created_at: '2026-12-09T19:00:00Z', session_id: 's_test_uni', tracking_token: 't900', university_id: 900, contact_id: null, event_type: 'youtube_click', dwell_ms: 50000, is_likely_human: true },
  // e2e_ prefix session (must be excluded)
  { created_at: '2026-12-09T19:05:00Z', session_id: 'e2e_12345', event_type: 'engaged_3s', dwell_ms: 10000, is_likely_human: true },
];

const r = buildProfileDailyReport({ events7d, universitiesById, contactsById, now, isTest: true });
assert.equal(r.subject, '[TEST] [Profile Daily Report] 2026-12-10（実閲覧 2校 / 動画 1件）');
assert.deepEqual(JSON.parse(JSON.stringify(r.summary_24h)), {
  human_sessions: 6,
  scanner_sessions: 1,
  unique_schools: 2,
  youtube_clicks: 1,
  resume_clicks: 1,
  contact_clicks: 0,
  avg_dwell_sec: Math.round((45000 + 10000 + 12000 + 42000 + 8000 + 5000) / 6 / 1000),
});
assert.equal(r.summary_7d.human_sessions, 7);
assert.match(r.plain, /★ SNHU \| Josh Taylor \(HC\) \| 滞在 45秒/);
assert.match(r.plain, /★ 直接\/未紐づけ \[US\/Los_Angeles \(en\) \/ Instagram \(www\.instagram\.com\) \/ iPhone\] \| 滞在 12秒/);
assert.match(r.plain, /★ 直接\/未紐づけ \[JP\/Tokyo \(ja\) \/ LINE WORKS \(talk\.worksmobile\.com\) \/ Mac\/Chrome\] \| 滞在 42秒/);
assert.match(r.plain, /送信済（返信待ち）/);
assert.match(r.plain, /Point Park University \/ Cameron Williams \(HC\)/);
assert.match(r.plain, /実閲覧件数: 4件/);
assert.match(r.plain, /www\.instagram\.com \(1\)/);
assert.match(r.plain, /US\/New_York \(en\) \| 流入: Gmail \(mail\.google\.com\) \| 端末: Windows\/Edge/);
assert.match(r.plain, /地域不明 \| 流入: 直接 \| 端末: 端末不明/);
assert.match(r.html, /US\/Los_Angeles \(en\)/);
assert.match(r.html, /LINE WORKS \(talk\.worksmobile\.com\)/);
assert.match(r.html, /Windows\/Edge/);
assert(!r.plain.includes('TEST University Alpha'));
assert(!r.plain.includes('e2e_12345'));

console.log('PASS: 0-visit day, bot/test exclusion, hot highlights (YouTube + dwell>=30s + 7d revisit), CRM status, direct referrers, and [TEST] subject verified.');
