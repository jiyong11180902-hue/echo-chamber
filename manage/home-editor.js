/*
 * 관리자 "새 홈페이지" 탭: 새 홈페이지의 모든 글자·사진·목록을 고칩니다.
 * - 칸 목록과 처음 문구는 ../assets/home.json(schema·content)에서 읽습니다. 홈페이지와 같은 파일이라 칸이 어긋나지 않습니다.
 * - 저장: Firestore site/home 문서 { c: {...}, updatedAt } (관리자만 저장, 누구나 읽기 — firestore.rules 의 site/home 규칙).
 * - 사진: "파일 올리기"는 슬라이드 카드와 같은 업로드 열쇠로 저장소 media/cards/ 에 올립니다(1~2분 뒤 공개).
 *   주소 칸에 assets/… 또는 media/… 경로나 https 주소를 직접 넣어도 됩니다.
 * - 미리보기: 저장하지 않은 내용을 이 브라우저에서만 홈페이지에 입혀 봅니다(../?preview=1).
 * - 사용자 입력은 모두 value / textContent 로만 넣습니다.
 */
(function () {
  'use strict';
  var H = window.EchoHome, UP = window.ECHO_UPLOAD;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var st = { schema: null, base: null, c: null, db: null, api: null };

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'value') n.value = attrs[k];
      else if (attrs[k] === true) n.setAttribute(k, '');
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  }
  var msg = function (text, kind) { var m = $('#homeMsg'); m.textContent = text || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  // ---------- 칸 그리기 ----------
  function textInput(f, value, onChange) {
    var box = el('div', { class: 'he-field' });
    var id = 'he-' + Math.random().toString(36).slice(2, 8);
    var input = f.multi ? el('textarea', { id: id, rows: String(Math.min(6, Math.max(2, Math.ceil((value || '').length / 60)))), maxlength: String(f.max || 400) })
      : el('input', { id: id, type: 'text', maxlength: String(f.max || 200) });
    input.value = value || '';
    var count = el('span', { class: 'he-count mute small' });
    var upd = function () { count.textContent = input.value.length + ' / ' + (f.max || '') + '자'; };
    input.addEventListener('input', function () { upd(); onChange(input.value); });
    upd();
    box.appendChild(el('label', { for: id }, [f.label, ' ', count]));
    box.appendChild(input);
    return box;
  }

  function imgInput(f, value, onChange) {
    var box = el('div', { class: 'he-field he-img' });
    var id = 'he-' + Math.random().toString(36).slice(2, 8);
    var thumb = el('div', { class: 'he-thumb' });
    var input = el('input', { id: id, type: 'text', maxlength: '300', spellcheck: 'false', placeholder: 'assets/… 또는 media/… 또는 https://…' });
    var note = el('p', { class: 'msg small', role: 'status' });
    input.value = value || '';
    var paint = function (src) {
      thumb.textContent = '';
      var ok = H.safeImg(input.value);
      if (src || ok) thumb.appendChild(el('img', { src: src || (/^https:/i.test(ok) ? ok : '../' + ok), alt: '' }));
      else thumb.appendChild(el('span', { class: 'mute small', text: '사진 없음' }));
      note.textContent = input.value && !ok ? '이 주소는 쓸 수 없습니다(assets/·media/ 경로 또는 https 주소의 jpg·png·webp·gif).' : '';
      note.className = 'msg small' + (note.textContent ? ' bad' : '');
    };
    input.addEventListener('input', function () { paint(); onChange(input.value.trim()); });
    var file = el('input', { type: 'file', accept: 'image/webp,image/jpeg,image/png,image/gif', hidden: true });
    var btn = el('button', { class: 'btn btn-soft btn-sm', type: 'button', text: '파일 올리기' });
    btn.addEventListener('click', function () { file.click(); });
    file.addEventListener('change', function () {
      var fl = file.files && file.files[0]; file.value = '';
      if (!fl) return;
      if (!UP) { note.textContent = '업로드 도구를 불러오지 못했습니다.'; return; }
      btn.disabled = true; note.className = 'msg small'; note.textContent = '올리는 중입니다…';
      UP.upload('home', fl).then(function (r) {
        input.value = r.path; onChange(r.path); paint(r.preview);
        note.className = 'msg small ok'; note.textContent = '올렸습니다. 저장을 눌러야 반영되고, 공개 주소에는 1~2분 뒤 보입니다.';
      }).catch(function (err) { note.className = 'msg small bad'; note.textContent = UP.errorText(err); })
        .then(function () { btn.disabled = false; });
    });
    paint();
    box.appendChild(el('label', { for: id, text: f.label }));
    box.appendChild(el('div', { class: 'he-img-row' }, [thumb, el('div', { class: 'he-img-side' }, [input, el('div', {}, [btn, file]), note])]));
    return box;
  }

  function fieldFor(f, value, onChange) { return f.img ? imgInput(f, value, onChange) : textInput(f, value, onChange); }

  function listInput(f, arr, onChange) {
    var box = el('div', { class: 'he-list' });
    var items = Array.isArray(arr) ? clone(arr) : [];
    var redraw = function () {
      box.textContent = '';
      box.appendChild(el('p', { class: 'he-list-title' }, [f.label, ' ', el('span', { class: 'mute small', text: items.length + ' / ' + f.list.max + '개' })]));
      items.forEach(function (it, i) {
        var card = el('div', { class: 'he-item' });
        var head = el('div', { class: 'he-item-head' }, [el('b', { text: (i + 1) + '번' })]);
        var mk = function (label, fn, dis) { var b = el('button', { class: 'btn btn-soft btn-sm', type: 'button', text: label }); b.disabled = !!dis; b.addEventListener('click', fn); return b; };
        head.appendChild(mk('▲ 위로', function () { var t = items[i - 1]; items[i - 1] = items[i]; items[i] = t; onChange(items); redraw(); }, i === 0));
        head.appendChild(mk('▼ 아래로', function () { var t = items[i + 1]; items[i + 1] = items[i]; items[i] = t; onChange(items); redraw(); }, i === items.length - 1));
        head.appendChild(mk('지우기', function () { if (confirm((i + 1) + '번 항목을 지울까요? (저장해야 반영됩니다)')) { items.splice(i, 1); onChange(items); redraw(); } }));
        card.appendChild(head);
        f.list.fields.forEach(function (sf) {
          card.appendChild(fieldFor(sf, it[sf.k], function (v) { it[sf.k] = v; onChange(items); }));
        });
        box.appendChild(card);
      });
      var add = el('button', { class: 'btn btn-soft', type: 'button', text: '+ 항목 추가' });
      add.disabled = items.length >= f.list.max;
      add.addEventListener('click', function () { var o = {}; f.list.fields.forEach(function (sf) { o[sf.k] = ''; }); items.push(o); onChange(items); redraw(); });
      box.appendChild(add);
    };
    redraw();
    return box;
  }

  function render() {
    var root = $('#homeFields');
    root.textContent = '';
    st.schema.forEach(function (g, gi) {
      var fs = el('details', { class: 'grp he-grp' });
      if (gi < 2) fs.open = true;
      fs.appendChild(el('summary', { text: g.group }));
      g.fields.forEach(function (f) {
        var set = function (v) { st.c[f.k] = v; };
        fs.appendChild(f.list ? listInput(f, st.c[f.k], set) : fieldFor(f, st.c[f.k], set));
      });
      root.appendChild(fs);
    });
  }

  // ---------- 검사·저장 ----------
  function check(c) {
    var errs = [];
    st.schema.forEach(function (g) {
      g.fields.forEach(function (f) {
        var v = c[f.k];
        if (f.list) {
          if (!Array.isArray(v)) return;
          if (v.length > f.list.max) errs.push(g.group + ' · ' + f.label + ': 최대 ' + f.list.max + '개입니다.');
          v.forEach(function (it, i) {
            f.list.fields.forEach(function (sf) {
              var x = it[sf.k] || '';
              if (sf.img && x && !H.safeImg(x)) errs.push(g.group + ' · ' + f.label + ' ' + (i + 1) + '번 ' + sf.label + ': 쓸 수 없는 사진 주소입니다.');
              if (!sf.img && x.length > (sf.max || 400)) errs.push(g.group + ' · ' + f.label + ' ' + (i + 1) + '번 ' + sf.label + ': 글자 수를 줄여 주세요.');
            });
          });
        } else if (f.img) {
          if (v && !H.safeImg(v)) errs.push(g.group + ' · ' + f.label + ': 쓸 수 없는 사진 주소입니다.');
        } else if (typeof v === 'string' && v.length > (f.max || 400)) errs.push(g.group + ' · ' + f.label + ': 글자 수를 줄여 주세요.');
      });
    });
    return errs;
  }

  function save() {
    var errs = check(st.c);
    if (errs.length) { msg(errs[0], 'bad'); return; }
    var btn = $('#homeSave'); btn.disabled = true; msg('저장하는 중입니다…');
    st.api.setDoc(st.api.doc(st.db, 'site', 'home'), { c: st.c, updatedAt: st.api.serverTimestamp() })
      .then(function () {
        msg('저장했습니다. 홈페이지를 새로고침하면 바로 보입니다.', 'ok');
        $('#homeUpdatedAt').textContent = '마지막 저장: ' + new Date().toLocaleString('ko-KR');
      })
      .catch(function (err) {
        console.warn('[home-editor] save', err);
        msg(String(err && err.code || '').indexOf('permission-denied') >= 0
          ? '저장 권한이 없습니다. Firebase 규칙에 "site/home"(site/home 규칙)이 들어갔는지, 관리자 계정인지 확인해 주세요.'
          : '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'bad');
      })
      .then(function () { btn.disabled = false; });
  }

  function preview() {
    try { sessionStorage.setItem('echo.homePreview', JSON.stringify(st.c)); } catch (e) { msg('미리보기를 열지 못했습니다(브라우저 저장소 막힘).', 'bad'); return; }
    window.open('../?preview=1', '_blank', 'noopener');
  }

  function reset() {
    if (!confirm('처음 문구·사진으로 되돌릴까요? 저장을 눌러야 홈페이지에 반영됩니다.')) return;
    st.c = clone(st.base); render(); msg('처음 문구로 되돌렸습니다. 저장을 눌러야 반영됩니다.', 'ok');
  }

  // ---------- 불러오기 ----------
  function load() {
    if (!H) { msg('홈페이지 그리기 도구(home-render.js)를 불러오지 못했습니다.', 'bad'); return; }
    fetch('../assets/home.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      st.schema = j.schema; st.base = j.content;
      var saved = st.db ? st.api.getDoc(st.api.doc(st.db, 'site', 'home')).then(function (s) { return s.exists() ? s.data() : null; }).catch(function () { return null; }) : Promise.resolve(null);
      return saved.then(function (d) {
        st.c = Object.assign(clone(st.base), d && d.c && typeof d.c === 'object' ? d.c : {});
        $('#homeUpdatedAt').textContent = d && d.updatedAt && d.updatedAt.toDate ? '마지막 저장: ' + d.updatedAt.toDate().toLocaleString('ko-KR') : '아직 저장한 적이 없습니다. 지금 보이는 내용은 처음 문구입니다.';
        render();
      });
    }).catch(function (err) { console.warn('[home-editor] load', err); msg('내용을 불러오지 못했습니다. 새로고침해 주세요.', 'bad'); });
  }

  function wire() {
    if (!$('#homeView')) return;
    $('#homeSave').addEventListener('click', save);
    $('#homePreview').addEventListener('click', preview);
    $('#homeReset').addEventListener('click', reset);
  }
  wire();
  // manage.js 가 관리자 로그인 뒤 보내는 신호
  window.addEventListener('echo:admin', function (e) { st.db = e.detail.db; st.api = e.detail.api; load(); });
  // 시험용(이 PC 에서만): ?demo=1 이면 로그인 없이 칸만 그려 봅니다(저장은 되지 않음).
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]demo=1/.test(location.search)) {
    document.addEventListener('DOMContentLoaded', function () {
      ['#bootView', '#loginView'].forEach(function (s) { if ($(s)) $(s).hidden = true; });
      $('#appView').hidden = false;
      document.querySelectorAll('[role="tabpanel"]').forEach(function (p) { p.hidden = p.id !== 'homeView'; });
      document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.id === 'tab-home')); });
      load();
    });
  }
})();
