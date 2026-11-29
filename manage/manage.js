/*
 * 에코챔버 온라인 관리자 (type="module")
 * - 구글 계정으로 로그인합니다. 관리자인지는 Firestore 보안 규칙(firestore.rules 의 isAdmin)이 판단합니다.
 *   이 화면은 규칙이 허락한 데이터만 보여 주며, 화면 코드만으로는 아무 데이터도 열 수 없습니다.
 * - 상담 신청함: inquiries 컬렉션 보기, 상태 바꾸기, CSV 내려받기
 * - 연락처·회사 정보: site/settings 문서 저장 → 홈페이지(assets/site-settings.js)가 바로 읽어 반영
 * - 사용자 입력은 모두 textContent 로 넣어 화면에 코드로 해석되지 않게 합니다.
 */
const FIREBASE_VERSION = '11.6.1'; // assets/firebase-inquiry.js 와 같은 버전
const SDK = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

const STATUS = { new: '새 신청', contacted: '연락함', done: '완료', spam: '스팸' };
const SETTINGS_FIELDS = ['kakao', 'phone', 'email', 'googleForm', 'hours', 'instagram', 'ceo', 'bizNo', 'address'];
const LIMITS = { kakao: 200, phone: 40, email: 120, googleForm: 300, hours: 80, instagram: 200, ceo: 40, bizNo: 40, address: 160 };
const HTTPS_FIELDS = ['kakao', 'googleForm', 'instagram'];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const show = (el, on) => { el.hidden = !on; };
const setMsg = (el, text, kind) => { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); };

const cfg = window.ECHO_FIREBASE || {};
const state = { items: [], filter: 'all', selected: null, api: null, db: null, auth: null };

boot().catch((err) => {
  console.warn('[manage] boot failed', err);
  setMsg($('#bootMsg'), '관리자 화면을 불러오지 못했습니다. 새로고침해 주세요.', 'bad');
});

async function boot() {
  if (!cfg.apiKey || !cfg.projectId) {
    setMsg($('#bootMsg'), 'Firebase 설정이 비어 있습니다. assets/firebase-config.js 를 확인해 주세요.', 'bad');
    return;
  }
  const [appMod, authMod, fsMod] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)
  ]);
  const app = appMod.initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId });
  state.auth = authMod.getAuth(app);
  state.db = fsMod.getFirestore(app);
  state.api = { ...authMod, ...fsMod };
  wireUi();
  authMod.onAuthStateChanged(state.auth, (user) => (user ? enter(user) : leave()));
}

function wireUi() {
  const { GoogleAuthProvider, signInWithPopup, signOut } = state.api;
  $('#signIn').addEventListener('click', async () => {
    setMsg($('#loginMsg'), '');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(state.auth, provider);
    } catch (err) {
      console.warn('[manage] sign-in', err);
      const code = String(err && err.code || '');
      const text = code.includes('popup-closed') || code.includes('cancelled') ? '로그인 창이 닫혔습니다. 다시 눌러 주세요.'
        : code.includes('unauthorized-domain') ? '이 주소는 Firebase 로그인 허용 목록에 없습니다. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 추가해 주세요.'
        : code.includes('operation-not-allowed') ? 'Firebase 콘솔에서 Google 로그인이 아직 켜져 있지 않습니다.'
        : code.includes('popup-blocked') ? '브라우저가 로그인 창을 막았습니다. 팝업 허용 후 다시 눌러 주세요.'
        : '로그인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      setMsg($('#loginMsg'), text, 'bad');
    }
  });
  $('#signOut').addEventListener('click', () => signOut(state.auth));
  $$('.tab').forEach((t) => t.addEventListener('click', () => selectTab(t.id)));
  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => { state.filter = b.dataset.filter; renderList(); }));
  $('#reload').addEventListener('click', loadInquiries);
  $('#csv').addEventListener('click', downloadCsv);
  $('#setForm').addEventListener('submit', saveSettings);
  $('#txtForm').addEventListener('submit', saveContent);
  $('#txtReset').addEventListener('click', resetContent);
  $('#txtFields').addEventListener('click', onContentClick);
  wireCards();
}

function selectTab(id) {
  $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.id === id)));
  show($('#inqView'), id === 'tab-inq');
  show($('#txtView'), id === 'tab-txt');
  show($('#setView'), id === 'tab-set');
  show($('#cardView'), id === 'tab-card');
}

async function enter(user) {
  show($('#bootView'), false);
  show($('#loginView'), false);
  $('#whoEmail').textContent = user.email || '';
  show($('#who'), true);
  const ok = await loadInquiries();
  if (!ok) return;
  show($('#appView'), true);
  loadSettings();
  loadContent();
  loadCards();
}

function leave() {
  state.items = [];
  state.selected = null;
  show($('#bootView'), false);
  show($('#appView'), false);
  show($('#who'), false);
  show($('#loginView'), true);
}

/* ---------- 상담 신청함 ---------- */
async function loadInquiries() {
  const { collection, getDocs, query, orderBy, limit } = state.api;
  setMsg($('#inqMsg'), '불러오는 중입니다…');
  try {
    const snap = await getDocs(query(collection(state.db, 'inquiries'), orderBy('createdAt', 'desc'), limit(500)));
    state.items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    setMsg($('#inqMsg'), '');
    renderList();
    if (state.selected) renderDetail(state.items.find((x) => x.id === state.selected));
    return true;
  } catch (err) {
    console.warn('[manage] load inquiries', err);
    if (String(err && err.code || '').includes('permission-denied')) {
      const email = state.auth.currentUser && state.auth.currentUser.email;
      await state.api.signOut(state.auth);
      setMsg($('#loginMsg'), `${email || '이 계정'}은 관리자 계정이 아닙니다. 관리자 구글 계정으로 다시 로그인해 주세요.`, 'bad');
      return false;
    }
    setMsg($('#inqMsg'), '신청 목록을 불러오지 못했습니다. 새로고침을 눌러 주세요.', 'bad');
    show($('#appView'), true);
    return false;
  }
}

const when = (t) => {
  const d = t && typeof t.toDate === 'function' ? t.toDate() : null;
  return d ? d.toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
};

