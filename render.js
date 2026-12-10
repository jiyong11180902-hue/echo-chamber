'use strict';
// 공개 페이지를 서버에서 그려 내보냅니다(검색엔진이 바로 읽을 수 있게). 모든 값은 esc()로 이스케이프합니다.

const UPLOAD_IMG = /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/;
const upImg = (u) => (u && UPLOAD_IMG.test(u) ? u : '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paras = (s) => String(s || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const pad = (n) => String(n).padStart(2, '0');

// 업종 이름으로 자리표시 색면(0~7)을 정합니다. 같은 업종은 항상 같은 색.
function tone(industry) {
  let h = 5381;
  for (const ch of String(industry || '')) h = ((h << 5) + h + ch.codePointAt(0)) >>> 0;
  return h % 8;
}

function jsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

// ===== 확정 로고(E1 확성기 에코) — DESIGN.md 기준 =====
const MARK = (cls = 'mark') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M14 2H50L62 14V50L50 62H14L2 50V14Z" fill="#06100A" stroke="#39FF14" stroke-width="2.5"/><path d="M8 20h6M50 58h8" stroke="#FF2BD6" stroke-width="2" stroke-linecap="square"/><rect x="11" y="26" width="8.5" height="13" rx="2" fill="#39FF14"/><path d="M19.5 25.4 40.6 16.6v31.8L19.5 39.6Z" fill="#39FF14" stroke="#39FF14" stroke-width="4" stroke-linejoin="round"/><circle cx="27.8" cy="31.4" r="2.8" fill="#06100A"/><circle cx="34.4" cy="31.4" r="2.8" fill="#06100A"/><path d="M47 26.4a8 8 0 0 1 0 11.6" fill="none" stroke="#00F0FF" stroke-width="4" stroke-linecap="round"/><path d="M52 21.6a15 15 0 0 1 0 21.2" fill="none" stroke="#FF2BD6" stroke-width="4" stroke-linecap="round"/></svg>`;

// 업종 칩 아이콘(선 아이콘). 색 칸은 CSS가 칠합니다.
const ICONS = {
  build: '<path d="M4 21V8l6-4v17M10 21V10l10 3v8M4 21h17M13.5 15h3M13.5 18h3"/>',
  bag: '<path d="M5 8h14l-1.2 12.5H6.2L5 8Zm4 0V6.5a3 3 0 0 1 6 0V8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>'
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ICONS.more}</svg>`;

// 첫 화면 제목: 어드민 문구의 {brand} 자리에 굵은 로고 글자와 확성기 아이콘을 넣습니다(eddie 방식).
function heroTitle(raw) {
  const lines = String(raw || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.map((l) => {
    // 문구 덩어리는 줄 중간에서 끊기지 않게 묶습니다(예: "광고 대행사").
    const parts = l.split('{brand}').map((p) => (p.trim() ? `<span class="nw">${esc(p)}</span>` : esc(p)));
    return `<span class="ht-line">${parts.join(`<span class="ht-brand">echo-chamber</span><span class="ht-mark">${MARK('mark')}</span>`)}</span>`;
  }).join('');
}

function reviewCard(r, i, n, toneOf) {
  // 예시 후기에는 별점을 표시하지 않습니다(실제 평가가 아니므로 소비자 오인 방지)
  const stars = r.sample === true ? 0 : Math.max(0, Math.min(5, Number(r.rating) || 0));
  const media = r.image
    ? `<img src="${esc(r.image)}" alt="${esc(r.imageAlt || r.industry + ' 장면')}" width="800" height="1000" loading="lazy" decoding="async">`
    : `<div class="ph ph-${toneOf(r.industry)}" role="img" aria-label="${esc(r.industry)} 이미지 준비 중"><span class="ph-name">${esc(r.industry)}</span></div>`;
  const who = [r.name, r.company, r.region].filter(Boolean).map(esc).join(' · ');
  return `<article class="rcard" role="group" aria-roledescription="slide" aria-label="${i + 1} / ${n}">
  <div class="rmedia">${media}</div>
  <div class="rbody">
    <div class="rtags"><span class="badge">${esc(r.industry)}</span>${r.sample ? '<span class="badge badge-sample">예시</span>' : ''}${stars ? `<span class="stars" role="img" aria-label="별점 5점 만점에 ${stars}점">${'★'.repeat(stars)}<i>${'★'.repeat(5 - stars)}</i></span>` : ''}</div>
    <p class="rservice">${esc(r.service)}</p>
    <blockquote class="rquote">${esc(r.body)}</blockquote>
    <p class="rwho">${who}</p>
  </div>
</article>`;
}

// 홈페이지 v3 (inobean 결 리디자인, 2026-11-29). 시안: 06-web/echo-chamber/redesign/final-echo-chamber-v3.html
// 고정 그림 조각(카드 벽·띠·모형 카드 등)은 partials/home-fragments.json 에 있습니다.
// 서비스·약속·자주 묻는 질문은 data/*.json 에서 읽습니다.
// opts.static: GitHub Pages 같은 정적 호스팅용. 서버가 없으므로 기본은 상담 신청서 대신 안내 카드만 보여 줍니다.
// opts.firebase: 정적 호스팅이어도 Firebase(Firestore) 설정이 채워져 있으면 신청서를 보여 주고 Firestore로 접수합니다.
const FRAG = require('./partials/home-fragments.json');

// 관리자(/manage)의 "홈페이지 문구" 편집 대상. 홈페이지는 빌드 때 이 값으로 그리고,
// 관리자에서 저장한 값(Firestore site/content)이 있으면 assets/site-content.js 가 화면에서 바로 바꿉니다.
// 같은 값을 build-static.js 가 assets/site-content.json 으로 내보내 편집 화면의 처음 값으로 씁니다.
const DEFAULT_HERO_LEAD = '메시지를 내보내기 전에 먼저 울려 보고 다듬습니다.';
function editableContent(d) {
  const s = d.settings || {};
  const c = d.content || {};
  const paras = (c.about && c.about.paragraphs) || [];
  return {
    heroLead: s.heroLead || DEFAULT_HERO_LEAD,
    heroSub: s.heroSub || '',
    heroPrimary: s.heroPrimary || '무료 견적 신청',
    heroSecondary: s.heroSecondary || '할 수 있는 일 보기',
    aboutP1: paras[0] || '',
    aboutP2: paras.length > 1 ? paras[paras.length - 1] : '',
    services: (d.services || []).filter((x) => x.published).map((x) => ({ id: x.id, name: x.name, summary: x.summary, tags: (x.highlights || []).slice() })),
    promises: ((c.about && c.about.promises) || []).slice(0, 3).map((p) => ({ title: p.title, text: p.text })),
    faq: ((c.faq && c.faq.items) || []).map((f) => ({ q: f.q, a: f.a })),
    ctaIntro: (c.contact && c.contact.intro) || ''
  };
}

// 2026-12-02 리디자인: 업종별 실사 사진(assets/img/ind/*.webp, Higgsfield 생성 실사 이미지). 소상공인 업종을 먼저 보여 줍니다.
const IND_SMB = [
  ['cafe', '카페', '인스타 릴스 · 플레이스 사진', '라테를 붓는 바리스타'],
  ['restaurant', '음식점', '네이버 플레이스 · 블로그 체험단', '찌개와 반찬을 차려 내는 식당 사장님'],
  ['bakery', '베이커리', '신메뉴 숏폼 · 지역 타깃 광고', '오븐에서 빵을 꺼내는 제빵사'],
  ['salon', '미용실', '스타일 사진 · 예약 유도 광고', '손님 머리를 다듬는 미용사'],
  ['nail', '네일숍', '디자인 카드뉴스 · 인스타 광고', '젤 네일을 칠하는 네일 아티스트'],
  ['lash', '속눈썹·반영구', '시술 전후 안내 · 예약 문의 광고', '속눈썹 연장을 하는 시술자'],
  ['skin', '피부관리', '관리 과정 영상 · 재방문 광고', '얼굴 관리를 받는 손님'],
  ['flower', '꽃집', '기념일 시즌 광고 · 플레이스', '꽃다발을 만드는 플로리스트'],
  ['academy', '학원', '학부모 대상 검색광고 · 블로그', '학생들에게 문제 풀이를 알려 주는 선생님'],
  ['gym', '헬스·PT', '체험 등록 광고 · 숏폼', '회원의 운동을 지도하는 트레이너'],
  ['pilates', '필라테스', '체험 수업 광고 · 인스타', '리포머 기구 수업을 하는 강사'],
  ['shop', '온라인 쇼핑몰', '상품 상세 · 메타 전환 광고', '주문 상품을 상자에 포장하는 쇼핑몰 대표']
];
const IND_BIZ = [
  ['clinic', '병원·의원', '의료광고 규정 점검 · 검색광고', '환자에게 설명하는 의사'],
  ['estate', '분양·부동산', '모델하우스 방문 예약 광고', '단지 모형을 보여 주는 분양 상담사'],
  ['factory', '제조기업', '회사 소개 영상 · B2B 홈페이지', '생산 라인에서 부품을 검사하는 직원'],
  ['public', '관공서·공공기관', '정책 홍보 카드뉴스 · 영상', '민원 창구에서 어르신을 돕는 공무원']
];
const indCard = ([k, name, ads, alt], dup) => `<a class="ind-card" href="#contact" data-ind="${k}"${dup ? ' aria-hidden="true" tabindex="-1"' : ''}><figure><img src="assets/img/ind/${k}.webp" alt="${dup ? '' : esc(alt)}" width="900" height="1125" fetchpriority="low" decoding="async"></figure><div class="ind-tx"><b>${esc(name)}</b><span>${esc(ads)}</span></div><i class="ind-go" aria-hidden="true">→</i></a>`;

// 고객 후기(예시): 사진은 Higgsfield로 만든 실사 연출 이미지(assets/img/rv/*.webp). 실제 후기가 모이면 이 목록을 바꿉니다.
const REVIEWS = [
  ['salon', '미용실', '서울 마포구 · 헤어살롱 원장', '스타일 사진 정리 · 네이버 플레이스', '손님이 많이 찾는 스타일 사진부터 다시 찍고 플레이스를 정리했어요. 비는 평일에 맞춰 광고를 돌리니 예약이 고르게 들어옵니다.', '미용실 의자 옆에 선 미용실 원장'],
  ['nail', '네일숍', '경기 성남시 · 네일숍 대표', '인스타 디자인 카드 · 지역 광고', '이번 달 디자인을 카드로 묶어 올리니 문의가 디자인 사진을 들고 와요. 상담 시간이 확 줄었습니다.', '완성된 네일을 보여 주는 네일숍 대표와 손님'],
  ['lash', '속눈썹·반영구', '서울 송파구 · 반영구 스튜디오 원장', '시술 안내 콘텐츠 · 예약 광고', '시술 전후 주의할 점을 쉽게 정리해 주셔서 같은 질문이 줄었어요. 광고 문구도 규정에 맞게 먼저 걸러 주셔서 안심이 됩니다.', '시술 도구를 정리하는 반영구 스튜디오 원장'],
  ['estate', '분양대행', '인천 · 분양대행사 팀장', '모델하우스 방문 예약 광고', '분양 조건이 공고문과 어긋나지 않게 매번 확인해 주세요. 방문 예약이 몰리는 요일을 보고 예산을 옮기는 속도가 빠릅니다.', '모델하우스 안내 데스크에서 방문객을 맞는 분양 팀장'],
  ['clinic', '개인병원', '대전 · 내과의원 원장', '의료광고 규정 점검 · 검색광고', '의료광고는 쓸 수 없는 말이 많아 늘 걱정이었는데, 심의 기준부터 챙겨 주셨어요. 블로그와 검색광고를 한 번에 맡길 수 있어 편합니다.', '병원 접수대 앞에 선 원장과 간호사'],
  ['pilates', '필라테스', '부산 해운대구 · 필라테스 대표', '체험 수업 숏폼 · 인스타 광고', '수업 장면을 짧은 영상으로 만들어 체험 수업 광고에 붙였어요. 처음 오시는 분들이 분위기를 미리 알고 오십니다.', '리포머 위에서 태블릿을 보는 필라테스 대표'],
  ['cafe', '카페', '서울 성수동 · 카페 사장님 부부', '신메뉴 릴스 · 플레이스 사진', '신메뉴가 나올 때마다 릴스와 플레이스 사진을 같이 바꿔 주세요. 결과는 매주 숫자 그대로 보고받습니다.', '카운터에서 손님에게 커피를 건네는 카페 사장님 부부']
];
const rvCard = ([k, ind, who, did, quote, alt], dup) => `<figure class="rv-card"${dup ? ' aria-hidden="true"' : ''}><div class="rv-ph"><img src="assets/img/rv/${k}.webp" alt="${dup ? '' : esc(alt)}" width="1200" height="900" fetchpriority="low" decoding="async"><span class="rv-ind">${esc(ind)}</span></div><blockquote><p>${esc(quote)}</p></blockquote><figcaption><b>${esc(who)}</b><span>${esc(did)}</span></figcaption><span class="rv-ex">예시</span></figure>`;

// 업종 사진 슬라이드: 옆으로 계속 흐르도록 한 묶음을 8장 이상으로 채운 뒤 한 번 더 붙입니다(복제본은 화면 낭독기·탭 이동에서 제외).
function indTrack(list, rev) {
  let set = list.slice(); while (set.length < 8) set = set.concat(list);
  const first = set.map((x, i) => indCard(x, i >= list.length)).join('');
  const second = set.map((x) => indCard(x, true)).join('');
  return `<div class="ind-track"><div class="ind-row${rev ? ' rev' : ''}" style="--n:${set.length}">${first}${second}</div></div>`;
}

function renderBody(d, opts = {}) {
  const { settings: s, services: allSv, content: c } = d;
  const sv = allSv.filter((x) => x.published);
  const ed = editableContent(d);

  const navItems = [['업종별 광고', '#industries'], ['고객 후기', '#reviews'], ['서비스', '#services'], ['일하는 방식', '#how'], ['회사 소개', '#about'], ['자주 묻는 질문', '#faq']];
  const header = `<a class="skip" href="#main">본문 바로가기</a>
<header class="nav" id="nav"><div class="in">
  <a class="logo" href="#top" aria-label="에코챔버 echo-chamber 처음으로">${upImg(s.logo) ? `<img src="${esc(s.logo)}" alt="" width="30" height="30">` : `<span class="logo-mark">${MARK('mark')}</span>`}<span class="logo-tx" data-text="echo-chamber">echo-chamber</span></a>
  <nav class="menu" id="menu" aria-label="주 메뉴">${navItems.map(([t, h]) => `<a href="${h}">${t}</a>`).join('')}</nav>
  <a class="cta" href="#contact">무료 견적 신청 <span aria-hidden="true">→</span></a>
  <button class="burger" id="menuBtn" type="button" aria-expanded="false" aria-controls="menu" aria-label="메뉴 열기"><i></i><i></i><i></i></button>
</div></header>`;

  // v4(2026-11-29): 밝은 종이색 첫 화면 + 한글 큰 문장 + 퍼져 나가는 울림 원(에코챔버 콘셉트).
  // 페이지 대표 제목(h1)은 검색용 한글 문장, 큰 한글 문장은 장식(화면 낭독기에는 숨김).
  const industries = ((c.industries && c.industries.items) || []).map((x) => (typeof x === 'string' ? x : x.name)).filter(Boolean);
  const inds = (industries.length ? industries : ['분양·부동산', '이커머스·쇼핑몰', '병원·의원']).slice(0, 3);
  const stepsN = c.process && c.process.steps ? c.process.steps.length : 6;
  const hero = `<section class="hx" id="top">
 <div class="wrap hx-in">
  <div class="hx-copy">
   <h1 class="hx-co" data-enter style="--i:0"><span class="dot" aria-hidden="true"></span>광고대행사 에코챔버 echo-chamber</h1>
   <p class="hx-big" aria-hidden="true" data-enter style="--i:1"><span class="hx-pre">동네 가게부터 기업까지,</span>손님이 <em>찾아오게</em><br>만드는 광고</p>
   <p class="hx-p" data-enter style="--i:2"><b data-edit="heroLead">${esc(ed.heroLead)}</b> <span data-edit="heroSub">${esc(ed.heroSub)}</span></p>
  </div>
  <div class="hx-vis" data-enter style="--i:2">
   <figure class="hx-ph"><img src="assets/img/ind/hero.webp" alt="모니터에 띄운 광고 사진과 시안을 함께 검토하는 광고 제작팀" width="1600" height="1075" fetchpriority="high"></figure>
   <div class="hx-note" aria-hidden="true"><span class="hx-mark">${MARK('mark')}</span><div><b>업종 맞춤 광고</b><small>카페 · 미용실 · 학원 · 병원 · 분양</small></div></div>
   <ul class="hx-strip" aria-hidden="true">${['cafe', 'salon', 'nail', 'pilates'].map((k) => `<li><img src="assets/img/ind/${k}.webp" alt="" width="900" height="1125" loading="lazy"></li>`).join('')}</ul>
  </div>
 </div>
 <div class="wrap hx-cta-c" data-enter style="--i:3"><a class="btn-lime btn-xl" href="#contact">무료 견적 신청 <span aria-hidden="true">→</span></a><p>업종과 상황만 알려 주시면 무료로 견적을 보내 드립니다.</p></div>
 <div class="wrap">
  <ul class="facts" data-enter style="--i:4">
   <li><b>${IND_SMB.length + IND_BIZ.length}개</b><span>업종별 맞춤 광고 예시</span></li>
   <li><b>${sv.length}</b><span>맡길 수 있는 서비스</span></li>
   <li><b>${stepsN}단계</b><span>같은 순서로 진행</span></li>
   <li><b>모든 자료</b><span>고객님께 드립니다</span></li>
  </ul>
 </div>
</section>`;

  const industriesSec = `<section class="ind" id="industries"><div class="wrap">
 <div class="ind-head"><div><span class="kicker">업종별 광고</span><button class="pause ind-pause" type="button" data-pause aria-pressed="false">움직임 멈춤</button><h2 class="h2">우리 가게, 우리 회사에<br>맞는 광고를 만듭니다</h2></div><p>업종마다 손님이 광고를 보는 곳과 결정하는 이유가 다릅니다. 가장 많이 맡기시는 동네 가게부터 병원·분양·기업·관공서까지, 업종에 맞는 채널과 문구로 시작합니다.</p></div>
 <div class="ind-group"><h3 class="ind-gt"><span>01</span>동네 가게 · 소상공인</h3>${indTrack(IND_SMB, false)}</div>
 <div class="ind-group"><h3 class="ind-gt"><span>02</span>병원 · 분양 · 기업 · 공공기관</h3>${indTrack(IND_BIZ, true)}</div>
 <p class="ind-more">목록에 없는 업종도 맡습니다. <a href="#contact">우리 업종도 되는지 물어보기 <span aria-hidden="true">→</span></a></p>
</div></section>`;

  // 작업 예시 카드: 두 줄이 반대 방향으로 옆으로 흐릅니다(관리자 "슬라이드 카드"·편집 모드가 이 줄을 다시 채웁니다).
  const mocks = (FRAG.wall.match(/<div class="mc [^"]*" data-slot="[^"]+">[\s\S]*?<span class="ex">예시<\/span><\/div>/g) || []);
  const uniq = [...new Map(mocks.map((m) => [m.match(/data-slot="([^"]+)"/)[1], m])).values()];
  const half = Math.ceil(uniq.length / 2);
  // 넓은 화면에서도 줄이 끊기지 않게 한 묶음을 12장 이상으로 채운 뒤, 흐름 반복용으로 한 번 더 붙입니다.
  const fill = (l) => { let r = l.slice(); while (l.length && r.length < 12) r = r.concat(l); return r; };
  const row = (list, cls) => { const f = fill(list).join(''); return `<div class="col${cls}" aria-hidden="true">${f}${f}</div>`; };
  const reviews = `<section class="rv" id="reviews"><div class="wrap">
 <div class="rv-head"><div><span class="kicker">고객 후기</span><button class="pause ind-pause rv-pause" type="button" data-pause aria-pressed="false">움직임 멈춤</button><h2 class="h2">맡겨 주신 분들이<br>이렇게 말합니다</h2></div><p>미용실부터 분양대행, 개인병원까지. 업종은 달라도 바라는 것은 같습니다. 손님이 찾아오고, 결과를 숫자 그대로 확인하는 것.</p></div>
 <div class="ind-track rv-track"><div class="ind-row rv-row" style="--n:${REVIEWS.length}">${REVIEWS.map((r) => rvCard(r, false)).join('')}${REVIEWS.map((r) => rvCard(r, true)).join('')}</div></div>
 <p class="rv-note">위 후기와 사진은 홈페이지 구성을 위한 예시입니다. 실제 고객 후기가 모이면 바꿔 싣습니다.</p>
</div></section>`;

  const about = `<section class="sec about" id="about"><div class="wrap">
 <div class="ab">
  <div class="ab-body">
   <span class="kicker">회사 소개</span><h2 class="h2">소리를 먼저 울려 보는 방,<br>에코챔버</h2>
   <p class="d" data-edit="aboutP1"${ed.aboutP1 ? '' : ' hidden'}>${esc(ed.aboutP1)}</p>
   <p class="d" data-edit="aboutP2"${ed.aboutP2 ? '' : ' hidden'}>${esc(ed.aboutP2)}</p>
  </div>
  <figure class="ph ab-ph"><img src="assets/img/workshop.webp" alt="유리벽에 메모지를 붙이며 아이디어를 나누는 팀" width="1200" height="675" loading="lazy"></figure>
 </div>
 ${FRAG.pcards}
</div></section>`;

  const channels = ['네이버 검색광고', '메타 광고', '유튜브', '인스타그램', '구글 광고', '네이버 블로그', '워드프레스'];
  const svRows = sv.map((x, i) => `<article class="sc" data-svc="${esc(x.id)}"><span class="n">${pad(i + 1)}</span><h3 data-f="name">${esc(x.name)}</h3><div class="sc-body"><p data-f="summary">${esc(x.summary)}</p><ul class="tags" data-f="tags">${(x.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div><a class="sc-link" href="#contact" data-service="${esc(x.id)}">상담 신청 <span aria-hidden="true">→</span></a></article>`).join('');
  const services = `<section class="sec services" id="services"><div class="wrap">
 <div class="head"><div><span class="kicker">서비스</span><h2 class="h2">${esc(c.services.title)}</h2></div><p>${esc(c.services.intro)}</p></div>
 <figure class="ph sv-ph"><img src="assets/img/report.webp" alt="노트북으로 광고 성과 그래프를 확인하는 모습" width="1400" height="1013" loading="lazy"></figure>
 <div class="sv-list">${svRows}</div>
 <p class="sv-note">${esc(c.services.note)}</p>
 <div class="channels"><span>다루는 매체</span><ul>${channels.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
</div></section>`;

  const steps = (c.process && c.process.steps) || [];
  const promises = ((c.about && c.about.promises) || []).slice(0, 3);
  const how = `<section class="sec how" id="how"><div class="wrap">
 <div class="head"><div><span class="kicker">일하는 방식</span><h2 class="h2">${esc((c.process && c.process.title) || '진행 순서')}</h2></div><p>${esc((c.process && c.process.intro) || '')}</p></div>
 <ol class="steps">${steps.map((st, i) => `<li><span class="sn">${i + 1}</span><h3>${esc(st.name)}</h3><p>${esc(st.work)}</p>${st.gets ? `<small>받으시는 것 · ${esc(st.gets)}</small>` : ''}</li>`).join('')}</ol>
 <div class="pr" id="promise">
  <figure class="ph pr-ph"><img src="assets/img/journey.webp" alt="고객 여정 지도 위에 메모지를 붙이며 계획을 세우는 손" width="1100" height="734" loading="lazy"></figure>
  <h3 class="pr-t">맡기기 전에 드리는 약속</h3>
  <div class="pg">${promises.map((p, i) => `<div class="pi" data-promise="${i}"><span class="ck" aria-hidden="true"></span><div><h4 data-f="title">${esc(p.title)}</h4><p data-f="text">${esc(p.text)}</p></div></div>`).join('')}</div>
 </div>
</div></section>`;



  const why = `<section class="sec why"><div class="wrap">
 <div class="head"><div><span class="kicker">맡기는 이유</span><h2 class="h2">에코챔버에 맡기면<br>이렇게 다릅니다</h2></div></div>
 ${FRAG.why}
</div></section>`;

  const faq = `<section class="sec faq" id="faq"><div class="wrap narrow">
 <div class="head center"><span class="kicker">자주 묻는 질문</span><h2 class="h2">광고대행사를 고르기 전에<br>많이 묻는 것들</h2></div>
 <div data-edit-faq>${c.faq.items.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}<i aria-hidden="true"></i></summary><p>${esc(f.a)}</p></details>`).join('')}</div>
</div></section>`;

  // ----- 상담 신청 (연락처 버튼 + 신청서) -----
  const svChecks = sv.map((x) => `<label class="chk"><input type="checkbox" name="services" value="${esc(x.name)}" data-id="${esc(x.id)}"><span>${esc(x.name)}</span></label>`).join('') + `<label class="chk"><input type="checkbox" name="services" value="잘 모르겠어요"><span>잘 모르겠어요</span></label>`;
  const opt = (arr, ph) => `<option value="">${esc(ph)}</option>` + arr.map((o) => `<option>${esc(o)}</option>`).join('');
  const retention = s.retention ? `상담 완료 후 ${esc(s.retention)} 이후 파기` : '상담 완료 후 보유 기간은 [대장 확인 필요] 이후 파기';
  // 빠른 상담 버튼: 값이 있는 것만(관리자에서 저장하면 assets/site-settings.js 가 바로 바꿉니다)
  const quick = [
    s.kakao ? `<a class="qbtn q-kakao" href="${esc(s.kakao)}" target="_blank" rel="noopener"><b>카카오톡 상담</b><span>채널로 바로 묻기</span></a>` : '',
    s.phone ? `<a class="qbtn" href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}"><b>전화 상담</b><span>${esc(s.phone)}</span></a>` : '',
    s.email ? `<a class="qbtn" href="mailto:${esc(s.email)}"><b>이메일 문의</b><span>${esc(s.email)}</span></a>` : '',
    s.googleForm ? `<a class="qbtn" href="${esc(s.googleForm)}" target="_blank" rel="noopener"><b>설문지로 신청</b><span>구글 설문지</span></a>` : ''
  ].join('');
  const showForm = !(opts.static && !opts.firebase);
  const direct = (quick ? `<div class="quick">${quick}</div>${showForm ? '<p class="quick-or">또는 상담 신청서를 남겨 주세요</p>' : ''}` : '')
    + (s.hours ? `<ul class="contact-direct"><li><span>운영 시간</span>${esc(s.hours)}</li></ul>` : '');
  const staticNote = quick
    ? '위 버튼으로 바로 상담하실 수 있습니다. 편하신 방법을 골라 주세요.'
    : '온라인 상담 창구를 준비하고 있습니다. 곧 연락처를 안내드리겠습니다.';
  const formBlock = showForm
    ? `
<form class="form card" id="form" novalidate autocomplete="on" data-success="${esc(c.contact.success)}" data-token="__FORMTOKEN__">
        <div class="f"><label for="f-name">이름 / 회사·브랜드명 <em>필수</em></label><input id="f-name" name="name" type="text" maxlength="80" autocomplete="name" placeholder="예: 홍길동, 에코챔버" required><p class="err" data-err="name"></p></div>
        <div class="f-row">
          <div class="f"><label for="f-industry">업종 <em>필수</em></label><select id="f-industry" name="industry" required>${opt(c.contact.industries, '업종을 골라 주세요')}</select><p class="err" data-err="industry"></p></div>
          <div class="f"><label for="f-phone">연락처 <em>필수</em></label><input id="f-phone" name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="010-0000-0000" required><p class="err" data-err="phone"></p></div>
        </div>
        <fieldset class="f-group"><legend>어떤 일을 맡기고 싶으세요? <span class="opt">선택</span></legend><p class="hint">해당하는 것을 골라 주세요</p><div class="chks">${svChecks}</div><p class="err" data-err="services" role="alert"></p></fieldset>
        <div class="f"><label for="f-email">이메일 <span class="opt">선택</span></label><input id="f-email" name="email" type="email" maxlength="120" autocomplete="email" placeholder="name@company.com"><p class="err" data-err="email"></p></div>
        <div class="f"><label for="f-msg">문의 내용 <span class="opt">선택</span></label><textarea id="f-msg" name="message" rows="4" maxlength="2000" placeholder="지금 상황과 이루고 싶은 것을 편하게 적어 주세요"></textarea><p class="err" data-err="message"></p></div>
        <div class="hp" aria-hidden="true"><label>이 칸은 비워 두세요<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
        <div class="consent">
          <label class="chk"><input type="checkbox" name="consent" required><span>개인정보 수집·이용에 동의합니다 <em>필수</em></span></label>
          <p class="err" data-err="consent"></p>
          <ul class="consent-text">
            <li>수집 항목: 이름 또는 회사·브랜드명, 업종, 연락처(선택: 맡기고 싶은 일, 이메일, 문의 내용)</li>
            <li>수집·이용 목적: 상담 문의 응대와 견적 안내</li>
            <li>보유 기간: ${retention}</li>
            <li>동의를 거부할 권리가 있으며, 거부하시면 상담 신청이 어렵습니다.</li>
          </ul>
          <label class="chk"><input type="checkbox" name="marketing"><span>에코챔버의 새 소식을 이메일로 받겠습니다 <span class="opt">선택</span></span></label>
        </div>
        <button class="btn btn-ink btn-lg btn-block" type="submit" id="submitBtn"><span id="submitTxt">상담 신청하기</span><span class="arr" aria-hidden="true">→</span></button>
        <p class="form-msg" id="formMsg" role="status" aria-live="polite" tabindex="-1"></p>
      </form>`
    : `<div class="form card static-note"><h3>상담은 이렇게 진행됩니다</h3><p>${esc(staticNote)}</p><p class="static-sub">남겨 주신 문의는 영업일 기준 2일 안에 답변드립니다.</p></div>`;

  const contact = `<section class="ctas" id="contact"><div class="wrap">
 <span class="kicker">상담 신청</span>
 <h2 class="h2">프로젝트 이야기를<br>먼저 들려 주세요</h2>
 <p data-edit="ctaIntro">${esc(ed.ctaIntro)}</p>
 <div class="ct-grid">
  <div class="ct-side">
   <h3>${esc(c.contact.title)}</h3>
   <p>영업일 기준 2일 안에 남겨 주신 연락처로 답변드립니다.</p>
   <div data-quick-slot>${direct}</div>
  </div>
  ${formBlock}
 </div>
</div></section>`;

  const biz = [
    '상호 echo-chamber(에코챔버)',
    s.ceo ? `대표 ${esc(s.ceo)}` : '',
    s.bizNo ? `사업자등록번호 ${esc(s.bizNo)}` : '',
    s.address ? `주소 ${esc(s.address)}` : ''
  ].filter(Boolean).join(' · ');
  const footContact = [
    s.email ? `<li><span>이메일</span>${esc(s.email)}</li>` : '',
    s.phone ? `<li><span>전화</span>${esc(s.phone)}</li>` : '',
    s.hours ? `<li><span>운영 시간</span>${esc(s.hours)}</li>` : '',
    s.instagram ? `<li><span>인스타그램</span><a href="${esc(s.instagram)}" rel="noopener" target="_blank">${esc(s.instagram.replace(/^https?:\/\/(www\.)?/, ''))}</a></li>` : ''
  ].join('');
  const footer = `<footer class="foot"><div class="wrap">
 <div class="fg">
  <div><a class="logo" href="#top"><span class="logo-mark">${MARK('mark')}</span><span class="logo-tx" data-text="echo-chamber">echo-chamber</span></a><p class="tagline">${esc(s.slogan)}</p></div>
  <div><h4>서비스</h4><ul><li><a href="#services">서비스 ${sv.length}개</a></li><li><a href="#how">일하는 방식</a></li><li><a href="#industries">업종별 광고</a></li><li><a href="#reviews">고객 후기</a></li></ul></div>
  <div><h4>회사</h4><ul><li><a href="#about">회사 소개</a></li><li><a href="#faq">자주 묻는 질문</a></li></ul></div>
  <div><h4>연락</h4><ul><li><a href="#contact">무료 견적 신청</a></li></ul><ul class="foot-contact" data-foot-slot>${footContact}</ul></div>
 </div>
 <div class="fb"><span data-biz-slot>${biz}</span><span>© 2026 echo-chamber. All rights reserved.</span><span>고객 후기는 예시이며 실제 고객 후기가 아닙니다. 업종·후기 사진은 AI로 만든 실사 연출 이미지이며 실제 고객 매장이 아닙니다. 그 밖의 사진: Unsplash</span></div>
</div></footer>`;

  return `${header}<main id="main">${hero}${industriesSec}${reviews}${services}${about}${how}${why}${faq}${contact}</main>${footer}`;
}

// 검색엔진 소유 확인 태그(값은 어드민에서 입력). 값이 없으면 태그를 내보내지 않습니다.
const VERIFY_TAGS = [['naverVerification', 'naver-site-verification'], ['googleVerification', 'google-site-verification'], ['bingVerification', 'msvalidate.01']];

// 공유(OG) 이미지: 전용 OG 이미지가 있으면 그것, 없으면 히어로 이미지를 자동으로 씁니다.
const ogImage = (s) => upImg(s.ogImage) || upImg(s.heroImage) || upImg(s.heroImageMobile);

function faviconTags(s) {
  const f = upImg(s.favicon);
  // 어드민에서 올린 파비콘이 없으면 확정 로고(확성기 에코)를 씁니다.
  if (!f) return '<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">\n<link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">';
  const type = f.endsWith('.png') ? 'image/png' : f.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  return `<link rel="icon" type="${type}" href="${esc(f)}">\n<link rel="apple-touch-icon" href="${esc(f)}">`;
}

function headExtra(s, siteUrl) {
  const tags = ['<meta name="robots" content="index,follow,max-image-preview:large">'];
  for (const [key, name] of VERIFY_TAGS) if (s[key]) tags.push(`<meta name="${name}" content="${esc(s[key])}">`);
  const og = ogImage(s);
  if (og) {
    tags.push(`<meta property="og:image" content="${esc(siteUrl + og)}">`, `<meta name="twitter:image" content="${esc(siteUrl + og)}">`);
    if (s.heroImageAlt) tags.push(`<meta property="og:image:alt" content="${esc(s.heroImageAlt)}">`);
  }
  return tags.join('\n');
}

// 구조화 데이터: 회사·서비스 목록·FAQ. 후기(Review)는 예시 후기이므로 넣지 않습니다.
function buildJsonLd(d, siteUrl) {
  const s = d.settings;
  const sv = (d.services || []).filter((x) => x.published);
  const faq = ((d.content || {}).faq || {}).items || [];
  const orgId = siteUrl + '/#organization';
  const company = Object.assign({
    '@type': ['ProfessionalService', 'Organization'], '@id': orgId, name: '에코챔버', alternateName: 'echo-chamber', url: siteUrl,
    description: s.metaDescription, slogan: s.slogan, knowsLanguage: 'ko-KR',
    logo: siteUrl + '/assets/brand/apple-touch-icon.png',
    areaServed: { '@type': 'Country', name: '대한민국' },
    knowsAbout: ['광고 대행', '소상공인 광고', '브랜딩', '숏폼 광고 제작', '네이버 블로그 마케팅', '검색 최적화', '퍼포먼스 광고']
  }, s.bizNo ? { taxID: s.bizNo } : {}, s.email ? { email: s.email } : {}, s.phone ? { telephone: s.phone } : {},
  s.address ? { address: { '@type': 'PostalAddress', streetAddress: s.address, addressCountry: 'KR' } } : {},
  s.instagram ? { sameAs: [s.instagram] } : {},
  sv.length ? { hasOfferCatalog: { '@type': 'OfferCatalog', name: '에코챔버 서비스', itemListElement: sv.map((x) => ({ '@type': 'Offer', itemOffered: { '@id': `${siteUrl}/#service-${x.id}` } })) } } : {});
  const graph = [company, { '@type': 'WebSite', '@id': siteUrl + '/#website', url: siteUrl, name: '에코챔버 echo-chamber', inLanguage: 'ko-KR', publisher: { '@id': orgId } }];
  for (const x of sv) graph.push({ '@type': 'Service', '@id': `${siteUrl}/#service-${x.id}`, name: x.name, serviceType: x.name, description: x.summary, provider: { '@id': orgId }, url: siteUrl + '/#services' });
  if (faq.length) graph.push({ '@type': 'FAQPage', '@id': siteUrl + '/#faq', url: siteUrl + '/#faq', inLanguage: 'ko-KR', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  return { '@context': 'https://schema.org', '@graph': graph };
}

function renderIndex(template, d, siteUrl, opts = {}) {
  const s = d.settings;
  const big = !!ogImage(s);
  const map = { TITLE: esc(s.siteTitle), DESC: esc(s.metaDescription), OGTEXT: esc(s.ogText || s.slogan), CANON: esc(siteUrl + '/'), TWCARD: big ? 'summary_large_image' : 'summary', FAVICON: faviconTags(s), HEADEXTRA: headExtra(s, siteUrl), JSONLD: jsonLd(buildJsonLd(d, siteUrl)), BODY: renderBody(d, opts) };
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in map ? map[k] : m));
}

// AI 도구용 사이트 안내 문서(/llms.txt). 공개 중인 서비스와 FAQ만 담고, 예시 후기는 넣지 않습니다.
function renderLlmsTxt(d, siteUrl) {
  const s = d.settings;
  const sv = (d.services || []).filter((x) => x.published);
  const faq = ((d.content || {}).faq || {}).items || [];
  const lines = ['# 에코챔버 (echo-chamber)', '', `> ${s.metaDescription || ''}`, '',
    `에코챔버는 브랜딩, 마케팅 기획, 광고 운영, 영상, 웹, 검색 최적화를 한 팀이 이어서 맡는 광고대행사입니다. 공식 사이트: ${siteUrl}/`, '', '## 서비스', ''];
  for (const x of sv) lines.push(`- ${x.name}: ${x.summary}`);
  lines.push('', '## 자주 묻는 질문', '');
  for (const f of faq) lines.push(`### ${f.q}`, f.a, '');
  lines.push('## 문의', '', `- 상담 신청: ${siteUrl}/#contact`);
  if (s.email) lines.push(`- 이메일: ${s.email}`);
  if (s.phone) lines.push(`- 전화: ${s.phone}`);
  lines.push('', '## 참고', '', '- 사이트의 고객 후기는 현재 예시이며 실제 고객 후기가 아닙니다.', '');
  return lines.join('\n');
}

function renderNotFound(template, d) {
  const n = d.content.notFound;
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => ({ TITLE: esc(n.title), TEXT: esc(n.text), BUTTON: esc(n.button) }[k] || ''));
}

module.exports = { renderIndex, renderLlmsTxt, renderNotFound, editableContent, esc, tone, faviconTags, headExtra, jsonLd };
