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
}

function selectTab(id) {
  $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.id === id)));
  show($('#inqView'), id === 'tab-inq');
  show($('#setView'), id === 'tab-set');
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