function renderList() {
  const counts = { all: state.items.length, new: 0, contacted: 0, done: 0, spam: 0 };
  state.items.forEach((x) => { if (counts[x.status] != null) counts[x.status] += 1; });
  $$('[data-count]').forEach((el) => { el.textContent = counts[el.dataset.count]; });
  $$('[data-filter]').forEach((b) => b.classList.toggle('on', b.dataset.filter === state.filter));
  const badge = $('#newCount');
  badge.textContent = counts.new;
  show(badge, counts.new > 0);

  const list = $('#list');
  list.textContent = '';
  const rows = state.items.filter((x) => state.filter === 'all' || x.status === state.filter);
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = state.items.length ? '이 상태의 신청서가 없습니다.' : '아직 들어온 상담 신청이 없습니다.';
    list.appendChild(li);
    return;
  }
  rows.forEach((x) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'row' + (x.id === state.selected ? ' on' : '');
    const top = document.createElement('span'); top.className = 'row-top';
    const name = document.createElement('b'); name.textContent = [x.name || '(이름 없음)', x.company].filter(Boolean).join(' · ');
    const st = document.createElement('span'); st.className = `st st-${x.status}`; st.textContent = STATUS[x.status] || x.status || '';
    top.append(name, st);
    const sub = document.createElement('small'); sub.textContent = `${when(x.createdAt)} · ${x.industry || ''}`;
    b.append(top, sub);
    b.addEventListener('click', () => { state.selected = x.id; renderList(); renderDetail(x); });
    li.appendChild(b);
    list.appendChild(li);
  });
}

function renderDetail(x) {
  const box = $('#detail');
  box.textContent = '';
  if (!x) { const p = document.createElement('p'); p.className = 'mute'; p.textContent = '왼쪽 목록에서 신청서를 골라 주세요.'; box.appendChild(p); return; }
  const h = document.createElement('h2'); h.textContent = [x.name, x.company].filter(Boolean).join(' · ');
  const statusRow = document.createElement('div'); statusRow.className = 'status-row';
  const label = document.createElement('span'); label.className = 'mute small'; label.textContent = '상태 바꾸기';
  statusRow.appendChild(label);
  Object.entries(STATUS).forEach(([k, v]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip' + (x.status === k ? ' on' : ''); b.textContent = v;
    b.addEventListener('click', () => changeStatus(x, k));
    statusRow.appendChild(b);
  });
  const dl = document.createElement('dl');
  const add = (k, v, href) => {
    if (v == null || v === '') return;
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd');
    if (href) { const a = document.createElement('a'); a.href = href; a.textContent = v; if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } dd.appendChild(a); } else dd.textContent = v;
    dl.append(dt, dd);
  };
  const tel = String(x.phone || '').replace(/[^\d+]/g, '');
  add('접수 시각', when(x.createdAt));
  add('맡기고 싶은 일', Array.isArray(x.services) ? x.services.join(', ') : '');
  add('업종', x.industry);
  add('연락처', x.phone, tel ? `tel:${tel}` : '');
  add('이메일', x.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email || '') ? `mailto:${x.email}` : '');
  add('홈페이지·SNS', x.url, /^https?:\/\/\S+$/i.test(x.url || '') ? x.url : '');
  add('월 광고 예산', x.budget);
  add('시작 희망 시기', x.start);
  add('문의 내용', x.message);
  add('새 소식 수신', x.marketing ? '동의' : '동의 안 함');
  box.append(h, statusRow, dl);
}

