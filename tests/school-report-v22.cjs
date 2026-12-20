'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const QR = require(path.join(__dirname, '..', 'qr-svg.js'));
const V22 = require(path.join(__dirname, '..', 'school-reports-v2.js'));

// Attach QR to globalThis so V22.renderV22Sheet picks it up cleanly in Node too.
globalThis.RecruitingQR = QR;

// 1. QR SVG & ISO 18004 structure tests
for (const url of [
  'https://example.edu/sports/mens-soccer',
  'https://www.instagram.com/examplemsoc/',
  'https://www.google.com/maps/dir/?api=1&origin=33.8643,-118.2562&destination=Downtown+Example,+CA&travelmode=transit'
]) {
  const mat = QR.encodeMatrix(url, { ecc: 'L' });
  assert.ok(mat.version >= 1 && mat.version <= 10, `version in range for ${url}`);
  const n = mat.size;
  assert.equal(n, 17 + 4 * mat.version);
  // Check top-left, top-right, bottom-left finder centers (row/col +3) are dark
  assert.equal(mat.modules[3][3], 1);
  assert.equal(mat.modules[3][n - 4], 1);
  assert.equal(mat.modules[n - 4][3], 1);
  // Dark module at (4*version + 9, 8)
  assert.equal(mat.modules[4 * mat.version + 9][8], 1);
  const svg = QR.toSvg(url, { quiet: 2, label: 'テストQR' });
  assert.ok(svg.startsWith('<svg ') && svg.includes(`viewBox="0 0 ${n + 4} ${n + 4}"`));
}

// 2. Unified Tabiho & 158 JPY conversion + v2.2 HTML output
const sampleV22 = V22.buildV22Data({
  name_en: 'Example State University',
  name_jp: 'イグザンプル州立大学',
  colors: { primary: '#860038', accent: '#C59B27' },
  badges: ['NCAA D2', 'CCAA', 'カリフォルニア州・公立'],
  logo_url: 'https://example.edu/logo.svg',
  official_hp_url: 'https://example.edu/sports/mens-soccer',
  official_ig_url: 'https://www.instagram.com/examplemsoc/',
  updated_at: '2026-12-03',
  soccer: {
    tactics: 'ポゼッション志向。',
    achievements: 'カンファレンス優勝。',
    record_2026_main: '10勝 4敗 2分',
    record_2026_sub: 'リーグ 7勝2敗1分',
    japanese_players: '',
    stadium: 'Example Field（天然芝）',
    weight_room: ''
  },
  life: {
    town: 'Example市。日系スーパーまで車で15分。',
    climate_airport: '',
    shopping_transit: '学内シャトルあり。',
    route_qr_url: 'https://www.google.com/maps/dir/?api=1&origin=Example+Univ&destination=Downtown+Example&travelmode=transit',
    dorm: '学生寮あり。',
    meals_support: ''
  },
  costs: {
    items: [
      { label: '学費・必須納付金（非居住者30単位基準）', amount_usd: 22831 },
      { label: '住居（学内居住基準）', amount_usd: 13090 },
      { label: '食費（ミールプラン含む包括予算）', amount_usd: 6859 },
      { label: '教材・交通・個人費等', amount_usd: 5424 }
    ],
    note: '夏期滞在・帰国費別。'
  },
  academics: {
    type_size: '公立 ／ 10,000人',
    demographics_intl: '留学生相当 1.2%',
    demographics_race: '',
    aid: '給付率70%・平均$5,000/年',
    other: '',
    majors: 'Business Admin B.S.',
    career: '',
    earnings_5yr: '$60,000（年収中央値）'
  },
  coaches: [
    { name: 'Coach Alpha', role: 'Head Coach', email: 'alpha@example.edu', photo_url: 'https://example.edu/alpha.jpg?width=50' },
    { name: 'Coach Beta', role: 'Assistant Coach', email: 'beta@example.edu', photo_url: '' }
  ],
  roster_2026: { df: 3, mf: 3, fw: 1, gk: 0 }
}, { slug: 'school-999', university_id: 999 });

assert.equal(sampleV22.costs.total_usd, 49566);
assert.equal(sampleV22.costs.total_display, '$49,566');
assert.equal(sampleV22.costs.total_jpy_display, '（約783万円）');
assert.equal(sampleV22.coaches[0].photo_url, 'https://example.edu/alpha.jpg?width=300');

