/*
 * 새 홈페이지 그리기(빌드와 브라우저가 함께 씁니다).
 * - 빌드(build-static.js): assets/home.json 의 처음 문구로 index.html 본문을 미리 그립니다(검색엔진이 바로 읽음).
 * - 브라우저(home.js): 관리자(/manage "새 홈페이지")에서 저장한 문구·사진이 있으면 같은 함수로 다시 그립니다.
 * - 모든 글자는 esc() 를 거쳐 글자로만 표시됩니다. 사진 주소는 safeImg() 를 통과한 것만 씁니다.
 */
(function (root) {
  'use strict';
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  var br = function (s) { return esc(s).replace(/\n/g, '<br>'); };
  var lines = function (s) { return String(s == null ? '' : s).split('\n').map(function (x) { return x.trim(); }).filter(Boolean); };
  // 저장소 안 사진(assets/…, media/…) 또는 https 주소만 허용합니다.
  var IMG_RE = /^(?:(?:assets|media)\/[^\s"'<>?#]+\.(?:webp|jpe?g|png|gif)|https:\/\/[^\s"'<>]+)$/i;
  var safeImg = function (s) { s = String(s || '').trim(); return IMG_RE.test(s) ? s : ''; };
  var img = function (src, alt, cls, eager) {
    var s = safeImg(src);
    return s ? '<img class="' + (cls || '') + '" src="' + esc(s) + '" alt="' + esc(alt) + '"' + (eager ? '' : ' loading="lazy"') + ' decoding="async">' : '';
  };
  var pad = function (i) { return (i + 1 < 10 ? '0' : '') + (i + 1); };

  // 목록 한 칸씩 그리는 방법. 관리자에서 고친 목록도 이 함수로 다시 그립니다.
  var LISTS = {
    pains: function (x, i) {
      return '<article class="pain">' +
        '<div class="pain-photo">' + img(x.img, x.alt, '') + '</div>' +
        '<div class="pain-body"><p class="pain-tag"><b>' + pad(i) + '</b>' + esc(x.tag) + '</p>' +
        '<h3>' + esc(x.title) + '</h3><p class="pain-look"><span>먼저 보는 것</span>' + br(x.look) + '</p></div></article>';
    },
    steps: function (x, i) {
      return '<li class="step"><span class="step-no">' + pad(i) + '</span><div><h3>' + esc(x.name) + '</h3><p>' + br(x.text) + '</p></div></li>';
    },
    // 보고서 카드: 원인별 영향 막대(1~5)
    diagBars: function (x, i) {
      var v = Math.max(0, Math.min(5, Number(x.value) || 0));
      return '<li style="--v:' + (v * 20) + '%;--d:' + (i * 120) + 'ms"><span class="bar-l">' + esc(x.label) + '</span><span class="bar-t"><i></i></span><b>' + v + '</b></li>';
    },
    // 보고서 카드: 지금 → 목표
    goalKpis: function (x) { return '<li><span>' + esc(x.label) + '</span><b><s>' + esc(x.now) + '</s> → ' + esc(x.target) + '</b></li>'; },
    nots: function (x) { return '<li class="vow no"><h3>' + esc(x.title) + '</h3><p>' + br(x.text) + '</p></li>'; },
    dos: function (x) { return '<li class="vow yes"><h3>' + esc(x.title) + '</h3><p>' + br(x.text) + '</p></li>'; },
    faq: function (x) { return '<details class="qa"><summary>' + esc(x.q) + '</summary><p>' + br(x.a) + '</p></details>'; }
  };
  var list = function (name, arr) { return (Array.isArray(arr) ? arr : []).map(function (x, i) { return LISTS[name](x || {}, i); }).join(''); };
  // 줄마다 하나인 글(첫 화면 약속, 모두가 하는 말)
  var TEXT_LISTS = {
    heroFacts: function (s) { return lines(s).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''); },
    // 보고서 카드: 주별 숫자("3,4,5,…")로 그리는 선 그래프(숫자만 씁니다)
    trendNums: function (s) {
      var n = String(s || '').split(/[,\s]+/).map(Number).filter(function (x) { return isFinite(x) && x >= 0; }).slice(0, 16);
      if (n.length < 2) return '';
      var W = 320, H = 150, P = 14, max = Math.max.apply(null, n) || 1;
      var pts = n.map(function (v, i) { return [P + i * (W - P * 2) / (n.length - 1), H - 24 - (v / max) * (H - 48)]; });
      var line = pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
      var last = pts[pts.length - 1];
      var grid = [0.25, 0.5, 0.75].map(function (g) { var y = (H - 24 - g * (H - 48)).toFixed(1); return '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + y + '" y2="' + y + '"/>'; }).join('');
      var lab = n.map(function (v, i) { return ((n.length - 1 - i) % 2 === 0) ? '<text x="' + pts[i][0].toFixed(1) + '" y="' + (H - 6) + '">' + (i + 1) + '주</text>' : ''; }).join('');
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="주별 문의 수 예시: ' + n.join(', ') + '"><defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#87E64B" stop-opacity=".45"/><stop offset="1" stop-color="#87E64B" stop-opacity="0"/></linearGradient></defs>' +
        '<g class="grid">' + grid + '</g><polygon class="area" points="' + P + ',' + (H - 24) + ' ' + line + ' ' + (W - P) + ',' + (H - 24) + '" fill="url(#tg)"/>' +
        '<polyline class="line" pathLength="1" points="' + line + '"/><circle class="pt" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="5"/>' +
        '<text class="pt-l" x="' + (last[0] - 8).toFixed(1) + '" y="' + (last[1] - 12).toFixed(1) + '">' + n[n.length - 1] + '건</text><g class="lab">' + lab + '</g></svg>';
    },
    // 울림 문장: 단어마다 감싸서 스크롤할 때 하나씩 밝아지게 합니다.
    echoLine: function (s) { return String(s || '').split(/\s+/).filter(Boolean).map(function (w) { return '<span class="w">' + esc(w) + '</span>'; }).join(' '); }
  };

  var T = function (c, k, tag, cls) { return '<' + tag + (cls ? ' class="' + cls + '"' : '') + ' data-k="' + k + '">' + br(c[k]) + '</' + tag + '>'; };
  var I = function (c, k, cls, eager) { return '<span class="ph ' + (cls || '') + '" data-img="' + k + '" data-alt="' + k + 'Alt">' + img(c[k], c[k + 'Alt'], '', eager) + '</span>'; };
  var L = function (c, k, tag, cls) { return '<' + tag + ' class="' + cls + '" data-list="' + k + '">' + (TEXT_LISTS[k] ? TEXT_LISTS[k](c[k]) : list(k, c[k])) + '</' + tag + '>'; };

  // 본문 전체(머리·푸터 포함). opts.settings: 연락처·사업자 정보, opts.form: 신청서 켜기
  function page(c, opts) {
    opts = opts || {};
    var s = opts.settings || {};
    var foot = [s.email ? '<li><span>이메일</span>' + esc(s.email) + '</li>' : '', s.hours ? '<li><span>운영 시간</span>' + esc(s.hours) + '</li>' : '',
      s.instagram ? '<li><span>인스타그램</span><a href="' + esc(s.instagram) + '" target="_blank" rel="noopener">' + esc(String(s.instagram).replace(/^https?:\/\/(www\.)?/, '')) + '</a></li>' : ''].join('');
    var biz = ['상호 echo-chamber(에코챔버)', s.ceo ? '대표 ' + s.ceo : '', s.bizNo ? '사업자등록번호 ' + s.bizNo : ''].filter(Boolean).join(' · ');
    return '' +
'<a class="skip" href="#main">본문으로 건너뛰기</a>\n' +
'<header class="nav" id="top"><div class="nav-in nav-wide">' +
  '<a class="logo" href="./" aria-label="에코챔버 홈"><img src="assets/brand/echo-chamber-mark.svg" alt="" width="30" height="30"><span>echo-chamber</span></a>' +
  '<nav aria-label="주요 메뉴"><ul class="nav-links"><li><a href="#pains">고민</a></li><li><a href="#how">일하는 방식</a></li><li><a href="#promise">광고전략</a></li><li><a href="#faq">질문</a></li></ul></nav>' +
  '<a class="btn btn-lime nav-cta" href="#diagnose">' + esc(c.heroCta) + '</a>' +
'</div></header>\n' +
'<main id="main">\n' +
'<section class="hero" id="hero" data-enter>' +
  '<canvas class="sound" id="sound" aria-hidden="true"></canvas><div class="hero-shade" aria-hidden="true"></div>' +
  '<div class="wrap hero-in">' +
    // 검색 노출: 업종 키워드(눈썹 글)를 제목(h1) 안에 넣어, 검색엔진이 '소상공인·자영업 마케팅회사'를 이 페이지의 주제로 읽게 합니다.
    '<h1 class="hero-title"><span class="eyebrow" data-k="heroEyebrow">' + br(c.heroEyebrow) + '</span><span class="l1" data-k="heroLine1">' + br(c.heroLine1) + '</span><span class="l2" data-k="heroLine2">' + br(c.heroLine2) + '</span></h1>' +
    T(c, 'heroSub', 'p', 'hero-sub') +
    '<div class="hero-acts"><a class="btn btn-lime btn-lg" href="#diagnose" data-k="heroCta">' + esc(c.heroCta) + '</a><a class="btn btn-ghost btn-lg" href="#how" data-k="heroCta2">' + esc(c.heroCta2) + '</a></div>' +
    L(c, 'heroFacts', 'ul', 'hero-facts') +
  '</div>' +
  '<p class="hero-hint" aria-hidden="true">화면을 눌러 울려 보세요</p>' +
'</section>\n' +
'<section class="sec echo" id="echo" style="--h:1"><div class="wrap">' +
  '<p class="echo-line" data-list="echoLine">' + TEXT_LISTS.echoLine(c.echoLine) + '</p>' + T(c, 'echoSub', 'p', 'echo-sub') +
'</div></section>\n' +
'<section class="sec" id="pains" style="--h:2"><div class="wrap">' +
  '<div class="sec-head">' + T(c, 'painsKicker', 'p', 'kicker') + T(c, 'painsTitle', 'h2', '') + T(c, 'painsLead', 'p', 'lead') + '</div>' +
  L(c, 'pains', 'div', 'pains') +
'</div></section>\n' +
'<section class="sec" id="how" style="--h:2"><div class="wrap">' +
  '<div class="sec-head">' + T(c, 'howKicker', 'p', 'kicker') + T(c, 'howTitle', 'h2', '') + T(c, 'howLead', 'p', 'lead') + '</div>' +
  L(c, 'steps', 'ol', 'steps') +
  '<div class="rep">' +
    '<article class="rep-card" data-rep><header class="rep-top"><span class="rep-dot"></span>' + T(c, 'repTag', 'span', 'rep-tag') + '</header>' +
      T(c, 'rep1Title', 'h3', '') + T(c, 'rep1Sum', 'p', 'rep-sum') + L(c, 'diagBars', 'ul', 'bars') + T(c, 'rep1Note', 'p', 'rep-note') + '</article>' +
    '<article class="rep-card" data-rep><header class="rep-top"><span class="rep-dot"></span>' + T(c, 'repTag', 'span', 'rep-tag') + '</header>' +
      T(c, 'rep2Title', 'h3', '') + T(c, 'rep2Sum', 'p', 'rep-sum') + '<div class="chart" data-list="trendNums">' + TEXT_LISTS.trendNums(c.trendNums) + '</div>' + L(c, 'goalKpis', 'ul', 'kpis') + '</article>' +
  '</div>' +
'</div></section>\n' +
'<section class="sec" id="edge" style="--h:1"><div class="wrap edge">' +
  '<div class="edge-text">' + T(c, 'edgeKicker', 'p', 'kicker') + T(c, 'edgeTitle', 'h2', '') + T(c, 'edgeLead', 'p', 'lead') +
  '</div>' + I(c, 'edgeImg', 'edge-photo') +
'</div></section>\n' +
'<section class="sec" id="promise" style="--h:1"><div class="wrap">' +
  '<div class="sec-head">' + T(c, 'promiseKicker', 'p', 'kicker') + T(c, 'promiseTitle', 'h2', '') + T(c, 'promiseLead', 'p', 'lead') + '</div>' +
  '<div class="vows"><div>' + T(c, 'notsLabel', 'p', 'col-label') + L(c, 'nots', 'ul', 'vow-list') + '</div>' +
  '<div>' + T(c, 'dosLabel', 'p', 'col-label lime') + L(c, 'dos', 'ul', 'vow-list') + '</div></div>' +
'</div></section>\n' +
'<section class="sec" id="diagnose" style="--h:1"><div class="wrap diag">' +
  '<div class="diag-text">' + T(c, 'formKicker', 'p', 'kicker') + T(c, 'formTitle', 'h2', '') + T(c, 'formLead', 'p', 'lead') +
    '<ol class="diag-steps"><li><b>1</b>업종</li><li><b>2</b>위치</li><li><b>3</b>고민</li></ol><div data-quick-slot></div></div>' +
  (opts.form ? form(c) : '<div class="diag-off"><p>신청서는 준비 중입니다. 아래 연락처로 업종·위치·고민을 보내 주세요.</p><ul class="foot-contact">' + foot + '</ul></div>') +
'</div></section>\n' +
'<section class="sec" id="faq" style="--h:1"><div class="wrap faq">' + T(c, 'faqTitle', 'h2', '') + L(c, 'faq', 'div', 'qas') + '</div></section>\n' +
'</main>\n' +
'<footer class="foot"><div class="wrap foot-in">' +
  '<div><a class="logo" href="./"><img src="assets/brand/echo-chamber-mark.svg" alt="" width="30" height="30"><span>echo-chamber</span></a>' + T(c, 'footLine', 'p', 'foot-line') + '</div>' +
  '<ul class="foot-contact" data-foot-slot>' + foot + '</ul>' +
  '<p class="biz" data-biz-slot>' + esc(biz) + '</p>' +
'</div></footer>\n' +
'<div class="float" aria-label="빠른 이동"><a class="fab fab-lime" href="#diagnose" aria-label="무료 진단 신청으로 이동"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8-8-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></a>' +
  '<a class="fab" href="#top" aria-label="맨 위로"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a></div>\n';
  }

  // 무료 진단 신청서: firebase-inquiry.js 가 그대로 받습니다(#form, name 이름 같음). 위치·고민은 message 로 합쳐 보냅니다.
  function form(c) {
    var f = function (name, label, input, need) {
      return '<div class="f"><label for="f-' + name + '">' + label + (need ? ' <em>필수</em>' : '') + '</label>' + input + '<p class="f-err" data-err="' + name + '" aria-live="polite"></p></div>';
    };
    return '<form class="diag-form" id="form" novalidate data-success="' + esc(c.formSuccess) + '">' +
      f('industry', '1. 업종', '<input id="f-industry" name="industry" maxlength="30" required autocomplete="off" placeholder="예: 반찬가게, 자동차 정비소">', true) +
      f('location', '2. 위치', '<input id="f-location" name="location" maxlength="80" autocomplete="off" placeholder="예: 부산 사하구 하단동">', false) +
      f('worry', '3. 고민', '<textarea id="f-worry" name="worry" rows="3" maxlength="1500" placeholder="예: 맛있다는 말은 듣는데 손님이 늘지 않아요"></textarea>', false) +
      '<div class="f-row">' + f('name', '가게·회사 이름', '<input id="f-name" name="name" maxlength="80" required autocomplete="organization">', true) +
      f('phone', '연락처', '<input id="f-phone" name="phone" type="tel" maxlength="20" required autocomplete="tel" inputmode="tel">', true) + '</div>' +
      f('email', '이메일', '<input id="f-email" name="email" type="email" maxlength="120" autocomplete="email">', false) +
      '<input type="hidden" name="message" id="f-message"><input type="checkbox" name="services" value="무료 진단" checked hidden tabindex="-1" aria-hidden="true">' +
      '<div class="hp" aria-hidden="true"><label>홈페이지<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<div class="f f-check"><label><input type="checkbox" name="consent" required> <span data-k="formConsent">' + br(c.formConsent) + '</span> <em>필수</em></label><p class="f-err" data-err="consent" aria-live="polite"></p></div>' +
      '<div class="f f-check"><label><input type="checkbox" name="marketing"> 새 진단 사례·소식을 받겠습니다 (선택)</label></div>' +
      '<button class="btn btn-lime btn-lg btn-block" id="submitBtn" type="submit"><span id="submitTxt" data-k="formButton">' + esc(c.formButton) + '</span></button>' +
      '<p class="form-msg" id="formMsg" role="status" tabindex="-1"></p>' +
    '</form>';
  }

  var api = { esc: esc, br: br, lines: lines, safeImg: safeImg, img: img, list: list, LISTS: LISTS, TEXT_LISTS: TEXT_LISTS, page: page };
  root.EchoHome = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
