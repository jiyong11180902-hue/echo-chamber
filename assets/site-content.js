/*
 * 관리자(/manage → "홈페이지 문구")에서 고친 문구를 홈페이지에 바로 반영합니다.
 * - Firestore 의 site/content 문서를 읽기 전용 공개 API 로 가져옵니다(로그인 불필요, 이 문서만 공개 읽기).
 * - 문서가 없거나 불러오지 못하면 빌드할 때 들어간 문구를 그대로 둡니다.
 * - 모든 값은 textContent 로만 넣어 코드로 해석되지 않게 합니다.
 */
(function () {
  'use strict';
  var cfg = window.ECHO_FIREBASE || {};
  if (!cfg.apiKey || !cfg.projectId || !window.fetch) return;

  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(cfg.projectId) +
    '/databases/(default)/documents/site/content?key=' + encodeURIComponent(cfg.apiKey);

  fetch(url, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (doc) { if (doc && doc.fields) apply(decodeFields(doc.fields)); })
    .catch(function (err) { if (window.console) console.warn('[site-content]', err); });

  // Firestore REST 값(stringValue, arrayValue, mapValue …)을 평범한 값으로 바꿉니다.
  function decode(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return String(v.stringValue);
    if ('booleanValue' in v) return !!v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(decode);
    if ('mapValue' in v) return decodeFields((v.mapValue && v.mapValue.fields) || {});
    return null;
  }
  function decodeFields(f) {
    var o = {};
    Object.keys(f || {}).forEach(function (k) { o[k] = decode(f[k]); });
    return o;
  }
  var str = function (v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 2000) : ''; };
  var list = function (v) { return Array.isArray(v) ? v : []; };

  function setText(el, value) { if (el && value) el.textContent = value; }

  function apply(c) {
    // 첫 화면·소개·상담 안내 문장
    ['heroLead', 'heroSub', 'heroPrimary', 'heroSecondary', 'ctaIntro'].forEach(function (k) {
      setText(document.querySelector('[data-edit="' + k + '"]'), str(c[k]));
    });
    ['aboutP1', 'aboutP2'].forEach(function (k) {
      var el = document.querySelector('[data-edit="' + k + '"]');
      if (!el || !(k in c)) return;
      var v = str(c[k]);
      el.textContent = v;
      el.hidden = !v;
    });

    // 서비스(이름·설명·태그). 신청서의 "맡기고 싶은 일" 이름도 같이 맞춥니다.
    list(c.services).forEach(function (s) {
      if (!s || typeof s !== 'object' || !s.id) return;
      var card = document.querySelector('[data-svc="' + String(s.id).replace(/["\\]/g, '') + '"]');
      if (!card) return;
      setText(card.querySelector('[data-f="name"]'), str(s.name, 80));
      setText(card.querySelector('[data-f="summary"]'), str(s.summary, 400));
      var tags = card.querySelector('[data-f="tags"]');
      if (tags && Array.isArray(s.tags)) {
        tags.textContent = '';
        s.tags.slice(0, 8).forEach(function (t) {
          var v = str(t, 40);
          if (!v) return;
          var li = document.createElement('li');
          li.textContent = v;
          tags.appendChild(li);
        });
      }
      var box = document.querySelector('input[name="services"][data-id="' + String(s.id).replace(/["\\]/g, '') + '"]');
      var name = str(s.name, 60);
      if (box && name) {
        box.value = name;
        if (box.nextElementSibling) box.nextElementSibling.textContent = name;
      }
    });

    // 약속 3가지
    list(c.promises).slice(0, 3).forEach(function (p, i) {
      var item = document.querySelector('[data-promise="' + i + '"]');
      if (!item || !p) return;
      setText(item.querySelector('[data-f="title"]'), str(p.title, 80));
      setText(item.querySelector('[data-f="text"]'), str(p.text, 400));
    });

    // 자주 묻는 질문(목록 전체를 다시 그립니다)
    var faqBox = document.querySelector('[data-edit-faq]');
    var faq = list(c.faq).filter(function (f) { return f && str(f.q) && str(f.a); }).slice(0, 30);
    if (faqBox && faq.length) {
      faqBox.textContent = '';
      faq.forEach(function (f, i) {
        var d = document.createElement('details');
        if (i === 0) d.open = true;
        var s = document.createElement('summary');
        s.appendChild(document.createTextNode(str(f.q, 200)));
        var icon = document.createElement('i');
        icon.setAttribute('aria-hidden', 'true');
        s.appendChild(icon);
        var p = document.createElement('p');
        p.textContent = str(f.a, 1000);
        d.appendChild(s);
        d.appendChild(p);
        faqBox.appendChild(d);
      });
    }
  }
})();