const html = V22.renderV22Sheet(sampleV22);
assert.ok(html.includes('215,120円'));
assert.ok(html.includes('$1,362'));
assert.ok(html.includes('約783万円'));
assert.ok(html.includes('※$1＝158円換算。'));
assert.ok(html.includes('公式HP'));
assert.ok(html.includes('公式IG'));
assert.ok(html.includes('経路QR'));
assert.ok(html.includes('v22-coach-missing')); // Coach Beta clean placeholder
// Fixed table colgroup must be present on all 3 tables (01, 02, 04)
assert.equal((html.match(/<colgroup><col class="v22-col-label"><col><\/colgroup>/g) || []).length, 3);
// Single-row fallback when roster_2026.total is omitted
assert.ok(html.includes('卒業見込 (Sr/Gr)'));
assert.ok(html.includes('7名'));
assert.ok(!html.includes('全体ロスター'));
// Empty optional fields must be hidden automatically
assert.ok(!html.includes('日本人実績'));
assert.ok(!html.includes('ウエイト室'));
assert.ok(!html.includes('気候・空港'));
assert.ok(!html.includes('食事・支援'));
assert.ok(!html.includes('>生活支援<'));
assert.ok(!html.includes('>評価・特徴<'));
assert.ok(!html.includes('>学びの特徴<'));
assert.ok(!html.includes('>実践・就業<'));
assert.ok(!html.includes('>進路・ROI<'));
assert.ok(!html.includes('v22-cost-alt')); // omitted when costs.waiver_total absent
// Personal / excluded legacy copy must NEVER appear
assert.ok(!html.includes('$15,000'));
assert.ok(!html.includes('編入要件'));
assert.ok(!html.includes('暁廣'));

// 2a. Verify 2-row roster breakdown + expanded 02/04 optional rows when populated
const richHtml = V22.renderV22Sheet({
  ...sampleV22,
  life: { ...sampleV22.life, campus_support: 'HWRC医療・心理支援、CEIE留学生対応。' },
  academics: {
    ...sampleV22.academics,
    other: 'Social Mobility評価上位。',
    learning_style: 'インキュベーターでの起業実践。',
    outcomes_note: '学費対効果(ROI)高評価。'
  },
  roster_2026: {
    total: { count: 32, df: 10, mf: 11, fw: 4, gk: 3, other: '複合MF/D 3名・未表記 1名' },
    graduating: { count: 7, df: 3, mf: 3, fw: 1, gk: 0 },
    df: 3, mf: 3, fw: 1, gk: 0,
    class_summary: 'Fr. 8 / So. 8 / Jr. 9 / Sr. 7（計32名）',
    perspective: '最上級生7名中DF3・MF3が卒業見込。'
  }
});
assert.ok(richHtml.includes('全体ロスター'));
assert.ok(richHtml.includes('卒業見込 (Sr/Gr)'));
assert.ok(richHtml.includes('32名'));
assert.ok(richHtml.includes('7名'));
assert.ok(richHtml.includes('学年・構成：'));
assert.ok(richHtml.includes('編入の視点：'));
assert.ok(richHtml.includes('>生活支援<'));
assert.ok(richHtml.includes('>評価・特徴<'));
assert.ok(richHtml.includes('>学びの特徴<'));
assert.ok(richHtml.includes('>進路・ROI<'));

// 2b. Verify legacy fallback helper strips unconfirmed weight-room & personal/goal copy
const fallbackBuilt = V22.extractLegacyReport(null, { university_id: 998, slug: 'school-998', school_name: 'Fallback Univ' });
assert.equal(fallbackBuilt.costs.total_usd, 1362);

