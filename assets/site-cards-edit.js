/*
 * 홈페이지 카드 편집 모드(관리자 전용).
 * - site-cards.js 가 관리자 브라우저에서만 불러옵니다. 관리자 페이지와 같은 주소라 로그인이 그대로 이어집니다.
 * - "카드 편집"을 누르면 흐름이 멈추고, 카드를 누르면 작은 창에서 파일·주소·클릭 주소·크기·순번·게시/정지를 바꿉니다.
 * - 저장은 관리자 페이지와 같은 Firestore site/cards 문서에 하고, 권한은 Firebase 규칙이 관리자 계정인지 검사합니다.
 * - 카드 규칙은 card-rules.js, 파일 올리기는 card-upload.js 를 관리자 페이지와 함께 씁니다.
 */
const cfg = window.ECHO_FIREBASE || {};
const CR = window.ECHO_CARDS;
const UP = window.ECHO_UPLOAD;
const V = window.ECHO_CARDS_VIEW;
const SDK = 'https://www.gstatic.com/firebasejs/11.6.1'; // manage.js·firebase-inquiry.js 와 같은 버전
const AREA_NAME = { hero: '첫 화면 카드 벽', scene: '업종별 시안 띠' };

const ed = { api: null, db: null, user: null, on: false, hadStill: false, data: null, media: [], bar: null, msg: null, dlg: null, busy: false };

const node = (tag, attrs, kids) => {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') n.textContent = v; else n.setAttribute(k, v); });
  (kids || []).forEach((c) => c && n.appendChild(c));
  return n;
};
const say = (text, kind) => { if (ed.msg) { ed.msg.textContent = text || ''; ed.msg.className = 'ce-msg' + (kind ? ' ' + kind : ''); } };

start().catch((err) => console.warn('[card-editor]', err));

async function start() {
  if (!CR || !UP || !V || !cfg.apiKey) return;
  const [appMod, authMod, fsMod] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)
  ]);
  const opts = { apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId };
  // 관리자 페이지와 같은 기본 앱 이름을 써야 로그인 상태가 이어집니다(상담 신청서는 별도 이름 'echo-inquiry').
  const app = appMod.getApps().find((a) => a.name === '[DEFAULT]') || appMod.initializeApp(opts);
  ed.api = { ...authMod, ...fsMod };
  ed.db = fsMod.getFirestore(app);
  authMod.onAuthStateChanged(authMod.getAuth(app), (user) => {
    ed.user = user;
    if (user) showBar(); else { if (ed.on) stopEdit(); hideBar(); }
  });
}

// ── 아래 왼쪽 편집 도구줄 ──
function showBar() {
  if (ed.bar) { ed.bar.hidden = false; return; }
  ed.msg = node('span', { class: 'ce-msg', role: 'status', 'aria-live': 'polite' });
  const toggle = node('button', { type: 'button', class: 'ce-btn ce-main', text: '카드 편집' });
  const addHero = node('button', { type: 'button', class: 'ce-btn', text: '+ 카드 벽에 추가', hidden: '' });
  const addScene = node('button', { type: 'button', class: 'ce-btn', text: '+ 시안 띠에 추가', hidden: '' });
  const admin = node('a', { class: 'ce-btn', href: 'manage/', text: '관리자 페이지', hidden: '' });
  toggle.addEventListener('click', () => (ed.on ? stopEdit() : startEdit()));
  addHero.addEventListener('click', () => openPanel('hero', null));
  addScene.addEventListener('click', () => openPanel('scene', null));
  ed.bar = node('div', { class: 'ce-bar', role: 'toolbar', 'aria-label': '카드 편집 도구' }, [toggle, addHero, addScene, admin, ed.msg]);
  ed.bar._parts = { toggle, extra: [addHero, addScene, admin] };
  document.body.appendChild(ed.bar);
}
function hideBar() { if (ed.bar) ed.bar.hidden = true; }

