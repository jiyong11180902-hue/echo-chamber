/*
 * 관리자(/manage → "슬라이드 카드")에서 정한 카드로 첫 화면 카드 벽과 업종별 시안 띠를 다시 채웁니다.
 * - Firestore 의 site/cards 문서를 공개 읽기 API 로 가져옵니다. 없거나 못 불러오면 지금 화면을 그대로 둡니다.
 * - 게시된 카드만 순번대로 넣습니다. 정지한 카드는 칸 자체가 빠지고, 추가한 카드만큼 칸이 늘어납니다.
 * - 흐르는 효과가 끊기지 않도록 줄마다 같은 카드 묶음을 한 번 더 이어 붙입니다.
 * - 값은 모두 DOM 속성으로만 넣고, 주소는 card-rules.js 규칙을 통과한 것만 씁니다.
 * - 관리자 페이지에 로그인한 브라우저(echo.admin 표시)에서만 편집 모드(site-cards-edit.js)를 불러옵니다.
 *   이 표시는 버튼을 보일지 정하는 용도이고, 실제 저장 권한은 Firebase 규칙이 관리자 계정인지 검사합니다.
 */
(function () {
  'use strict';
  var cfg = window.ECHO_FIREBASE || {};
  var R = window.ECHO_CARDS;
  if (!R || !cfg.apiKey || !cfg.projectId || !window.fetch) return;

  var me = document.currentScript;
  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(cfg.projectId) +
    '/databases/(default)/documents/site/cards?key=' + encodeURIComponent(cfg.apiKey);

  // 빌드할 때 들어간 예시 모형 카드(data-slot 별 첫 번째)를 틀로 보관합니다.
  var templates = {};
  Array.prototype.forEach.call(document.querySelectorAll('.mc[data-slot]'), function (n) {
    var k = n.getAttribute('data-slot');
    if (!templates[k]) templates[k] = n.cloneNode(true);
  });

  fetch(url, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (doc) { if (doc && doc.fields) { saved = decodeFields(doc.fields); apply(saved); } })
    .catch(function (err) { if (window.console) console.warn('[site-cards]', err); })
    .then(loadEditor);

  var saved = null;
  var previews = {};

  // 관리자 브라우저에서만 편집 모드를 불러옵니다(일반 방문자는 내려받지 않음).
  function loadEditor() {
    var flag = '';
    try { flag = localStorage.getItem('echo.admin') || ''; } catch (e) { flag = ''; }
    if (flag !== '1' || !me) return;
    var up = me.getAttribute('data-upload'), ed = me.getAttribute('data-editor');
    if (!up || !ed) return;
    var sc = document.createElement('script');
    sc.src = up;
    sc.onload = function () {
      import(new URL(ed, document.baseURI).href).catch(function (err) { if (window.console) console.warn('[site-cards] editor', err); });
    };
    document.head.appendChild(sc);
  }

  // 편집 모드가 쓰는 창구: 지금 저장된 목록, 다시 그리기, 예시 카드 틀.
  window.ECHO_CARDS_VIEW = {
    saved: function () { return saved; },
    setSaved: function (d) { saved = d; },
    apply: function (d, opts) { apply(d, opts); },
    preview: function (src, objectUrl) { previews[src] = objectUrl; },
    hasTemplate: function (id) { return !!templates[id]; }
  };

  function decode(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return String(v.stringValue);
    if ('booleanValue' in v) return !!v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(decode);
    if ('mapValue' in v) return decodeFields((v.mapValue && v.mapValue.fields) || {});
    return null;
  }
  function decodeFields(f) {
    var o = {};
    Object.keys(f || {}).forEach(function (k) { o[k] = decode(f[k]); });
    return o;
  }

  // 게시된 카드만, 순번 순서로(같은 순번이면 목록 순서대로).
  function published(list, all) {
    return (Array.isArray(list) ? list : [])
      .map(function (c, i) { return { c: c, i: i }; })
      .filter(function (x) { return x.c && typeof x.c === 'object' && (all || x.c.published === true); })
      .sort(function (a, b) { return (Number(a.c.order) || 0) - (Number(b.c.order) || 0) || a.i - b.i; })
      .map(function (x) { return x.c; })
      .slice(0, R.MAX_CARDS);
  }

  // opts.editing: 편집 모드(정지한 카드도 흐리게 보이고, 눌러도 주소로 이동하지 않음).
  var editing = false;
  function apply(d, opts) {
    editing = !!(opts && opts.editing);
    if (Array.isArray(d.hero)) fillWall(published(d.hero, editing));
    if (Array.isArray(d.scene)) fillScene(published(d.scene, editing));
    watchVideos();
  }

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 카드 한 장을 만듭니다. 만들 수 없는 카드(주소가 맞지 않는 등)는 null.
  function build(c, area) {
    var card;
    var ratio = area === 'hero' ? (R.ratioOk(c.ratio) ? c.ratio : '45') : '';
    var kind = R.KINDS.indexOf(c.kind) >= 0 ? c.kind : '';
    var title = typeof c.title === 'string' ? c.title.slice(0, 80) : '';
    var link = R.safeLink(c.link);
    if (kind === 'mock') {
      var t = templates[c.id];
      if (!t) return null;
      card = t.cloneNode(true);
      card.className = card.className.replace(/\bar-[0-9]+\b/g, '').replace(/\bw2\b/g, '').replace(/\s+/g, ' ').trim();
    } else {
      var src = R.safeSrc(kind, c.src);
      if (!src) return null;
      if (previews[src]) src = previews[src];
      card = document.createElement('div');
      card.className = 'mc media';
      if (kind === 'image') {
        var img = document.createElement('img');
        img.src = src; img.alt = title; img.loading = 'lazy'; img.decoding = 'async';
        card.appendChild(img);
      } else if (kind === 'video') {
        var v = document.createElement('video');
        v.muted = true; v.loop = true; v.playsInline = true;
        v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('preload', 'metadata');
        v.src = src;
        if (title) v.setAttribute('aria-label', title);
        card.appendChild(v);
      } else {
        var id = R.youtubeId(src);
        var th = document.createElement('img');
        th.src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg'; th.alt = title; th.loading = 'lazy'; th.decoding = 'async';
        var p = document.createElement('span');
        p.className = 'ytp';
        card.appendChild(th); card.appendChild(p);
        card.className += ' yt';
        if (!link) link = 'https://www.youtube.com/watch?v=' + id;
      }
    }
    if (ratio) card.className += ' ar-' + ratio;
    if (area === 'scene' && c.wide === true) card.className += ' w2';
    if (editing) {
      card.setAttribute('data-card', c.id);
      card.setAttribute('data-area', area);
      if (c.published !== true) card.className += ' ce-off';
      return card;
    }
    if (!link) return card;
    var a = document.createElement('a');
    a.className = 'mc-link';
    a.href = link;
    a.tabIndex = -1; // 흐르는 장식 영역(aria-hidden) 안이라 키보드 순서에서는 뺍니다.
    if (link.charAt(0) !== '#') { a.target = '_blank'; a.rel = 'noopener'; }
    if (title) a.setAttribute('aria-label', title);
    a.appendChild(card);
    return a;
  }

  // 그릴 수 있는 카드인지(틀이 있는 예시 모형이거나, 규칙에 맞는 주소가 있는 카드).
  function usable(c) {
    if (c.kind === 'mock') return !!templates[c.id];
    return R.KINDS.indexOf(c.kind) > 0 && !!R.safeSrc(c.kind, c.src);
  }

  // 원본 목록을 줄 수만큼 번갈아 나누고, 줄마다 최소 칸 수가 될 때까지 순환해 채웁니다.
  function spread(items, rows, min) {
    var out = [];
    var per = Math.max(min, Math.ceil(items.length / rows));
    for (var r = 0; r < rows; r++) out.push([]);
    if (!items.length) return out;
    for (var i = 0; i < per * rows; i++) out[i % rows].push(items[i % items.length]);
    return out;
  }

  // 한 줄을 다시 채웁니다: 카드 묶음 + 같은 묶음 한 번 더(흐름 반복용).
  function refill(box, list, area) {
    var nodes = list.map(function (c) { return build(c, area); }).filter(Boolean);
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!nodes.length) { box.hidden = true; return 0; }
    nodes.forEach(function (n) { box.appendChild(n); });
    nodes.forEach(function (n) { box.appendChild(n.cloneNode(true)); });
    box.hidden = false;
    return nodes.length;
  }

  function fillWall(items) {
    var wallbox = document.querySelector('.wallbox');
    var cols = wallbox ? wallbox.querySelectorAll('.col') : [];
    if (!wallbox || !cols.length) return;
    var ok = items.filter(usable);
    if (!ok.length && !editing) { wallbox.hidden = true; return; }
    wallbox.hidden = false;
    var parts = spread(ok, cols.length, 10); // 옆으로 흐르는 줄이라 화면 너비보다 길게(줄마다 최소 10장)
    Array.prototype.forEach.call(cols, function (col, i) { refill(col, parts[i], 'hero'); });
  }

  function fillScene(items) {
    var scene = document.querySelector('.scene');
    var rows = scene ? scene.querySelectorAll('.srow') : [];
    if (!scene || !rows.length) return;
    var ok = items.filter(usable);
    if (!ok.length && !editing) { scene.hidden = true; return; }
    scene.hidden = false;
    // 카드가 적으면(3장 이하) 한 줄로만 흐르게 합니다.
    var useRows = ok.length <= 3 ? 1 : rows.length;
    var parts = spread(ok, useRows, 10);
    Array.prototype.forEach.call(rows, function (row, i) {
      if (i < useRows) refill(row, parts[i], 'scene');
      else { while (row.firstChild) row.removeChild(row.firstChild); row.hidden = true; }
    });
  }

  // 화면에 보이는 동영상만 재생합니다(움직임 줄이기 설정이면 재생하지 않음).
  function watchVideos() {
    var vids = document.querySelectorAll('.mc.media video');
    if (!vids.length || reduce || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting && !document.body.classList.contains('still')) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        else v.pause();
      });
    }, { rootMargin: '80px' });
    Array.prototype.forEach.call(vids, function (v) { io.observe(v); });
  }
})();
