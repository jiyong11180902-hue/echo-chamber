/*
 * 새 홈페이지 동작
 * 1) 관리자(/manage "새 홈페이지")에서 저장한 문구·사진(Firestore site/home)을 읽어 바로 바꿉니다.
 *    문서가 없거나 못 읽으면 빌드 때 들어간 문구를 그대로 둡니다. 글자는 모두 esc 를 거칩니다.
 * 2) 울림 문장: 스크롤하면 단어가 하나씩 밝아집니다(이 구역 안에서만).
 * 3) 무료 진단 신청: 위치·고민을 message 칸에 합쳐 firebase-inquiry.js 가 그대로 보내게 합니다.
 * 4) 머리 메뉴: 첫 화면을 지나면 배경이 생깁니다.
 */
(function () {
  'use strict';
  var H = window.EchoHome;
  var cfg = window.ECHO_FIREBASE || {};

  // ---------- 1) 관리자 저장 내용 반영 ----------
  function decode(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return String(v.stringValue);
    if ('booleanValue' in v) return !!v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(decode);
    if ('mapValue' in v) return fields((v.mapValue && v.mapValue.fields) || {});
    return null;
  }
  function fields(f) { var o = {}; Object.keys(f || {}).forEach(function (k) { o[k] = decode(f[k]); }); return o; }

  function apply(c) {
    if (!H || !c || typeof c !== 'object') return;
    // 예전 기본 문구가 관리자 저장본에 남아 있으면 새 문구를 쓴다(관리자에서 다시 저장하면 그 문구가 우선)
    if (c.heroEyebrow === '소상공인·자영업 마케팅회사 에코챔버') delete c.heroEyebrow;
    Object.keys(c).forEach(function (k) { if (typeof c[k] === 'string' && c[k].indexOf('이기는 방법') > -1) c[k] = c[k].split('이기는 방법').join('광고전략'); });
    document.querySelectorAll('[data-k]').forEach(function (el) {
      var k = el.getAttribute('data-k');
      if (typeof c[k] === 'string' && c[k].trim()) el.innerHTML = H.br(c[k].slice(0, 2000));
    });
    document.querySelectorAll('[data-list]').forEach(function (el) {
      var k = el.getAttribute('data-list');
      if (H.TEXT_LISTS[k] && typeof c[k] === 'string' && c[k].trim()) el.innerHTML = H.TEXT_LISTS[k](c[k].slice(0, 2000));
      else if (H.LISTS[k] && Array.isArray(c[k]) && c[k].length) el.innerHTML = H.list(k, c[k].slice(0, 20));
    });
    document.querySelectorAll('[data-img]').forEach(function (el) {
      var k = el.getAttribute('data-img'), src = H.safeImg(c[k]);
      if (!src) return;
      var alt = typeof c[el.getAttribute('data-alt')] === 'string' ? c[el.getAttribute('data-alt')] : (el.querySelector('img') || {}).alt || '';
      el.innerHTML = H.img(src, alt, '');
    });
    if (typeof c.metaTitle === 'string' && c.metaTitle.trim()) document.title = c.metaTitle.slice(0, 120);
    if (typeof c.formSuccess === 'string' && c.formSuccess.trim() && document.getElementById('form')) document.getElementById('form').dataset.success = c.formSuccess.slice(0, 300);
    words = document.querySelectorAll('#echo .w');
    paintWords();
  }
  // 관리자 화면의 "미리보기"는 저장 전 내용을 sessionStorage 로 넘겨 줍니다(이 브라우저에서만).
  var preview = null;
  try { if (/[?&]preview=1/.test(location.search)) preview = JSON.parse(sessionStorage.getItem('echo.homePreview') || 'null'); } catch (e) { preview = null; }
  if (preview) apply(preview);
  else if (cfg.apiKey && cfg.projectId && window.fetch) {
    fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(cfg.projectId) + '/databases/(default)/documents/site/home?key=' + encodeURIComponent(cfg.apiKey), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) { if (doc && doc.fields && doc.fields.c) apply(decode(doc.fields.c)); })
      .catch(function (err) { if (window.console) console.warn('[home]', err); });
  }

  // ---------- 2) 울림 문장 ----------
  var echo = document.getElementById('echo');
  var words = document.querySelectorAll('#echo .w');
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function paintWords() {
    if (!echo || !words.length) return;
    if (still) { words.forEach(function (w) { w.classList.add('on'); }); return; }
    var r = echo.getBoundingClientRect(), vh = window.innerHeight;
    var p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height * 0.75 + vh * 0.25)));
    var n = Math.round(p * words.length);
    words.forEach(function (w, i) { w.classList.toggle('on', i < n); });
  }

  // ---------- 5) 보고서 카드: 화면에 들어오면 그래프가 움직입니다(한 번만) ----------
  var reps = document.querySelectorAll('[data-rep]');
  if (still || !('IntersectionObserver' in window)) reps.forEach(function (r) { r.classList.add('in'); });
  else {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: 0.35 });
    reps.forEach(function (r) { io.observe(r); });
  }

  // ---------- 4) 머리 메뉴 ----------
  var nav = document.querySelector('.nav');
  var heroEl = document.getElementById('hero');
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      paintWords();
      if (nav && heroEl) nav.classList.toggle('solid', heroEl.getBoundingClientRect().bottom < 80);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  // ---------- 3) 무료 진단 신청: 위치·고민 → message ----------
  var form = document.getElementById('form');
  if (form) {
    var sync = function () {
      var loc = (form.elements.location && form.elements.location.value.trim()) || '';
      var worry = (form.elements.worry && form.elements.worry.value.trim()) || '';
      form.elements.message.value = ['[무료 진단]', loc ? '위치: ' + loc : '', worry ? '고민: ' + worry : ''].filter(Boolean).join('\n').slice(0, 2000);
    };
    form.addEventListener('input', sync);
    sync();
  }
})();
