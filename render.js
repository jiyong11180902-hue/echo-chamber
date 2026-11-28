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
const MARK = (cls = 'mark') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="18" fill="#B7B2FF"/><rect x="9.5" y="25" width="9.5" height="14" rx="3.5" fill="#000"/><path d="M18.5 24.6 42.6 14.6v34.8L18.5 39.4Z" fill="#000" stroke="#000" stroke-width="5" stroke-linejoin="round"/><circle cx="28.4" cy="30.4" r="3.15" fill="#B7B2FF"/><circle cx="36.2" cy="30.4" r="3.15" fill="#B7B2FF"/><path d="M49.6 25.4a9 9 0 0 1 0 13.2" fill="none" stroke="#000" stroke-width="4.6" stroke-linecap="round"/><path d="M54.6 20.4a16 16 0 0 1 0 23.2" fill="none" stroke="#000" stroke-width="4.6" stroke-linecap="round" opacity=".45"/></svg>`;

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

// opts.static: GitHub Pages 같은 정적 호스팅용. 서버가 없으므로 기본은 상담 신청서 대신 빠른 상담 버튼만 보여 줍니다.
// opts.firebase: 정적 호스팅이어도 Firebase(Firestore) 설정이 채워져 있으면 신청서를 보여 주고 Firestore로 접수합니다.
function renderBody(d, opts = {}) {
  const { settings: s, services: allSv, reviews: allRv, content: c } = d;
  const sv = allSv.filter((x) => x.published);
  const rv = allRv.filter((x) => x.published);
  const hasSample = rv.some((x) => x.sample);
  const toneMap = new Map();
  const toneOf = (ind) => { if (!toneMap.has(ind)) toneMap.set(ind, toneMap.size % 4); return toneMap.get(ind); };
  const ind = c.industries || { title: '', intro: '', items: [], more: [] };

  const nav = [['서비스', '#services'], ['업종', '#industries'], ['일하는 방식', '#process'], ['고객 이야기', '#reviews'], ['자주 묻는 질문', '#faq']];
  const navLinks = nav.map(([t, h]) => `<a href="${h}">${t}</a>`).join('');
  const menuLinks = nav.concat([['상담 신청', '#contact']]).map(([t, h]) => `<a href="${h}">${t}</a>`).join('');

  const header = `<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="nav" id="nav">
  <div class="nav-in">
    <a class="pill brand" href="/" aria-label="에코챔버 echo-chamber 홈">${upImg(s.logo) ? `<img src="${esc(s.logo)}" alt="" height="40">` : MARK('mark')}<span class="brand-word">echo-chamber</span></a>
    <nav class="pill nav-links" aria-label="주 메뉴">${navLinks}</nav>
    <div class="pill nav-right">
      <button class="menu-btn" id="menuBtn" type="button" aria-expanded="false" aria-controls="menu"><span class="menu-lines" aria-hidden="true"></span><span class="sr">메뉴 열기</span></button>
      <a class="btn btn-ink nav-cta" href="#contact">상담 신청</a>
    </div>
  </div>
</header>
<div class="menu" id="menu" hidden>
  <nav aria-label="전체 메뉴">${menuLinks}</nav>
