'use strict';

const fs = require('fs');
const assert = require('assert');
const engine = require('../reaction-report.js');

const html = fs.readFileSync('reaction-report.html', 'utf8');
const js = fs.readFileSync('reaction-report.js', 'utf8');

// 1. Static HTML & Read-Only Safety Checks
assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'), 'Must include noindex, nofollow');
for (const forbidden of ['.insert(', '.update(', '.delete(', '.upsert(', '.rpc(', '.functions.invoke(']) {
  assert.ok(!js.includes(forbidden), `Read-only violation: found ${forbidden} in reaction-report.js`);
}

// 2. Region mapping parity with index.html
assert.strictEqual(engine.candidateRegion({ id: 1, region_code: 'naia-ca' }), 'ca');
assert.strictEqual(engine.candidateRegion({ id: 2, region_code: 'pa' }), 'east');
assert.strictEqual(engine.candidateRegion({ id: 3, region_code: 'nj' }), 'east');
assert.strictEqual(engine.candidateRegion({ id: 4, region_code: 'ny' }), 'east');
assert.strictEqual(engine.candidateRegion({ id: 52, region_code: 'top' }), 'ca');
assert.strictEqual(engine.candidateRegion({ id: 54, region_code: 'top' }), 'midwest');
assert.strictEqual(engine.candidateRegion({ id: 55, region_code: 'top' }), 'east');
assert.strictEqual(engine.candidateRegion({ id: 60, region_code: 'other_public' }), 'other_public');

// 3. Synthetic dataset covering all 4 ranks, bot exclusion, 30-min revisit, late-night, deliveries without tracking
const universities = [
  { id: 1, name: 'UCLA', region_code: 'ca', division: 'NCAA D1', conference: 'Big Ten', is_active: true, is_test: false },
  { id: 2, name: 'UC Irvine', region_code: 'ca', division: 'NCAA D1', conference: 'Big West', is_active: true, is_test: false },
  { id: 3, name: 'Biola University', region_code: 'naia-ca', division: 'NCAA D2', conference: 'PacWest', is_active: true, is_test: false },
  { id: 4, name: 'Tampa', region_code: 'fl', division: 'NCAA D2', conference: 'SSC', is_active: true, is_test: false },
  { id: 5, name: 'Westcliff', region_code: 'naia-ca', division: 'NAIA', conference: 'Cal Pac', is_active: true, is_test: false },
  { id: 6, name: 'Barry University', region_code: 'fl', division: 'NCAA D2', conference: 'SSC', is_active: true, is_test: false },
  { id: 901, name: 'Test School', region_code: 'ca', division: 'NCAA D1', conference: 'Test', is_active: true, is_test: true },
];

const contacts = [
  { id: 'c1', university_id: 1, coach_role: 'head_coach', coach_name: 'Coach A', coach_email: 'a@ucla.edu', contact_status: 'responded' },
  { id: 'c2', university_id: 2, coach_role: 'head_coach', coach_name: 'Coach B', coach_email: 'b@uci.edu', contact_status: 'contacted' },
  { id: 'c3', university_id: 3, coach_role: 'assistant_coach', coach_name: 'Coach C', coach_email: 'c@biola.edu', contact_status: 'contacted' },
  { id: 'c4', university_id: 4, coach_role: 'head_coach', coach_name: 'Coach D', coach_email: 'd@ut.edu', contact_status: 'contacted' },
  { id: 'c5', university_id: 5, coach_role: 'head_coach', coach_name: 'Coach E', coach_email: 'e@westcliff.edu', contact_status: 'contacted' },
  { id: 'c6', university_id: 6, coach_role: 'head_coach', coach_name: 'Coach F', coach_email: 'f@barry.edu', contact_status: 'contacted' },
];

const history = [
  {
    id: 'h1',
    contact_id: 'c1',
    event_type: 'reply_received',
    event_at: '2026-12-16T02:00:00Z',
    gmail_message_at: '2026-12-16T02:00:00Z',
    note: [
      'Gmail返信: Re: Fall 2027 Transfer',
      'From: Coach A <a@ucla.edu>',
      'Hi Akihiro,',
      'Thank you for reaching out.',
      'We watched your highlight video and are interested in evaluating you for our Fall 2027 roster.',
      'Please send your spring match schedule and transcript.',
      'Best,',
      'Coach A',
      'On Mon, Dec 14, 2026 wrote:',
      '> My name is Akihiro...',
    ].join('\n'),
  },
];

