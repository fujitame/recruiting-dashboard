
const supabaseCfg=window.RecruitingSupabaseConfig||{};
const client=(supabaseCfg.url&&supabaseCfg.anonKey)?window.supabase?.createClient(supabaseCfg.url,supabaseCfg.anonKey):null;
const app=document.getElementById('report-app'),gate=document.getElementById('gate'),statusEl=document.getElementById('report-status');
let epoch=0;
function clearReports(){epoch++;app.replaceChildren();app.hidden=true;gate.hidden=false;statusEl.hidden=true;}

let activePrintFrame=null;
function printLayoutCss(){
  function walk(rules){return [...rules].map(rule=>{
    if(rule.type===CSSRule.MEDIA_RULE)return /(^|[,\s])print([,\s]|$)/i.test(rule.conditionText)?walk(rule.cssRules):'';
    return rule.cssText;
  }).join('\n');}
  return [...document.styleSheets].map(sheet=>{try{return walk(sheet.cssRules);}catch{return '';}}).join('\n');
}
function rebalanceReportPrintSheet(sheet,doc){
  const number=el=>el?.querySelector(':scope > h3 .num')?.textContent.trim();
  const overview=sheet.querySelector('.overview01'),grid=overview?.querySelector('.overview-grid');
  const heading=overview?.querySelector(':scope > h3'),copy=grid?.querySelector(':scope > .overview-copy'),visuals=grid?.querySelector(':scope > .overview-visuals');
  const life=sheet.querySelector('.life-academics'),lower=sheet.querySelector('.lower-report');
  const sections=life?[...life.querySelectorAll(':scope > .section')]:[];
  const s02=sections.find(el=>number(el)==='02'),s03=sections.find(el=>number(el)==='03');
  const s04=lower?.querySelector('.costs04'),s05=lower?.querySelector('.coaches05'),s06=lower?.querySelector('.personal06');
  if(!overview||!heading||!copy||!visuals||!s02||!s03)return null;
  sheet.classList.add('print-balanced');
  const photos=visuals.querySelector('.campus-photos');
  if(photos&&!photos.classList.contains('verified-photos')){
    const figures=[...photos.querySelectorAll(':scope > figure')].map(figure=>{
      const img=figure.querySelector('img.photo'),caption=figure.querySelector('figcaption')?.textContent||'';
      const text=((img?.alt||'')+' '+caption).toLowerCase();
      const unrelated=/\b(baseball|softball|tennis|golf|pitching|mbb)\b/i.test(text);
      const outdoor=/\b(outdoors?|exterior|outside|aerial)\b/i.test(text);
      const indoor=!unrelated&&!outdoor&&/\b(weight room|weight training|strength|sports performance|fitness center|training facility)\b|ウェイト|ウエイト|筋力トレーニング/i.test(text);
      const soccer=/\b(soccer|football|men.s soccer|match ground|pitch)\b|サッカー|ホームグラウンド|試合会場/i.test(text);
      const ground=!unrelated&&(soccer||figure.classList.contains('stadium')||/\b(field|stadium|pitch|ground)\b|グラウンド/i.test(text));
      const facility=!unrelated&&!ground&&(indoor||figure.classList.contains('facility'));
      const venue=(img?.alt||caption).toLowerCase().replace(/(official|photo|image|view|overview|match|ground|soccer|men.?s|facility|pitch|field|stadium|photo|university|大学公式|男子サッカーのホームグラウンド)/g,'').replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff]+/g,' ').trim();
      return{figure,indoor,ground,facility,soccer,venue,unrelated};
    });
    const facility=figures.filter(x=>x.indoor)[0];
    const ground=figures.filter(x=>x.ground).sort((a,b)=>Number(b.soccer)-Number(a.soccer))[0];
    const keep=[];if(facility)keep.push(facility.figure);if(ground&&ground.figure!==facility?.figure)keep.push(ground.figure);
    photos.replaceChildren(...keep);
    if(!keep.length){const figure=doc.createElement('figure'),placeholder=doc.createElement('div'),caption=doc.createElement('figcaption');figure.className='campus-shot';placeholder.className='photo-missing';placeholder.textContent='確認出来ず';caption.textContent='屋内トレーニング施設・男子サッカーのグラウンド写真は確認出来ず';figure.append(placeholder,caption);photos.append(figure);}
  }
  const titleBlock=doc.createElement('section');titleBlock.className='section overview01 print-overview-title';titleBlock.append(heading);
  const columns=doc.createElement('div');columns.className='print-columns';
  const left=doc.createElement('div'),right=doc.createElement('div');left.className='print-column print-column-left';right.className='print-column print-column-right';
  left.append(copy,s02);right.append(visuals,s03);columns.append(left,right);
  const footer=sheet.querySelector(':scope > .sheet-foot');
  const wrappers=new Set([overview,life,lower]);
  const retained=[...sheet.children].filter(el=>!wrappers.has(el)&&el!==footer);
  const qrItems=retained.filter(el=>el.matches('.qr,.qr-row,.qr-links,.report-qr,.official-ig-qr')||el.querySelector('img[alt*="QR"],svg[aria-label*="QR"]'));
  sheet.replaceChildren(...retained.filter(el=>!qrItems.includes(el)),titleBlock,columns,...qrItems,...(footer?[footer]:[]));
  return{left,right,costs:s04,coaches:s05,roster:s06};
}
async function prepareReportPrint(id){
  const articles=[...document.querySelectorAll('#schools > article.sheet')].filter(a=>!id||a.id===id);
  if(!articles.length)throw new Error('印刷する学校が見つかりません。');
  if(activePrintFrame)activePrintFrame.remove();
  const frame=document.createElement('iframe');activePrintFrame=frame;
  frame.title='学校評価シート 印刷用';
  frame.setAttribute('aria-hidden','true');
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;pointer-events:none';
  document.body.appendChild(frame);
  const doc=frame.contentDocument;
  const overrides=`
    @page{size:A4 portrait;margin:0}
    html,body{margin:0!important;padding:0!important;width:210mm!important;background:#fff!important}
    *,*::before,*::after{animation:none!important;transition:none!important}
    .print-paper{position:relative!important;display:block!important;box-sizing:border-box!important;width:210mm!important;height:297mm!important;padding:5mm 8mm!important;margin:0!important;border:0!important;break-before:auto!important;break-after:page!important;break-inside:avoid!important;page-break-after:always!important;overflow:visible!important}
    .print-paper:last-child{break-after:auto!important;page-break-after:auto!important}
    .print-content{position:absolute!important;top:5mm!important;left:8mm!important;width:194mm!important}
    .print-content>.sheet{position:static!important;display:flow-root!important;width:194mm!important;height:auto!important;min-height:0!important;max-height:none!important;padding:0!important;margin:0!important;box-shadow:none!important;break-before:auto!important;break-after:auto!important;break-inside:auto!important;page-break-after:auto!important;transform-origin:top left!important;overflow:visible!important}
    .two-col,.overview-grid{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:17px!important}
    .life-academics>.section{min-width:0!important}
    .school-titles,.overview-copy,.right-stack{min-width:0!important}
    .staff-pair .staff>div{min-width:0!important}
    .staff-pair .staff strong,.staff-pair .staff span{white-space:normal!important}
    .staff-pair .staff a{white-space:normal!important;overflow-wrap:anywhere!important}
    .sheet-head .school-titles h2{font-size:24px!important}
    .sheet-head .jp-title{font-size:11.5px!important}
    /* Unreplied generated reports: match the replied sheets' one-page A4 density. */
    .sheet.generated{font-size:11px!important;line-height:1.4!important}
    .sheet.generated .sheet-head{min-height:0!important;padding:5px 8px!important;margin:0 0 5px!important}
    .sheet.generated .sheet-head .school-logo{width:54px!important;height:54px!important}
    .sheet.generated .sheet-head .school-titles h2{font-size:20px!important;line-height:1.15!important;margin:2px 0!important}
    .sheet.generated .sheet-head .jp-title{font-size:10px!important}
    .sheet.generated .sheet-head .meta-row{margin-top:3px!important;gap:4px!important}
    .sheet.generated .sheet-head .meta-row span{font-size:9px!important;padding:0 4px!important}
    .sheet.generated .section{margin-bottom:3px!important}
    .sheet.generated .section h3{font-size:12px!important;line-height:1.25!important;padding:4px 6px!important;margin:0 0 4px!important}
    .sheet.generated .overview01{margin-bottom:4px!important}
    .sheet.generated .overview-grid{gap:10px!important}
    .sheet.generated .overview-copy p,.sheet.generated .section p{font-size:10px!important;line-height:1.38!important;margin:2px 0 3px!important}
    .sheet.generated .overview-copy .stat-line{margin:3px 0!important;gap:7px!important}
    .sheet.generated .overview-copy .stat-line b{font-size:17px!important}
    .sheet.generated .overview-copy .stat-line span{font-size:9px!important}
    .sheet.generated .overview-visuals{grid-template-columns:1.15fr .85fr!important;gap:6px!important}
    .sheet.generated .overview-visuals .campus-photos{grid-template-columns:1fr 1fr!important;gap:5px!important;margin:0!important}
    .sheet.generated .overview-visuals .campus-photos .photo{height:48px!important}
    .sheet.generated .overview-visuals .campus-photos figcaption{font-size:8px!important;line-height:1.2!important}
    .sheet.generated .overview-visuals .mini-location{min-height:0!important;height:auto!important;align-self:stretch!important;justify-content:center!important;padding:4px!important}
    .sheet.generated .overview-visuals .map-mini{width:68px!important;min-width:68px!important}
    .sheet.generated .overview-visuals .map-mini svg{width:68px!important;height:82px!important}
    .sheet.generated .overview-visuals .mini-location h3{font-size:9px!important;margin:0 0 2px!important}
    .sheet.generated .overview-visuals .mini-location p{font-size:8px!important;line-height:1.25!important}
    .sheet.generated .facility-card{height:auto!important;min-height:42px!important;padding:5px!important;font-size:9px!important}
    .sheet.generated .life-academics,.sheet.generated .lower-report{gap:10px!important}
    .sheet.generated .transit-box{padding:5px 6px!important;margin:4px 0!important;font-size:9.5px!important}
    .sheet.generated .costs-grid{gap:8px!important}
    .sheet.generated .cost-table{font-size:10px!important;line-height:1.3!important}
    .sheet.generated .cost-table td{padding:1px 0!important}
    .sheet.generated .cost-detail{padding-bottom:3px!important;margin-bottom:3px!important}
    .sheet.generated .staff-pair{gap:5px!important}
    .sheet.generated .staff-pair .staff{grid-template-columns:34px 1fr!important;gap:4px!important;margin-bottom:3px!important}
    .sheet.generated .staff-pair .staff img{width:34px!important;height:40px!important}
    .sheet.generated .staff-pair .staff strong{font-size:10px!important}
    .sheet.generated .staff-pair .staff span,.sheet.generated .staff-pair .staff a{font-size:8px!important;line-height:1.25!important}
    .sheet.generated .personal06{padding:5px 6px!important}
    .sheet.generated .personal06 p{font-size:9.5px!important;line-height:1.3!important;margin:2px 0!important}
    .sheet.generated .roster-summary{padding:4px 6px!important;margin:3px 0!important}
    .sheet.generated .roster-chip{padding:2px 4px!important}
    .sheet.generated .sheet-foot{margin-top:3px!important;padding-top:3px!important;font-size:8px!important}
    .sheet.print-balanced .print-columns{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:5mm!important;align-items:start!important}
    .sheet.print-balanced .print-column{display:flex!important;flex-direction:column!important;gap:3px!important;min-width:0!important;align-items:stretch!important}
    .sheet.print-balanced .print-column>*{min-width:0!important;width:100%!important}
    .sheet.print-balanced .print-column .overview-copy{padding:0!important}
    .sheet.print-balanced .print-column .overview-visuals{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)!important;align-items:start!important}
    .sheet.print-balanced .print-column .campus-photos{grid-template-columns:1fr 1fr!important}
    .sheet.print-balanced .print-column .campus-photos figure{min-width:0!important}
    .sheet.print-balanced .print-column .campus-photos .photo,.sheet.print-balanced .print-column .photo-missing{height:52px!important}
    .sheet.print-balanced .print-column .section{break-inside:avoid!important}
    .sheet.print-balanced .print-columns~.sheet-foot{break-inside:avoid!important}
    .sheet.print-balanced:not(.generated){font-size:11px!important;line-height:1.4!important}
    .sheet.print-balanced:not(.generated) .sheet-head{min-height:0!important;padding:6px 9px!important;margin-bottom:6px!important}
    .sheet.print-balanced:not(.generated) .sheet-head .school-titles h2{font-size:22px!important;line-height:1.15!important}
    .sheet.print-balanced:not(.generated) .section h3{font-size:12px!important;line-height:1.25!important;padding:4px 6px!important;margin-bottom:4px!important}
    .sheet.print-balanced:not(.generated) .section p,.sheet.print-balanced:not(.generated) .overview-copy p{font-size:11px!important;line-height:1.38!important;margin:2px 0 3px!important}
    .sheet.print-balanced:not(.generated) .cost-table{font-size:11px!important;line-height:1.35!important}
    .sheet.print-balanced:not(.generated) .cost-table td{padding:2px 0!important}
    .sheet.print-balanced:not(.generated) .cost-detail p{font-size:10.5px!important;line-height:1.35!important}
    .sheet.print-balanced:not(.generated) .personal06 p{font-size:10.5px!important;line-height:1.35!important}
    #csusm .sheet-head{height:auto!important;min-height:96px!important}
    .screen-only,.sources,.school-actions{display:none!important}
    a{color:inherit!important;text-decoration:none!important}
    .print-paper,.sheet{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
  `;
  doc.open();doc.write('<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>学校評価シート</title><style>'+printLayoutCss()+overrides+'</style></head><body></body></html>');doc.close();
  const placements=[];
  for(const article of articles){const paper=doc.createElement('div');paper.className='print-paper';const copy=doc.importNode(article,true);copy.classList.remove('print-hide');const content=doc.createElement('div');content.className='print-content';content.appendChild(copy);paper.appendChild(content);doc.body.appendChild(paper);const placement=copy.classList.contains('sheet-v22')?null:rebalanceReportPrintSheet(copy,doc);if(placement)placements.push(placement);}
  await doc.fonts.ready;
  await Promise.all([...doc.images].map(img=>img.complete?(img.decode?img.decode().catch(()=>{}):Promise.resolve()):new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;setTimeout(resolve,8000);})));
  // Reading dimensions below forces layout after fonts and images are ready.
  await Promise.resolve();
  for(const placement of placements){
    if(placement.costs)placement.left.append(placement.costs);
    if(placement.coaches)placement.right.append(placement.coaches);
    if(placement.roster)placement.right.append(placement.roster);
  }
  await Promise.resolve();
  const printChecks=[];
  for(const paper of doc.querySelectorAll('.print-paper')){
    const sheet=paper.querySelector('.sheet'),style=frame.contentWindow.getComputedStyle(paper);
    const availableHeight=paper.getBoundingClientRect().height-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
    const availableWidth=paper.getBoundingClientRect().width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
    const rect=sheet.getBoundingClientRect();
    // Scroll dimensions include overflowing content while respecting clipped images,
    // maps and other nested viewports; raw descendant rectangles do not.
    const height=Math.max(rect.height,sheet.scrollHeight);
    const width=Math.max(rect.width,sheet.scrollWidth);
    printChecks.push({id:sheet.id,boxHeight:Math.ceil(rect.height),scrollHeight:sheet.scrollHeight,height:Math.ceil(height),width:Math.ceil(width),availableHeight:Math.floor(availableHeight),availableWidth:Math.floor(availableWidth),parts:[...sheet.children].map(el=>({tag:el.tagName,cls:el.className,height:Math.ceil(el.getBoundingClientRect().height)})),columns:[...sheet.querySelectorAll('.print-column')].map(col=>({height:Math.ceil(col.getBoundingClientRect().height),blocks:[...col.children].map(el=>({section:el.querySelector(':scope > h3 .num')?.textContent.trim()||el.className,height:Math.ceil(el.getBoundingClientRect().height)}))})),fits:height<=availableHeight+1&&width<=availableWidth+1});
  }
  app.dataset.printChecks=JSON.stringify(printChecks);
  const overflow=printChecks.filter(check=>!check.fits);
  if(overflow.length)throw new Error('A4用紙に収まらない学校があります: '+overflow.map(check=>check.id).join('、'));
  return frame;
}
async function runReportPrint(id){
  const buttons=[...document.querySelectorAll('.school-actions button,.toc-controls button,.reader-controls button')];buttons.forEach(b=>b.disabled=true);
  try{const frame=await prepareReportPrint(id);frame.contentWindow.addEventListener('afterprint',()=>{if(activePrintFrame===frame){frame.remove();activePrintFrame=null;}},{once:true});frame.contentWindow.focus();frame.contentWindow.print();}
  catch(error){console.error('Report printing failed',error);if(activePrintFrame){activePrintFrame.remove();activePrintFrame=null;}alert(error.message.startsWith('A4用紙に収まらない')?error.message:'印刷の準備に失敗しました。ページを再読み込みして、もう一度お試しください。');}
  finally{buttons.forEach(b=>b.disabled=false);}
}
function printSchool(id){return runReportPrint(id);}
function printAll(){return runReportPrint();}
function wireImageFallbacks(root){root.querySelectorAll('img.photo,img.staff-photo,.staff img').forEach(img=>img.addEventListener('error',()=>{const box=document.createElement('div');box.className=img.classList.contains('staff-photo')||img.closest('.staff')?'staff-photo-missing':'photo-missing';box.textContent='確認出来ず';box.setAttribute('aria-label','画像を確認出来ず');img.replaceWith(box);},{once:true}));root.querySelectorAll('.section').forEach(section=>{const number=section.querySelector(':scope > h3 .num');if(number?.textContent.trim()==='02'){const label=[...section.querySelectorAll('.topic-label')].find(el=>el.textContent.trim()==='公共交通・都市へのアクセス');const paragraph=label?.closest('p');if(paragraph&&!paragraph.closest('.transit-box'))paragraph.classList.add('transit-box');}});}
function moveTransitReference(sheet){
  const sections=[...sheet.querySelectorAll('.section')];
  const find=n=>sections.find(section=>section.querySelector(':scope > h3 .num')?.textContent.trim()===n);
  const housing=find('02'),costs=find('04');
  if(!housing||!costs)return;
  const heading=housing.querySelector(':scope > h3'),number=heading.querySelector('.num');
  heading.replaceChildren(number,document.createTextNode(' 寮と暮らし｜街・住居'));
  const label=[...housing.querySelectorAll('.topic-label')].find(el=>el.textContent.trim()==='公共交通・都市へのアクセス');
  const transit=label?.closest('.transit-box')||label?.closest('p');
  if(transit){transit.classList.add('transit-box','transit-reference');label.textContent='参考｜公共交通・都市へのアクセス';costs.append(transit);}
}
function safeFragment(markup){const doc=new DOMParser().parseFromString(markup||'','text/html');doc.querySelectorAll('script,iframe,object,embed,base,form').forEach(e=>e.remove());doc.querySelectorAll('*').forEach(e=>{for(const a of [...e.attributes]){if(a.name.startsWith('on')||((a.name==='href'||a.name==='src')&&/^\s*javascript:/i.test(a.value)))e.removeAttribute(a.name);}});const f=document.createDocumentFragment();while(doc.body.firstChild)f.appendChild(doc.body.firstChild);return f;}