async function changeStatus(x, status) {
  if (x.status === status) return;
  const { doc, updateDoc } = state.api;
  try {
    await updateDoc(doc(state.db, 'inquiries', x.id), { status });
    x.status = status;
    renderList();
    renderDetail(x);
    setMsg($('#inqMsg'), `상태를 "${STATUS[status]}"(으)로 바꿨습니다.`, 'ok');
  } catch (err) {
    console.warn('[manage] status', err);
    setMsg($('#inqMsg'), '상태를 바꾸지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'bad');
  }
}

function downloadCsv() {
  const head = ['접수 시각', '상태', '이름·회사·브랜드', '회사(이전 양식)', '업종', '연락처', '이메일', '맡기고 싶은 일', '홈페이지·SNS', '월 예산', '시작 시기', '문의 내용', '새 소식 수신'];
  // 엑셀에서 수식으로 실행되지 않도록 = + - @ 로 시작하는 값 앞에 ' 를 붙입니다.
  const cell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = state.items.map((x) => [when(x.createdAt), STATUS[x.status] || x.status, x.name, x.company, x.industry, x.phone, x.email,
    Array.isArray(x.services) ? x.services.join(' / ') : '', x.url, x.budget, x.start, x.message, x.marketing ? '동의' : '']);
  const csv = '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `echo-chamber-inquiries-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- 연락처·회사 정보 ---------- */
async function loadSettings() {
  const { doc, getDoc } = state.api;
  try {
    const snap = await getDoc(doc(state.db, 'site', 'settings'));
    const d = snap.exists() ? snap.data() : {};
    SETTINGS_FIELDS.forEach((k) => { $(`[name="${k}"]`, $('#setForm')).value = d[k] || ''; });
    $('#updatedAt').textContent = d.updatedAt ? `마지막 저장: ${when(d.updatedAt)}` : '아직 저장한 적이 없습니다.';
  } catch (err) {
    console.warn('[manage] load settings', err);
    setMsg($('#setMsg'), '저장된 정보를 불러오지 못했습니다.', 'bad');
  }
}

function validateSettings(v) {
  const e = {};
  SETTINGS_FIELDS.forEach((k) => { if (v[k].length > LIMITS[k]) e[k] = `${LIMITS[k]}자 이하로 입력해 주세요.`; });
  HTTPS_FIELDS.forEach((k) => { if (v[k] && !/^https:\/\/\S+$/.test(v[k])) e[k] = 'https:// 로 시작하는 주소를 입력해 주세요.'; });
  if (v.phone && !/^[+]?[0-9 ()-]+$/.test(v.phone)) e.phone = '숫자와 - 만 입력해 주세요.';
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = '이메일 형식을 확인해 주세요.';
  return e;
}

async function saveSettings(ev) {
  ev.preventDefault();
  const form = $('#setForm');
  const v = {};
  SETTINGS_FIELDS.forEach((k) => { v[k] = form.elements[k].value.trim(); });
  const errs = validateSettings(v);
  $$('[data-err]', form).forEach((el) => { el.textContent = errs[el.dataset.err] || ''; });
  const first = SETTINGS_FIELDS.find((k) => errs[k]);
  if (first) { form.elements[first].focus(); setMsg($('#setMsg'), '입력값을 확인해 주세요.', 'bad'); return; }
  const btn = $('#saveBtn');
  btn.disabled = true;
  setMsg($('#setMsg'), '저장하는 중입니다…');
  try {
    const { doc, setDoc, serverTimestamp } = state.api;
    await setDoc(doc(state.db, 'site', 'settings'), { ...v, updatedAt: serverTimestamp() });
    setMsg($('#setMsg'), '저장했습니다. 홈페이지를 새로고침하면 바로 보입니다.', 'ok');
    loadSettings();
  } catch (err) {
    console.warn('[manage] save settings', err);
    setMsg($('#setMsg'), String(err && err.code || '').includes('permission-denied')
      ? '저장 권한이 없습니다. Firebase 보안 규칙에 사이트 설정 항목이 들어갔는지 확인해 주세요.'
      : '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'bad');
  }
  btn.disabled = false;
}

/* ---------- 홈페이지 문구 편집 ---------- */
// 저장 위치: Firestore site/content. 홈페이지(assets/site-content.js)가 읽어 바로 반영합니다.
// 처음 값: 빌드할 때 만든 ../assets/site-content.json(지금 홈페이지에 들어간 문구).
const CT = {
  heroLead: 120, heroSub: 400, heroPrimary: 30, heroSecondary: 30, aboutP1: 800, aboutP2: 800, ctaIntro: 300,
  svcName: 60, svcSummary: 300, svcTag: 40, svcTags: 8, prTitle: 80, prText: 300, faqQ: 200, faqA: 1000, faqMax: 30
};
let contentBase = null; // 처음 문구(되돌리기용)

async function loadContent() {
  const { doc, getDoc } = state.api;
  try {
    const base = await fetch('../assets/site-content.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    contentBase = base;
    const snap = await getDoc(doc(state.db, 'site', 'content'));
    const saved = snap.exists() ? snap.data() : null;
    renderContentFields(mergeContent(base || {}, saved || {}));
    $('#txtUpdatedAt').textContent = saved && saved.updatedAt ? `마지막 저장: ${when(saved.updatedAt)}` : '아직 저장한 적이 없습니다. 지금 보이는 문구는 현재 홈페이지 문구입니다.';
  } catch (err) {
    console.warn('[manage] load content', err);
    $('#txtFields').textContent = '';
    setMsg($('#txtMsg'), '문구를 불러오지 못했습니다. 새로고침해 주세요.', 'bad');
  }
}

// 저장된 값이 있으면 그것을, 없으면 처음 문구를 씁니다. 서비스는 처음 문구의 순서·id 를 기준으로 맞춥니다.
function mergeContent(base, saved) {
  const pick = (k) => (typeof saved[k] === 'string' ? saved[k] : base[k] || '');
  const savedSvc = new Map((Array.isArray(saved.services) ? saved.services : []).map((s) => [s && s.id, s]));
  return {
    heroLead: pick('heroLead'), heroSub: pick('heroSub'), heroPrimary: pick('heroPrimary'), heroSecondary: pick('heroSecondary'),
    aboutP1: pick('aboutP1'), aboutP2: pick('aboutP2'), ctaIntro: pick('ctaIntro'),
    services: (base.services || []).map((b) => Object.assign({}, b, savedSvc.get(b.id) || {})),
    promises: (Array.isArray(saved.promises) && saved.promises.length ? saved.promises : base.promises || []).slice(0, 3),
    faq: Array.isArray(saved.faq) && saved.faq.length ? saved.faq : base.faq || []
  };
}

function el(tag, attrs, kids) {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') n.textContent = v; else n.setAttribute(k, v); });
  (kids || []).forEach((c) => n.appendChild(c));
  return n;
}
function field(label, name, value, max, multi) {
  const input = el(multi ? 'textarea' : 'input', multi ? { name, maxlength: String(max), rows: multi === true ? '3' : String(multi) } : { name, type: 'text', maxlength: String(max) });
  input.value = value || '';
  return el('label', { class: 'f' + (multi ? ' wide' : '') }, [el('span', { text: label }), input, el('em', { class: 'err', 'data-err': name })]);
}
function group(title, desc, kids) {
  const box = el('fieldset', { class: 'grp' }, [el('legend', { text: title })]);
  if (desc) box.appendChild(el('p', { class: 'mute small', text: desc }));
  kids.forEach((k) => box.appendChild(k));
  return box;
}
function faqRow(q, a) {
  const row = el('div', { class: 'faq-row' }, [
    field('질문', 'faqQ', q, CT.faqQ),
    field('답변', 'faqA', a, CT.faqA, 3),
    el('button', { type: 'button', class: 'btn btn-soft btn-sm', 'data-act': 'faq-del', text: '이 질문 삭제' })
  ]);
  return row;
}

function renderContentFields(m) {
  const box = $('#txtFields');
  box.textContent = '';
  box.appendChild(group('첫 화면', '큰 영문 제목 아래 들어가는 소개 문장과 버튼입니다.', [
    field('굵은 첫 문장', 'heroLead', m.heroLead, CT.heroLead),
    field('이어지는 설명', 'heroSub', m.heroSub, CT.heroSub, 3),
    el('div', { class: 'grid2' }, [field('첫 번째 버튼', 'heroPrimary', m.heroPrimary, CT.heroPrimary), field('두 번째 버튼', 'heroSecondary', m.heroSecondary, CT.heroSecondary)])
  ]));
  box.appendChild(group('회사 소개', '"소리를 먼저 울려 보는 방, 에코챔버" 아래 문단입니다. 비워 두면 그 문단은 숨겨집니다.', [
    field('첫 문단', 'aboutP1', m.aboutP1, CT.aboutP1, 4),
    field('두 번째 문단', 'aboutP2', m.aboutP2, CT.aboutP2, 3)
  ]));
  box.appendChild(group('서비스', '서비스 카드의 이름·설명·태그입니다. 태그는 쉼표(,)로 구분해 주세요. 서비스 이름을 바꾸면 상담 신청서의 선택 항목 이름도 함께 바뀝니다.',
    (m.services || []).map((s, i) => el('div', { class: 'svc-row', 'data-id': s.id }, [
      el('span', { class: 'svc-n', text: String(i + 1).padStart(2, '0') }),
      field('이름', 'svcName', s.name, CT.svcName),
      field('설명', 'svcSummary', s.summary, CT.svcSummary, 2),
      field('태그 (쉼표로 구분)', 'svcTags', (s.tags || []).join(', '), 400)
    ]))));
  box.appendChild(group('맡기기 전에 드리는 약속', '큰 숫자 01·02·03 아래 들어가는 제목과 설명입니다.',
    (m.promises || []).map((p, i) => el('div', { class: 'pr-row', 'data-i': String(i) }, [
      el('span', { class: 'svc-n', text: String(i + 1).padStart(2, '0') }),
      field('제목', 'prTitle', p.title, CT.prTitle),
      field('설명', 'prText', p.text, CT.prText, 2)
    ]))));
  const faqList = el('div', { id: 'faqList' }, (m.faq || []).map((f) => faqRow(f.q, f.a)));
  box.appendChild(group('자주 묻는 질문', `질문과 답변을 고치거나 추가·삭제할 수 있습니다(최대 ${CT.faqMax}개).`, [
    faqList, el('button', { type: 'button', class: 'btn btn-soft btn-sm', 'data-act': 'faq-add', text: '+ 질문 추가' })
  ]));
  box.appendChild(group('상담 신청 안내', '"프로젝트 이야기를 먼저 들려 주세요" 아래 문장입니다.', [
    field('안내 문장', 'ctaIntro', m.ctaIntro, CT.ctaIntro, 2)
  ]));
}

function onContentClick(e) {
  const act = e.target && e.target.getAttribute('data-act');
  if (act === 'faq-add') {
    const list = $('#faqList');
    if (list.children.length >= CT.faqMax) { setMsg($('#txtMsg'), `질문은 최대 ${CT.faqMax}개까지입니다.`, 'bad'); return; }
    const row = faqRow('', '');
    list.appendChild(row);
    row.querySelector('input').focus();
  } else if (act === 'faq-del') {
    const row = e.target.closest('.faq-row');
    if (row) row.remove();
  }
}

function resetContent() {
  if (!contentBase) { setMsg($('#txtMsg'), '처음 문구를 불러오지 못했습니다.', 'bad'); return; }
  renderContentFields(mergeContent(contentBase, {}));
  setMsg($('#txtMsg'), '처음 문구로 되돌렸습니다. 저장을 눌러야 홈페이지에 반영됩니다.', 'ok');
}

function readContent() {
  const box = $('#txtFields');
  const v = (name, root) => { const n = (root || box).querySelector(`[name="${name}"]`); return n ? n.value.trim() : ''; };
  return {
    heroLead: v('heroLead'), heroSub: v('heroSub'), heroPrimary: v('heroPrimary'), heroSecondary: v('heroSecondary'),
    aboutP1: v('aboutP1'), aboutP2: v('aboutP2'), ctaIntro: v('ctaIntro'),
    services: $$('.svc-row', box).map((r) => ({
      id: r.getAttribute('data-id'), name: v('svcName', r), summary: v('svcSummary', r),
      tags: v('svcTags', r).split(',').map((t) => t.trim()).filter(Boolean)
    })),
    promises: $$('.pr-row', box).map((r) => ({ title: v('prTitle', r), text: v('prText', r) })),
    faq: $$('.faq-row', box).map((r) => ({ q: v('faqQ', r), a: v('faqA', r) })).filter((f) => f.q || f.a)
  };
}

function validateContent(c) {
  const errs = [];
  const need = [['heroLead', '첫 화면 굵은 첫 문장'], ['heroPrimary', '첫 번째 버튼'], ['heroSecondary', '두 번째 버튼']];
  need.forEach(([k, label]) => { if (!c[k]) errs.push(`${label}을(를) 입력해 주세요.`); });
  c.services.forEach((s, i) => {
    if (!s.name) errs.push(`서비스 ${i + 1}번 이름을 입력해 주세요.`);
    if (s.tags.length > CT.svcTags) errs.push(`서비스 ${i + 1}번 태그는 ${CT.svcTags}개까지입니다.`);
    if (s.tags.some((t) => t.length > CT.svcTag)) errs.push(`서비스 ${i + 1}번 태그 하나는 ${CT.svcTag}자 이하로 써 주세요.`);
  });
  c.promises.forEach((p, i) => { if (!p.title) errs.push(`약속 ${i + 1}번 제목을 입력해 주세요.`); });
  c.faq.forEach((f, i) => { if (!f.q || !f.a) errs.push(`자주 묻는 질문 ${i + 1}번의 질문과 답변을 모두 입력해 주세요.`); });
  if (c.faq.length > CT.faqMax) errs.push(`자주 묻는 질문은 최대 ${CT.faqMax}개까지입니다.`);
  return errs;
}

async function saveContent(ev) {
  ev.preventDefault();
  const c = readContent();
  const errs = validateContent(c);
  if (errs.length) { setMsg($('#txtMsg'), errs[0], 'bad'); return; }
  const btn = $('#txtSave');
  btn.disabled = true;
  setMsg($('#txtMsg'), '저장하는 중입니다…');
  try {
    const { doc, setDoc, serverTimestamp } = state.api;
    await setDoc(doc(state.db, 'site', 'content'), { ...c, updatedAt: serverTimestamp() });
    setMsg($('#txtMsg'), '저장했습니다. 홈페이지를 새로고침하면 바로 보입니다.', 'ok');
    $('#txtUpdatedAt').textContent = `마지막 저장: ${new Date().toLocaleString('ko-KR')}`;
  } catch (err) {
    console.warn('[manage] save content', err);
    setMsg($('#txtMsg'), String(err && err.code || '').includes('permission-denied')
      ? '저장 권한이 없습니다. Firebase 보안 규칙에 홈페이지 문구 항목이 들어갔는지 확인해 주세요.'
      : '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'bad');
  }
  btn.disabled = false;
}

// ───────────── 슬라이드 카드(첫 화면 카드 벽 · 업종별 시안 띠) ─────────────
// 목록은 Firestore site/cards 에 저장하고, 직접 올린 파일은 GitHub 저장소 media/cards/ 에 넣습니다(무료).
// GitHub 열쇠(토큰)는 이 브라우저(localStorage)에만 보관하고 저장소·Firestore 에는 넣지 않습니다.
const CR = window.ECHO_CARDS;
const GH = { owner: 'jiyong11180902-hue', repo: 'echo-chamber', branch: 'main', key: 'echo.ghToken' };
const CARD_AREAS = [
  ['hero', '첫 화면 카드 벽', '맨 위 오른쪽에서 위아래로 흐르는 카드입니다. 크기는 카드 모양(가로:세로)입니다.'],
  ['scene', '업종별 시안 띠', '"INDUSTRIES" 아래에서 옆으로 흐르는 카드입니다. 크기는 보통/넓게 중에서 고릅니다.']
];
const MOCK_LABEL = {
  'm-build': '분양 모델하우스', 'm-search': '검색 광고', 'm-short': '숏폼 영상', 'm-rep': '성과 리포트', 'm-card': '카드뉴스',
  'm-clinic': '병원 블로그', 'm-shop': '쇼핑몰 상세', 'm-lp': '랜딩페이지', 'm-ig': '인스타그램', 'm-yt': '유튜브'
};
const KIND_LABEL = { mock: '예시 모형', image: '이미지', video: '동영상', youtube: '유튜브' };
const CARD_LIMIT = { title: 80, link: 500, imageIn: 30 * 1024 * 1024, imageOut: 5 * 1024 * 1024, video: 50 * 1024 * 1024, edge: 1600 };
const cards = { hero: [], scene: [], base: null, savedMedia: new Set(), sessionMedia: new Set(), previews: new Map(), busy: 0 };

const ghToken = () => { try { return localStorage.getItem(GH.key) || ''; } catch { return ''; } };
async function gh(method, p, body) {
  const r = await fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}${p}`, {
    method,
    headers: Object.assign({ Authorization: `Bearer ${ghToken()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) { const e = new Error(`github ${r.status}`); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
const ghError = (err) => {
  const st = err && err.status;
  return st === 401 ? '열쇠가 맞지 않거나 기간이 끝났습니다. 새 열쇠를 발급해 붙여 넣어 주세요.'
    : st === 403 || st === 404 ? '이 열쇠로는 홈페이지 저장소에 파일을 올릴 수 없습니다. 열쇠 권한(Contents: Read and write, 저장소 echo-chamber)을 확인해 주세요.'
      : st === 409 || st === 422 ? '같은 이름의 파일이 이미 있거나 파일이 너무 큽니다. 다시 올려 주세요.'
        : '업로드 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
};

function showGhState() {
  $('#ghState').textContent = ghToken()
    ? '열쇠가 이 브라우저에 저장되어 있습니다. 이제 파일을 직접 올릴 수 있습니다.'
    : '이미지·동영상 파일을 직접 올릴 때만 필요합니다. 주소로 추가하는 카드는 열쇠 없이도 됩니다.';
}

function wireCards() {
  showGhState();
  $('#ghSave').addEventListener('click', async () => {
    const v = $('#ghToken').value.trim();
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,255}$/.test(v)) { setMsg($('#ghMsg'), 'github_pat_ 로 시작하는 열쇠를 그대로 붙여 넣어 주세요.', 'bad'); return; }
    const before = ghToken();
    try { localStorage.setItem(GH.key, v); } catch { setMsg($('#ghMsg'), '이 브라우저에 열쇠를 저장하지 못했습니다.', 'bad'); return; }
    setMsg($('#ghMsg'), '열쇠를 확인하는 중입니다…');
    try {
      await gh('GET', '');
      $('#ghToken').value = '';
      setMsg($('#ghMsg'), '확인했습니다. 열쇠를 이 브라우저에 저장했습니다.', 'ok');
    } catch (err) {
      try { if (before) localStorage.setItem(GH.key, before); else localStorage.removeItem(GH.key); } catch { /* 저장소 접근 불가 */ }
      setMsg($('#ghMsg'), ghError(err), 'bad');
    }
    showGhState();
  });
  $('#ghClear').addEventListener('click', () => {
    try { localStorage.removeItem(GH.key); } catch { /* 저장소 접근 불가 */ }
    $('#ghToken').value = '';
    setMsg($('#ghMsg'), '이 브라우저에서 열쇠를 지웠습니다.', 'ok');
    showGhState();
  });
  $('#cardSave').addEventListener('click', saveCards);
  $('#cardReset').addEventListener('click', () => {
    if (!cards.base) { setMsg($('#cardMsg'), '처음 목록을 불러오지 못했습니다.', 'bad'); return; }
    syncFromDom();
    const kept = [];
    ['hero', 'scene'].forEach((a) => cards[a].forEach((c) => { if (c.kind !== 'mock') kept.push(c); }));
    cards.hero = cloneList(cards.base.hero);
    cards.scene = cloneList(cards.base.scene);
    renderCards();
    setMsg($('#cardMsg'), kept.length
      ? `처음 목록(예시 카드)으로 되돌렸습니다. 직접 추가한 카드 ${kept.length}장은 목록에서 빠졌습니다. 저장을 눌러야 반영됩니다.`
      : '처음 목록으로 되돌렸습니다. 저장을 눌러야 홈페이지에 반영됩니다.', 'ok');
  });
  $('#cardAreas').addEventListener('click', onCardClick);
  $('#cardAreas').addEventListener('change', onCardChange);
}

const cloneList = (l) => (Array.isArray(l) ? l : []).map((c) => Object.assign({}, c));

// 저장된 카드 한 장을 관리 화면에서 쓰는 모양으로 정리합니다(맞지 않는 값은 기본값).
function normCard(c, area, i) {
  const kind = CR.KINDS.includes(c && c.kind) ? c.kind : '';
  if (!kind) return null;
  const n = {
    id: String(c.id || '').slice(0, 60), kind, mock: typeof c.mock === 'string' ? c.mock : '',
    src: typeof c.src === 'string' ? c.src : '', ratio: area === 'hero' ? (CR.ratioOk(c.ratio) ? c.ratio : '45') : '',
    wide: area === 'scene' && c.wide === true, order: Number.isInteger(c.order) ? c.order : i + 1,
    published: c.published === true, link: typeof c.link === 'string' ? c.link : '', title: typeof c.title === 'string' ? c.title : ''
  };
  if (!n.id) return null;
  if (kind !== 'mock' && !CR.safeSrc(kind, n.src)) return null;
  return n;
}
const sortCards = (l) => l.map((c, i) => ({ c, i })).sort((a, b) => a.c.order - b.c.order || a.i - b.i).map((x) => x.c);

async function loadCards() {
  const { doc, getDoc } = state.api;
  try {
    cards.base = await fetch('../assets/site-cards-default.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const snap = await getDoc(doc(state.db, 'site', 'cards'));
    const saved = snap.exists() ? snap.data() : null;
    const src = saved || cards.base || { hero: [], scene: [] };
    ['hero', 'scene'].forEach((a) => {
      cards[a] = sortCards((Array.isArray(src[a]) ? src[a] : []).map((c, i) => normCard(c, a, i)).filter(Boolean));
    });
    cards.savedMedia = new Set(['hero', 'scene'].flatMap((a) => cards[a]).filter((c) => CR.MEDIA_PATH.test(c.src)).map((c) => c.src));
    renderCards();
    $('#cardUpdatedAt').textContent = saved && saved.updatedAt ? `마지막 저장: ${when(saved.updatedAt)}` : '아직 저장한 적이 없습니다. 지금 보이는 목록은 현재 홈페이지 카드입니다.';
  } catch (err) {
    console.warn('[manage] load cards', err);
    $('#cardAreas').textContent = '';
    setMsg($('#cardMsg'), '카드 목록을 불러오지 못했습니다. 새로고침해 주세요.', 'bad');
  }
}

// 미리보기 주소: 방금 올린 파일은 이 컴퓨터의 사본, 저장소 파일은 ../media/…, 나머지는 원래 주소.
function previewSrc(c) {
  if (cards.previews.has(c.src)) return cards.previews.get(c.src);
  if (c.kind === 'youtube') return `https://i.ytimg.com/vi/${CR.youtubeId(c.src)}/mqdefault.jpg`;
  return CR.MEDIA_PATH.test(c.src) ? `../${c.src}` : c.src;
}

function cardThumb(c) {
  const box = el('div', { class: 'cthumb' });
  if (c.kind === 'mock') {
    box.classList.add('mock');
    box.appendChild(el('span', { text: MOCK_LABEL[c.mock] || '예시' }));
  } else if (c.kind === 'video') {
    const v = el('video', { muted: '', playsinline: '', preload: 'metadata' });
    v.muted = true;
    v.src = previewSrc(c);
    box.appendChild(v);
  } else {
    box.appendChild(el('img', { src: previewSrc(c), alt: '', loading: 'lazy' }));
  }
  if (c.kind === 'youtube' || c.kind === 'video') box.appendChild(el('i', { class: 'cplay', 'aria-hidden': 'true' }));
  return box;
}

function cardRow(c, area) {
  const sizeSel = el('select', { name: 'size', 'aria-label': '크기' });
  (area === 'hero' ? CR.RATIOS : [['n', '보통'], ['w', '넓게']]).forEach(([v, t]) => sizeSel.appendChild(el('option', { value: v, text: t })));
  sizeSel.value = area === 'hero' ? c.ratio : (c.wide ? 'w' : 'n');
  const order = el('input', { name: 'order', type: 'number', min: '1', max: '999', step: '1', inputmode: 'numeric', 'aria-label': '순번' });
  order.value = String(c.order);
  const link = el('input', { name: 'link', type: 'url', maxlength: String(CARD_LIMIT.link), placeholder: c.kind === 'youtube' ? '비워 두면 유튜브 영상으로 이동' : 'https://… (비워 두면 눌러도 이동 안 함)', 'aria-label': '클릭 시 이동할 주소' });
  link.value = c.link;
  const title = el('input', { name: 'title', type: 'text', maxlength: String(CARD_LIMIT.title), placeholder: '카드 설명 (선택)', 'aria-label': '카드 설명' });
  title.value = c.title;
  const pub = el('button', { type: 'button', class: 'pub' + (c.published ? ' on' : ''), 'data-act': 'pub', 'aria-pressed': String(c.published), text: c.published ? '게시 중' : '정지됨' });
  const kids = [
    cardThumb(c),
    el('div', { class: 'cmeta' }, [
      el('b', { text: KIND_LABEL[c.kind] + (c.kind === 'mock' ? ` · ${MOCK_LABEL[c.mock] || ''}` : '') }),
      el('small', { class: 'mute', text: c.kind === 'mock' ? '지금 홈페이지에 있는 예시 카드' : (CR.MEDIA_PATH.test(c.src) ? '직접 올린 파일' : c.src) })
    ]),
    el('label', { class: 'cf cf-n' }, [el('span', { text: '순번' }), order]),
    el('label', { class: 'cf' }, [el('span', { text: '크기' }), sizeSel]),
    el('label', { class: 'cf cf-wide' }, [el('span', { text: '클릭 시 이동할 주소' }), link]),
    el('label', { class: 'cf cf-wide' }, [el('span', { text: '설명' }), title]),
    el('div', { class: 'cact' }, [pub].concat(c.kind === 'mock' ? [] : [el('button', { type: 'button', class: 'btn btn-soft btn-sm', 'data-act': 'del', text: '삭제' })]))
  ];
  return el('div', { class: 'card-row' + (c.published ? '' : ' off'), 'data-area': area, 'data-id': c.id }, kids);
}

function renderCards() {
  const box = $('#cardAreas');
  box.textContent = '';
  CARD_AREAS.forEach(([area, name, desc]) => {
    const list = el('div', { class: 'card-list', 'data-list': area }, cards[area].map((c) => cardRow(c, area)));
    const fileIn = el('input', { type: 'file', accept: 'image/webp,image/jpeg,image/png,image/gif,video/mp4,video/webm', 'data-file': area, hidden: '' });
    const urlIn = el('input', { type: 'url', 'data-url': area, maxlength: '500', placeholder: '이미지 주소, 동영상(.mp4) 주소, 유튜브 링크', 'aria-label': `${name}에 주소로 카드 추가` });
    box.appendChild(group(name, desc, [
      el('p', { class: 'ccount', 'data-count': area }),
      list,
      el('div', { class: 'cadd' }, [
        el('button', { type: 'button', class: 'btn btn-ink btn-sm', 'data-act': 'pick', 'data-area': area, text: '+ 이미지·동영상 파일 올리기' }),
        fileIn,
        el('div', { class: 'cadd-url' }, [urlIn, el('button', { type: 'button', class: 'btn btn-soft btn-sm', 'data-act': 'addurl', 'data-area': area, text: '+ 주소로 추가' })])
      ])
    ]));
  });
  countCards();
}

function countCards() {
  syncFromDom();
  ['hero', 'scene'].forEach((a) => {
    const on = cards[a].filter((c) => c.published).length;
    const n = $(`[data-count="${a}"]`);
    if (n) n.textContent = on ? `홈페이지에 ${on}칸이 보입니다 (전체 ${cards[a].length}장, 정지 ${cards[a].length - on}장)` : `게시 중인 카드가 없어 이 구역은 홈페이지에서 숨겨집니다 (전체 ${cards[a].length}장)`;
  });
}

// 화면에서 고친 값(순번·크기·주소·설명)을 목록에 옮깁니다.
function syncFromDom() {
  $$('.card-row').forEach((row) => {
    const c = cards[row.dataset.area].find((x) => x.id === row.dataset.id);
    if (!c) return;
    const v = (n) => row.querySelector(`[name="${n}"]`).value.trim();
    const o = Number(v('order'));
    c.order = Number.isInteger(o) ? o : NaN;
    if (row.dataset.area === 'hero') c.ratio = v('size'); else c.wide = v('size') === 'w';
    c.link = v('link');
    c.title = v('title');
  });
}

function nextOrder(area) { return cards[area].reduce((m, c) => Math.max(m, Number.isInteger(c.order) ? c.order : 0), 0) + 1; }
const newId = (area) => `${area}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function addCard(area, c) {
  syncFromDom();
  if (cards[area].length >= CR.MAX_CARDS) { setMsg($('#cardMsg'), `한 구역에는 카드를 ${CR.MAX_CARDS}장까지 넣을 수 있습니다.`, 'bad'); return false; }
  cards[area].push(Object.assign({ id: newId(area), mock: '', ratio: area === 'hero' ? '45' : '', wide: false, order: nextOrder(area), published: true, link: '', title: '' }, c));
  renderCards();
  return true;
}

function onCardChange(e) {
  const t = e.target;
  if (t.matches('[data-file]')) { const f = t.files && t.files[0]; t.value = ''; if (f) uploadCard(t.dataset.file, f); }
}

function onCardClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'pick') {
    if (!ghToken()) { setMsg($('#cardMsg'), '파일을 올리려면 먼저 위의 "업로드 열쇠" 칸에 GitHub 열쇠를 넣어 주세요.', 'bad'); $('#ghToken').focus(); return; }
    $(`[data-file="${b.dataset.area}"]`).click();
  } else if (act === 'addurl') {
    const area = b.dataset.area;
    const input = $(`[data-url="${area}"]`);
    const u = input.value.trim();
    const kind = CR.guessKind(u);
    if (!kind || !CR.safeSrc(kind, u)) { setMsg($('#cardMsg'), 'https:// 로 시작하는 이미지 주소, .mp4 동영상 주소, 유튜브 링크를 넣어 주세요.', 'bad'); input.focus(); return; }
    if (addCard(area, { kind, src: u })) setMsg($('#cardMsg'), `${KIND_LABEL[kind]} 카드를 추가했습니다. 저장을 눌러야 홈페이지에 반영됩니다.`, 'ok');
  } else if (act === 'pub') {
    const row = b.closest('.card-row');
    const c = cards[row.dataset.area].find((x) => x.id === row.dataset.id);
    c.published = !c.published;
    b.classList.toggle('on', c.published);
    b.setAttribute('aria-pressed', String(c.published));
    b.textContent = c.published ? '게시 중' : '정지됨';
    row.classList.toggle('off', !c.published);
    countCards();
  } else if (act === 'del') {
    const row = b.closest('.card-row');
    syncFromDom();
    cards[row.dataset.area] = cards[row.dataset.area].filter((x) => x.id !== row.dataset.id);
    renderCards();
    setMsg($('#cardMsg'), '카드를 목록에서 뺐습니다. 저장을 눌러야 홈페이지에서도 빠집니다.', 'ok');
  }
}

// 이미지는 긴 변 1600px 이하 webp 로 줄여서 올립니다(움직이는 gif 는 그대로).
async function shrinkImage(file) {
  if (file.type === 'image/gif') return { blob: file, ext: 'gif' };
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, CARD_LIMIT.edge / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close && bmp.close();
  const blob = await new Promise((res) => cv.toBlob(res, 'image/webp', 0.85));
  if (!blob) throw new Error('encode failed');
  return { blob, ext: blob.type === 'image/webp' ? 'webp' : 'png' };
}

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function uploadCard(area, file) {
  const isVideo = /^video\/(mp4|webm)$/.test(file.type);
  const isImage = /^image\/(webp|jpeg|png|gif)$/.test(file.type);
  if (!isVideo && !isImage) { setMsg($('#cardMsg'), '이미지(jpg·png·webp·gif) 또는 동영상(mp4·webm) 파일만 올릴 수 있습니다.', 'bad'); return; }
  if (isVideo && file.size > CARD_LIMIT.video) { setMsg($('#cardMsg'), '동영상은 50MB 이하만 올릴 수 있습니다. 길이를 줄이거나 화질을 낮춰 다시 올려 주세요.', 'bad'); return; }
  if (isImage && file.size > CARD_LIMIT.imageIn) { setMsg($('#cardMsg'), '이미지는 30MB 이하만 올릴 수 있습니다.', 'bad'); return; }
  if (cards[area].length >= CR.MAX_CARDS) { setMsg($('#cardMsg'), `한 구역에는 카드를 ${CR.MAX_CARDS}장까지 넣을 수 있습니다.`, 'bad'); return; }
  cards.busy++;
  $('#cardSave').disabled = true;
  setMsg($('#cardMsg'), isVideo ? '동영상을 올리는 중입니다. 크기에 따라 1분 정도 걸릴 수 있습니다…' : '이미지를 줄이고 올리는 중입니다…');
  try {
    const out = isVideo ? { blob: file, ext: file.type === 'video/webm' ? 'webm' : 'mp4' } : await shrinkImage(file);
    if (!isVideo && out.blob.size > CARD_LIMIT.imageOut) throw Object.assign(new Error('too big'), { local: '이미지를 줄여도 5MB가 넘습니다. 더 작은 이미지로 올려 주세요.' });
    const id = newId(area);
    const path = `${CR.MEDIA_DIR}${id}.${out.ext}`;
    await gh('PUT', `/contents/${path}`, { message: `슬라이드 카드 파일 추가 (${path})`, content: await toBase64(out.blob), branch: GH.branch });
    cards.sessionMedia.add(path);
    cards.previews.set(path, URL.createObjectURL(out.blob));
    addCard(area, { id, kind: isVideo ? 'video' : 'image', src: path });
    setMsg($('#cardMsg'), '파일을 올렸습니다. 저장을 누르면 1~2분 뒤 홈페이지에 보입니다.', 'ok');
  } catch (err) {
    console.warn('[manage] upload card', err);
    setMsg($('#cardMsg'), err.local || (err.status ? ghError(err) : '파일을 처리하지 못했습니다. 다른 파일로 다시 시도해 주세요.'), 'bad');
  }
  cards.busy--;
  $('#cardSave').disabled = cards.busy > 0;
}

function validateCards() {
  const errs = [];
  CARD_AREAS.forEach(([area, name]) => {
    if (cards[area].length > CR.MAX_CARDS) errs.push(`${name}: 카드는 ${CR.MAX_CARDS}장까지입니다.`);
    cards[area].forEach((c, i) => {
      const label = `${name} ${i + 1}번째 카드`;
      if (!Number.isInteger(c.order) || c.order < 1 || c.order > 999) errs.push(`${label}: 순번은 1~999 사이 숫자로 넣어 주세요.`);
      if (c.link && !CR.safeLink(c.link)) errs.push(`${label}: 클릭 주소는 https:// 로 시작하는 주소(또는 #contact 같은 홈페이지 안 위치)로 넣어 주세요.`);
      if (c.title.length > CARD_LIMIT.title) errs.push(`${label}: 설명은 ${CARD_LIMIT.title}자 이하로 써 주세요.`);
      if (area === 'hero' && !CR.ratioOk(c.ratio)) errs.push(`${label}: 크기를 다시 골라 주세요.`);
    });
  });
  return errs;
}

