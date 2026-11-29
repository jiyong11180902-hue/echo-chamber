'use strict';
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n) => String(n).padStart(2, '0');

  /* ----- 상단 메뉴 (모바일: 전체 화면 메뉴) ----- */
  const nav = $('#nav'), menu = $('#menu'), menuBtn = $('#menuBtn');
  if (!nav || !menu || !menuBtn) return; // 완성된 페이지가 아니면 아무것도 하지 않습니다(오류 방지)
  function setMenu(open) {
    menu.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (e) => { if (e.target.tagName === 'A') setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') { setMenu(false); menuBtn.focus(); } });
  window.matchMedia('(min-width: 901px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

  /* ----- 움직임 멈춤 버튼(카드 벽·흐르는 띠) ----- */
  const pause = $('#pause');
  if (pause) {
    const setStill = (on) => { document.body.classList.toggle('still', on); pause.setAttribute('aria-pressed', String(on)); pause.textContent = on ? '움직임 재생' : '움직임 멈춤'; };
    if (reduce) setStill(true);
    pause.addEventListener('click', () => setStill(!document.body.classList.contains('still')));
  }

  /* ----- 서비스 카드: "이 일로 상담 신청" 누르면 신청서에 체크 ----- */
  $$('[data-service]').forEach((a) => a.addEventListener('click', () => {
    const box = $('input[name="services"][data-id="' + a.dataset.service + '"]');
    if (box) box.checked = true;
  }));

  /* ----- 상담 신청 폼 ----- */
  const form = $('#form');
  if (form) {
    const msg = $('#formMsg'), btn = $('#submitBtn'), txt = $('#submitTxt');
    const setErr = (name, text) => {
      const p = $(`[data-err="${name}"]`, form); if (!p) return;
      p.textContent = text || '';
      const f = p.closest('.f'); if (f) f.classList.toggle('invalid', !!text);
    };
    const get = (n) => (form.elements[n] ? form.elements[n].value.trim() : '');
    function collect() {
      return {
        services: $$('input[name="services"]:checked', form).map((x) => x.value),
        name: get('name'), company: get('company'), industry: get('industry'), phone: get('phone'), email: get('email'), url: get('url'),
        budget: get('budget'), start: get('start'), message: get('message'),
        consent: form.elements.consent.checked, marketing: form.elements.marketing.checked,
        website: get('website'), _t: form.dataset.token
      };
    }
    function validate(v) {
      const e = {};
      if (!v.services.length) e.services = '필수 항목입니다.';
      ['name', 'company', 'industry', 'message'].forEach((k) => { if (!v[k]) e[k] = '필수 항목입니다.'; });
      const digits = v.phone.replace(/[\s-]/g, '');
      if (!v.phone) e.phone = '필수 항목입니다.'; else if (!/^\+?\d{8,13}$/.test(digits)) e.phone = '연락처 숫자만 입력해 주세요.';
      if (!v.email) e.email = '필수 항목입니다.'; else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = '이메일 형식을 확인해 주세요.';
      if (v.url && !/^https?:\/\/\S+$/i.test(v.url)) e.url = 'https:// 로 시작하는 주소를 입력해 주세요.';
      if (!v.consent) e.consent = '개인정보 수집·이용 동의가 필요합니다.';
      return e;
    }
    const names = ['services', 'name', 'company', 'industry', 'phone', 'email', 'url', 'message', 'consent'];
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      msg.className = 'form-msg'; msg.textContent = '';
      const v = collect(); const errs = validate(v);
      names.forEach((n) => setErr(n, errs[n]));
      const first = names.find((n) => errs[n]);
      if (first) { const el = form.elements[first] || $('input[name="services"]', form); (el.length ? el[0] : el).focus(); return; }
      btn.disabled = true; txt.textContent = '보내는 중입니다…';
      try {
        const r = await fetch('/api/inquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.ok) {
          form.reset(); msg.className = 'form-msg ok'; msg.textContent = form.dataset.success || '신청이 접수되었습니다. 영업일 기준 2일 안에 남겨 주신 연락처로 답변드립니다.';
          msg.focus();
        } else if (r.status === 422 && d.errors) {
          names.forEach((n) => setErr(n, d.errors[n]));
        } else { msg.className = 'form-msg bad'; msg.textContent = d.error || '전송하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; }
      } catch (e) { msg.className = 'form-msg bad'; msg.textContent = '전송하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; }
      btn.disabled = false; txt.textContent = '상담 신청하기';
    });
    form.addEventListener('input', (e) => { if (e.target.name) setErr(e.target.name === 'services' ? 'services' : e.target.name, ''); });
  }
})();
