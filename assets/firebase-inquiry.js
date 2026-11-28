/*
 * 상담 신청 폼을 Cloud Firestore 의 inquiries 컬렉션에 저장합니다. (type="module")
 *
 * - window.ECHO_FIREBASE 값이 없거나 apiKey / projectId 가 비어 있으면 아무 일도 하지 않습니다.
 * - #form 이 페이지에 없으면 아무 일도 하지 않습니다.
 * - site.js 의 제출 처리(/api/inquiry 로 보내는 흐름)보다 먼저 실행되도록 캡처 단계에서 가로챕니다.
 *   window 캡처 리스너는 모든 리스너보다 먼저 호출되므로 stopImmediatePropagation() 으로
 *   site.js 의 제출 핸들러가 실행되지 않게 막을 수 있습니다.
 */

// Firebase 웹 SDK 버전 (고정). 바꿀 때만 https://firebase.google.com/docs/web/setup 에서 최신 안정 버전을 확인해 이 줄만 고칩니다.
// "latest" 같은 가변 버전은 쓰지 않습니다.
const FIREBASE_VERSION = '11.6.1';
const SDK_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

// firebase/firestore.rules 의 제한과 같은 값입니다. 바꿀 때는 두 곳을 함께 고칩니다.
const LIMITS = { name: 40, company: 80, industry: 30, email: 120, url: 200, message: 2000, service: 60, services: 12 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/\S+$/i;
const GENERIC_ERROR = '전송하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
const FALLBACK_SUCCESS = '신청이 접수되었습니다. 영업일 기준 2일 안에 남겨 주신 연락처로 답변드립니다.';
const FIELD_ORDER = ['services', 'name', 'company', 'industry', 'phone', 'email', 'url', 'message', 'consent'];

const cfg = window.ECHO_FIREBASE || {};
const form = document.getElementById('form');
if (cfg.apiKey && cfg.projectId && form) {
  setup(form, cfg);
}

function setup(form, cfg) {
  const msg = form.querySelector('#formMsg');
  const btn = form.querySelector('#submitBtn');
  const txt = form.querySelector('#submitTxt');
  const idleText = txt ? txt.textContent : '상담 신청하기';
  let sending = false;

  // SDK 로드는 페이지가 열리자마자 시작합니다. 실패해도 제출 시점에 일반 오류 문구를 보여 줍니다.
  const ready = loadFirestore(cfg);
  ready.catch((err) => console.warn('[firebase] SDK load failed', err));

  // 제출 가로채기: 캡처 단계에서 기본 제출과 site.js 핸들러를 모두 막습니다.
  window.addEventListener('submit', (ev) => {
    if (ev.target !== form) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (sending) return;
    send();
  }, true);

  async function send() {
    msg.className = 'form-msg';
    msg.textContent = '';

    const v = collect();

    // 허니팟(website 칸)이 채워졌으면 봇으로 보고 조용히 버립니다.
    if (v.honeypot) return;

    const errs = validate(v);
    FIELD_ORDER.forEach((name) => setErr(name, errs[name]));
    const first = FIELD_ORDER.find((name) => errs[name]);
    if (first) {
      focusField(first);
      return;
    }

    sending = true;
    btn.disabled = true;
    txt.textContent = '보내는 중입니다…';
    try {
      const { db, api } = await ready;
      const payload = {
        services: v.services,
        name: v.name,
        company: v.company,
        industry: v.industry,
        phone: v.phone,
        email: v.email,
        message: v.message,
        consent: true,
        marketing: v.marketing,
        createdAt: api.serverTimestamp(),
        status: 'new',
        source: 'github-pages'
      };
      // 선택 항목은 값이 있을 때만 넣습니다(규칙이 빈 키를 허용하지 않는 경우를 피하기 위해).
      if (v.url) payload.url = v.url;
      if (v.budget) payload.budget = v.budget;
      if (v.start) payload.start = v.start;

      await api.addDoc(api.collection(db, 'inquiries'), payload);

      form.reset();
      msg.className = 'form-msg ok';
      msg.textContent = form.dataset.success || FALLBACK_SUCCESS;
      msg.focus();
    } catch (err) {
      // 원본 오류 코드는 사용자 화면에 보여 주지 않고 콘솔에만 남깁니다.
      console.warn('[firebase] inquiry save failed', err && err.code ? err.code : err);
      msg.className = 'form-msg bad';
      msg.textContent = GENERIC_ERROR;
    } finally {
      sending = false;
      btn.disabled = false;
      txt.textContent = idleText;
    }
  }

  function field(name) {
    return form.elements[name] || null;
  }

  function val(name) {
    const el = field(name);
    return el && typeof el.value === 'string' ? el.value.trim() : '';
  }

  function collect() {
    const marketingEl = field('marketing');
    const consentEl = field('consent');
    return {
      services: Array.from(form.querySelectorAll('input[name="services"]:checked')).map((x) => x.value.trim()),
      name: val('name'),
      company: val('company'),
      industry: val('industry'),
      phone: val('phone'),
      email: val('email'),
      url: val('url'),
      budget: val('budget'),
      start: val('start'),
      message: val('message'),
      consent: !!(consentEl && consentEl.checked),
      marketing: !!(marketingEl && marketingEl.checked),
      honeypot: val('website')
    };
  }

  function validate(v) {
    const e = {};
    if (!v.services.length) e.services = '필수 항목입니다.';
    else if (v.services.length > LIMITS.services || v.services.some((s) => s.length > LIMITS.service)) {
      e.services = '선택 항목을 다시 확인해 주세요.';
    }

    ['name', 'company', 'industry', 'message'].forEach((k) => {
      if (!v[k]) e[k] = '필수 항목입니다.';
    });

    const digits = v.phone.replace(/[\s-]/g, '');
    if (!v.phone) e.phone = '필수 항목입니다.';
    else if (!/^\+?\d{8,13}$/.test(digits)) e.phone = '연락처 숫자만 입력해 주세요.';

    if (!v.email) e.email = '필수 항목입니다.';
    else if (!EMAIL_RE.test(v.email)) e.email = '이메일 형식을 확인해 주세요.';

    if (v.url && !URL_RE.test(v.url)) e.url = 'https:// 로 시작하는 주소를 입력해 주세요.';

    // 글자 수 제한(규칙과 같은 값)
    ['name', 'company', 'industry', 'email', 'url', 'message'].forEach((k) => {
      if (!e[k] && v[k].length > LIMITS[k]) e[k] = '입력 글자 수를 줄여 주세요.';
    });

    if (!v.consent) e.consent = '개인정보 수집·이용 동의가 필요합니다.';
    return e;
  }

  function setErr(name, text) {
    const p = form.querySelector(`[data-err="${name}"]`);
    if (!p) return;
    p.textContent = text || '';
    const box = p.closest('.f, .f-group');
    if (box) box.classList.toggle('invalid', !!text);
  }

  function focusField(name) {
    const el = name === 'services'
      ? form.querySelector('input[name="services"]')
      : form.querySelector(`[name="${name}"]`);
    if (el) el.focus();
  }
}

async function loadFirestore(cfg) {
  const [appMod, fsMod] = await Promise.all([
    import(`${SDK_BASE}/firebase-app.js`),
    import(`${SDK_BASE}/firebase-firestore.js`)
  ]);
  const options = { apiKey: cfg.apiKey, projectId: cfg.projectId };
  if (cfg.authDomain) options.authDomain = cfg.authDomain;
  if (cfg.appId) options.appId = cfg.appId;
  const app = appMod.initializeApp(options, 'echo-inquiry');
  return { db: fsMod.getFirestore(app), api: fsMod };
}