</div>`;

  const chips = (ind.items || []).map((it) => `<a class="chip" href="#industries"><i class="ic ic-${esc(it.key)}">${icon(it.key)}</i>${esc(it.name)}</a>`).join('');
  const heroDesk = upImg(s.heroImage), heroMob = upImg(s.heroImageMobile);
  const heroMain = heroDesk || heroMob;
  // 어드민에서 히어로 이미지를 올리면 무대(stage)에 그 이미지를 씁니다. 없으면 확성기 울림 장면을 그립니다.
  const channels = ['네이버 검색광고', '메타 광고', '유튜브', '인스타그램', '네이버 블로그', '카카오'];
  const stageInner = heroMain
    ? `<picture>${heroMob && heroDesk ? `<source media="(max-width: 1023px)" srcset="${esc(heroMob)}">` : ''}<img src="${esc(heroMain)}" alt="${esc(s.heroImageAlt || '')}" width="1600" height="900" fetchpriority="high" decoding="async"></picture>`
    : `<div class="echo" aria-hidden="true"><span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span>${MARK('mark echo-mark')}</div>
      <ul class="orbit" aria-label="주로 다루는 광고 채널">${channels.map((t, i) => `<li class="o o${i + 1}">${esc(t)}</li>`).join('')}</ul>`;
  const hero = `<section class="hero" aria-labelledby="hero-title">
  <div class="wrap hero-in">
    <h1 class="hero-title" id="hero-title">${heroTitle(s.heroHeadline)}</h1>
    ${chips ? `<div class="chips">${chips}</div>` : ''}
    <p class="hero-lead">${esc(s.heroSub)}</p>
    <div class="hero-actions">
      <a class="btn btn-ink btn-lg" href="#contact">${esc(s.heroPrimary)}<span class="arr" aria-hidden="true">→</span></a>
      <a class="btn btn-soft btn-lg" href="#services">${esc(s.heroSecondary)}</a>
    </div>
    ${s.heroNote ? `<p class="hero-note">${esc(s.heroNote)}</p>` : ''}
  </div>
  <div class="wrap"><div class="stage${heroMain ? ' has-img' : ''}">${stageInner}</div></div>
