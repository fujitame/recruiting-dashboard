'use strict';
(function(root) {
  const JPY_PER_USD = 158;
  const TABIHO_JPY = 215120;
  const TABIHO_USD = Math.round(TABIHO_JPY / JPY_PER_USD); // 1362
  const TABIHO_URL = 'https://tabiho.jp/merit-studyabroad/index.html';

  const STATE_ABBR_TO_JA = {
    AL: 'アラバマ州', AK: 'アラスカ州', AZ: 'アリゾナ州', AR: 'アーカンソー州',
    CA: 'カリフォルニア州', CO: 'コロラド州', CT: 'コネチカット州', DE: 'デラウェア州',
    FL: 'フロリダ州', GA: 'ジョージア州', HI: 'ハワイ州', ID: 'アイダホ州',
    IL: 'イリノイ州', IN: 'インディアナ州', IA: 'アイオワ州', KS: 'カンザス州',
    KY: 'ケンタッキー州', LA: 'ルイジアナ州', ME: 'メイン州', MD: 'メリーランド州',
    MA: 'マサチューセッツ州', MI: 'ミシガン州', MN: 'ミネソタ州', MS: 'ミシシッピ州',
    MO: 'ミズーリ州', MT: 'モンタナ州', NE: 'ネブラスカ州', NV: 'ネバダ州',
    NH: 'ニューハンプシャー州', NJ: 'ニュージャージー州', NM: 'ニューメキシコ州',
    NY: 'ニューヨーク州', NC: 'ノースカロライナ州', ND: 'ノースダコタ州',
    OH: 'オハイオ州', OK: 'オクラホマ州', OR: 'オレゴン州', PA: 'ペンシルベニア州',
    RI: 'ロードアイランド州', SC: 'サウスカロライナ州', SD: 'サウスダコタ州',
    TN: 'テネシー州', TX: 'テキサス州', UT: 'ユタ州', VT: 'バーモント州',
    VA: 'バージニア州', WA: 'ワシントン州', WV: 'ウェストバージニア州',
    WI: 'ウィスコンシン州', WY: 'ワイオミング州', DC: 'ワシントンD.C.'
  };
  const STATE_EN_TO_ABBR = {
    alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
    colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
    hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
    kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
    massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS',
    missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
    'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
    'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
    oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
    'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
    virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI',
    wyoming: 'WY', 'district of columbia': 'DC'
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function safeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
      const u = new URL(s);
      return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
    } catch {
      return '';
    }
  }

  function safeImgSrc(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);/i.test(s)) return s;
    return safeUrl(s);
  }

  function upgradeSidearmPhotoUrl(url) {
    const s = safeImgSrc(url);
    if (!s || s.startsWith('data:')) return s;
    return s.replace(/([?&])width=(?:50|64|80|100|120)\b/i, '$1width=300');
  }

  function cleanText(s) {
    return String(s || '')
      .replace(/[↗]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripAnchorsText(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('a, .topic-label, script, style').forEach(n => n.remove());
    return cleanText(clone.textContent);
  }

  function stripForbiddenPersonalCopy(s) {
    let out = String(s || '').trim();
    if (!out) return '';
    out = out
      .replace(/試合成績から戦術・?本人の出場可能性を推定しない。?/g, '')
      .replace(/[^。]*(?:利用条件|使用条件)は未確認[^。]*。?/g, '')
      .replace(/氏名・連絡先は既存CRMの登録値。?現職は公式に再確認。?/g, '')
      .replace(/2027[–-]28確定額でない場合は再確認。?/g, '')
      .replace(/公表COA\$[0-9,]+に\$[0-9,]+を加算。?/g, '')
      .replace(/保険別。?/g, '')
      .replace(/保険は別途確認。?/g, '')
      .replace(/目標(?:年額|自己負担)?[^。]*\$15,000[^。]*。?/g, '')
      .replace(/\$15,000[^。]*。?/g, '')
      .replace(/奨学金は提示前のため差し引いていません。?/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return out;
  }

  function parseUsd(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
    const m = String(val || '').replace(/,/g, '').match(/\$?\s*(\d{2,6})/);
    return m ? parseInt(m[1], 10) : null;
  }

  function formatUsd(n) {
    if (!Number.isFinite(n)) return '未確認';
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function formatJpyApprox(usd) {
    if (!Number.isFinite(usd) || usd <= 0) return '';
    const man = Math.round((usd * JPY_PER_USD) / 10000);
    return `約${man.toLocaleString('en-US')}万円`;
  }

  function formatUpdatedDate(raw) {
    const s = String(raw || '').trim();
    if (!s) return '2026.12.03';
    const m = s.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
    if (!m) return s;
    return `${m[1]}.${m[2].padStart(2, '0')}.${m[3].padStart(2, '0')}`;
  }

  function buildGoogleMapsTransitUrl(schoolName, cityLabel, lat, lng) {
    const origin = (Number.isFinite(lat) && Number.isFinite(lng))
      ? `${lat},${lng}`
      : [schoolName, cityLabel].filter(Boolean).join(', ');
    let destination = '';
    const m = String(cityLabel || '').match(/([A-Z]{2})\s*[·・]\s*(.+)/);
    if (m) {
      destination = `Downtown ${m[2].trim()}, ${m[1]}`;
    } else if (cityLabel) {
      destination = `${cityLabel} Downtown`;
    } else {
      destination = `${schoolName} Downtown`;
    }
    if (!origin) return '';
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=transit`;
  }

  function detectStateAndOwnership(mapLabel, mapSvgText, schoolTypeText) {
    let stateCode = '';
    const ml = String(mapLabel || '');
    const abbrMatch = ml.match(/\b([A-Z]{2})\b/);
    if (abbrMatch && STATE_ABBR_TO_JA[abbrMatch[1]]) {
      stateCode = abbrMatch[1];
    } else {
      const lower = (ml + ' ' + String(mapSvgText || '')).toLowerCase();
      for (const [name, abbr] of Object.entries(STATE_EN_TO_ABBR)) {
        if (lower.includes(name)) { stateCode = abbr; break; }
      }
    }
    const stateJa = STATE_ABBR_TO_JA[stateCode] || '';
    const typeLower = String(schoolTypeText || '');
    let ownerJa = '';
    if (typeLower.includes('公立') || /\b(CSU|UC|State University)\b/i.test(typeLower)) ownerJa = '公立';
    else if (typeLower.includes('私立')) ownerJa = '私立';
    const badge = [stateJa, ownerJa].filter(Boolean).join('・');
    return { stateCode, badge };
  }

  function buildLogoFallbackMonogram(name) {
    const words = String(name || 'UC').replace(/[^A-Za-z\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    const ignore = new Set(['OF', 'AT', 'THE', 'AND', 'FOR', 'IN', 'UNIVERSITY', 'COLLEGE']);
    const initials = words.filter(w => !ignore.has(w.toUpperCase())).map(w => w[0].toUpperCase());
    if (initials.length >= 2) return initials.slice(0, 2).join('');
    return (words[0] || 'UC').slice(0, 2).toUpperCase();
  }

  function sanitizeSvgColor(svgMarkup, primary, accent) {
    if (!svgMarkup) return '';
    return String(svgMarkup)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '')
      .replace(/stroke="#0062A5"/gi, `stroke="${esc(primary)}"`)
      .replace(/stroke="#0A3370"/gi, `stroke="${esc(primary)}"`)
      .replace(/fill="#00AEEF"/gi, `fill="${esc(primary)}"`)
      .replace(/fill="#0A3370"/gi, `fill="${esc(primary)}"`)
      .replace(/fill="#002E5A"/gi, `fill="${esc(primary)}"`)
      .replace(/fill="#a7def4"/gi, `fill="${esc(accent)}40"`);
  }

  function parseStyleColors(styleAttr) {
    const s = String(styleAttr || '');
    const grab = key => {
      const m = s.match(new RegExp(`--${key}\\s*:\\s*([^;]+)`));
      return m ? m[1].trim() : '';
    };
    return {
      primary: grab('primary') || grab('navy') || '#1b365d',
      accent: grab('accent') || grab('spirit') || '#c59b27'
    };
  }

  function extractVisualsFromArticle(articleEl) {
    if (!articleEl) return {};
    const figures = [...articleEl.querySelectorAll('.campus-photos figure, .gallery figure')];
    let stadiumFig = figures.find(f => f.dataset.photoRole === 'ground' || f.classList.contains('stadium'));
    let weightFig = figures.find(f => f.dataset.photoRole === 'indoor' || f.classList.contains('facility'));
    if (!stadiumFig && !weightFig && figures.length >= 2) {
      weightFig = figures[0];
      stadiumFig = figures[1];
    } else if (!stadiumFig && figures.length === 1 && figures[0] !== weightFig) {
      stadiumFig = figures[0];
    }

    const grabPhoto = fig => {
      if (!fig) return null;
      const img = fig.querySelector('img');
      if (!img) return null;
      const src = safeImgSrc(img.getAttribute('src'));
      if (!src) return null;
      const cap = cleanText(fig.querySelector('figcaption')?.textContent || '').replace(/公式\s*$|公式案内\s*$/g, '').replace(/[｜|]\s*$/, '').trim();
      return { url: src, caption: cap };
    };

    const stadium = grabPhoto(stadiumFig);
    const weight = grabPhoto(weightFig);
    const mapAside = articleEl.querySelector('.mini-location');
    const mapSvg = mapAside?.querySelector('.map-mini svg')?.outerHTML || '';
    const mapHeading = cleanText(mapAside?.querySelector('h4, h3')?.textContent || '');
    return {
      stadium_photo: stadium?.url || '',
      stadium_caption: stadium?.caption || '',
      weight_room_photo: weight?.url || '',
      weight_room_caption: weight?.caption || '',
      map_svg: mapSvg,
      map_label: mapHeading
    };
  }

  function extractLegacyCoachPhotos(articleEl) {
    if (!articleEl) return [];
    return [...articleEl.querySelectorAll('.coaches05 .staff')].map(st => ({
      name: cleanText(st.querySelector('strong')?.textContent || ''),
      email: cleanText(st.querySelector('a[href^="mailto:"]')?.textContent || ''),
      photo_url: upgradeSidearmPhotoUrl(st.querySelector('img')?.getAttribute('src') || '')
    })).filter(c => c.photo_url);
  }

  function extractLegacyReport(articleEl, row = {}, extras = {}) {
    if (!articleEl) return buildV22Data({}, row, extras);
    const styleColors = parseStyleColors(articleEl.getAttribute('style'));
    const nameEn = cleanText(articleEl.querySelector('.school-titles h2')?.textContent || row.school_name || '');
    const nameJp = cleanText(articleEl.querySelector('.school-titles .jp-title')?.textContent || '');
    const rawBadges = [...articleEl.querySelectorAll('.school-titles .meta-row span')].map(el => cleanText(el.textContent)).filter(Boolean);
    const logoUrl = safeImgSrc(articleEl.querySelector('.sheet-head .school-logo')?.getAttribute('src') || '');

    // QR / official links
    let hpUrl = '';
    let igUrl = safeUrl(row.instagram_url || extras.instagramUrl || '');
    for (const a of articleEl.querySelectorAll('.link-strip a')) {
      const href = safeUrl(a.getAttribute('href'));
      if (!href) continue;
      if (/instagram\.com/i.test(href)) {
        if (!igUrl) igUrl = href;
      } else if (!hpUrl) {
        hpUrl = href;
      }
    }
    if (!hpUrl) {
      const fallbackUrl = safeUrl(row.roster_url || row.facility_url || '');
      if (fallbackUrl) {
        try {
          const u = new URL(fallbackUrl);
          hpUrl = u.origin + '/sports/mens-soccer';
        } catch {}
      }
    }

    // Visuals
    const vis = extractVisualsFromArticle(articleEl);
    const legacyPhoto = extras.facilityPhoto;
    if (!vis.stadium_photo && legacyPhoto?.img) {
      vis.stadium_photo = safeImgSrc(legacyPhoto.img);
      vis.stadium_caption = legacyPhoto.place || vis.stadium_caption;
    }

    // 01 Soccer
    const ov = articleEl.querySelector('.overview-copy');
    let achievements = stripForbiddenPersonalCopy(stripAnchorsText(ov?.querySelector('.team-results')));
    const recMain = cleanText(ov?.querySelector('.stat-line b')?.textContent || '');
    let recSubRaw = stripAnchorsText(ov?.querySelector('.stat-line span'));
    recSubRaw = recSubRaw.replace(/^2026年・?\d{1,2}月\d{1,2}日確認時点\s*/g, '').replace(/公式日程・?(?:統計|戦績)/g, '').trim();
    const facText = stripForbiddenPersonalCopy(stripAnchorsText(ov?.querySelector('.team-facilities')));
    let stadiumText = '';
    let weightText = '';
    if (facText) {
      const sentences = facText.split('。').map(s => s.trim()).filter(Boolean);
      const stParts = [];
      const wtParts = [];
      for (const s of sentences) {
        if (/ウエイト|ウェイト|筋力|fitness|strength|weight|training|パフォーマンス|aptc/i.test(s)) {
          wtParts.push(s);
        } else {
          stParts.push(s);
        }
      }
      stadiumText = stParts.length ? stParts.join('。') + '。' : '';
      weightText = wtParts.length ? wtParts.join('。') + '。' : '';
      if (!stadiumText && vis.stadium_caption && !/ホームグラウンド/.test(vis.stadium_caption)) {
        stadiumText = vis.stadium_caption;
      }
    }

    // 02 Dorm & Life
    const s02 = [...articleEl.querySelectorAll('.life-academics .section')].find(s => s.querySelector('h3 .num')?.textContent.trim() === '02')
      || articleEl.querySelector('.life-academics .section');
    let town = '';
    let dorm = '';
    let transit = '';
    if (s02) {
      const pEls = [...s02.querySelectorAll('p, .transit-box')];
      for (const p of pEls) {
        if (p.closest('.transit-box') && p.tagName === 'P') continue;
        const lbl = cleanText(p.querySelector('.topic-label')?.textContent || '');
        const txt = stripForbiddenPersonalCopy(stripAnchorsText(p)).replace(/街・住居案内|住居・食事案内|交通案内/g, '').trim();
        if (!txt) continue;
        if (/住む場所|街の特徴/.test(lbl)) town = txt;
        else if (/住居と食事|住居と条件|寮/.test(lbl)) dorm = txt;
        else if (/交通|アクセス/.test(lbl)) transit = txt;
      }
    }

    // 03 Costs (from legacy .costs04)
    const cSec = articleEl.querySelector('.costs04');
    const rawCostItems = [];
    if (cSec) {
      for (const tr of cSec.querySelectorAll('.cost-table tr')) {
        if (tr.classList.contains('total') || tr.classList.contains('subtotal')) continue;
        const tds = tr.querySelectorAll('td');
        if (tds.length < 2) continue;
        const label = cleanText(tds[0].textContent);
        const valText = cleanText(tds[1].textContent);
        const amount = parseUsd(valText);
        if (/^(?:健康|医療)?保険$/.test(label) || /健康保険|留学生保険/.test(label)) continue;
        if (label.startsWith('保険・')) {
          const stripped = label.replace(/^保険・/, '');
          if (amount !== null) rawCostItems.push({ label: stripped + '（※旧保険込）', amount_usd: amount });
          continue;
        }
        if (amount !== null) {
          rawCostItems.push({ label, amount_usd: amount });
        } else if (valText && !/未確認/.test(valText)) {
          rawCostItems.push({ label, display: valText });
        }
      }
    }
    let costNoteParts = [];
    if (cSec) {
      for (const p of cSec.querySelectorAll('.cost-block p.note, .meal-note')) {
        const cleaned = stripForbiddenPersonalCopy(cleanText(p.textContent))
          .replace(/住居・食費の包括予算は、寮費単独や特定のミールプランと区別。?/g, '')
          .replace(/食費の方式：?/g, '')
          .trim();
        if (cleaned) costNoteParts.push(cleaned);
      }
    }

    // 04 Academics (from legacy .academics03)
    const aSec = articleEl.querySelector('.academics03');
    const acMap = new Map();
    if (aSec) {
      for (const tr of aSec.querySelectorAll('.academic-table tr')) {
        if (tr.classList.contains('academic-group')) continue;
        const th = tr.querySelector('th');
        const td = tr.querySelector('td');
        if (!th || !td) continue;
        const key = cleanText(th.textContent);
        const clone = td.cloneNode(true);
        clone.querySelectorAll('a').forEach(a => a.remove());
        const val = cleanText(clone.textContent);
        if (val) acMap.set(key, val);
      }
    }
    const rawType = acMap.get('学校区分') || '';
    const rawStudents = acMap.get('学生数') || acMap.get('規模・構成') || '';
    const rawRatio = acMap.get('学生構成等') || '';
    let intlLine = '';
    let ratioSuffix = '';
    if (rawRatio) {
      const mIntl = rawRatio.match(/(?:学部)?留学生相当\s*([0-9.]+%)/);
      if (mIntl) intlLine = `留学生相当 ${mIntl[1]}`;
      const mRatio = rawRatio.match(/学生[／/]教員\s*([0-9]+[:：][0-9]+)/);
      if (mRatio) ratioSuffix = `（教員比 ${mRatio[1].replace('：', ':')}）`;
    }
    const studentCount = rawStudents.replace(/（学部・大学院計[^）]*）/g, '').trim();
    const typeSize = [rawType.replace(/を持つ大学/, 'あり'), studentCount ? `${studentCount}${ratioSuffix}` : '']
      .filter(Boolean).join(' ／ ');

    const rawRank = acMap.get('全米・世界') || '';
    const otherRank = (rawRank && !/未確認/.test(rawRank)) ? rawRank : '';

    const aidPrimary = acMap.get('学内給付') || '';
    const aidMerit = acMap.get('学業奨学金') || '';
    let aidText = '';
    if (aidPrimary && !/未確認/.test(aidPrimary)) {
      aidText = aidPrimary.replace(/2023[-–]2024・全日制初入学者、学業・家計等合算/g, '（NCES）').replace(/\s+/g, ' ').trim();
    }
    if (aidMerit && !/未確認/.test(aidMerit)) {
      aidText = aidText ? `${aidText} ${aidMerit}` : aidMerit;
    }

    const majorField = acMap.get('学位・分野') || '';
    const majorCert = acMap.get('専門認証') || '';
    const majorLearn = acMap.get('学び・実践') || '';
    let majors = [majorField, majorCert && !/未確認/.test(majorCert) ? `（${majorCert.replace(/。$/, '')}認証）` : '']
      .filter(Boolean).join(' ');
    const careerRaw = acMap.get('実習・就職') || acMap.get('就職・地域') || '';
    let career = '';
    if (careerRaw && !/未確認|出典欄を参照/.test(careerRaw)) career = careerRaw;
    if (!career && majorLearn && !/未確認/.test(majorLearn)) career = majorLearn;

    const earnRaw = acMap.get('卒業5年後') || '';
    const earnMatch = earnRaw.match(/\$[0-9,]+/);
    const earnings5yr = earnMatch ? `${earnMatch[0]}（年収中央値）` : '';

    // 05 Coaches
    const coaches = [];
    for (const st of articleEl.querySelectorAll('.coaches05 .staff')) {
      const name = cleanText(st.querySelector('strong')?.textContent || '');
      const role = cleanText(st.querySelector('span')?.textContent || '').replace(/\s*\/\s*(?:Head|Assistant) Coach/i, m => m.includes('Head') ? 'Head Coach' : 'Assistant Coach').replace(/^(?:HC|AC)\s*Head Coach$/i, 'Head Coach').replace(/^(?:HC|AC)\s*Assistant Coach$/i, 'Assistant Coach').replace(/（監督）/g, '').trim();
      const email = cleanText(st.querySelector('a[href^="mailto:"]')?.textContent || '');
      const photo = upgradeSidearmPhotoUrl(st.querySelector('img')?.getAttribute('src') || '');
      if (name || email) coaches.push({ name, role, email, photo_url: photo });
    }

    // 06 Roster
    const roster = { df: null, mf: null, fw: null, gk: null };
    const rSec = articleEl.querySelector('.personal06');
    if (rSec) {
      for (const chip of rSec.querySelectorAll('.roster-chip')) {
        const pos = cleanText(chip.querySelector('b')?.textContent || '').toUpperCase();
        const cntText = cleanText(chip.querySelector('strong')?.textContent || '');
        const m = cntText.match(/(\d+)/);
        if (m && ['DF', 'MF', 'FW', 'GK'].includes(pos)) {
          roster[pos.toLowerCase()] = parseInt(m[1], 10);
        }
      }
    }

    const own = detectStateAndOwnership(vis.map_label, vis.map_svg, rawType + ' ' + nameEn);
    const badges = [
      row.division || rawBadges[0] || '',
      row.conference || rawBadges[1] || '',
      own.badge || rawBadges[2] || ''
    ].filter(Boolean);

    const routeUrl = buildGoogleMapsTransitUrl(nameEn, vis.map_label || own.stateCode, row.latitude, row.longitude);

    return buildV22Data({
      colors: styleColors,
      name_en: nameEn,
      name_jp: nameJp,
      badges,
      logo_url: logoUrl,
      official_hp_url: hpUrl,
      official_ig_url: igUrl,
      updated_at: articleEl.dataset.updated || row.updated_at,
      soccer: {
        achievements,
        record_2026_main: recMain,
        record_2026_sub: recSubRaw,
        stadium: stadiumText,
        weight_room: weightText
      },
      life: {
        town,
        shopping_transit: transit,
        route_qr_url: routeUrl,
        dorm,
        meals_support: '',
        campus_support: ''
      },
      costs: {
        items: rawCostItems,
        note: costNoteParts.join(' ')
      },
      visuals: vis,
      academics: {
        type_size: typeSize,
        demographics_intl: intlLine,
        demographics_race: '',
        aid: aidText,
        other: otherRank,
        majors,
        learning_style: '',
        career,
        earnings_5yr: earnings5yr,
        outcomes_note: ''
      },
      coaches: coaches.slice(0, 2),
      roster_2026: roster
    }, row, extras);
  }

  function buildV22Data(raw = {}, row = {}, extras = {}) {
    const legacyVis = extras.legacyVisuals || {};
    const v22 = raw || {};
    const nameEn = cleanText(v22.name_en || row.school_name || row.name || '');
    const nameJp = cleanText(v22.name_jp || '');
    const colors = {
      primary: v22.colors?.primary || '#1b365d',
      accent: v22.colors?.accent || '#c59b27'
    };

    const rawItems = Array.isArray(v22.costs?.items) ? v22.costs.items : [];
    const normalizedItems = [];
    let totalUsd = 0;
    let hasUnknownCost = false;
    for (const item of rawItems) {
      if (!item || !item.label) continue;
      if (/たびほ|健康保険/.test(item.label)) continue;
      const amt = item.amount_usd !== undefined ? parseUsd(item.amount_usd) : parseUsd(item.display);
      if (amt !== null) {
        totalUsd += amt;
        normalizedItems.push({ label: item.label, display: formatUsd(amt), amount_usd: amt });
      } else if (item.display) {
        hasUnknownCost = true;
        normalizedItems.push({ label: item.label, display: item.display, amount_usd: null });
      }
    }
    normalizedItems.push({
      label: `健康保険（たびほ1年・全校統一：${TABIHO_JPY.toLocaleString('en-US')}円）`,
      display: formatUsd(TABIHO_USD),
      amount_usd: TABIHO_USD,
      url: TABIHO_URL
    });
    totalUsd += TABIHO_USD;

    const visuals = {
      stadium_photo: safeImgSrc(v22.visuals?.stadium_photo || legacyVis.stadium_photo || ''),
      stadium_caption: cleanText(v22.visuals?.stadium_caption || legacyVis.stadium_caption || ''),
      weight_room_photo: safeImgSrc(v22.visuals?.weight_room_photo || legacyVis.weight_room_photo || ''),
      weight_room_caption: cleanText(v22.visuals?.weight_room_caption || legacyVis.weight_room_caption || ''),
      dorm_photo: safeImgSrc(v22.visuals?.dorm_photo || ''),
      dorm_caption: cleanText(v22.visuals?.dorm_caption || ''),
      dorm_floorplan_photo: safeImgSrc(v22.visuals?.dorm_floorplan_photo || ''),
      dorm_floorplan_caption: cleanText(v22.visuals?.dorm_floorplan_caption || ''),
      map_svg: v22.visuals?.map_svg || legacyVis.map_svg || '',
      map_label: cleanText(v22.visuals?.map_label || legacyVis.map_label || '')
    };

    const hpUrl = safeUrl(v22.official_hp_url || '');
    const igUrl = safeUrl(v22.official_ig_url || row.instagram_url || extras.instagramUrl || '');
    const routeUrl = safeUrl(
      v22.life?.route_qr_url ||
      buildGoogleMapsTransitUrl(nameEn, visuals.map_label, row.latitude, row.longitude)
    );

    const legacyCoachPhotos = Array.isArray(extras.legacyCoachPhotos) ? extras.legacyCoachPhotos : [];
    const coaches = (Array.isArray(v22.coaches) ? v22.coaches : []).slice(0, 2).map((c, idx) => {
      const name = cleanText(c?.name || '');
      const email = cleanText(c?.email || '');
      let photoUrl = upgradeSidearmPhotoUrl(c?.photo_url || '');
      if (!photoUrl && legacyCoachPhotos.length) {
        const em = email.toLowerCase();
        const nm = name.toLowerCase();
        const match = (em && legacyCoachPhotos.find(p => (p.email || '').toLowerCase() === em))
          || (nm && legacyCoachPhotos.find(p => (p.name || '').toLowerCase() === nm))
          || legacyCoachPhotos[idx];
        if (match?.photo_url) photoUrl = upgradeSidearmPhotoUrl(match.photo_url);
      }
      return {
        name,
        role: cleanText(c?.role || ''),
        email,
        photo_url: photoUrl
      };
    });

    return {
      schema: 'v2.2',
      slug: row.slug || v22.slug || `school-${row.university_id || 'x'}`,
      university_id: row.university_id || v22.university_id || null,
      updated_at: formatUpdatedDate(v22.updated_at || row.updated_at),
      colors,
      name_en: nameEn,
      name_jp: nameJp,
      badges: Array.isArray(v22.badges) ? v22.badges.filter(Boolean) : [],
      logo_url: safeImgSrc(v22.logo_url || extras.legacyLogoUrl || ''),
      logo_monogram: buildLogoFallbackMonogram(nameEn),
      official_hp_url: hpUrl,
      official_ig_url: igUrl,
      soccer: {
        tactics: cleanText(v22.soccer?.tactics || ''),
        achievements: cleanText(v22.soccer?.achievements || ''),
        record_2026_main: cleanText(v22.soccer?.record_2026_main || ''),
        record_2026_sub: cleanText(v22.soccer?.record_2026_sub || ''),
        japanese_players: cleanText(v22.soccer?.japanese_players || ''),
        stadium: cleanText(v22.soccer?.stadium || ''),
        weight_room: cleanText(v22.soccer?.weight_room || '')
      },
      life: {
        town: cleanText(v22.life?.town || ''),
        climate_airport: cleanText(v22.life?.climate_airport || ''),
        shopping_transit: cleanText(v22.life?.shopping_transit || ''),
        route_qr_url: routeUrl,
        dorm: cleanText(v22.life?.dorm || ''),
        meals_support: cleanText(v22.life?.meals_support || ''),
        campus_support: cleanText(v22.life?.campus_support || '')
      },
      costs: (() => {
        const rw = v22.costs?.waiver_total;
        let waiverTotal = null;
        if (rw && typeof rw === 'object') {
          const wAmt = parseUsd(rw.amount_usd);
          if (wAmt !== null && wAmt > 0) {
            waiverTotal = {
              label: cleanText(rw.label || '州内学費適用時（奨学金要件充足時）'),
              amount_usd: wAmt,
              display: formatUsd(wAmt),
              jpy_display: `（${formatJpyApprox(wAmt)}）`,
              detail: cleanText(rw.detail || '')
            };
          }
        }
        return {
          items: normalizedItems,
          total_usd: totalUsd,
          total_display: totalUsd > 0 ? formatUsd(totalUsd) : '要確認',
          total_jpy_display: totalUsd > 0 ? `（${formatJpyApprox(totalUsd)}）` : '',
          waiver_total: waiverTotal,
          partial_warning: hasUnknownCost,
          note: cleanText(v22.costs?.note || '')
        };
      })(),
      visuals,
      academics: {
        type_size: cleanText(v22.academics?.type_size || ''),
        demographics_intl: cleanText(v22.academics?.demographics_intl || ''),
        demographics_race: cleanText(v22.academics?.demographics_race || ''),
        aid: cleanText(v22.academics?.aid || ''),
        other: cleanText(v22.academics?.other || ''),
        majors: cleanText(v22.academics?.majors || ''),
        learning_style: cleanText(v22.academics?.learning_style || ''),
        career: cleanText(v22.academics?.career || ''),
        earnings_5yr: cleanText(v22.academics?.earnings_5yr || ''),
        outcomes_note: cleanText(v22.academics?.outcomes_note || '')
      },
      coaches,
      roster_2026: (() => {
        const toInt = v => (Number.isInteger(v) ? v : null);
        const rr = v22.roster_2026 || {};
        const rg = (rr.graduating && typeof rr.graduating === 'object') ? rr.graduating : {};
        const gDf = toInt(rg.df !== undefined ? rg.df : rr.df);
        const gMf = toInt(rg.mf !== undefined ? rg.mf : rr.mf);
        const gFw = toInt(rg.fw !== undefined ? rg.fw : rr.fw);
        const gGk = toInt(rg.gk !== undefined ? rg.gk : rr.gk);
        const gAll = [gDf, gMf, gFw, gGk].every(Number.isInteger);
        const gCnt = toInt(rg.count) !== null ? rg.count : (gAll ? gDf + gMf + gFw + gGk : null);
        const rt = rr.total;
        let total = null;
        if (rt && typeof rt === 'object') {
          const tDf = toInt(rt.df);
          const tMf = toInt(rt.mf);
          const tFw = toInt(rt.fw);
          const tGk = toInt(rt.gk);
          const rCnt = toInt(rt.count);
          if ([tDf, tMf, tFw, tGk, rCnt].some(Number.isInteger)) {
            const allT = [tDf, tMf, tFw, tGk].every(Number.isInteger);
            const cnt = rCnt !== null ? rCnt : (allT ? tDf + tMf + tFw + tGk : null);
            total = { df: tDf, mf: tMf, fw: tFw, gk: tGk, count: cnt, other: cleanText(rt.other || '') };
          }
        }
        return {
          df: gDf,
          mf: gMf,
          fw: gFw,
          gk: gGk,
          graduating: { df: gDf, mf: gMf, fw: gFw, gk: gGk, count: gCnt },
          total,
          class_summary: cleanText(rr.class_summary || ''),
          perspective: cleanText(rr.perspective || ''),
          note: cleanText(rr.note || '')
        };
      })()
    };
  }

  function qrSvgMarkup(url, label) {
    if (!url || !root.RecruitingQR) return '';
    try {
      return root.RecruitingQR.toSvg(url, { ecc: 'L', quiet: 2, fg: '#111111', bg: '#ffffff', label });
    } catch {
      return '';
    }
  }

  function renderCategoryRows(groups) {
    const out = [];
    for (const g of groups) {
      const visible = g.rows.filter(r => r && r.html);
      if (!visible.length) continue;
      out.push(`<tr class="v22-cat"><th colspan="2" scope="colgroup">${esc(g.title)}</th></tr>`);
      for (const r of visible) {
        out.push(`<tr><th scope="row">${esc(r.label)}</th><td>${r.html}</td></tr>`);
      }
    }
    return out.join('');
  }

  function coachPlaceholderSvg() {
    return '<svg class="v22-coach-placeholder-svg" viewBox="0 0 36 42" aria-hidden="true"><circle cx="18" cy="14" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6,37 C6,28 11,24 18,24 C25,24 30,28 30,37" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>顔写真</span>';
  }

  function renderV22Sheet(data) {
    const d = data?.schema === 'v2.2' ? data : buildV22Data(data || {});
    const primary = d.colors.primary || '#1b365d';
    const accent = d.colors.accent || '#c59b27';

    const logoHtml = d.logo_url
      ? `<img class="v22-logo-img" src="${esc(d.logo_url)}" alt="${esc(d.name_en)} 公式ロゴ" referrerpolicy="no-referrer" data-monogram="${esc(d.logo_monogram)}">`
      : `<span class="v22-logo-monogram">${esc(d.logo_monogram)}</span>`;

    const hpQrSvg = qrSvgMarkup(d.official_hp_url, `${d.name_en} 男子サッカー公式HP QRコード`);
    const igQrSvg = qrSvgMarkup(d.official_ig_url, `${d.name_en} 男子サッカー公式Instagram QRコード`);
    const headQrsHtml = [
      hpQrSvg ? `<a class="v22-qr-card" href="${esc(d.official_hp_url)}" target="_blank" rel="noopener noreferrer">${hpQrSvg}<span>公式HP</span></a>` : '',
      igQrSvg ? `<a class="v22-qr-card" href="${esc(d.official_ig_url)}" target="_blank" rel="noopener noreferrer">${igQrSvg}<span>公式IG</span></a>` : ''
    ].filter(Boolean).join('');

    // 01 Soccer rows
    const recordHtml = d.soccer.record_2026_main
      ? `<span class="v22-rec-main">${esc(d.soccer.record_2026_main)}</span>${d.soccer.record_2026_sub ? ` <span class="v22-rec-sub">${esc(d.soccer.record_2026_sub)}</span>` : ''}`
      : '';
    const sec01Rows = renderCategoryRows([
      {
        title: 'チーム戦術・実績',
        rows: [
          { label: '戦術傾向', html: d.soccer.tactics ? esc(d.soccer.tactics) : '' },
          { label: '主な実績', html: d.soccer.achievements ? esc(d.soccer.achievements) : '' },
          { label: '2026年戦績', html: recordHtml },
          { label: '日本人実績', html: d.soccer.japanese_players ? esc(d.soccer.japanese_players) : '' }
        ]
      },
      {
        title: 'ホーム施設・トレーニング環境',
        rows: [
          { label: 'スタジアム', html: d.soccer.stadium ? esc(d.soccer.stadium) : '' },
          { label: 'ウエイト室', html: d.soccer.weight_room ? esc(d.soccer.weight_room) : '' }
        ]
      }
    ]);

    // 02 Dorm & Life rows
    const routeQrSvg = d.life.route_qr_url ? qrSvgMarkup(d.life.route_qr_url, 'Google Maps 経路案内QR') : '';
    const transitHtml = (d.life.shopping_transit || routeQrSvg)
      ? `<div class="v22-transit-cell"><div class="v22-transit-text">${esc(d.life.shopping_transit || '周辺商業・交通アクセス（経路QR参照）')}</div>${routeQrSvg ? `<a class="v22-route-qr" href="${esc(d.life.route_qr_url)}" target="_blank" rel="noopener noreferrer">${routeQrSvg}<span>経路QR</span></a>` : ''}</div>`
      : '';
    const sec02Rows = renderCategoryRows([
      {
        title: '立地・周辺環境・交通アクセス',
        rows: [
          { label: '街と周辺', html: d.life.town ? esc(d.life.town) : '' },
          { label: '気候・空港', html: d.life.climate_airport ? esc(d.life.climate_airport) : '' },
          { label: '商業・交通', html: transitHtml }
        ]
      },
      {
        title: '住居・食事・生活支援',
        rows: [
          { label: '学生寮', html: d.life.dorm ? esc(d.life.dorm) : '' },
          { label: '食事・支援', html: d.life.meals_support ? esc(d.life.meals_support) : '' },
          { label: '生活支援', html: d.life.campus_support ? esc(d.life.campus_support) : '' }
        ]
      }
    ]);

    // 02 Dorm visuals (optional; shown only when populated)
    const dormCards = [];
    if (d.visuals.dorm_photo) {
      dormCards.push(`<figure class="v22-photo-card v22-dorm-card" data-photo-role="dorm"><img class="v22-photo-img" src="${esc(d.visuals.dorm_photo)}" alt="${esc(d.visuals.dorm_caption || '編入生向け学生寮')}" referrerpolicy="no-referrer"><figcaption>${esc(d.visuals.dorm_caption || '編入生向け学生寮')}</figcaption></figure>`);
    }
    if (d.visuals.dorm_floorplan_photo) {
      dormCards.push(`<figure class="v22-photo-card v22-dorm-card is-floorplan" data-photo-role="dorm-floorplan"><img class="v22-photo-img" src="${esc(d.visuals.dorm_floorplan_photo)}" alt="${esc(d.visuals.dorm_floorplan_caption || '部屋レイアウト・間取り')}" referrerpolicy="no-referrer"><figcaption>${esc(d.visuals.dorm_floorplan_caption || '部屋レイアウト・間取り')}</figcaption></figure>`);
    }
    const dormVisualsHtml = dormCards.length
      ? `<div class="v22-dorm-visuals${dormCards.length === 1 ? ' is-single' : ''}">${dormCards.join('')}</div>`
      : '';

    // 03 Costs
    const costRowsHtml = d.costs.items.map(it =>
      `<tr><th scope="row">${esc(it.label)}</th><td>${esc(it.display)}</td></tr>`
    ).join('');
    const costNoteCombined = [
      `※$1＝${JPY_PER_USD}円換算。`,
      d.costs.partial_warning ? '一部項目未確認。' : '',
      d.costs.note
    ].filter(Boolean).join(' ');
    const waiverHtml = d.costs.waiver_total
      ? `<div class="v22-cost-alt"><div class="v22-cost-alt-head"><span>★${esc(d.costs.waiver_total.label)}</span><b>${esc(d.costs.waiver_total.display)}<span>${esc(d.costs.waiver_total.jpy_display)}</span></b></div>${d.costs.waiver_total.detail ? `<div class="v22-cost-alt-detail">${esc(d.costs.waiver_total.detail)}</div>` : ''}</div>`
      : '';

    // Visuals (top-right): Stadium top, Weight Room bottom, Map right
    const photoSlot = (url, caption, fallbackLabel, role) => {
      const safe = safeImgSrc(url);
      if (safe) {
        return `<figure class="v22-photo-card" data-photo-role="${role}"><img class="v22-photo-img" src="${esc(safe)}" alt="${esc(caption || fallbackLabel)}" referrerpolicy="no-referrer"><figcaption>${esc(caption || fallbackLabel)}</figcaption></figure>`;
      }
      return `<figure class="v22-photo-card is-missing" data-photo-role="${role}"><div class="v22-photo-empty">${esc(caption || fallbackLabel)}<small>公式写真未確認</small></div></figure>`;
    };
    const visualsHtml = `
      <div class="v22-visuals">
        <div class="v22-photos">
          ${photoSlot(d.visuals.stadium_photo, d.visuals.stadium_caption || 'ホームスタジアム', 'ホームスタジアム', 'ground')}
          ${photoSlot(d.visuals.weight_room_photo, d.visuals.weight_room_caption || '学内ウエイトルーム', '学内ウエイトルーム', 'indoor')}
        </div>
        <aside class="v22-map-card" aria-label="所在地マップ">
          <div class="v22-map-svg">${d.visuals.map_svg ? sanitizeSvgColor(d.visuals.map_svg, primary, accent) : '<div class="v22-map-empty">地図準備中</div>'}</div>
          ${d.visuals.map_label ? `<div class="v22-map-label">${esc(d.visuals.map_label)}</div>` : ''}
        </aside>
      </div>`;

    // 04 Academics & Earnings
    const demoHtml = [
      d.academics.demographics_intl ? `<div>${esc(d.academics.demographics_intl)}</div>` : '',
      d.academics.demographics_race ? `<div>${esc(d.academics.demographics_race)}</div>` : ''
    ].filter(Boolean).join('');
    const earnHtml = d.academics.earnings_5yr
      ? `<b>${esc(d.academics.earnings_5yr)}</b><div class="v22-micro-note">※米教育省Scorecard</div>`
      : '';
    const sec04Rows = renderCategoryRows([
      {
        title: '基本情報',
        rows: [
          { label: '区分・規模', html: d.academics.type_size ? esc(d.academics.type_size) : '' },
          { label: '人種・構成', html: demoHtml },
          { label: '学内給付', html: d.academics.aid ? esc(d.academics.aid) : '' },
          { label: '評価・特徴', html: d.academics.other ? esc(d.academics.other) : '' }
        ]
      },
      {
        title: '専攻と学び',
        rows: [
          { label: '学位・分野', html: d.academics.majors ? esc(d.academics.majors) : '' },
          { label: '学びの特徴', html: d.academics.learning_style ? esc(d.academics.learning_style) : '' },
          { label: '実践・就業', html: d.academics.career ? esc(d.academics.career) : '' }
        ]
      },
      {
        title: '卒業後の収入',
        rows: [
          { label: '5年後収入', html: earnHtml },
          { label: '進路・ROI', html: d.academics.outcomes_note ? esc(d.academics.outcomes_note) : '' }
        ]
      }
    ]);

    // 05 Coaches
    const coachCardsHtml = d.coaches.length
      ? d.coaches.map(c => {
        const emailLen = (c.email || '').length;
        const emailClass = emailLen >= 27 ? 'is-xlong' : emailLen >= 21 ? 'is-long' : '';
        const photoHtml = c.photo_url
          ? `<img class="v22-coach-img" src="${esc(c.photo_url)}" alt="${esc(c.name)}" referrerpolicy="no-referrer">`
          : `<div class="v22-coach-missing">${coachPlaceholderSvg()}</div>`;
        return `<div class="v22-coach-card">${photoHtml}<div class="v22-coach-info"><strong>${esc(c.name || '未確認')}</strong><span>${esc(c.role || '')}</span>${c.email ? `<a class="${emailClass}" href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '<span class="v22-coach-noemail">メール非公開</span>'}</div></div>`;
      }).join('')
      : '<p class="v22-empty-note">指導スタッフ情報確認中</p>';

    // 06 Roster
    const r = d.roster_2026;
    const fmtCnt = v => (Number.isInteger(v) ? `${v}名` : '—');
    const hasTotal = Boolean(r.total && [r.total.df, r.total.mf, r.total.fw, r.total.gk, r.total.count].some(Number.isInteger));
    const hasGrad = [r.df, r.mf, r.fw, r.gk].some(Number.isInteger);
    const gradTotal = Number.isInteger(r.graduating?.count) ? r.graduating.count : null;
    let rosterBarHtml = '<p class="v22-roster-note">2026年公式ロスター人数は確認中。</p>';
    if (hasTotal || hasGrad) {
      const totalRow = hasTotal
        ? `<tr class="v22-roster-row-all"><th scope="row">全体ロスター</th><td>${fmtCnt(r.total.df)}</td><td>${fmtCnt(r.total.mf)}</td><td>${fmtCnt(r.total.fw)}</td><td>${fmtCnt(r.total.gk)}</td><td class="v22-roster-total-cell">${fmtCnt(r.total.count)}</td></tr>`
        : '';
      const gradRow = hasGrad
        ? `<tr class="v22-roster-row-grad"><th scope="row">卒業見込 (Sr/Gr)</th><td>${fmtCnt(r.df)}</td><td>${fmtCnt(r.mf)}</td><td>${fmtCnt(r.fw)}</td><td>${fmtCnt(r.gk)}</td><td class="v22-roster-total-cell">${fmtCnt(gradTotal)}</td></tr>`
        : '';
      const notes = [
        hasTotal && r.total.other ? `<p class="v22-roster-note">${esc(r.total.other.startsWith('※') ? r.total.other : `※全体ロスターには上記に加え ${r.total.other} を含む。`)}</p>` : '',
        r.class_summary ? `<p class="v22-roster-detail"><b>学年・構成：</b>${esc(r.class_summary)}</p>` : '',
        r.perspective ? `<p class="v22-roster-detail"><b>編入の視点：</b>${esc(r.perspective)}</p>` : '',
        (!r.class_summary && !r.perspective) ? `<p class="v22-roster-note">${esc(r.note || '2026年公式ロスターの最上級生（Senior／Grad）人数。')}</p>` : ''
      ].filter(Boolean).join('');
      rosterBarHtml = `<table class="v22-roster-table"><colgroup><col class="v22-roster-lbl"><col><col><col><col><col class="v22-roster-sum"></colgroup><thead><tr><th>区分</th><th>DF</th><th>MF</th><th>FW</th><th>GK</th><th>計</th></tr></thead><tbody>${totalRow}${gradRow}</tbody></table>${notes ? `<div class="v22-roster-notes">${notes}</div>` : ''}`;
    }

    const colGroupHtml = '<colgroup><col class="v22-col-label"><col></colgroup>';
    return `
<article class="sheet sheet-v22" id="${esc(d.slug)}" data-crm-id="${esc(d.university_id ?? '')}" data-updated="${esc(d.updated_at)}" style="--primary:${esc(primary)};--accent:${esc(accent)};--navy:${esc(primary)};--spirit:${esc(accent)}">
  <header class="v22-head">
    <div class="v22-head-left">
      <div class="v22-logo-box">${logoHtml}</div>
      <div class="v22-titles">
        <h2>${esc(d.name_en)}</h2>
        ${d.name_jp ? `<div class="v22-jp">${esc(d.name_jp)}</div>` : ''}
        <div class="v22-badges">${d.badges.map(b => `<span>${esc(b)}</span>`).join('')}</div>
      </div>
    </div>
    ${headQrsHtml ? `<div class="v22-head-qrs">${headQrsHtml}</div>` : ''}
  </header>
  <div class="v22-body">
    <div class="v22-col v22-col-left">
      <section class="v22-sec v22-sec-01">
        <h3><span class="v22-num">01</span> サッカー｜戦術・成績・施設</h3>
        <table class="v22-table">${colGroupHtml}<tbody>${sec01Rows}</tbody></table>
      </section>
      <section class="v22-sec v22-sec-02">
        <h3><span class="v22-num">02</span> 寮と暮らし｜街・住居・アクセス</h3>
        <table class="v22-table">${colGroupHtml}<tbody>${sec02Rows}</tbody></table>
        ${dormVisualsHtml}
      </section>
      <section class="v22-sec v22-sec-03">
        <h3><span class="v22-num">03</span> 費用｜年間総額・学費・寮費・保険</h3>
        <div class="v22-cost-box">
          <table class="v22-cost-table"><tbody>${costRowsHtml}</tbody></table>
          <div class="v22-cost-total"><span>年間参考総額（奨学金前）</span><b>${esc(d.costs.total_display)}<span>${esc(d.costs.total_jpy_display)}</span></b></div>
          ${waiverHtml}
          <p class="v22-cost-note">${esc(costNoteCombined)}</p>
        </div>
      </section>
    </div>
    <div class="v22-col v22-col-right">
      ${visualsHtml}
      <section class="v22-sec v22-sec-04">
        <h3><span class="v22-num">04</span> 学校と学びの特徴｜卒業後の収入</h3>
        <table class="v22-table">${colGroupHtml}<tbody>${sec04Rows}</tbody></table>
      </section>
      <section class="v22-sec v22-sec-05">
        <h3><span class="v22-num">05</span> コーチ｜指導スタッフ・連絡先</h3>
        <div class="v22-coaches">${coachCardsHtml}</div>
      </section>
      <section class="v22-sec v22-sec-06">
        <h3><span class="v22-num">06</span> 2026年ロスターと編入への視点</h3>
        ${rosterBarHtml}
      </section>
    </div>
  </div>
  <footer class="v22-foot">
    <span>米国大学サッカー進学・編入検討シート</span>
    <span>${esc(d.updated_at)}更新 ｜ ${esc(d.name_en)}</span>
  </footer>
</article>`.trim();
  }

  const api = {
    JPY_PER_USD,
    TABIHO_JPY,
    TABIHO_USD,
    TABIHO_URL,
    coachPlaceholderSvg,
    buildGoogleMapsTransitUrl,
    buildV22Data,
    extractLegacyCoachPhotos,
    extractLegacyReport,
    extractVisualsFromArticle,
    renderV22Sheet
  };

  root.SchoolReportV22 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