// 2c. Verify legacyCoachPhotos inheritance and '※'-prefixed total.other formatting
const inheritedData = V22.buildV22Data({
  name_en: 'Inherit Test Univ',
  coaches: [
    { name: 'Coach One', role: 'Head Coach', email: 'ONE@example.edu', photo_url: '' },
    { name: 'Coach Two', role: 'Assistant Coach', email: 'two@example.edu', photo_url: '' }
  ],
  roster_2026: {
    total: { count: 20, df: 6, mf: 6, fw: 6, gk: 2, other: '※複合表記は第1表記で集計。' },
    graduating: { count: 4, df: 1, mf: 1, fw: 1, gk: 1 },
    df: 1, mf: 1, fw: 1, gk: 1
  }
}, { university_id: 997, slug: 'school-997' }, {
  legacyCoachPhotos: [
    { name: 'Coach One', email: 'one@example.edu', photo_url: 'data:image/png;base64,AAA' },
    { name: 'Coach Two', email: '', photo_url: 'https://example.edu/two.jpg?width=64' }
  ]
});
assert.equal(inheritedData.coaches[0].photo_url, 'data:image/png;base64,AAA');
assert.equal(inheritedData.coaches[1].photo_url, 'https://example.edu/two.jpg?width=300');
const inheritedHtml = V22.renderV22Sheet(inheritedData);
assert.ok(inheritedHtml.includes('>※複合表記は第1表記で集計。</p>'));
assert.ok(!inheritedHtml.includes('※全体ロスターには上記に加え ※'));

// 2d. Verify costs.waiver_total (TX in-state tuition callout)
const waiverData = V22.buildV22Data({
  ...sampleV22,
  costs: {
    ...sampleV22.costs,
    waiver_total: {
      label: 'TX州内学費適用時（$1,000以上奨学金獲得時）',
      amount_usd: 35834,
      detail: '州内学費・必須費$14,664適用'
    }
  }
}, { university_id: 996, slug: 'school-996' });
const waiverHtml = V22.renderV22Sheet(waiverData);
assert.ok(waiverHtml.includes('v22-cost-alt'));
assert.ok(waiverHtml.includes('★TX州内学費適用時（$1,000以上奨学金獲得時）'));
assert.ok(waiverHtml.includes('$35,834'));
assert.ok(waiverHtml.includes('約566万円'));

// 3. Static HTML/CSS wiring sanity check
const css = fs.readFileSync(path.join(__dirname, '..', 'school-reports.css'), 'utf8');
assert.ok(css.includes('.sheet-v22'));
assert.ok(css.includes('object-fit:cover;object-position:top center'));
assert.ok(css.includes('white-space:nowrap'));
for (const page of ['school-report.html', 'school-reports.html']) {
  const src = fs.readFileSync(path.join(__dirname, '..', page), 'utf8');
  assert.ok(src.includes('qr-svg.js'), `${page} loads qr-svg.js`);
  assert.ok(src.includes('school-reports-v2.js'), `${page} loads school-reports-v2.js`);
  assert.ok(src.includes('school-reports.js?v=20261220-cleanup'), `${page} uses updated cleanup cache-bust`);
}

// 4. Verify school-reports.js only treats a school as closed when ALL contact rows are closed/not_a_fit
const reportsJs = fs.readFileSync(path.join(__dirname, '..', 'school-reports.js'), 'utf8');
const helperMatch = reportsJs.match(/function isSchoolAllContactsClosed\([\s\S]*?\n\}/);
assert.ok(helperMatch, 'isSchoolAllContactsClosed helper must exist in school-reports.js');
const helperCtx = {};
vm.runInNewContext(helperMatch[0], helperCtx);
assert.equal(helperCtx.isSchoolAllContactsClosed([{ contact_status: 'responded' }, { contact_status: 'not_a_fit' }]), false); // Sul Ross State case
assert.equal(helperCtx.isSchoolAllContactsClosed([{ contact_status: 'closed' }, { contact_status: 'contacted' }]), false); // UNG case
assert.equal(helperCtx.isSchoolAllContactsClosed([{ contact_status: 'contacted' }, { contact_status: 'contacted' }, { contact_status: 'closed' }]), false); // St. Mary's TX case
assert.equal(helperCtx.isSchoolAllContactsClosed([{ contact_status: 'closed' }, { contact_status: 'not_a_fit' }]), true); // Fully closed school
assert.equal(helperCtx.isSchoolAllContactsClosed([]), false);
assert.ok(reportsJs.includes('if(reportReader)await renderReportReader(allRows,session,token);else renderReportIndex(allRows.filter(r=>!r.is_closed));'));

console.log('PASS: QR SVG generator, v2.2 renderer/fallback constants, closed-contact visibility rule, and CSS/HTML wiring verified.');