const officialInstagramQR={"uci":{"url":"https://www.instagram.com/ucimsoc/","handle":"ucimsoc"},"ucr":{"url":"https://www.instagram.com/ucrmsoccer/","handle":"ucrmsoccer"},"ucsd":{"url":"https://www.instagram.com/ucsdmsoc/","handle":"ucsdmsoc"},"fullerton":{"url":"https://www.instagram.com/fullertonmsoc/","handle":"fullertonmsoc"},"csun":{"url":"https://www.instagram.com/CSUNMensSoccer/","handle":"CSUNMensSoccer"}};
const officialFacilityPhotos={"uci":{"img":"https://ucirvinesports.com/images/2025/8/25/20250821_UCI_MSoc_0022.JPG","source":"https://ucirvinesports.com/facilities/anteater-stadium/8","place":"Anteater Stadium"},"ucr":{"img":"https://dxbhsrqyrr690.cloudfront.net/sidearm.nextgen.sites/gohighlanders.com/images/2021/3/24/957C8087_ABBA_429F_98E4_7E6D8CBCCC3B.jpg","source":"https://gohighlanders.com/sports/2021/3/30/visitors-guide","place":"UCR Soccer Stadium"},"ucsd":{"img":"https://dxbhsrqyrr690.cloudfront.net/sidearm.nextgen.sites/ucsdtritons.com/images/2021/9/15/TritonSoccerStadium6.jpg","source":"https://ucsdtritons.com/facilities/triton-soccer-stadium/5","place":"Triton Soccer Stadium"},"fullerton":{"img":"https://www.fullerton.edu/events/_resources/titan-stadium.jpg","source":"https://www.fullerton.edu/events/venues/","place":"Titan Stadium"},"csun":{"img":"https://dxbhsrqyrr690.cloudfront.net/sidearm.nextgen.sites/csun.sidearmsports.com/images/2025/9/29/Soccer_Facilities19.jpg","source":"https://gomatadors.com/news/2025/12/8/mens-soccer-seven-csun-soccer-student-athletes-earn-academic-all-district-honors","place":"Matador Soccer Field"}};
function appendOfficialInstagramQR(main,slug){const item=officialInstagramQR[slug];if(!item)return;const sheet=main.querySelector('article#'+CSS.escape(slug));const section=sheet?.querySelector('.overview01');if(!section)return;const a=document.createElement('a');a.className='official-ig-qr';a.href=item.url;a.setAttribute('aria-label','男子サッカー公式Instagram @'+item.handle);const label=document.createElement('span');label.textContent='男子サッカー公式Instagram @'+item.handle;const svg=item.svg||window.RecruitingQR?.toSvg(item.url,{quiet:2,label:'公式Instagram'});if(svg){const img=document.createElement('img');img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);img.alt='公式InstagramのQRコード';a.append(img);}a.append(label);const strip=document.createElement('div');strip.className='report-media-strip';const p=officialFacilityPhotos[slug];if(p){const figure=document.createElement('figure');const link=document.createElement('a');link.href=p.source;const photo=document.createElement('img');photo.src=p.img;photo.alt=p.place+' 大学公式写真';photo.referrerPolicy='no-referrer';link.append(photo);const cap=document.createElement('figcaption');cap.textContent=p.place+'｜大学公式';figure.append(link,cap);strip.append(figure);}strip.append(a);section.appendChild(strip);}