// Sent baseline: 2026-12-15T00:00:00Z (= 2026-12-15 09:00 JST)
const tracking = [
  {
    id: 't1',
    contact_id: 'c1',
    university_id: 1,
    stage: 'follow_up_1',
    is_test: false,
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    created_at: '2026-12-15T00:00:00Z',
    first_profile_at: '2026-12-15T05:00:00Z',
  },
  {
    id: 't2',
    contact_id: 'c2',
    university_id: 2,
    stage: 'follow_up_1',
    is_test: false,
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    created_at: '2026-12-15T00:00:00Z',
    // 35m after send, then 12h after send, then 24h after send (all >= 30m apart)
    first_profile_at: '2026-12-15T00:35:00Z',
    last_profile_at: '2026-12-15T12:00:00Z', // 04:00 PST (late night!)
    first_youtube_at: '2026-12-16T00:00:00Z',
  },
  {
    id: 't3',
    contact_id: 'c3',
    university_id: 3,
    stage: 'initial',
    is_test: false,
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    created_at: '2026-12-15T00:00:00Z',
    // 25s bot open (must be excluded when bot exclusion is ON)
    first_open_at: '2026-12-15T00:00:25Z',
    // single profile view 2 hours later (normal reaction, NOT revisit)
    first_profile_at: '2026-12-15T02:00:00Z',
  },
  {
    id: 't4',
    contact_id: 'c4',
    university_id: 4,
    stage: 'initial',
    is_test: false,
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    created_at: '2026-12-15T00:00:00Z',
    // Only a 45s bot open -> should classify as "反応なし"
    first_open_at: '2026-12-15T00:00:45Z',
  },
  {
    id: 't5',
    contact_id: 'c5',
    university_id: 5,
    stage: 'follow_up_1',
    is_test: false,
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    created_at: '2026-12-15T00:00:00Z',
    first_profile_at: '2026-12-15T03:00:00Z',
  },
  {
    id: 't901',
    contact_id: 'c901',
    university_id: 901,
    stage: 'initial',
    is_test: true,
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    created_at: '2026-12-15T00:00:00Z',
  },
];

const signals = [
  {
    tracking_id: 't5',
    event: 'video_30s',
    video_slot: 'primary',
    first_at: '2026-12-15T03:05:00Z',
    last_at: '2026-12-15T03:05:00Z',
    signals: 1,
  },
  {
    tracking_id: 't5',
    event: 'resume_click',
    video_slot: '',
    first_at: '2026-12-15T03:06:00Z',
    last_at: '2026-12-15T03:06:00Z',
    signals: 1,
  },
];

const deliveries = [
  {
    id: 'd2',
    university_id: 2,
    stage: 'follow_up_1',
    status: 'sent',
    sent_at: '2026-12-15T00:00:00Z',
    school_timezone: 'America/Los_Angeles',
    tracking_id: 't2',
  },
  {
    // Sent delivery with tracking_id = null (like the 35 legacy/null deliveries in DB)
    id: 'd6',
    university_id: 6,
    stage: 'initial',
    recipient_email: 'f@barry.edu',
    contact_ids: ['c6'],
    status: 'sent',
    sent_at: '2026-12-14T00:00:00Z',
    school_timezone: 'America/New_York',
    tracking_id: null,
  },
];

const baseFilters = {
  startDate: '2026-12-14',
  endDate: '2026-12-21',
  region: 'all',
  division: 'all',
  favOnly: false,
  excludeBotOpens: true,
};

const nowMs = Date.parse('2026-12-18T00:00:00Z');
const model = engine.buildReportModel({
  universities,
  favIds: [2, 4],
  contacts,
  history,
  pipeline: [{ university_id: 1, recruiting_stage: 'id_camp_candidate' }],
  tracking,
  signals,
  deliveries,
  profileEvents: [],
  schoolReports: [
    { university_id: 1, slug: 'ucla' },
    { university_id: 2, slug: 'uci' },
  ],
  filters: baseFilters,
  nowMs,
});

// Verify counts: 6 active non-test schools sent
assert.strictEqual(model.kpis.totalSent, 6);
assert.strictEqual(model.kpis.divCounts['NCAA D1'], 2);
assert.strictEqual(model.kpis.divCounts['NCAA D2'], 3);
assert.strictEqual(model.kpis.divCounts.NAIA, 1);
assert.strictEqual(model.kpis.totalReplied, 1);
assert.strictEqual(model.kpis.totalStrong, 2); // UC Irvine (revisit) + Westcliff (video_30s + resume_click)
assert.strictEqual(model.kpis.totalNormal, 1); // Biola
assert.strictEqual(model.kpis.totalNoReaction, 2); // Tampa (bot-only) + Barry (delivery without tracking)
assert.strictEqual(model.kpis.excludedBotEventsTotal, 2); // t3 25s open + t4 45s open

