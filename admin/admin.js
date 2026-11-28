'use strict';
(function () {
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const state = { tab: 'reviews', reviews: [], services: [], settings: {}, inquiries: [] };
  const TABS = [['reviews', '후기 관리'], ['services', '서비스 관리'], ['settings', '사이트 문구'], ['inquiries', '상담 신청함'], ['check', '오픈 전 점검']];

  // ---------- 도우미 (화면은 textContent로만 그려 XSS를 막습니다) ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return el;
  }
  let toastTimer;
  function toast(msg, bad) { toastEl.textContent = msg; toastEl.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, 3200); }
  async function api(method, url, body, raw) {
    const opt = { method, headers: { 'X-Requested-With': 'ec-admin' }, credentials: 'same-origin' };
    if (raw) { opt.body = raw; opt.headers['Content-Type'] = 'application/octet-stream'; }
    else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
    const r = await fetch(url, opt);
    const d = await r.json().catch(() => ({ ok: false, error: '응답을 읽지 못했습니다.' }));
    if (r.status === 401 && url !== '/api/admin/login') { boot(); throw new Error(d.error || '로그인이 필요합니다.'); }
    if (!r.ok || d.ok === false) throw new Error(d.error || '처리하지 못했습니다.');
    return d;
  }
  const field = (label, input, hint) => h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('small', {}, hint) : null);
  const lines = (v) => String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);

  // ---------- 로그인 / 처음 설정 ----------
  async function boot() {
    let st;
    try { st = await api('GET', '/api/admin/status'); } catch (e) { app.replaceChildren(h('p', { class: 'loading' }, '서버에 연결하지 못했습니다.')); return; }
    if (st.authed) return loadAll();
    renderLogin(st);
  }
  function renderLogin(st) {
    const setup = !st.setup;
    const err = h('p', { class: 'err', role: 'alert' });
    const pw = h('input', { type: 'password', id: 'pw', autocomplete: setup ? 'new-password' : 'current-password', required: true });
    const pw2 = h('input', { type: 'password', id: 'pw2', autocomplete: 'new-password' });
    const form = h('form', { class: 'card login', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try {
        if (setup) { if (pw.value !== pw2.value) throw new Error('두 비밀번호가 서로 다릅니다.'); await api('POST', '/api/admin/setup', { password: pw.value }); }
        else await api('POST', '/api/admin/login', { password: pw.value });
        loadAll();
      } catch (ex) { err.textContent = ex.message; }
    } },
    h('h1', {}, setup ? '처음 비밀번호 만들기' : '관리자 로그인'),
    h('p', { class: 'lead' }, setup ? '이 사이트를 관리할 비밀번호를 정해 주세요. 8자 이상이며, 잊지 않도록 따로 적어 두세요.' : 'echo-chamber 사이트 관리자입니다.'),
    setup && !st.setupAllowed ? h('p', { class: 'err' }, '처음 비밀번호 설정은 서버 PC(localhost)에서만 할 수 있습니다.') : null,
    field('비밀번호', pw), setup ? field('비밀번호 확인', pw2) : null,
    h('button', { class: 'btn primary', type: 'submit' }, setup ? '비밀번호 만들고 시작' : '로그인'), err);
    app.replaceChildren(form); pw.focus();
  }

  async function loadAll() {
    const [r, s, c, q] = await Promise.all([api('GET', '/api/admin/reviews'), api('GET', '/api/admin/services'), api('GET', '/api/admin/settings'), api('GET', '/api/admin/inquiries')]);
    Object.assign(state, { reviews: r.items, services: s.items, settings: c.item, inquiries: q.items });
    render();
  }

  // ---------- 공통 틀 ----------
  function render() {
    const fresh = state.inquiries.filter((q) => q.status === '신규').length;
    // 모바일에서는 짧은 글자로 한 줄에 들어가게 합니다(.dm = 데스크톱만, .mm = 모바일만)
    const dual = (long, short) => [h('span', { class: 'dm' }, long), h('span', { class: 'mm', 'aria-hidden': 'true' }, short)];
    const top = h('div', { class: 'top' }, h('h1', {}, 'echo-chamber 관리자'),
      h('div', { class: 'top-actions' },
        h('a', { class: 'btn', href: '/', target: '_blank', rel: 'noopener', 'aria-label': '공개 페이지 미리보기 (새 창)' }, dual('공개 페이지 미리보기 ↗', '미리보기 ↗')),
        h('button', { class: 'btn', type: 'button', onclick: changePassword, 'aria-label': '비밀번호 변경' }, dual('비밀번호 변경', '비번 변경')),
        h('button', { class: 'btn', type: 'button', onclick: async () => { await api('POST', '/api/admin/logout'); boot(); } }, '로그아웃')));
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([k, t]) => h('button', { class: 'tab', role: 'tab', 'aria-selected': String(state.tab === k), onclick: () => { state.tab = k; render(); } }, t, k === 'inquiries' && fresh ? h('span', { class: 'pill' }, String(fresh)) : null)));
    const views = { reviews: viewReviews, services: viewServices, settings: viewSettings, inquiries: viewInquiries, check: viewCheck };
    app.replaceChildren(top, tabs, h('main', {}, views[state.tab]()));
  }
  function changePassword() {
    const cur = h('input', { type: 'password', autocomplete: 'current-password' }), nw = h('input', { type: 'password', autocomplete: 'new-password' }), err = h('p', { class: 'err', role: 'alert' });
    const dlg = h('dialog', {}, h('h2', {}, '비밀번호 변경'), field('현재 비밀번호', cur), field('새 비밀번호 (8자 이상)', nw), err,
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { try { await api('POST', '/api/admin/password', { current: cur.value, next: nw.value }); dlg.close(); toast('비밀번호를 바꿨습니다.'); } catch (e) { err.textContent = e.message; } } }, '변경하기'),
        h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, '닫기')));
    dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  }

  // ---------- 목록 저장 ----------
  async function saveList(kind, items, okMsg) {
    try {
      const d = await api('PUT', `/api/admin/${kind}`, { items });
      state[kind] = d.items; render(); toast(okMsg || '저장했습니다. 공개 페이지에 바로 반영됩니다.');
      return true;
    } catch (e) { toast(e.message, true); return false; }
  }
  const move = (arr, i, d) => { const a = arr.slice(); const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };
  function dragList(wrap, kind) {
    let from = null;
    wrap.querySelectorAll('.item').forEach((el, i) => {
      el.draggable = true;
      el.addEventListener('dragstart', (e) => { from = i; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); });
      el.addEventListener('dragend', () => { el.classList.remove('dragging'); wrap.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });
      el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
      el.addEventListener('dragleave', () => el.classList.remove('over'));
      el.addEventListener('drop', (e) => { e.preventDefault(); if (from == null || from === i) return; const a = state[kind].slice(); const [m] = a.splice(from, 1); a.splice(i, 0, m); saveList(kind, a, '순서를 바꿨습니다.'); });
    });
  }
  const flag = (on, yes, no) => h('span', { class: 'tag ' + (on ? 'on' : 'off') }, on ? yes : no);

  // ---------- 후기 관리 ----------
  function thumb(r) { return h('div', { class: 'thumb' }, r.image ? h('img', { src: r.image, alt: '' }) : (r.industry || '이미지 없음')); }
  function viewReviews() {
    const list = h('div', {});
    state.reviews.forEach((r, i) => {
      const upd = (patch, msg) => saveList('reviews', state.reviews.map((x, j) => (j === i ? Object.assign({}, x, patch) : x)), msg);
      list.append(h('div', { class: 'item' + (r.published ? '' : ' off') },
        h('span', { class: 'handle', title: '끌어서 순서 변경', 'aria-hidden': 'true' }, '⠿'), thumb(r),
        h('div', { class: 'item-main' }, h('strong', {}, `${i + 1}. ${r.name || '(이름 없음)'} · ${r.company || ''}`),
          h('div', { class: 'tags' }, flag(r.published, '노출 중', '숨김'), r.sample ? h('span', { class: 'tag sample' }, '예시') : null, h('span', { class: 'tag' }, r.industry), r.image ? h('span', { class: 'tag' }, '이미지 있음') : h('span', { class: 'tag off' }, '이미지 없음')),
          h('p', {}, (r.body || '').slice(0, 70) + ((r.body || '').length > 70 ? '…' : ''))),
        h('div', { class: 'acts' },
          h('button', { class: 'btn small', type: 'button', 'aria-label': '위로 이동', disabled: i === 0, onclick: () => saveList('reviews', move(state.reviews, i, -1), '순서를 바꿨습니다.') }, '▲ 위로'),
          h('button', { class: 'btn small', type: 'button', 'aria-label': '아래로 이동', disabled: i === state.reviews.length - 1, onclick: () => saveList('reviews', move(state.reviews, i, 1), '순서를 바꿨습니다.') }, '▼ 아래로'),
          h('button', { class: 'btn small', type: 'button', onclick: () => upd({ published: !r.published }, r.published ? '숨겼습니다. 공개 페이지에서 빠집니다.' : '노출했습니다.') }, r.published ? '노출 끄기' : '노출 켜기'),
          h('button', { class: 'btn small', type: 'button', onclick: () => upd({ sample: !r.sample }) }, r.sample ? '실제 후기로 전환' : '예시로 표시'),
          h('button', { class: 'btn small', type: 'button', onclick: () => editReview(i) }, '수정'),
          h('button', { class: 'btn small danger', type: 'button', onclick: () => { if (confirm('이 후기를 삭제할까요? 되돌릴 수 없습니다.')) saveList('reviews', state.reviews.filter((_, j) => j !== i), '삭제했습니다.'); } }, '삭제'))));
    });
    dragList(list, 'reviews');
    const hasSampleShown = state.reviews.some((r) => r.published && r.sample);
    return h('div', {}, h('h2', {}, '후기 관리'),
      h('p', { class: 'lead' }, '바꾸면 바로 저장되고 공개 페이지에 반영됩니다. 순서는 ▲▼ 버튼이나 왼쪽 ⠿ 를 끌어서 바꿉니다. “예시”로 표시한 후기가 하나라도 노출 중이면 안내 문구가 자동으로 붙습니다.'),
      h('div', { class: 'bar' }, h('button', { class: 'btn primary', type: 'button', onclick: () => editReview(-1) }, '+ 후기 추가'), h('span', {}, `전체 ${state.reviews.length}개 · 노출 ${state.reviews.filter((r) => r.published).length}개`), hasSampleShown ? h('span', { class: 'tag sample' }, '예시 안내 문구 표시 중') : null),
      state.reviews.length ? list : h('div', { class: 'empty' }, '후기가 없습니다. “후기 추가”를 눌러 주세요.'));
  }
  function editReview(i) {
    const isNew = i < 0;
    const r = Object.assign({ name: '', company: '', industry: '', region: '', service: '', rating: 5, body: '', image: '', imageAlt: '', sample: false, published: true }, isNew ? {} : state.reviews[i]);
    const cur = { image: r.image };
    const f = {
      name: h('input', { type: 'text', value: r.name, maxlength: 60 }), company: h('input', { type: 'text', value: r.company, maxlength: 80 }),
      industry: h('input', { type: 'text', value: r.industry, maxlength: 30 }), region: h('input', { type: 'text', value: r.region, maxlength: 30 }),
      service: h('input', { type: 'text', value: r.service, maxlength: 100 }),
      rating: h('select', {}, [5, 4, 3, 2, 1, 0].map((n) => h('option', { value: n }, n ? `${n}점` : '별점 표시 안 함'))),
      body: h('textarea', { maxlength: 1000, rows: 6 }), imageAlt: h('input', { type: 'text', value: r.imageAlt, maxlength: 120 })
    };
    f.body.value = r.body; f.rating.value = String(r.rating);
    const published = h('input', { type: 'checkbox', checked: r.published }), sample = h('input', { type: 'checkbox', checked: r.sample });
    const prev = h('div', { class: 'thumb' }); const err = h('p', { class: 'err', role: 'alert' });
    const showPrev = () => prev.replaceChildren(cur.image ? h('img', { src: cur.image, alt: '' }) : document.createTextNode('이미지 없음 (업종 색면이 표시됩니다)'));
    showPrev();
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '이미지 파일 선택' });
    file.addEventListener('change', async () => {
      if (!file.files[0]) return; err.textContent = '';
      try { toast('이미지를 줄여서 올리는 중입니다…'); cur.image = await uploadImage(file.files[0]); showPrev(); toast('이미지를 올렸습니다. 아래 “저장”을 눌러야 반영됩니다.'); } catch (e) { err.textContent = e.message; }
    });
    const dlg = h('dialog', {}, h('h2', {}, isNew ? '후기 추가' : '후기 수정'),
      h('div', { class: 'row' }, field('이름 (예: 김○○ 원장)', f.name), field('업체명', f.company), field('업종 (배지로 표시됨)', f.industry), field('지역', f.region)),
      field('이용한 서비스', f.service), field('별점', f.rating), field('후기 본문', f.body, '1,000자까지'),
      h('div', { class: 'field' }, h('span', { class: 'lbl' }, '이미지'), h('div', { class: 'imgbox' }, prev, h('div', {}, file, h('p', {}, h('small', {}, 'JPG·PNG·WEBP. 큰 사진은 자동으로 줄여서 올립니다. 얼굴이 나오지 않는 장면을 권장합니다.')), h('button', { class: 'btn small', type: 'button', onclick: () => { cur.image = ''; showPrev(); } }, '이미지 지우기')))),
      field('이미지 설명 (눈이 불편한 분을 위한 대체 글)', f.imageAlt),
      h('label', { class: 'check' }, published, '공개 페이지에 노출'), h('label', { class: 'check' }, sample, '예시 후기입니다 (“예시” 배지와 안내 문구가 자동으로 붙습니다)'), err,
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const item = { id: r.id, name: f.name.value, company: f.company.value, industry: f.industry.value, region: f.region.value, service: f.service.value, rating: Number(f.rating.value), body: f.body.value, image: cur.image, imageAlt: f.imageAlt.value, sample: sample.checked, published: published.checked };
          if (!item.body.trim()) { err.textContent = '후기 본문을 입력해 주세요.'; return; }
          const next = isNew ? state.reviews.concat([item]) : state.reviews.map((x, j) => (j === i ? Object.assign({}, x, item) : x));
          if (await saveList('reviews', next)) dlg.close();
        } }, '저장'),
        h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, '취소')));
    dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  }
  // 브라우저에서 이미지를 줄여(최대 1200px, WEBP) 올립니다.
  // opts.aspect = [가로, 세로] 이면 가운데 기준으로 그 비율로 자르고, opts.format = 'png' | 'jpeg' | 'webp'(기본)
  async function uploadImage(file, maxSide = 1200, opts = {}) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('JPG, PNG, WEBP 이미지만 올릴 수 있습니다.');
    const bmp = await createImageBitmap(file);
    let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
    if (opts.aspect) {
      const want = opts.aspect[0] / opts.aspect[1];
      if (sw / sh > want) { sw = Math.round(sh * want); sx = Math.round((bmp.width - sw) / 2); } else { sh = Math.round(sw / want); sy = Math.round((bmp.height - sh) / 2); }
    }
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const c = document.createElement('canvas'); c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
    c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
    let blob = null;
    const limit = 2.5 * 1024 * 1024;
    if (opts.format === 'png') { blob = await new Promise((res) => c.toBlob(res, 'image/png')); }
    if (!blob || blob.size >= limit) {
      const type = opts.format === 'jpeg' ? 'image/jpeg' : 'image/webp';
      for (const q of [0.86, 0.75, 0.6]) { blob = await new Promise((res) => c.toBlob(res, type, q)); if (blob && blob.size < limit) break; }
    }
    if (!blob || blob.size >= 3 * 1024 * 1024) throw new Error('이미지가 너무 큽니다. 더 작은 파일을 골라 주세요.');
    return (await api('POST', '/api/admin/upload', undefined, blob)).url;
  }

  // ---------- 서비스 관리 ----------
  function viewServices() {
    const list = h('div', {});
    state.services.forEach((s, i) => {
      list.append(h('div', { class: 'item' + (s.published ? '' : ' off'), style: null },
        h('span', { class: 'handle', 'aria-hidden': 'true', title: '끌어서 순서 변경' }, '⠿'), h('div', { class: 'thumb' }, String(i + 1)),
        h('div', { class: 'item-main' }, h('strong', {}, s.name), h('div', { class: 'tags' }, flag(s.published, '노출 중', '숨김')), h('p', {}, s.summary)),
        h('div', { class: 'acts' },
          h('button', { class: 'btn small', type: 'button', disabled: i === 0, 'aria-label': '위로 이동', onclick: () => saveList('services', move(state.services, i, -1), '순서를 바꿨습니다.') }, '▲ 위로'),
          h('button', { class: 'btn small', type: 'button', disabled: i === state.services.length - 1, 'aria-label': '아래로 이동', onclick: () => saveList('services', move(state.services, i, 1), '순서를 바꿨습니다.') }, '▼ 아래로'),
          h('button', { class: 'btn small', type: 'button', onclick: () => saveList('services', state.services.map((x, j) => (j === i ? Object.assign({}, x, { published: !x.published }) : x))) }, s.published ? '노출 끄기' : '노출 켜기'),
          h('button', { class: 'btn small', type: 'button', onclick: () => editService(i) }, '문구 수정'))));
    });
    dragList(list, 'services');
    return h('div', {}, h('h2', {}, '서비스 관리'), h('p', { class: 'lead' }, '서비스 11개의 문구·순서·노출을 바꿉니다. 항목 추가와 삭제는 하지 않습니다(숨기기만 가능).'), list);
  }
  function editService(i) {
    const s = state.services[i];
    const f = { name: h('input', { type: 'text', value: s.name, maxlength: 60 }), summary: h('textarea', { maxlength: 240, rows: 3 }), hl: h('textarea', { rows: 3 }), dl: h('textarea', { rows: 5 }), st: h('textarea', { rows: 6 }) };
    f.summary.value = s.summary; f.hl.value = (s.highlights || []).join('\n'); f.dl.value = (s.deliverables || []).join('\n'); f.st.value = (s.steps || []).join('\n');
    const pub = h('input', { type: 'checkbox', checked: s.published }); const err = h('p', { class: 'err', role: 'alert' });
    const dlg = h('dialog', {}, h('h2', {}, '서비스 문구 수정'), field('서비스 이름', f.name), field('한 줄 설명', f.summary),
      field('카드에 보이는 산출물 예시 (한 줄에 하나, 3개까지)', f.hl), field('상세: 산출물 (한 줄에 하나)', f.dl), field('상세: 진행 순서 (한 줄에 하나, 순서대로)', f.st),
      h('label', { class: 'check' }, pub, '공개 페이지에 노출'), err,
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const item = { id: s.id, name: f.name.value, summary: f.summary.value, highlights: lines(f.hl.value), deliverables: lines(f.dl.value), steps: lines(f.st.value), published: pub.checked };
          if (!item.name.trim() || !item.summary.trim()) { err.textContent = '이름과 설명은 비울 수 없습니다.'; return; }
          if (await saveList('services', state.services.map((x, j) => (j === i ? item : x)))) dlg.close();
        } }, '저장'), h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, '취소')));
    dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  }

  // ---------- 사이트 문구 ----------
  const SET_FIELDS = [
    ['첫 화면 (히어로)', [
      ['heroEyebrow', '작은 문구', 'text'], ['heroHeadline', '헤드라인', 'area', 'Enter로 줄을 나눌 수 있습니다. 한글 12~16자씩 2~3줄을 권장합니다. 영문 한 단어를 *brand* 처럼 별표로 감싸면 세리프 이탤릭으로 강조됩니다.'], ['heroSub', '서브 문구', 'area'],
      ['heroPrimary', '기본 버튼 이름', 'text'], ['heroSecondary', '보조 버튼 이름', 'text'], ['heroNote', '버튼 아래 안내 문구 (예: 상담 무료·답변 기한)', 'text', '대장 확정 전이라 지금은 비어 있고, 비워 두면 공개 페이지에 표시되지 않습니다. 약속할 기한이 정해지면 입력하세요.'], ['slogan', '슬로건 (푸터)', 'text']]],
    ['연락처·사업자 정보 (비워 두면 공개 페이지에 나오지 않습니다)', [
      ['email', '이메일', 'text'], ['phone', '전화', 'text'], ['hours', '운영 시간 (예: 평일 10:00~18:00)', 'text'], ['ceo', '대표자 이름', 'text'], ['bizNo', '사업자등록번호', 'text'], ['address', '주소', 'text'], ['instagram', '인스타그램 주소 (https://…)', 'text'], ['kakao', '카카오톡 채널 주소 (https://pf.kakao.com/…)', 'text'], ['googleForm', '구글 설문지 주소 (https://forms.gle/…)', 'text']]],
    ['개인정보·후기 안내', [['retention', '개인정보 보유 기간 (예: 1년)', 'text', '비워 두면 폼 안내에 “[대장 확인 필요]”가 표시됩니다.'], ['sampleNotice', '예시 후기 안내 문구', 'area']]],
    ['검색·공유 (최적화팀이 점검합니다)', [['siteTitle', '사이트 제목(title)', 'text'], ['metaDescription', '설명(description)', 'area'], ['ogText', '공유 문구', 'text']]],
    ['검색엔진 소유 확인 (대장이 발급한 값을 붙여 넣습니다)', [['naverVerification', '네이버 서치어드바이저 확인 코드', 'text', '서치어드바이저 > 사이트 등록 > HTML 태그 방식에서 나온 content 값만 넣으세요. 비워 두면 태그가 나오지 않습니다.'], ['googleVerification', '구글 서치콘솔 확인 코드', 'text', '서치콘솔 > 속성 추가 > HTML 태그 방식의 content 값입니다.'], ['bingVerification', '빙 웹마스터 도구 확인 코드 (선택)', 'text', '빙은 ChatGPT·코파일럿 검색에도 쓰입니다.']]]
  ];
  function viewSettings() {
    const inputs = {}; const wrap = h('div', {});
    SET_FIELDS.forEach(([title, fs]) => {
      const card = h('section', { class: 'card' }, h('h3', {}, title));
      fs.forEach(([k, label, type, hint]) => {
        const el = type === 'area' ? h('textarea', { rows: k === 'heroHeadline' ? 4 : 3 }) : h('input', { type: 'text' });
        el.value = state.settings[k] || ''; inputs[k] = el; card.append(field(label, el, hint));
      });
      wrap.append(card);
    });
    // 사이트 이미지 5종: 올리면 브라우저에서 줄이고(필요하면 비율대로 자름) 업로드, "저장"을 눌러야 반영
    const imgs = {}; const heroAlt = h('input', { type: 'text', maxlength: 120 }); heroAlt.value = state.settings.heroImageAlt || '';
    const imgBlock = (key, title, hint, empty, thumbClass, accessLabel, upOpts) => {
      imgs[key] = state.settings[key] || '';
      const prev = h('div', { class: 'thumb ' + thumbClass, 'data-key': key }); const err = h('p', { class: 'err', role: 'alert' });
      const showPrev = () => prev.replaceChildren(imgs[key] ? h('img', { src: imgs[key], alt: '' }) : document.createTextNode(empty));
      showPrev();
      const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': accessLabel, 'data-key': key });
      file.addEventListener('change', async () => {
        if (!file.files[0]) return; err.textContent = '';
        try { toast('이미지를 줄여서 올리는 중입니다…'); imgs[key] = await uploadImage(file.files[0], upOpts.maxSide, upOpts); showPrev(); toast('올렸습니다. 아래 “저장”을 눌러야 반영됩니다.'); } catch (e) { err.textContent = e.message; }
      });
      return h('div', { class: 'imgblock' }, h('h4', {}, title),
        h('div', { class: 'imgbox' }, prev, h('div', {}, file, h('p', {}, h('small', {}, hint)), h('button', { class: 'btn small', type: 'button', 'data-clear': key, onclick: () => { imgs[key] = ''; showPrev(); } }, '이미지 지우기'))), err);
    };
    wrap.prepend(h('section', { class: 'card', 'data-card': 'images' }, h('h3', {}, '사이트 이미지 (히어로·공유·로고·아이콘)'),
      h('p', { class: 'lead' }, '올린 뒤 맨 아래 “저장”을 눌러야 공개 페이지에 반영됩니다. 비워 둔 칸은 기본 모양으로 나옵니다.'),
      imgBlock('heroImage', '첫 화면 이미지 — 데스크톱 (히어로 사진)', '가로형(16:9) 권장. 얼굴이 나오지 않는 공간 사진. 2000px까지 자동으로 줄여 올립니다. 모바일용 이미지를 따로 올리지 않으면 모바일에서도 이 사진이 4:5로 잘려 보입니다.', '이미지 없음 (세로 구획선 배경이 표시됩니다)', 'hero-thumb', '히어로 이미지 파일 선택', { maxSide: 2000 }),
      imgBlock('heroImageMobile', '첫 화면 이미지 — 모바일 (4:5)', '세로형 4:5(예: 1080×1350). 올리면 가운데 기준으로 4:5로 자동으로 맞춰 자릅니다. 휴대폰(가로 1023px 이하)에서만 쓰입니다.', '모바일 이미지 없음', 'm45-thumb', '모바일 히어로 이미지 파일 선택', { maxSide: 1600, aspect: [4, 5] }),
      h('div', { class: 'field' }, h('label', {}, '첫 화면 이미지 설명 (눈이 불편한 분을 위한 대체 글)'), heroAlt, h('small', {}, '데스크톱·모바일 이미지에 공통으로 쓰입니다.')),
      imgBlock('ogImage', '공유 이미지 (OG, 카카오톡·SNS 미리보기)', '가로 1200×630. 올리면 가운데 기준으로 자동으로 맞춰 자릅니다. 비워 두면 첫 화면 이미지를 자동으로 씁니다.', '공유 이미지 없음 (첫 화면 이미지를 대신 사용)', 'og-thumb', '공유 이미지 파일 선택', { maxSide: 1200, aspect: [1200, 630], format: 'jpeg' }),
      imgBlock('logo', '로고 (상단 메뉴)', '배경이 투명한 PNG, 밝은(흰색) 단색 로고를 권장합니다. 어두운 첫 화면에서는 그대로, 스크롤 후 밝은 바탕에서는 자동으로 어둡게 바뀝니다. 가로 800px까지 줄여 올립니다. (SVG는 보안상 올릴 수 없습니다)', '로고 없음 (글자 “echo-chamber”로 표시)', 'logo-thumb', '로고 파일 선택', { maxSide: 800, format: 'png' }),
      imgBlock('favicon', '파비콘 (브라우저 탭 아이콘)', '정사각형 PNG. 올리면 가운데 기준으로 512×512로 자동으로 맞춥니다. 작게 줄어도 알아볼 수 있는 단순한 모양을 권장합니다.', '파비콘 없음', 'sq-thumb', '파비콘 파일 선택', { maxSide: 512, aspect: [1, 1], format: 'png' })));
    return h('div', {}, h('h2', {}, '사이트 문구'), h('p', { class: 'lead' }, '저장하면 공개 페이지에 바로 반영됩니다.'), wrap,
      h('div', { class: 'savebar' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        const item = Object.assign({}, imgs, { heroImageAlt: heroAlt.value }); Object.keys(inputs).forEach((k) => { item[k] = inputs[k].value; });
        try { const d = await api('PUT', '/api/admin/settings', { item }); state.settings = d.item; render(); toast('저장했습니다. 공개 페이지에 바로 반영됩니다.'); } catch (e) { toast(e.message, true); }
      } }, '저장')));
  }

  // ---------- 상담 신청함 ----------
  const fmt = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function viewInquiries() {
    const box = h('div', {});
    state.inquiries.forEach((q) => {
      const sel = h('select', { 'aria-label': '상태 변경', onchange: async () => { try { const d = await api('PATCH', `/api/admin/inquiries/${q.id}`, { status: sel.value }); Object.assign(q, d.item); render(); toast('상태를 바꿨습니다.'); } catch (e) { toast(e.message, true); } } }, ['신규', '연락함', '완료'].map((s) => h('option', { value: s, selected: s === q.status }, s)));
      const row = (k, v) => (v ? [h('dt', {}, k), h('dd', {}, v)] : []);
      box.append(h('details', { class: 'q' }, h('summary', {}, h('span', { class: 'st ' + (q.status === '신규' ? 'new' : q.status === '완료' ? 'done' : '') }, q.status), h('strong', {}, `${q.company} · ${q.name}`), h('span', {}, q.industry), h('span', {}, fmt(q.createdAt))),
        h('div', { class: 'q-body' }, h('dl', {}, row('요청 서비스', (q.services || []).join(' / ')), row('연락처', q.phone), row('이메일', q.email), row('홈페이지·SNS', q.url), row('월 광고 예산', q.budget), row('시작 희망', q.start), row('문의 내용', q.message), row('소식 수신', q.marketing ? '동의' : '')),
          h('div', { class: 'bar' }, h('label', {}, '상태 ', sel), h('button', { class: 'btn small danger', type: 'button', onclick: async () => { if (!confirm('이 신청을 삭제할까요? 되돌릴 수 없습니다.')) return; try { await api('DELETE', `/api/admin/inquiries/${q.id}`); state.inquiries = state.inquiries.filter((x) => x.id !== q.id); render(); toast('삭제했습니다.'); } catch (e) { toast(e.message, true); } } }, '삭제')))));
    });
    return h('div', {}, h('h2', {}, '상담 신청함'), h('p', { class: 'lead' }, '사이트 폼으로 들어온 문의입니다. 눌러서 펼치면 전체 내용이 보입니다.'),
      h('div', { class: 'bar' }, h('a', { class: 'btn primary', href: '/api/admin/inquiries.csv' }, 'CSV 내려받기 (엑셀에서 열림)'), h('button', { class: 'btn', type: 'button', onclick: async () => { state.inquiries = (await api('GET', '/api/admin/inquiries')).items; render(); } }, '새로고침'), h('span', {}, `전체 ${state.inquiries.length}건`)),
      state.inquiries.length ? box : h('div', { class: 'empty' }, '아직 들어온 신청이 없습니다.'));
  }

  // ---------- 오픈 전 점검 ----------
  function viewCheck() {
    const s = state.settings;
    const need = [['email', '이메일'], ['phone', '전화'], ['hours', '운영 시간'], ['ceo', '대표자'], ['bizNo', '사업자등록번호'], ['address', '주소'], ['instagram', '인스타그램 (개설 시)'], ['kakao', '카카오톡 채널 상담 버튼'], ['googleForm', '구글 설문지 상담 버튼 (선택)'], ['retention', '개인정보 보유 기간'], ['heroImage', '히어로 사진 — 데스크톱 (사이트 문구 탭에서 업로드)'], ['heroImageMobile', '히어로 사진 — 모바일 4:5'], ['ogImage', '공유(OG) 이미지 1200×630 (없으면 히어로 사진을 대신 사용)'], ['logo', '로고'], ['favicon', '파비콘'], ['heroNote', '히어로 아래 안내 문구 (상담 무료·답변 기한)']];
    const manual = ['히어로 헤드라인·슬로건 최종 선택 (지금은 1번 후보 임시 적용)', '히어로 아래 안내 문구 확정: “상담은 무료이며, 영업일 기준 2일 안에 답변” 사용 여부와 기한 (확정 전이라 사이트에서 뺐습니다. 같은 문구가 FAQ·폼 완료 메시지에도 있으니 함께 확인)', '이름 풀이(반향실) 문구를 써도 되는지 확인', 'AI 도구 사용 공개 범위 확정', '협력 업체 연결 문구 사용 여부', '예시 후기를 실제 후기로 교체한 뒤 “예시 해제”', '개인정보 처리방침·이용 안내 전문 (법무 검토) — 아직 사이트에 없습니다', '로고·히어로 사진·공유 이미지(OG) 생성 후 교체'];
    const sampleOn = state.reviews.filter((r) => r.published && r.sample).length;
    return h('div', {}, h('h2', {}, '오픈 전 점검'), h('p', { class: 'lead' }, '오픈 전에 채우거나 확인할 것입니다. 채워진 항목은 자동으로 초록색이 됩니다.'),
      h('ul', { class: 'check-list card' }, need.map(([k, t]) => h('li', {}, h('span', { class: 'b ' + (s[k] ? 'done' : 'todo') }, s[k] ? '채움' : '비어 있음'), t)),
        h('li', {}, h('span', { class: 'b ' + (sampleOn ? 'todo' : 'done') }, sampleOn ? `예시 ${sampleOn}개` : '정리됨'), '노출 중인 예시 후기 (실제 후기로 바꾸면 안내 문구가 자동으로 사라집니다)')),
      h('h3', {}, '대장 확인이 필요한 항목'), h('ul', { class: 'check-list card' }, manual.map((t) => h('li', {}, h('span', { class: 'b todo' }, '확인'), t))));
  }

  boot();
})();