const reportReader=location.pathname.endsWith('/school-report.html');
const reportRegions={ca:'カリフォルニア',west:'西海岸（CA以外）',east:'東海岸',fl:'フロリダ',tx:'テキサス',midwest:'中西部',other_public:'その他公立大学',other:'その他'};
const reportRegionOrder={ca:0,west:1,east:2,fl:3,tx:4,midwest:5,other_public:6,other:7};
const reportDivisionOrder={'NCAA D1':0,'NCAA D2':1,'NCAA D3':2,'NAIA':3};
const chapterNames={replied:'返信あり',unreplied:'返信待ち',uncontacted:'未連絡'};
const filterKeys=['q','region','division','contact','sort'];
function readReportFilters(){const p=new URLSearchParams(location.search);return Object.fromEntries(filterKeys.map(k=>[k,p.get(k)||'']));}
function reportRoute(page,filters={},extras={}){const url=new URL(page,location.href);url.search='';url.hash='';for(const k of filterKeys)if(filters[k])url.searchParams.set(k,filters[k]);for(const[k,v]of Object.entries(extras))if(v)url.searchParams.set(k,v);return url;}
function matchReportFilters(rows,f){const q=(f.q||'').normalize('NFKC').toLocaleLowerCase().trim();return rows.filter(r=>(!f.region||(f.region==='west_all'?['ca','west'].includes(r.region):r.region===f.region))&&(!f.division||r.division===f.division)&&(!f.contact||r.chapter===f.contact)&&(!q||[r.school_name,reportRegions[r.region],r.division].join(' ').normalize('NFKC').toLocaleLowerCase().includes(q))).sort((a,b)=>{const ch=({replied:0,unreplied:1,uncontacted:2}[a.chapter]??3)-({replied:0,unreplied:1,uncontacted:2}[b.chapter]??3);if(ch)return ch;const region=(reportRegionOrder[a.region]??9)-(reportRegionOrder[b.region]??9),division=(reportDivisionOrder[a.division]??9)-(reportDivisionOrder[b.division]??9);return(f.sort==='division'?(division||region):f.sort==='name'?0:(region||division))||a.school_name.localeCompare(b.school_name,'en');});}
function reportHeader(title,description){const header=document.createElement('header');header.className='top screen-only';const wrap=document.createElement('div');wrap.className='wrap';const eye=document.createElement('div');eye.className='eyebrow';eye.textContent='AKIHIRO FUJIKAWA · FALL 2027 TRANSFER';const h=document.createElement('h1');h.textContent=title;const p=document.createElement('p');p.textContent=description;const back=document.createElement('a');back.href='./';back.style.color='white';back.textContent='← ダッシュボードへ戻る';wrap.append(eye,h,p,back);header.append(wrap);return header;}
function mountReport(main,row,showToolbar=true){
  const toolbar=document.createElement('div');toolbar.className='school-actions screen-only';const b=document.createElement('button');b.textContent=row.school_name+'を印刷';b.addEventListener('click',()=>printSchool(row.slug));toolbar.append(b);if(showToolbar)main.append(toolbar);
  let markup=typeof row.report?.article==='string'?row.report.article:'';
  if(row.slug==='school-122')markup=markup.replace('</section>section class="section"><h3><span class="num">03</span>','</section><section class="section"><h3><span class="num">03</span>');
  if(window.SchoolReportV22){
    const legacyFrag=markup?safeFragment(markup):null;
    const legacyEl=legacyFrag?.firstElementChild||null;
    const extras={
      instagramUrl:officialInstagramQR[row.slug]?.url||'',
      facilityPhoto:officialFacilityPhotos[row.slug]||null,
      legacyVisuals:legacyEl?window.SchoolReportV22.extractVisualsFromArticle(legacyEl):null,
      legacyLogoUrl:legacyEl?.querySelector('.sheet-head .school-logo')?.getAttribute('src')||'',
      legacyCoachPhotos:legacyEl?window.SchoolReportV22.extractLegacyCoachPhotos(legacyEl):[]
    };
    const data=row.report?.v22
      ?window.SchoolReportV22.buildV22Data(row.report.v22,row,extras)
      :window.SchoolReportV22.extractLegacyReport(legacyEl,row,extras);
    const v22Html=window.SchoolReportV22.renderV22Sheet(data);
    main.append(safeFragment(v22Html));
    const sheet=main.lastElementChild;
    sheet.querySelectorAll('.v22-logo-img').forEach(img=>img.addEventListener('error',()=>{const span=document.createElement('span');span.className='v22-logo-monogram';span.textContent=img.dataset.monogram||'UC';img.replaceWith(span);},{once:true}));
    sheet.querySelectorAll('.v22-coach-img').forEach(img=>img.addEventListener('error',()=>{const box=document.createElement('div');box.className='v22-coach-missing';box.append(safeFragment(window.SchoolReportV22.coachPlaceholderSvg()));img.replaceWith(box);},{once:true}));
    sheet.querySelectorAll('.v22-photo-img').forEach(img=>img.addEventListener('error',()=>{const fig=img.closest('.v22-photo-card');const cap=fig?.querySelector('figcaption')?.textContent||'施設写真';if(fig){fig.className='v22-photo-card is-missing';const div=document.createElement('div');div.className='v22-photo-empty';div.textContent=cap;const small=document.createElement('small');small.textContent='公式写真未確認';div.append(small);fig.replaceChildren(div);}},{once:true}));
    return;
  }
  main.append(safeFragment(markup));const sheet=main.lastElementChild;wireImageFallbacks(sheet);if(row.chapter!=='replied')moveTransitReference(sheet);if(!sheet.querySelector('.overview-grid'))appendOfficialInstagramQR(main,row.slug);
}
function renderReportIndex(allRows){
 app.className='report-index';app.append(reportHeader('学校評価シートを探す','学校名・地区・Division・連絡状況で絞り込み、学校名から評価シートを開けます。'));
 const initial=readReportFilters(),filters=document.createElement('div');filters.className='report-filters wrap screen-only';app.append(filters);
 const searchLabel=document.createElement('label');searchLabel.className='search-field';searchLabel.textContent='学校名を検索';const search=document.createElement('input');search.type='search';search.placeholder='学校名（英語）';search.value=initial.q;searchLabel.append(search);filters.append(searchLabel);
 function select(label,items,value){const wrap=document.createElement('label');wrap.textContent=label;const sel=document.createElement('select');for(const[v,text]of items){const o=document.createElement('option');o.value=v;o.textContent=text;sel.append(o);}sel.value=value;wrap.append(sel);filters.append(wrap);return sel;}
 const rf=select('地区',[['','全地区'],['west_all','西海岸全体（CA含む）'],...Object.entries(reportRegions).filter(([key])=>allRows.some(r=>r.region===key))],initial.region);
 const df=select('Division',[['','全Division'],...Object.keys(reportDivisionOrder).map(x=>[x,x])],initial.division);
 const cf=select('連絡状況',[['','全校'],['replied','返信あり'],['unreplied','返信待ち'],['uncontacted','未連絡']],initial.contact);
 const sf=select('並び順',[['region','地区 → Division'],['division','Division → 地区'],['name','学校名 A–Z']],initial.sort||'region');
 const area=document.createElement('nav');area.className='toc wrap screen-only';area.setAttribute('aria-label','評価シートの索引');app.append(area);
 function draw(){const f={q:search.value,region:rf.value,division:df.value,contact:cf.value,sort:sf.value};history.replaceState(null,'',reportRoute('school-reports.html',f));const rows=matchReportFilters(allRows,f);area.replaceChildren();const heading=document.createElement('h2');heading.textContent='表示中 '+rows.length+'校 / '+allRows.length+'校';area.append(heading);const controls=document.createElement('div');controls.className='toc-controls';const summary=document.createElement('span');summary.className='index-summary';summary.textContent='索引には保存済みの評価シートを表示しています。';controls.append(summary);if(rows.length){const batch=document.createElement('a');batch.className='primary-link';batch.href=reportRoute('school-report.html',f,{schools:rows.map(x=>x.slug).join(',')});batch.textContent='この'+rows.length+'校をまとめて閲覧・印刷';controls.append(batch);}area.append(controls);
  if(!rows.length){const empty=document.createElement('p');empty.className='empty-state';empty.textContent='この条件に該当する評価シートはありません。学校名や絞り込み条件を変えてください。';area.append(empty);}
  let chapter='';rows.forEach(row=>{if(chapter!==row.chapter){chapter=row.chapter;const h=document.createElement('h2');h.textContent=chapterNames[chapter];area.append(h);}const link=document.createElement('a');link.className='toc-card';link.href=reportRoute('school-report.html',f,{school:row.slug});const name=document.createElement('strong');name.textContent=row.school_name;const meta=document.createElement('small');meta.textContent=(reportRegions[row.region]||row.region)+' · '+row.division+' · '+chapterNames[row.chapter];const updated=document.createElement('small');updated.textContent=row.status_label||'';const open=document.createElement('span');open.className='open-label';open.textContent='評価シートを開く →';link.append(name,meta,updated,open);area.append(link);});
 }
 search.addEventListener('input',draw);[rf,df,cf,sf].forEach(x=>x.addEventListener('change',draw));draw();
}
async function renderReportReader(allRows,session,token){
 app.className='report-reader';const f=readReportFilters(),params=new URLSearchParams(location.search),requested=Array.from(new Set((params.get('schools')||params.get('school')||'').split(',').filter(x=>/^[a-z0-9][a-z0-9_-]{0,90}$/i.test(x)))).slice(0,200);const requestedSet=new Set(requested),selected=allRows.filter(r=>requestedSet.has(r.slug));
 const controls=document.createElement('div');controls.className='reader-controls screen-only';const wrap=document.createElement('div');wrap.className='wrap';const back=document.createElement('a');back.href=reportRoute('school-reports.html',f);back.textContent='← 検索・索引へ';wrap.append(back);controls.append(wrap);app.append(controls);
 if(!selected.length){const empty=document.createElement('div');empty.className='empty-state';empty.textContent='この評価シートは表示対象にありません。検索・索引から学校を選び直してください。';app.append(empty);return;}
 const result=await client.from('recruiting_school_reports').select('university_id,slug,report,updated_at').eq('owner_user_id',session.user.id).in('slug',selected.map(x=>x.slug));if(result.error)throw result.error;if(token!==epoch)return;const data=new Map(result.data.map(r=>[r.slug,r]));const rows=requested.map(s=>selected.find(r=>r.slug===s)).filter(Boolean).map(r=>{const rec=data.get(r.slug);return {...r,updated_at:rec?.updated_at||r.updated_at,report:rec?.report};}).filter(r=>r.report?.v22||(typeof r.report?.article==='string'&&r.report.article.trim()));
 const title=document.createElement('span');title.className='reader-title';title.textContent=rows.length===1?rows[0].school_name:rows.length+'校の評価シート';wrap.append(title);document.title=title.textContent+'｜学校評価シート';
 if(rows.length===1){const openRows=allRows.filter(r=>!r.is_closed);let scope=matchReportFilters(openRows,f);if(!scope.some(r=>r.slug===rows[0].slug))scope=matchReportFilters(openRows,{});if(!scope.some(r=>r.slug===rows[0].slug))scope=matchReportFilters(allRows,{});const current=scope.findIndex(r=>r.slug===rows[0].slug);const pick=document.createElement('select');pick.setAttribute('aria-label','表示する学校');for(const row of scope){const option=document.createElement('option');option.value=row.slug;option.textContent=row.school_name;pick.append(option);}pick.value=rows[0].slug;pick.addEventListener('change',()=>{location.href=reportRoute('school-report.html',f,{school:pick.value});});wrap.append(pick);for(const[offset,text]of[[-1,'← 前'],[1,'次 →']]){const row=scope[current+offset];if(row){const a=document.createElement('a');a.href=reportRoute('school-report.html',f,{school:row.slug});a.textContent=text;wrap.append(a);}}}
 const print=document.createElement('button');print.textContent=rows.length===1?'この学校を印刷':rows.length+'校を印刷';print.addEventListener('click',printAll);wrap.append(print);const main=document.createElement('main');main.id='schools';app.append(main);rows.forEach(row=>mountReport(main,row,rows.length>1));rows.forEach(row=>{if(row.report?.sources)app.append(safeFragment(row.report.sources));});if(!rows.length){const empty=document.createElement('p');empty.className='empty-state';empty.textContent='評価シート本文が保存されていません。';app.append(empty);print.disabled=true;}
}
function isSchoolAllContactsClosed(contacts){
 return Array.isArray(contacts)&&contacts.length>0&&contacts.every(x=>['closed','not_a_fit'].includes(x.contact_status));
}
async function loadReports(session){
 const token=++epoch;gate.hidden=true;statusEl.hidden=false;statusEl.textContent='学校評価シートを読み込んでいます…';app.hidden=true;
 try{
 const[rr,cc,uu]=await Promise.all([client.from('recruiting_school_reports').select('university_id,slug,school_name,status_label,version,updated_at').eq('owner_user_id',session.user.id),client.from('recruiting_contacts').select('university_id,contact_status,contact_count,coach_response').eq('owner_user_id',session.user.id),client.from('recruiting_universities').select('id,region_code,division,conference,latitude,longitude,facility_url,roster_url,instagram_url,is_active,is_test')]);if(rr.error)throw rr.error;if(cc.error)throw cc.error;if(uu.error)throw uu.error;if(token!==epoch)return;
 const contactsBySchool=new Map();for(const x of cc.data){let list=contactsBySchool.get(x.university_id);if(!list){list=[];contactsBySchool.set(x.university_id,list);}list.push(x);}
 const replied=new Set(cc.data.filter(x=>x.contact_status==='responded'||(x.coach_response||'').trim()).map(x=>x.university_id)),contacted=new Set(cc.data.filter(x=>x.contact_count>0||['contacted','follow_up_due','no_response'].includes(x.contact_status)).map(x=>x.university_id)),schools=new Map(uu.data.map(u=>[u.id,u]));
 const allRows=rr.data.filter(r=>{const u=schools.get(r.university_id);return u&&u.is_active&&!u.is_test;}).map(r=>{const u=schools.get(r.university_id);return {...r,division:u.division,conference:u.conference,latitude:u.latitude,longitude:u.longitude,facility_url:u.facility_url,roster_url:u.roster_url,instagram_url:u.instagram_url,region:u.region_code||'other',is_closed:isSchoolAllContactsClosed(contactsBySchool.get(r.university_id)),chapter:replied.has(r.university_id)?'replied':contacted.has(r.university_id)?'unreplied':'uncontacted'};});
 app.replaceChildren();if(reportReader)await renderReportReader(allRows,session,token);else renderReportIndex(allRows.filter(r=>!r.is_closed));if(token!==epoch)return;app.hidden=false;statusEl.hidden=true;
 }catch(e){if(token!==epoch)return;app.replaceChildren();statusEl.textContent='評価シートを読み込めませんでした。再読み込みするか、ダッシュボードからログインし直してください。';console.error('Report load failed',e);}
}
if(!reportReader&&location.hash){let slug='';try{slug=decodeURIComponent(location.hash.slice(1));}catch{}if(/^[a-z0-9][a-z0-9_-]{0,90}$/i.test(slug))location.replace(reportRoute('school-report.html',readReportFilters(),{school:slug}));}

document.getElementById('login-form').addEventListener('submit',async e=>{e.preventDefault();const button=document.getElementById('login-submit');button.disabled=true;document.getElementById('login-error').textContent='';try{const {error}=await client.auth.signInWithPassword({email:document.getElementById('email').value.trim(),password:document.getElementById('password').value});if(error)document.getElementById('login-error').textContent='ログインできませんでした。入力内容を確認してください。';}finally{document.getElementById('password').value='';button.disabled=false;}});
if(!client){statusEl.textContent='ページを読み込めませんでした。再読み込みしてください。';}else{
client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||!session)clearReports();else if(event==='SIGNED_IN')setTimeout(()=>loadReports(session),0);});
client.auth.getSession().then(({data,error})=>{if(error||!data.session)clearReports();else loadReports(data.session);});
}