// Verify UC Irvine revisit & late-night detection + explicit destinations + Japanese time units + HC attribution
const uci = model.strongList.find((x) => x.uni.id === 2);
assert.ok(uci, 'UC Irvine should be in strongList');
assert.strictEqual(uci.reactingRoleBadge, 'HC');
assert.strictEqual(uci.reactingRoleType, 'hc');
assert.strictEqual(
  uci.revisitSummary,
  '再訪3回（HC / Profile・YouTube）: 送信後35分(Profile), 12時間(Profile), 24時間(YouTube)',
  `Unexpected revisitSummary: ${uci.revisitSummary}`
);
assert.ok(!/\b\d+[dhm]\b/.test(uci.revisitSummary), 'Must use Japanese time units instead of d/h/m');
assert.ok(uci.signalParts.includes('[HC] Profileリンク(2回)'), 'Must explicitly show [HC] Profileリンク');
assert.ok(uci.signalParts.includes('[HC] YouTubeリンク(1回)'), 'Must explicitly show [HC] YouTubeリンク');
assert.ok(!uci.signalParts.some((p) => p.includes('リンク反応(')), 'Must not show generic リンク反応');
assert.strictEqual(uci.hasLateNightAccess, true, '04:00 PST access should flag late-night');
assert.strictEqual(uci.uni.reportSlug, 'uci');
assert.strictEqual(model.repliedList[0].uni.reportSlug, 'ucla');
const uciLog = model.activityLog.find((e) => e.uniId === 2);
assert.strictEqual(uciLog.reportSlug, 'uci');
assert.strictEqual(uciLog.actorRole, 'HC');
assert.strictEqual(uciLog.actorCoachNames, 'Coach B');
const biolaLog = model.activityLog.find((e) => e.uniId === 3);
assert.strictEqual(biolaLog.actorRole, 'AC');
assert.strictEqual(biolaLog.actorCoachNames, 'Coach C');

// Verify Westcliff strong signals + Japanese badge
const westcliff = model.strongList.find((x) => x.uni.id === 5);
assert.ok(westcliff, 'Westcliff should be in strongList');
assert.strictEqual(westcliff.uni.reportSlug, '');
assert.ok(westcliff.lineSummary.includes('動画30秒以上再生') && westcliff.lineSummary.includes('Resume DL'));
assert.ok(westcliff.badgeLabel.includes('動画30秒以上') && !westcliff.badgeLabel.includes('30s+'));

// Verify Replied list: substantive English reply body AND Japanese summary extracted
assert.strictEqual(model.repliedList[0].uni.id, 1);
assert.ok(model.repliedList[0].crmStatus.includes('IDキャンプ候補'));
const replySummaryEn = model.repliedList[0].summaryEn;
const replySummaryJa = model.repliedList[0].summaryJa;
assert.ok(!/^(Gmail返信|件名|From:|Hi Akihiro|Re:)/i.test(replySummaryEn), `Must not start with header/greeting: ${replySummaryEn}`);
assert.ok(replySummaryEn.includes('Fall 2027 roster'), `Must extract key reply body: ${replySummaryEn}`);
assert.ok(replySummaryEn.includes('spring match schedule'), `Must include follow-up request: ${replySummaryEn}`);
assert.ok(!replySummaryEn.includes('On Mon, Dec 14'), 'Must strip quoted thread');
assert.ok(/[ぁ-んァ-ヶ一-龠]/.test(replySummaryJa), `Must generate Japanese summary: ${replySummaryJa}`);
assert.ok(replySummaryJa.includes('映像を確認') && replySummaryJa.includes('試合日程の共有依頼'), `Unexpected Japanese summary: ${replySummaryJa}`);

// Verify saved AI analysis summary_ja takes precedence when available
const modelWithSavedJa = engine.buildReportModel({
  universities,
  favIds: [2, 4],
  contacts,
  history,
  pipeline: [],
  tracking,
  signals,
  deliveries,
  profileEvents: [],
  replyDrafts: [
    {
      contact_id: 'c1',
      updated_at: '2026-12-16T03:00:00Z',
      draft: { analysis: { summary_ja: '2027年秋の補強候補として評価意向あり。春の日程と成績証明の提出を依頼。' } },
    },
  ],
  filters: baseFilters,
  nowMs,
});
assert.strictEqual(
  modelWithSavedJa.repliedList[0].summaryJa,
  '2027年秋の補強候補として評価意向あり。春の日程と成績証明の提出を依頼。'
);
assert.ok(modelWithSavedJa.repliedList[0].summaryEn.includes('Fall 2027 roster'));