</section>`;

  const about = `<section class="sec" id="about" aria-labelledby="about-t">
  <div class="wrap">
    <div class="panel panel-lav about">
      <div class="about-main">
        <h2 id="about-t"><span class="h-ic">${MARK('mark')}</span>${esc(c.about.title)}</h2>
        <div class="prose">${c.about.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>
      <ol class="promises">${c.about.promises.map((p, i) => `<li class="card reveal"><span class="num">${pad(i + 1)}</span><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p></li>`).join('')}</ol>
    </div>
  </div>
</section>`;

  const industries = `<section class="sec" id="industries" aria-labelledby="ind-t">
  <div class="wrap">
    <div class="sec-head"><h2 id="ind-t">${esc(ind.title)}</h2><p class="sec-intro">${esc(ind.intro)}</p></div>
    <div class="ind-grid">${(ind.items || []).map((it) => `<article class="ind card reveal">
      <i class="ic ic-lg ic-${esc(it.key)}">${icon(it.key)}</i>
      <h3>${esc(it.name)}</h3>
      <p>${esc(it.text)}</p>
      <ul class="tags">${(it.channels || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </article>`).join('')}</div>
    ${(ind.more || []).length ? `<p class="ind-more"><span>그 밖의 업종</span>${ind.more.map((t) => `<em>${esc(t)}</em>`).join('')}</p>` : ''}
  </div>
</section>`;

  const svCards = sv.map((x, i) => `<details class="svc card reveal">
  <summary>
    <span class="num">${pad(i + 1)}</span>
    <span class="svc-name">${esc(x.name)}</span>
    <span class="svc-sum">${esc(x.summary)}</span>
    <span class="svc-tags">${(x.highlights || []).map((h) => `<span>${esc(h)}</span>`).join('')}</span>
    <span class="svc-more"><span class="svc-more-t">자세히 보기</span><span class="plus" aria-hidden="true"></span></span>
  </summary>
  <div class="svc-detail">
    <div><p class="svc-h">산출물</p><ul>${(x.deliverables || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>
    <div><p class="svc-h">진행 순서</p><ol>${(x.steps || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ol></div>
    <p class="svc-cta"><a class="btn btn-ink btn-sm" href="#contact" data-service="${esc(x.id)}">이 일로 상담 신청</a></p>
  </div>
</details>`).join('');

  const services = `<section class="sec sec-soft" id="services" aria-labelledby="sv-t">
  <div class="wrap">
    <div class="sec-head"><h2 id="sv-t">${esc(c.services.title)} <span class="count">${sv.length}</span></h2><p class="sec-intro">${esc(c.services.intro)}</p></div>
    <div class="svc-grid">${svCards}</div>
    <p class="fine">${esc(c.services.note)}</p>
  </div>
</section>`;

  const process = `<section class="sec" id="process" aria-labelledby="pr-t">
  <div class="wrap">
    <div class="sec-head"><h2 id="pr-t">${esc(c.process.title)}</h2><p class="sec-intro">${esc(c.process.intro)}</p></div>
    <ol class="steps">${c.process.steps.map((p, i) => `<li class="step card reveal"><span class="num">${pad(i + 1)}</span><h3>${esc(p.name)}</h3><p>${esc(p.work)}</p><p class="step-get"><b>받는 것</b>${esc(p.gets)}</p></li>`).join('')}</ol>
    <aside class="note-box"><h3>${esc(c.process.aiTitle)}</h3><p>${esc(c.process.aiText)}</p></aside>
  </div>
</section>`;

  const n = rv.length;
  const reviews = `<section class="sec sec-soft" id="reviews" aria-labelledby="rv-t">
  <div class="wrap">
    <div class="sec-head"><h2 id="rv-t">${esc(c.reviews.title)}</h2><p class="sec-intro">${esc(c.reviews.intro)}</p></div>
    ${n === 0 ? `<p class="empty">${esc(c.reviews.empty)}</p>` : `
    ${hasSample ? `<p class="sample-notice" role="note">${esc(s.sampleNotice)}</p>` : ''}
    <div class="slider" id="slider"${hasSample ? ' data-nosnippet' : ''} role="region" aria-roledescription="carousel" aria-label="고객 후기">
      <div class="track" id="track" tabindex="0" aria-label="후기 목록. 좌우 방향키로 이동합니다.">${rv.map((r, i) => reviewCard(r, i, n, toneOf)).join('')}</div>
      <div class="slider-ctl">
        <div class="slider-count" aria-hidden="true"><span id="cur">01</span> / <span id="tot">${pad(n)}</span></div>
        <div class="progress" aria-hidden="true"><span id="bar"></span></div>
        <div class="dots" id="dots" role="group" aria-label="후기 선택"></div>
        <div class="slider-btns">
          <button class="sbtn" id="prev" type="button" aria-label="이전 후기"><span aria-hidden="true">←</span></button>
          <button class="sbtn" id="next" type="button" aria-label="다음 후기"><span aria-hidden="true">→</span></button>
        </div>
      </div>
    </div>`}
  </div>
</section>`;

  const limitsFaq = `<section class="sec" id="faq" aria-labelledby="fq-t">
  <div class="wrap two">
    <div class="limits-box panel panel-soft" id="limits" aria-labelledby="lm-t">
      <h2 id="lm-t">${esc(c.limits.title)}</h2>
      <p class="sec-intro">${esc(c.limits.intro)}</p>
      <dl class="limits">${c.limits.items.map((it) => `<div><dt>${esc(it.k)}</dt><dd>${esc(it.v)}</dd></div>`).join('')}</dl>
    </div>
    <div>
      <h2 id="fq-t">${esc(c.faq.title)}</h2>
      <div class="faq">${c.faq.items.map((f) => `<details><summary><span>${esc(f.q)}</span><span class="plus" aria-hidden="true"></span></summary><p>${esc(f.a)}</p></details>`).join('')}</div>
    </div>
  </div>
</section>`;

  const svChecks = sv.map((x) => `<label class="chk"><input type="checkbox" name="services" value="${esc(x.name)}" data-id="${esc(x.id)}"><span>${esc(x.name)}</span></label>`).join('') + `<label class="chk"><input type="checkbox" name="services" value="잘 모르겠어요"><span>잘 모르겠어요</span></label>`;
  const opt = (arr, ph) => `<option value="">${esc(ph)}</option>` + arr.map((o) => `<option>${esc(o)}</option>`).join('');
  const retention = s.retention ? `상담 완료 후 ${esc(s.retention)} 이후 파기` : '상담 완료 후 보유 기간은 [대장 확인 필요] 이후 파기';
  // 빠른 상담 버튼: 어드민에 값을 넣은 것만 보입니다(카카오톡 채널, 전화, 이메일, 구글 설문지).
  const quick = [
    s.kakao ? `<a class="qbtn q-kakao" href="${esc(s.kakao)}" target="_blank" rel="noopener"><b>카카오톡 상담</b><span>채널로 바로 묻기</span></a>` : '',
    s.phone ? `<a class="qbtn" href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}"><b>전화 상담</b><span>${esc(s.phone)}</span></a>` : '',
    s.email ? `<a class="qbtn" href="mailto:${esc(s.email)}"><b>이메일 문의</b><span>${esc(s.email)}</span></a>` : '',
    s.googleForm ? `<a class="qbtn" href="${esc(s.googleForm)}" target="_blank" rel="noopener"><b>설문지로 신청</b><span>구글 설문지</span></a>` : ''
  ].join('');
  const direct = (quick ? `<div class="quick">${quick}</div>${opts.static && !opts.firebase ? '' : '<p class="quick-or">또는 상담 신청서를 남겨 주세요</p>'}` : '')
    + (s.hours ? `<ul class="contact-direct"><li><span>운영 시간</span>${esc(s.hours)}</li></ul>` : '');
  const staticNote = quick
    ? '위 버튼으로 바로 상담하실 수 있습니다. 편하신 방법을 골라 주세요.'
    : '온라인 상담 창구를 준비하고 있습니다. 곧 연락처를 안내드리겠습니다.';
  const formBlock = opts.static && !opts.firebase
    ? `<div class="form card static-note"><h3>상담은 이렇게 진행됩니다</h3><p>${esc(staticNote)}</p><p class="static-sub">남겨 주신 문의는 영업일 기준 2일 안에 답변드립니다.</p></div>`
    : `
      <form class="form card" id="form" novalidate autocomplete="on" data-success="${esc(c.contact.success)}" data-token="__FORMTOKEN__">
        <fieldset class="f-group"><legend>어떤 일을 맡기고 싶으세요? <em>필수</em></legend><p class="hint">해당하는 것을 모두 골라 주세요</p><div class="chks">${svChecks}</div><p class="err" data-err="services" role="alert"></p></fieldset>
        <div class="f-row">
          <div class="f"><label for="f-name">이름 <em>필수</em></label><input id="f-name" name="name" type="text" maxlength="40" autocomplete="name" placeholder="홍길동" required><p class="err" data-err="name"></p></div>
          <div class="f"><label for="f-company">회사·브랜드명 <em>필수</em></label><input id="f-company" name="company" type="text" maxlength="80" autocomplete="organization" placeholder="회사 또는 브랜드 이름" required><p class="err" data-err="company"></p></div>
        </div>
        <div class="f"><label for="f-industry">업종 <em>필수</em></label><select id="f-industry" name="industry" required>${opt(c.contact.industries, '업종을 골라 주세요')}</select><p class="err" data-err="industry"></p></div>
        <div class="f-row">
          <div class="f"><label for="f-phone">연락처 <em>필수</em></label><input id="f-phone" name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="010-0000-0000" required><p class="err" data-err="phone"></p></div>
          <div class="f"><label for="f-email">이메일 <em>필수</em></label><input id="f-email" name="email" type="email" maxlength="120" autocomplete="email" placeholder="name@company.com" required><p class="err" data-err="email"></p></div>
        </div>
        <div class="f"><label for="f-url">현재 홈페이지·SNS 주소 <span class="opt">선택</span></label><input id="f-url" name="url" type="url" inputmode="url" maxlength="200" placeholder="https://"><p class="err" data-err="url"></p></div>
        <div class="f-row">
          <div class="f"><label for="f-budget">월 광고 예산 범위 <span class="opt">선택</span></label><select id="f-budget" name="budget">${opt(c.contact.budgets, '대략적인 범위만 알려 주세요')}</select></div>
          <div class="f"><label for="f-start">시작 희망 시기 <span class="opt">선택</span></label><select id="f-start" name="start">${opt(c.contact.starts, '선택해 주세요')}</select></div>
        </div>
        <div class="f"><label for="f-msg">문의 내용 <em>필수</em></label><textarea id="f-msg" name="message" rows="5" maxlength="2000" placeholder="지금 상황과 이루고 싶은 것을 적어 주세요" required></textarea><p class="err" data-err="message"></p></div>
        <div class="hp" aria-hidden="true"><label>이 칸은 비워 두세요<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
        <div class="consent">
          <label class="chk"><input type="checkbox" name="consent" required><span>개인정보 수집·이용에 동의합니다 <em>필수</em></span></label>
          <p class="err" data-err="consent"></p>
          <ul class="consent-text">
            <li>수집 항목: 이름, 회사·브랜드명, 업종, 연락처, 이메일, 문의 내용(선택: 홈페이지 주소, 예산 범위, 시작 시기)</li>
            <li>수집·이용 목적: 상담 문의 응대와 견적 안내</li>
            <li>보유 기간: ${retention}</li>
            <li>동의를 거부할 권리가 있으며, 거부하시면 상담 신청이 어렵습니다.</li>
          </ul>
          <label class="chk"><input type="checkbox" name="marketing"><span>에코챔버의 새 소식을 이메일로 받겠습니다 <span class="opt">선택</span></span></label>
        </div>
        <button class="btn btn-ink btn-lg btn-block" type="submit" id="submitBtn"><span id="submitTxt">상담 신청하기</span><span class="arr" aria-hidden="true">→</span></button>
        <p class="form-msg" id="formMsg" role="status" aria-live="polite" tabindex="-1"></p>
      </form>
`;
  const contact = `<section class="sec" id="contact" aria-labelledby="ct-t">
  <div class="wrap">
    <div class="panel panel-lav contact">
      <div class="contact-side">
        <h2 id="ct-t"><span class="h-ic">${MARK('mark')}</span>${esc(c.contact.title)}</h2>
        <p class="sec-intro">${esc(c.contact.intro)}</p>
        <div data-quick-slot>${direct}</div>
      </div>
${formBlock}
    </div>
  </div>
</section>`;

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
  const footer = `<footer class="foot">
  <div class="wrap">
    <div class="foot-panel">
      <div class="foot-top">
        <div class="foot-brand">${MARK('mark')}<span>echo-chamber</span></div>
        <p class="foot-slogan">${esc(s.slogan)}</p>
      </div>
      <div class="foot-mid">
        <nav class="foot-nav" aria-label="푸터 메뉴">${navLinks}<a href="#contact">상담 신청</a></nav>
        <ul class="foot-contact" data-foot-slot>${footContact}</ul>
      </div>
      <div class="foot-bottom"><p data-biz-slot>${biz}</p><p>© 2026 echo-chamber. All rights reserved.</p>${hasSample ? '<p>고객 이야기의 후기는 현재 예시입니다.</p>' : ''}</div>
    </div>
  </div>
</footer>
<a class="mbar" id="mbar" href="#contact">프로젝트 상담 신청<span aria-hidden="true">→</span></a>`;

  return `${header}<main id="main">${hero}${about}${industries}${services}${process}${reviews}${limitsFaq}${contact}</main>${footer}`;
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
    description: s.metaDescription, slogan: s.slogan, knowsLanguage: 'ko-KR'
  }, s.email ? { email: s.email } : {}, s.phone ? { telephone: s.phone } : {},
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

module.exports = { renderIndex, renderLlmsTxt, renderNotFound, esc, tone };