async function saveCards() {
  if (cards.busy) return;
  syncFromDom();
  const errs = validateCards();
  if (errs.length) { setMsg($('#cardMsg'), errs[0], 'bad'); return; }
  const btn = $('#cardSave');
  btn.disabled = true;
  setMsg($('#cardMsg'), '저장하는 중입니다…');
  const pack = (a) => sortCards(cards[a]).map((c) => ({
    id: c.id, kind: c.kind, mock: c.kind === 'mock' ? c.mock : '', src: c.kind === 'mock' ? '' : c.src,
    ratio: a === 'hero' ? c.ratio : '', wide: a === 'scene' ? c.wide : false, order: c.order,
    published: c.published, link: c.link, title: c.title
  }));
  try {
    const { doc, setDoc, serverTimestamp } = state.api;
    const data = { hero: pack('hero'), scene: pack('scene') };
    await setDoc(doc(state.db, 'site', 'cards'), { ...data, updatedAt: serverTimestamp() });
    ['hero', 'scene'].forEach((a) => { cards[a] = sortCards(cards[a]); });
    renderCards();
    $('#cardUpdatedAt').textContent = `마지막 저장: ${new Date().toLocaleString('ko-KR')}`;
    const msg = await removeUnusedMedia(data);
    setMsg($('#cardMsg'), '저장했습니다. 홈페이지를 새로고침하면 보입니다. 방금 올린 파일은 1~2분 뒤부터 보입니다.' + msg, msg ? 'bad' : 'ok');
  } catch (err) {
    console.warn('[manage] save cards', err);
    setMsg($('#cardMsg'), String(err && err.code || '').includes('permission-denied')
      ? '저장 권한이 없습니다. Firebase 보안 규칙에 슬라이드 카드 항목이 들어갔는지 확인해 주세요.'
      : '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'bad');
  }
  btn.disabled = false;
}

// 저장한 목록에서 빠진 "직접 올린 파일"을 저장소에서 지웁니다. 실패해도 홈페이지에는 영향이 없습니다.
async function removeUnusedMedia(data) {
  const used = new Set(data.hero.concat(data.scene).map((c) => c.src).filter((s) => CR.MEDIA_PATH.test(s)));
  const gone = [...new Set([...cards.savedMedia, ...cards.sessionMedia])].filter((p) => !used.has(p));
  cards.savedMedia = used;
  cards.sessionMedia = new Set();
  if (!gone.length) return '';
  if (!ghToken()) return ` (지운 카드의 파일 ${gone.length}개는 열쇠가 없어 저장소에 남아 있습니다.)`;
  let fail = 0;
  for (const p of gone) {
    try {
      const meta = await gh('GET', `/contents/${p}?ref=${GH.branch}`);
      await gh('DELETE', `/contents/${p}`, { message: `슬라이드 카드 파일 삭제 (${p})`, sha: meta.sha, branch: GH.branch });
    } catch (err) {
      if (err.status !== 404) { fail++; cards.savedMedia.add(p); console.warn('[manage] remove media', p, err); }
    }
  }
  return fail ? ` (지운 카드의 파일 ${fail}개는 저장소에서 지우지 못했습니다. 다음 저장 때 다시 지웁니다.)` : '';
}