// Verify No-reaction list & elapsed days
const barry = model.noReactionList.find((x) => x.uni.id === 6);
const tampa = model.noReactionList.find((x) => x.uni.id === 4);
assert.ok(barry && barry.zeroReactionDays === 4, 'Barry sent 12/14 -> 4 days by 12/18');
assert.ok(tampa && tampa.zeroReactionDays === 3, 'Tampa sent 12/15 -> 3 days by 12/18');
assert.ok(tampa.crmNote.includes('1分以内自動アクセス1件除外'));

// Verify LINE report text formats (Withyou conversational style)
const strongLine = engine.formatStrongReactionLineText(model);
assert.ok(strongLine.includes('現在、多くの学校にアプローチメールを送っています。'));
assert.ok(
  strongLine.includes('以下の学校から返事が来たわけではないですが、ProfileやYouTubeに時間をあけて複数回アクセスいただいているのが確認できています。もしよければ、Withyou側も相手が忘れないうちにフォローお願いできますでしょうか？')
);
assert.ok(strongLine.includes('①UC Irvine (NCAA D1 / Big West)\nHC Coach B b@uci.edu\nProfile・YouTubeに日を跨いで複数回訪問してもらっているようです。'));
assert.ok(strongLine.includes('②Westcliff (NAIA / Cal Pac)\nHC Coach E e@westcliff.edu\nProfile・YouTubeを訪問し、動画の視聴に加えてProfileページからResumeもダウンロードしてもらえているようです。'));
assert.ok(strongLine.includes('また、以下の学校は日を跨いで複数回ではないですが、ここ数日でメール経由でProfileやYouTubeにアクセスいただいているのは確認できています。\nBiola University\nこれらの学校についても①〜②同様のまとめが必要であれば送付可能です。'));
assert.ok(strongLine.endsWith('それでは、引き続きよろしくお願いします。'));
assert.ok(!strongLine.includes('[HC]'), 'Withyou text must not include bracket role tags');
assert.ok(!strongLine.includes('再訪3回'), 'Withyou text must not include technical revisit count');
assert.ok(!strongLine.includes('送信後35分'), 'Withyou text must not include raw elapsed minutes');
assert.ok(!strongLine.includes('【12/14〜12/21'), 'Withyou text must not include old bracket header');

const repliedLine = engine.formatRepliedLineText(model);
assert.ok(repliedLine.includes('【12/14〜12/21 大学返信のご報告（1校）】'));
assert.ok(repliedLine.includes('UCLA (NCAA D1)｜返信日：12/16｜担当：Coach A (HC)'));
assert.ok(repliedLine.includes(`要旨：${replySummaryJa}`), 'LINE reply text must include Japanese summary');
assert.ok(repliedLine.includes(`原文：${replySummaryEn}`), 'LINE reply text must include English original excerpt');

// Verify bot exclusion OFF shows bot logs in activityLog WITHOUT changing school classification
const modelWithBots = engine.buildReportModel({
  universities,
  favIds: [2, 4],
  contacts,
  history,
  pipeline: [],
  tracking,
  signals,
  deliveries,
  profileEvents: [],
  filters: { ...baseFilters, excludeBotOpens: false },
  nowMs,
});
assert.strictEqual(modelWithBots.kpis.totalStrong, 2);
assert.strictEqual(modelWithBots.kpis.totalNoReaction, 2);
assert.strictEqual(modelWithBots.activityLog.filter((e) => e.isBot).length, 2);

// Verify Fav + Region filters
const favModel = engine.buildReportModel({
  universities,
  favIds: [2, 4],
  contacts,
  history,
  pipeline: [],
  tracking,
  signals,
  deliveries,
  profileEvents: [],
  filters: { ...baseFilters, favOnly: true, region: 'ca' },
  nowMs,
});
assert.strictEqual(favModel.kpis.totalSent, 1);
assert.strictEqual(favModel.strongList.length, 1);
assert.strictEqual(favModel.strongList[0].uni.name, 'UC Irvine');

