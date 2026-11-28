'use strict';
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n) => String(n).padStart(2, '0');

  /* ----- 상단 내비 ----- */
  const nav = $('#nav'), menu = $('#menu'), menuBtn = $('#menuBtn'), mbar = $('#mbar');
  if (!nav || !menu || !menuBtn) return; // 완성된 페이지가 아니면 아무것도 하지 않습니다(오류 방지)
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 24 && !nav.classList.contains('menu-open'));
  onScroll();
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    onScroll();
    const y = window.scrollY;
    if (mbar) mbar.classList.toggle('hide', y > lastY + 4 || inView($('#contact')));
    lastY = y;
  }, { passive: true });
  function inView(el) { if (!el) return false; const r = el.getBoundingClientRect(); return r.top < window.innerHeight * 0.7 && r.bottom > 0; }

  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    $('.sr', menuBtn).textContent = open ? '메뉴 닫기' : '메뉴 열기';
    nav.classList.toggle('menu-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
    if (mbar) mbar.classList.toggle('hide', open);
    onScroll();
    if (open) $('a', menu).focus();
  }
  menuBtn.addEventListener('click', () => setMenu(menu.hidden));
  $$('a', menu).forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); } });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => { if (e.matches && !menu.hidden) setMenu(false); });

  /* ----- 스크롤 등장 (처음 화면 밖에 있는 것만 숨겼다가 보여줌) ----- */
  if (!reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight) return;
      el.style.setProperty('--i', String(Math.min(i % 6, 5)));
      el.classList.add('reveal-ready');
      io.observe(el);
    });
  }

  /* ----- 서비스 카드: "이 일로 상담 신청" 누르면 폼에 체크 ----- */
  $$('[data-service]').forEach((a) => a.addEventListener('click', () => {
    const box = $(`input[name="services"][data-id="${a.dataset.service}"]`);
    if (box) box.checked = true;
  }));

  /* ----- 후기 슬라이더 ----- */
  const track = $('#track');
  if (track) {
    const cards = $$('.rcard', track), n = cards.length;
    const prev = $('#prev'), next = $('#next'), cur = $('#cur'), bar = $('#bar'), dots = $('#dots');
    const gap = () => parseFloat(getComputedStyle(track).columnGap) || 24;
    const step = () => cards[0].getBoundingClientRect().width + gap();
    const maxLeft = () => track.scrollWidth - track.clientWidth;
    let idx = 0;
    if (n <= 12 && n > 1) {
      cards.forEach((_, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dot'; b.setAttribute('aria-label', `${i + 1}번째 후기로 이동`); b.addEventListener('click', () => goTo(i)); dots.appendChild(b); });
    }
    function goTo(i) { const target = Math.max(0, Math.min(n - 1, i)); track.scrollTo({ left: cards[target].offsetLeft - cards[0].offsetLeft, behavior: reduce ? 'auto' : 'smooth' }); }
    function update() {
      const left = track.scrollLeft, max = maxLeft();
      const base = cards[0].offsetLeft;
      let best = 0, bd = Infinity;
      cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft - base - left); if (d < bd) { bd = d; best = i; } });
      idx = max > 0 && left >= max - 2 ? n - 1 : best;
      cur.textContent = pad(idx + 1);
      bar.style.width = (max > 0 ? ((Math.min(Math.max(left / max, 0), 1) * (n - 1) + 1) / n) * 100 : 100) + '%'; // 첫 화면에서 1/n, 끝에서 100%
      prev.disabled = left <= 2; next.disabled = max <= 0 || left >= max - 2;
      $$('.dot', dots).forEach((d, i) => d.setAttribute('aria-current', String(i === idx)));
    }
    prev.addEventListener('click', () => goTo(idx - 1));
    next.addEventListener('click', () => goTo(idx + 1));
    track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    window.addEventListener('resize', update);
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); goTo(idx + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(idx - 1); } });
    // 마우스 끌기(터치는 기본 스와이프)
    let drag = null;
    track.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button !== 0) return; drag = { x: e.clientX, left: track.scrollLeft, moved: false }; });
    window.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (!drag.moved && Math.abs(dx) > 4) { drag.moved = true; track.classList.add('dragging'); } if (drag.moved) track.scrollLeft = drag.left - dx; });
    window.addEventListener('pointerup', () => {
      if (!drag) return; const moved = drag.moved; drag = null; track.classList.remove('dragging');
      if (moved) { const base = cards[0].offsetLeft; let best = 0, bd = Infinity; cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft - base - track.scrollLeft); if (d < bd) { bd = d; best = i; } }); goTo(best); }
    });
    update();
  }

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