async function startEdit() {
  const { toggle, extra } = ed.bar._parts;
  toggle.disabled = true;
  say('카드 목록을 불러오는 중입니다…');
  try {
    const snap = await ed.api.getDoc(ed.api.doc(ed.db, 'site', 'cards'));
    let src = snap.exists() ? snap.data() : null;
    if (!src) src = await fetch(new URL('assets/site-cards-default.json', document.baseURI), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
    if (!src) throw new Error('no card list');
    ed.data = {};
    ['hero', 'scene'].forEach((a) => {
      ed.data[a] = CR.sortCards((Array.isArray(src[a]) ? src[a] : []).map((c, i) => CR.normCard(c, a, i)).filter(Boolean));
    });
    ed.media = mediaOf();
  } catch (err) {
    console.warn('[card-editor] load', err);
    say('카드 목록을 불러오지 못했습니다. 새로고침해 주세요.', 'bad');
    toggle.disabled = false;
    return;
  }
  ed.on = true;
  ed.hadStill = document.body.classList.contains('still');
  document.body.classList.add('still', 'ce-editing');
  document.addEventListener('click', onPageClick, true);
  redraw();
  toggle.textContent = '편집 끝내기';
  toggle.disabled = false;
  extra.forEach((b) => { b.hidden = false; });
  say('바꾸고 싶은 카드를 누르세요. 흐린 카드는 정지된 카드입니다.');
}

function stopEdit() {
  ed.on = false;
  document.removeEventListener('click', onPageClick, true);
  document.body.classList.remove('ce-editing');
  if (!ed.hadStill) document.body.classList.remove('still');
  if (ed.data) V.apply(ed.data, { editing: false });
  if (ed.dlg) ed.dlg.close();
  const { toggle, extra } = ed.bar._parts;
  toggle.textContent = '카드 편집';
  extra.forEach((b) => { b.hidden = true; });
  say('');
}

const mediaOf = () => ['hero', 'scene'].flatMap((a) => ed.data[a]).map((c) => c.src).filter((s) => CR.MEDIA_PATH.test(s));
const redraw = () => V.apply(ed.data, { editing: true });

function onPageClick(e) {
  const card = e.target.closest && e.target.closest('.wallbox [data-card], .scene [data-card]');
  if (!card) return;
  e.preventDefault();
  e.stopPropagation();
  const area = card.getAttribute('data-area');
  const c = (ed.data[area] || []).find((x) => x.id === card.getAttribute('data-card'));
  if (c) openPanel(area, c);
}

// ── 카드 한 장 편집 창 ──
function thumb(c) {
  const box = node('div', { class: 'ce-thumb' });
  if (!c.kind) { box.appendChild(node('span', { text: '아직 이미지·동영상이 없습니다' })); return box; }
  if (c.kind === 'mock') { box.classList.add('mock'); box.appendChild(node('span', { text: `예시 모형 · ${CR.MOCK_LABEL[c.mock] || ''}` })); return box; }
  const src = c._preview || (c.kind === 'youtube' ? `https://i.ytimg.com/vi/${CR.youtubeId(c.src)}/mqdefault.jpg` : c.src);
  if (c.kind === 'video') { const v = node('video', { muted: '', playsinline: '', preload: 'metadata' }); v.muted = true; v.src = src; box.appendChild(v); }
  else box.appendChild(node('img', { src, alt: '' }));
  return box;
}

function openPanel(area, original) {
  if (ed.busy) return;
  const isNew = !original;
  if (isNew && ed.data[area].length >= CR.MAX_CARDS) { say(`한 구역에는 카드를 ${CR.MAX_CARDS}장까지 넣을 수 있습니다.`, 'bad'); return; }
  const c = Object.assign({}, original || {
    id: UP.newId(area), kind: '', mock: '', src: '', ratio: area === 'hero' ? '45' : '', wide: false,
    order: ed.data[area].reduce((m, x) => Math.max(m, x.order || 0), 0) + 1, published: true, link: '', title: ''
  });
  if (ed.dlg) ed.dlg.remove();
  const dlg = node('dialog', { class: 'ce-dlg', 'aria-label': '카드 편집' });
  const err = node('p', { class: 'ce-err', role: 'alert' });
  const thumbBox = node('div', {}, [thumb(c)]);
  const kindLine = node('p', { class: 'ce-kind' });
  const showKind = () => { kindLine.textContent = `${AREA_NAME[area]} · ${c.kind ? CR.KIND_LABEL[c.kind] : '새 카드'}`; thumbBox.replaceChildren(thumb(c)); };
  showKind();

  const file = node('input', { type: 'file', accept: 'image/webp,image/jpeg,image/png,image/gif,video/mp4,video/webm', hidden: '' });
  const fileBtn = node('button', { type: 'button', class: 'ce-btn ce-dark', text: isNew ? '파일 올리기' : '파일로 바꾸기' });
  const urlIn = node('input', { type: 'url', maxlength: '500', placeholder: '이미지·mp4 주소 또는 유튜브 링크', 'aria-label': '이미지·동영상 주소' });
  const urlBtn = node('button', { type: 'button', class: 'ce-btn', text: '주소 적용' });
  const link = node('input', { type: 'url', maxlength: String(CR.LINK_MAX), placeholder: 'https://… (비워 두면 이동 안 함)' }); link.value = c.link;
  const title = node('input', { type: 'text', maxlength: String(CR.TITLE_MAX), placeholder: '카드 설명 (선택)' }); title.value = c.title;
  const size = node('select', {});
  (area === 'hero' ? CR.RATIOS : [['n', '보통'], ['w', '넓게']]).forEach(([v, t]) => size.appendChild(node('option', { value: v, text: t })));
  size.value = area === 'hero' ? c.ratio : (c.wide ? 'w' : 'n');
  const order = node('input', { type: 'number', min: '1', max: '999', step: '1', inputmode: 'numeric' }); order.value = String(c.order);
  const pub = node('input', { type: 'checkbox' }); pub.checked = c.published;
  const save = node('button', { type: 'submit', class: 'ce-btn ce-dark', text: '저장' });
  const cancel = node('button', { type: 'button', class: 'ce-btn', text: '취소' });
  const del = node('button', { type: 'button', class: 'ce-btn ce-del', text: '카드 삭제' });
  const field = (label, input) => node('label', { class: 'ce-f' }, [node('span', { text: label }), input]);

  const form = node('form', { method: 'dialog', class: 'ce-form' }, [
    node('div', { class: 'ce-head' }, [kindLine, node('button', { type: 'button', class: 'ce-x', 'aria-label': '닫기', text: '×' })]),
    thumbBox,
    c.kind === 'mock' ? node('p', { class: 'ce-note', text: '예시 모형 카드입니다. 직접 만든 이미지로 바꾸려면 파일이나 주소를 넣으세요.' }) : null,
    node('div', { class: 'ce-src' }, [fileBtn, file, node('div', { class: 'ce-url' }, [urlIn, urlBtn])]),
    field('클릭 시 이동할 주소', link),
    field('설명', title),
    node('div', { class: 'ce-two' }, [field('크기', size), field('순번', order)]),
    node('label', { class: 'ce-pub' }, [pub, node('span', { text: '홈페이지에 게시 (끄면 이 칸이 빠집니다)' })]),
    err,
    node('div', { class: 'ce-acts' }, [save, cancel, isNew || c.kind === 'mock' ? null : del])
  ]);
  dlg.appendChild(form);
  document.body.appendChild(dlg);
  ed.dlg = dlg;
  const close = () => { dlg.close(); dlg.remove(); if (ed.dlg === dlg) ed.dlg = null; };
  form.querySelector('.ce-x').addEventListener('click', close);
  cancel.addEventListener('click', close);
  dlg.addEventListener('cancel', (e) => { if (ed.busy) e.preventDefault(); });
  dlg.addEventListener('close', () => { dlg.remove(); if (ed.dlg === dlg) ed.dlg = null; });

  fileBtn.addEventListener('click', () => {
    if (!UP.token()) { err.textContent = '파일을 올리려면 관리자 페이지 "슬라이드 카드" 탭에서 업로드 열쇠를 먼저 넣어 주세요.'; return; }
    file.click();
  });
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    err.textContent = '';
    ed.busy = true; save.disabled = true; fileBtn.disabled = true;
    fileBtn.textContent = /^video\//.test(f.type) ? '동영상 올리는 중…' : '이미지 올리는 중…';
    try {
      const r = await UP.upload(area, f);
      ed.media.push(r.path); // 저장하지 않고 닫아도 다음 저장 때 정리합니다.
      V.preview(r.path, r.preview);
      Object.assign(c, { kind: r.kind, src: r.path, mock: '', _preview: r.preview });
      showKind();
    } catch (e2) {
      console.warn('[card-editor] upload', e2);
      err.textContent = UP.errorText(e2);
    }
    ed.busy = false; save.disabled = false; fileBtn.disabled = false;
    fileBtn.textContent = '파일로 바꾸기';
  });
  urlBtn.addEventListener('click', () => {
    const u = urlIn.value.trim();
    const kind = CR.guessKind(u);
    if (!kind || !CR.safeSrc(kind, u)) { err.textContent = 'https:// 로 시작하는 이미지 주소, .mp4 동영상 주소, 유튜브 링크를 넣어 주세요.'; return; }
    err.textContent = '';
    Object.assign(c, { kind, src: u, mock: '', _preview: '' });
    urlIn.value = '';
    showKind();
  });
  del.addEventListener('click', async () => {
    if (!window.confirm('이 카드를 삭제할까요? 홈페이지에서 바로 빠집니다.')) return;
    const next = Object.assign({}, ed.data, { [area]: ed.data[area].filter((x) => x.id !== c.id) });
    if (await persist(next, err)) { close(); say('카드를 삭제했습니다.', 'ok'); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (ed.busy) return;
    if (!c.kind) { err.textContent = '파일을 올리거나 이미지·동영상 주소를 넣어 주세요.'; return; }
    const o = Number(order.value);
    Object.assign(c, { link: link.value.trim(), title: title.value.trim(), order: Number.isInteger(o) ? o : NaN, published: pub.checked });
    if (area === 'hero') c.ratio = size.value; else c.wide = size.value === 'w';
    const problem = CR.checkCard(c, area);
    if (problem) { err.textContent = problem; return; }
    const clean = CR.normCard(CR.packCard(c, area), area, 0);
    const list = isNew ? ed.data[area].concat([clean]) : ed.data[area].map((x) => (x.id === c.id ? clean : x));
    if (await persist(Object.assign({}, ed.data, { [area]: list }), err)) {
      close();
      say(CR.MEDIA_PATH.test(clean.src) && c._preview ? '저장했습니다. 방문자에게는 1~2분 뒤부터 새 파일이 보입니다.' : '저장했습니다.', 'ok');
    }
  });
  dlg.showModal();
}