// Verify previously-replied contact whose last_contact_at/updated_at was updated in-period (e.g. outbound CRM send)
// is NOT falsely listed under "期間内に返信があった学校"
const outboundUpdatedModel = engine.buildReportModel({
  universities: [
    { id: 10, name: 'Older Replied School', region_code: 'ca', division: 'NCAA D1', conference: 'Pac', is_active: true, is_test: false },
  ],
  favIds: [],
  contacts: [
    {
      id: 'c10',
      university_id: 10,
      coach_role: 'head_coach',
      coach_name: 'Coach Z',
      coach_email: 'z@example.edu',
      contact_status: 'responded',
      last_contact_at: '2026-12-14T10:00:00Z', // outbound reply/update on Dec 14
      updated_at: '2026-12-14T10:00:00Z',
      coach_response: 'We replied on Dec 5.',
    },
  ],
  history: [
    {
      id: 'h10',
      contact_id: 'c10',
      event_type: 'reply_received',
      event_at: '2026-12-05T02:00:00Z',
      gmail_message_at: '2026-12-05T02:00:00Z',
      note: 'Gmail返信: Re: Intro\nFrom: Coach Z\nEarlier reply.',
    },
  ],
  pipeline: [],
  tracking: [],
  signals: [],
  deliveries: [],
  profileEvents: [],
  filters: baseFilters, // 2026-12-14 ~ 2026-12-21
  nowMs,
});
assert.strictEqual(outboundUpdatedModel.repliedList.length, 0, 'Must not use last_contact_at/updated_at as reply date');

// Verify AC-only, mixed HC+AC revisit, and shared HC/AC address attribution
const roleAttributionModel = engine.buildReportModel({
  universities: [
    { id: 20, name: 'AC Only School', region_code: 'ca', division: 'NCAA D1', conference: 'Big West', is_active: true, is_test: false },
    { id: 21, name: 'Mixed HC AC School', region_code: 'fl', division: 'NCAA D2', conference: 'SSC', is_active: true, is_test: false },
    { id: 22, name: 'Shared Address School', region_code: 'tx', division: 'NAIA', conference: 'RRAC', is_active: true, is_test: false },
  ],
  favIds: [],
  contacts: [
    { id: 'c20-ac', university_id: 20, coach_role: 'assistant_coach', coach_name: 'AC Alpha', coach_email: 'ac@school20.edu', contact_status: 'contacted' },
    { id: 'c21-hc', university_id: 21, coach_role: 'head_coach', coach_name: 'HC Beta', coach_email: 'hc@school21.edu', contact_status: 'contacted' },
    { id: 'c21-ac', university_id: 21, coach_role: 'assistant_coach', coach_name: 'AC Beta', coach_email: 'ac@school21.edu', contact_status: 'contacted' },
    { id: 'c22-hc', university_id: 22, coach_role: 'head_coach', coach_name: 'HC Gamma', coach_email: 'soccer@school22.edu', contact_status: 'contacted' },
    { id: 'c22-ac', university_id: 22, coach_role: 'assistant_coach', coach_name: 'AC Gamma', coach_email: 'soccer@school22.edu', contact_status: 'contacted' },
  ],
  history: [],
  pipeline: [],
  tracking: [
    {
      id: 't20',
      contact_id: 'c20-ac',
      university_id: 20,
      recipient_email: 'ac@school20.edu',
      stage: 'initial',
      is_test: false,
      status: 'sent',
      sent_at: '2026-12-15T00:00:00Z',
      created_at: '2026-12-15T00:00:00Z',
    },
    {
      id: 't21-hc',
      contact_id: 'c21-hc',
      university_id: 21,
      recipient_email: 'hc@school21.edu',
      stage: 'initial',
      is_test: false,
      status: 'sent',
      sent_at: '2026-12-15T00:00:00Z',
      created_at: '2026-12-15T00:00:00Z',
      first_profile_at: '2026-12-15T01:00:00Z',
    },
    {
      id: 't21-ac',
      contact_id: 'c21-ac',
      university_id: 21,
      recipient_email: 'ac@school21.edu',
      stage: 'initial',
      is_test: false,
      status: 'sent',
      sent_at: '2026-12-15T00:00:00Z',
      created_at: '2026-12-15T00:00:00Z',
      first_youtube_at: '2026-12-15T03:00:00Z',
    },
    {
      id: 't22-shared',
      contact_id: 'c22-hc',
      university_id: 22,
      recipient_email: 'soccer@school22.edu',
      stage: 'initial',
      is_test: false,
      status: 'sent',
      sent_at: '2026-12-15T00:00:00Z',
      created_at: '2026-12-15T00:00:00Z',
      first_profile_at: '2026-12-15T02:00:00Z',
      last_profile_at: '2026-12-15T04:00:00Z',
    },
  ],
  signals: [
    { tracking_id: 't20', event: 'resume_click', video_slot: '', first_at: '2026-12-15T01:00:00Z', last_at: '2026-12-15T01:00:00Z', signals: 1 },
  ],
  deliveries: [],
  profileEvents: [],
  filters: baseFilters,
  nowMs,
});

const s20 = roleAttributionModel.strongList.find((x) => x.uni.id === 20);
assert.strictEqual(s20.reactingRoleBadge, 'AC');
assert.strictEqual(s20.reactingRoleType, 'ac');
assert.ok(s20.signalParts.includes('[AC] Resume PDFダウンロード'));

