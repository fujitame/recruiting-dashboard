const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const elements = {
  campaign: { value: 'new' },
  stage: { value: 'initial' },
  unit: { value: 'school' },
  search: { value: '' },
  filter: { value: 'all' },
  result: {},
  list: { querySelectorAll: () => [] },
};
const ctx = {
  window: { supabase: { createClient: () => ({}) } },
  document: { getElementById: (id) => elements[id] },
  console,
  Intl,
  Date,
  Math,
  Number,
  String,
  Map,
  Set,
};
ctx.window.parent = ctx.window;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('recruiting-status.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('activity.js', 'utf8').split("$('close').onclick=")[0], ctx);

const run = (s) => vm.runInContext(s, ctx);

run(`
  campaigns = [{ id: 'new', campaign_key: 'new' }];
  schools = [
    { id: 1, name: 'Older School', division: 'NCAA D2', conference: 'Conf A', is_active: true, is_test: false },
    { id: 2, name: 'Newest School', division: 'NCAA D2', conference: 'Conf B', is_active: true, is_test: false },
    { id: 3, name: 'Middle School', division: 'NCAA D1', conference: 'Conf C', is_active: true, is_test: false },
  ];
  contacts = [
    { id: 'c1', university_id: 1, coach_role: 'head_coach', coach_name: 'Coach Older', coach_email: 'c1@example.edu' },
    { id: 'c2a', university_id: 2, coach_role: 'head_coach', coach_name: 'Coach Earlier At Newest', coach_email: 'c2a@example.edu' },
    { id: 'c2b', university_id: 2, coach_role: 'assistant_coach', coach_name: 'Coach Latest At Newest', coach_email: 'c2b@example.edu' },
    { id: 'c3', university_id: 3, coach_role: 'head_coach', coach_name: 'Coach Middle', coach_email: 'c3@example.edu' },
  ];
  members = contacts.map(c => ({ campaign_id: 'new', contact_id: c.id }));
  schoolStates = [];
  histories = [];
  leads = [];
  jobs = [];
  followups = [];
  deliveries = [];
  reports = [];
  messages = [
    { campaign_id: 'new', contact_id: 'c1', stage: 'initial', tracking_id: 't1' },
    { campaign_id: 'new', contact_id: 'c2a', stage: 'initial', tracking_id: 't2a' },
    { campaign_id: 'new', contact_id: 'c2b', stage: 'initial', tracking_id: 't2b' },
    { campaign_id: 'new', contact_id: 'c3', stage: 'initial', tracking_id: 't3' },
  ];
  tracking = [
    // School 1: YouTube first_youtube_at only (fallback when last_youtube_at is null) -> 12/10 01:00 JST
    { id: 't1', contact_id: 'c1', stage: 'initial', status: 'sent', first_youtube_at: '2026-12-09T16:00:00Z', last_youtube_at: null, first_profile_at: '2026-12-09T15:50:00Z', last_profile_at: null, is_test: false },
    // School 2 c2a: YouTube 12/10 02:00 JST; c2b: YouTube 12/10 05:30 JST (newest overall)
    { id: 't2a', contact_id: 'c2a', stage: 'initial', status: 'sent', first_youtube_at: '2026-12-09T17:00:00Z', last_youtube_at: '2026-12-09T17:00:00Z', is_test: false },
    { id: 't2b', contact_id: 'c2b', stage: 'initial', status: 'sent', first_youtube_at: '2026-12-09T12:00:00Z', last_youtube_at: '2026-12-09T20:30:00Z', is_test: false },
    // School 3: Profile 12/10 04:00 JST (no YouTube), Open 12/10 03:00 JST
    { id: 't3', contact_id: 'c3', stage: 'initial', status: 'sent', first_profile_at: '2026-12-09T18:00:00Z', last_profile_at: '2026-12-09T19:00:00Z', first_open_at: '2026-12-09T18:00:00Z', last_open_at: '2026-12-09T18:00:00Z', is_test: false },
  ];
`);

// 1. YouTube filter: School 2 (20:30Z = 05:30 JST) must appear BEFORE School 1 (16:00Z = 01:00 JST),
// and inside School 2, c2b (Coach Latest At Newest) must appear BEFORE c2a.
run(`selectedFilter = { key: 'react', value: 'youtube' }; renderList();`);
assert.equal(elements.result.textContent, '2件 · グラフで絞り込み中 · 最新アクセス順');
const ytHtml = elements.list.innerHTML;
assert.ok(ytHtml.indexOf('Newest School') < ytHtml.indexOf('Older School'), 'Newest YouTube school must come first');
assert.ok(ytHtml.indexOf('Coach Latest At Newest') < ytHtml.indexOf('Coach Earlier At Newest'), 'Newest YouTube coach inside school must come first');
assert.ok(ytHtml.includes('YouTube（最新 12/10 05:30 JST）'), 'Must display formatted latest YouTube JST time');
assert.ok(ytHtml.includes('YouTube（最新 12/10 01:00 JST）'), 'Must fallback to first_youtube_at when last_youtube_at is null');

// 2. Coach-unit Profile filter check: change tracking so both c1 (profile only) and c3 exist
elements.unit.value = 'coach';
run(`
  tracking[0].first_youtube_at = null;
  selectedFilter = { key: 'react', value: 'profile' };
  renderList();
`);
const pfHtml = elements.list.innerHTML;
assert.ok(pfHtml.indexOf('Coach Middle') < pfHtml.indexOf('Coach Older'), 'Coach Middle (04:00 JST) must appear before Coach Older (00:50 JST)');
assert.ok(pfHtml.includes('Profile（最新 12/10 04:00 JST）'), 'Must display formatted latest Profile JST time');

// 3. Open filter check
run(`
  tracking[0].first_profile_at = null;
  tracking[0].first_open_at = '2026-12-09T21:00:00Z';
  tracking[0].last_open_at = '2026-12-09T21:00:00Z';
  tracking[3].first_profile_at = null;
  tracking[3].last_profile_at = null;
  selectedFilter = { key: 'react', value: 'open' };
  renderList();
`);
const opHtml = elements.list.innerHTML;
assert.ok(opHtml.indexOf('Coach Older') < opHtml.indexOf('Coach Middle'), 'Coach Older (06:00 JST) must appear before Coach Middle (03:00 JST)');
assert.ok(opHtml.includes('開封の兆候（最新 12/10 06:00 JST）'), 'Must display formatted latest Open JST time');

console.log('PASS: YouTube/Profile/Open filters sort descending by latest access time (school & coach) and show JST timestamps.');