// 전체 목록을 저장하고, 화면을 다시 그리고, 안 쓰게 된 파일을 정리합니다.
async function persist(next, errEl) {
  ed.busy = true;
  errEl.textContent = '';
  try {
    const data = {
      hero: CR.sortCards(next.hero).map((x) => CR.packCard(x, 'hero')),
      scene: CR.sortCards(next.scene).map((x) => CR.packCard(x, 'scene'))
    };
    await ed.api.setDoc(ed.api.doc(ed.db, 'site', 'cards'), { ...data, updatedAt: ed.api.serverTimestamp() });
    ed.data = { hero: data.hero.map((x, i) => CR.normCard(x, 'hero', i)).filter(Boolean), scene: data.scene.map((x, i) => CR.normCard(x, 'scene', i)).filter(Boolean) };
    V.setSaved(data);
    redraw();
    const gone = UP.unusedMedia(ed.media, data);
    ed.media = mediaOf();
    if (gone.length && UP.token()) UP.remove(gone).then((failed) => { ed.media.push(...failed); });
    else ed.media.push(...gone);
    ed.busy = false;
    return true;
  } catch (e) {
    console.warn('[card-editor] save', e);
    errEl.textContent = String(e && e.code || '').includes('permission-denied')
      ? '저장 권한이 없습니다. 관리자 계정(ceo@echo-chamber.kr)으로 로그인했는지 확인해 주세요.'
      : '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    ed.busy = false;
    return false;
  }
}