const s21 = roleAttributionModel.strongList.find((x) => x.uni.id === 21);
assert.strictEqual(s21.reactingRoleBadge, 'HC・AC');
assert.strictEqual(s21.reactingRoleType, 'both');
assert.strictEqual(
  s21.revisitSummary,
  '再訪2回（HC・AC / Profile・YouTube）: 送信後1時間(HC:Profile), 3時間(AC:YouTube)'
);
assert.ok(s21.signalParts.includes('[HC] Profileリンク(1回)'));
assert.ok(s21.signalParts.includes('[AC] YouTubeリンク(1回)'));

const s22 = roleAttributionModel.strongList.find((x) => x.uni.id === 22);
assert.strictEqual(s22.reactingRoleBadge, 'HC／AC（共有）');
assert.strictEqual(s22.reactingRoleType, 'shared');
assert.ok(s22.revisitSummary.includes('再訪2回（HC／AC（共有） / Profile）'));
assert.strictEqual(
  roleAttributionModel.activityLog.find((e) => e.uniId === 22).actorRole,
  'HC／AC（共有）'
);

// Verify Section 5 (noReactionList) filtering: query, uniId, stage, minDays, checkedOnly
assert.strictEqual(engine.filterNoReactionList(model.noReactionList, { query: 'barry' }).length, 1);
assert.strictEqual(engine.filterNoReactionList(model.noReactionList, { query: 'Coach D' }).length, 1);
assert.strictEqual(engine.filterNoReactionList(model.noReactionList, { uniId: '6' }).length, 1);
assert.strictEqual(engine.filterNoReactionList(model.noReactionList, { stage: '初回メール' }).length, 2);
assert.strictEqual(engine.filterNoReactionList(model.noReactionList, { minDays: 4 }).length, 1);
assert.strictEqual(
  engine.filterNoReactionList(model.noReactionList, { checkedOnly: true, checkedIds: new Set([4]) })[0].uni.id,
  4
);

// Verify Section 4 (activityLog) filtering: query, uniId, role, action, checkedOnly
assert.strictEqual(engine.filterActivityLog(roleAttributionModel.activityLog, { query: 'Mixed HC AC' }).length, 2);
assert.strictEqual(engine.filterActivityLog(roleAttributionModel.activityLog, { uniId: 20 }).length, 1);
assert.strictEqual(engine.filterActivityLog(roleAttributionModel.activityLog, { role: 'ac' }).length, 2);
assert.strictEqual(engine.filterActivityLog(roleAttributionModel.activityLog, { role: 'shared' }).length, 2);
assert.strictEqual(
  engine.filterActivityLog(roleAttributionModel.activityLog, { action: 'Resume PDFダウンロード' }).length,
  1
);
assert.strictEqual(
  engine.filterActivityLog(roleAttributionModel.activityLog, { checkedOnly: true, checkedIds: new Set([21]) }).length,
  2
);

// Verify Withyou conversational text generator across all branches and edge cases (synthetic fixtures only)
const withyouNowMs = Date.parse('2026-12-20T06:00:00Z'); // 2026-12-20 15:00 JST
const withyouFilters = { ...baseFilters, startDate: '2026-12-14', endDate: '2026-12-20' };
const withyouModel = engine.buildReportModel({
  universities: [
    { id: 101, name: 'Alpha University', region_code: 'east', division: 'NCAA D1', conference: 'Big East', is_active: true, is_test: false },
    { id: 102, name: 'Beta University', region_code: 'ca', division: 'NCAA D1', conference: 'Big West', is_active: true, is_test: false },
    { id: 103, name: 'Gamma State', region_code: 'east', division: '—', conference: '—', is_active: true, is_test: false },
    { id: 104, name: 'Delta College', region_code: 'west', division: 'NCAA D2', conference: 'GNAC', is_active: true, is_test: false },
    { id: 105, name: 'Epsilon Tech', region_code: 'tx', division: 'NCAA D2', conference: 'LSC', is_active: true, is_test: false },
    { id: 106, name: 'OpenOnly U', region_code: 'fl', division: 'NCAA D2', conference: 'SSC', is_active: true, is_test: false },
  ],
  favIds: [],
  contacts: [
    { id: 'wc1a', university_id: 101, coach_role: 'head_coach', coach_name: 'Alex One', coach_email: 'alex.one@alpha.example.edu', contact_status: 'contacted' },
    { id: 'wc1b', university_id: 101, coach_role: 'assistant_coach', coach_name: 'Sam Two', coach_email: 'sam.two@alpha.example.edu', contact_status: 'contacted' },
    { id: 'wc2a', university_id: 102, coach_role: 'head_coach', coach_name: 'Jordan Three', coach_email: 'jordan@beta.example.edu', contact_status: 'contacted' },
    { id: 'wc2b', university_id: 102, coach_role: 'assistant_coach', coach_name: 'Casey Four', coach_email: '', contact_status: 'contacted' },
    { id: 'wc3a', university_id: 103, coach_role: 'head_coach', coach_name: 'Taylor Five', coach_email: 'taylor@gamma.example.edu', contact_status: 'contacted' },
    { id: 'wc4a', university_id: 104, coach_role: 'head_coach', coach_name: 'Morgan Six', coach_email: 'morgan@delta.example.edu', contact_status: 'contacted' },
    { id: 'wc5a', university_id: 105, coach_role: 'head_coach', coach_name: 'Riley Seven', coach_email: 'riley@epsilon.example.edu', contact_status: 'contacted' },
    { id: 'wc6a', university_id: 106, coach_role: 'head_coach', coach_name: 'Quinn Eight', coach_email: 'quinn@openonly.example.edu', contact_status: 'contacted' },
  ],
  history: [],
  pipeline: [],
  tracking: [
    {
      id: 'wt1', contact_id: 'wc1a', university_id: 101, stage: 'initial', is_test: false, status: 'sent',
      sent_at: '2026-12-18T00:00:00Z', created_at: '2026-12-18T00:00:00Z',
      first_profile_at: '2026-12-18T04:00:00Z', // 12/18 13:00 JST
      first_youtube_at: '2026-12-20T03:00:00Z', // 12/20 12:00 JST (today)
    },
    {
      id: 'wt2', contact_id: 'wc2a', university_id: 102, stage: 'initial', is_test: false, status: 'sent',
      sent_at: '2026-12-19T00:00:00Z', created_at: '2026-12-19T00:00:00Z',
      first_profile_at: '2026-12-20T01:00:00Z', // 12/20 10:00 JST
      last_youtube_at: '2026-12-20T04:00:00Z', // 12/20 13:00 JST (same-day revisit today + resume_click)
    },
    {
      id: 'wt3', contact_id: 'wc3a', university_id: 103, stage: 'initial', is_test: false, status: 'sent',
      sent_at: '2026-12-18T00:00:00Z', created_at: '2026-12-18T00:00:00Z',
      first_youtube_at: '2026-12-18T05:00:00Z', // 12/18 14:00 JST
      last_youtube_at: '2026-12-20T02:00:00Z', // 12/20 11:00 JST (YouTube-only multi-day revisit today)
    },
    {
      id: 'wt4', contact_id: 'wc4a', university_id: 104, stage: 'initial', is_test: false, status: 'sent',
      sent_at: '2026-12-18T00:00:00Z', created_at: '2026-12-18T00:00:00Z',
      first_profile_at: '2026-12-19T05:00:00Z', // 12/19 14:00 JST (within 1-2 days)
    },
    {
      id: 'wt5', contact_id: 'wc5a', university_id: 105, stage: 'initial', is_test: false, status: 'sent',
      sent_at: '2026-12-18T00:00:00Z', created_at: '2026-12-18T00:00:00Z',
      first_youtube_at: '2026-12-19T02:00:00Z', // 12/19 11:00 JST (within 1-2 days)
    },
    {
      id: 'wt6', contact_id: 'wc6a', university_id: 106, stage: 'initial', is_test: false, status: 'sent',
      sent_at: '2026-12-18T00:00:00Z', created_at: '2026-12-18T00:00:00Z',
      first_open_at: '2026-12-19T06:00:00Z', // open pixel ONLY -> must be excluded from Withyou normal list!
    },
  ],
  signals: [
    { tracking_id: 'wt2', event: 'resume_click', video_slot: '', first_at: '2026-12-20T04:05:00Z', last_at: '2026-12-20T04:05:00Z', signals: 1 },
  ],
  deliveries: [],
  profileEvents: [],
  filters: withyouFilters,
  nowMs: withyouNowMs,
});

const withyouText = engine.formatStrongReactionLineText(withyouModel);
assert.ok(
  withyouText.includes('①Beta University (NCAA D1 / Big West)\nHC Jordan Three jordan@beta.example.edu / AC Casey Four\nProfile・YouTubeに本日複数回訪問してもらっているほか、ProfileページからResumeもダウンロードしてもらえているようです。'),
  `Unexpected Beta block:\n${withyouText}`
);
assert.ok(
  withyouText.includes('②Alpha University (NCAA D1 / Big East)\nHC Alex One alex.one@alpha.example.edu / AC Sam Two sam.two@alpha.example.edu\nProfile・YouTubeに本日含め複数回訪問してもらっているようです。'),
  `Unexpected Alpha block:\n${withyouText}`
);
assert.ok(
  withyouText.includes('③Gamma State\nHC Taylor Five taylor@gamma.example.edu\nYouTubeに本日含め複数回訪問してもらっているようです。'),
  `Unexpected Gamma block (missing div/conf must be omitted cleanly):\n${withyouText}`
);
assert.ok(!withyouText.includes('()') && !withyouText.includes('(—'), 'Must not output empty or dash parens');
assert.ok(
  withyouText.includes('また、以下の学校は日を跨いで複数回ではないですが、ここ1〜2日でメール経由でProfileやYouTubeにアクセスいただいているのは確認できています。\nDelta College、Epsilon Tech\nこれらの学校についても①〜③同様のまとめが必要であれば送付可能です。'),
  `Unexpected secondary paragraph:\n${withyouText}`
);
assert.ok(!withyouText.includes('OpenOnly U'), 'Open-pixel-only school must NOT appear in Profile/YouTube summary');

// Non-revisit strong reaction opening phrasing
const nonRevisitText = engine.formatStrongReactionLineText({
  period: { todayYmd: '2026-12-20', endYmd: '2026-12-20', displayRange: '12/14〜12/20' },
  strongList: [
    {
      uni: { name: 'Single Strong U', division: 'NCAA D2', conference: '—' },
      coachContactLine: 'HC Pat Lee pat@single.example.edu',
      accessedProfile: false,
      accessedYoutube: false,
      hasResume: true,
      hasVideo30s: false,
      hasRevisit: false,
      isMultiDayRevisit: false,
      accessedToday: true,
    },
  ],
  normalList: [
    { uni: { name: 'Recent One' }, hasProfileOrYoutubeAccess: true, latestReactionMs: Date.parse('2026-12-20T01:00:00Z') },
    { uni: { name: 'Pixel Only' }, hasProfileOrYoutubeAccess: false, latestReactionMs: Date.parse('2026-12-20T01:00:00Z') },
  ],
});
assert.ok(nonRevisitText.includes('動画視聴やResumeのダウンロードなど、強い反応が確認できています。'));
assert.ok(nonRevisitText.includes('①Single Strong U (NCAA D2)\nHC Pat Lee pat@single.example.edu\n本日ProfileページからResumeをダウンロードしてもらえているようです。'));
assert.ok(nonRevisitText.includes('これらの学校についても①同様のまとめが必要であれば送付可能です。'));
assert.ok(!nonRevisitText.includes('Pixel Only'));

// Empty strongList + non-empty recentNormal fallback
const normalOnlyText = engine.formatStrongReactionLineText({
  period: { todayYmd: '2026-12-20', endYmd: '2026-12-20', displayRange: '12/14〜12/20' },
  strongList: [],
  normalList: [
    { uni: { name: 'Solo Access U' }, hasProfileOrYoutubeAccess: true, latestReactionMs: Date.parse('2026-12-19T03:00:00Z') },
    { uni: { name: 'Ignore Pixel U' }, hasProfileOrYoutubeAccess: false, latestReactionMs: Date.parse('2026-12-19T03:00:00Z') },
  ],
});
assert.ok(normalOnlyText.includes('まだ複数回の再訪まで至った学校はありませんが、ここ1〜2日で以下の学校からメール経由でProfileやYouTubeにアクセスいただいているのが確認できています。'));
assert.ok(normalOnlyText.includes('Solo Access U'));
assert.ok(!normalOnlyText.includes('Ignore Pixel U'));
assert.ok(normalOnlyText.includes('これらの学校についてもコーチ情報等のまとめが必要であれば送付可能です。'));

// Empty strongList + empty recentNormal fallback
const allEmptyText = engine.formatStrongReactionLineText({
  period: { todayYmd: '2026-12-20', endYmd: '2026-12-20', displayRange: '12/14〜12/20' },
  strongList: [],
  normalList: [
    { uni: { name: 'Ignore Pixel U' }, hasProfileOrYoutubeAccess: false, latestReactionMs: Date.parse('2026-12-19T03:00:00Z') },
  ],
});
assert.ok(allEmptyText.includes('該当期間（12/14〜12/20）において、未返信校からのProfileやYouTubeへのアクセスはまだ確認できていません。'));
assert.ok(allEmptyText.includes('動きがありましたらまた共有いたします。引き続きよろしくお願いします。'));

console.log('PASS: reaction-report engine, safety, bot-exclusion, 30m revisit, 4-rank classification, LINE formatters, and filters');
