/*
 * 관리자(/manage)에서 저장한 연락처·회사 정보를 홈페이지에 바로 반영합니다.
 * - Firestore 의 site/settings 문서를 읽기 전용 공개 API 로 가져옵니다(로그인 불필요, 보안 규칙상 이 문서만 공개 읽기).
 * - 문서가 없거나 불러오지 못하면 빌드할 때 들어간 내용을 그대로 둡니다.
 * - 값은 모두 textContent / 검사한 주소로만 넣어 코드로 해석되지 않게 합니다.
 */
(function () {
  'use strict';
  var cfg = window.ECHO_FIREBASE || {};
  if (!cfg.apiKey || !cfg.projectId || !window.fetch) return;

  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(cfg.projectId) +
    '/databases/(default)/documents/site/settings?key=' + encodeURIComponent(cfg.apiKey);

  fetch(url, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (doc) { if (doc && doc.fields) apply(read(doc.fields)); })
    .catch(function (err) { if (window.console) console.warn('[site-settings]', err); });

  function read(f) {
    var keys = ['kakao', 'phone', 'email', 'googleForm', 'hours', 'instagram', 'ceo', 'bizNo', 'address'];
    var v = {};
    keys.forEach(function (k) { v[k] = f[k] && typeof f[k].stringValue === 'string' ? f[k].stringValue.trim() : ''; });
    if (!/^https:\/\/\S+$/.test(v.kakao)) v.kakao = '';
    if (!/^https:\/\/\S+$/.test(v.googleForm)) v.googleForm = '';
    if (!/^https:\/\/\S+$/.test(v.instagram)) v.instagram = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) v.email = '';
    return v;
  }

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function qbtn(cls, href, title, sub, external) {
    var a = el('a', { class: cls, href: href }, [el('b', {}, [title]), el('span', {}, [sub])]);
    if (external) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }

  function apply(v) {
    var tel = v.phone.replace(/[^\d+]/g, '');

    // 상담 신청 구역의 빠른 상담 버튼
    var slot = document.querySelector('[data-quick-slot]');
    if (slot) {
      var btns = [];
      if (v.kakao) btns.push(qbtn('qbtn q-kakao', v.kakao, '카카오톡 상담', '채널로 바로 묻기', true));
      if (v.phone && tel) btns.push(qbtn('qbtn', 'tel:' + tel, '전화 상담', v.phone));
      if (v.email) btns.push(qbtn('qbtn', 'mailto:' + v.email, '이메일 문의', v.email));
      if (v.googleForm) btns.push(qbtn('qbtn', v.googleForm, '설문지로 신청', '구글 설문지', true));
      slot.textContent = '';
      if (btns.length) {
        slot.appendChild(el('div', { class: 'quick' }, btns));
        if (document.getElementById('form')) slot.appendChild(el('p', { class: 'quick-or' }, ['또는 상담 신청서를 남겨 주세요']));
      }
      if (v.hours) slot.appendChild(el('ul', { class: 'contact-direct' }, [el('li', {}, [el('span', {}, ['운영 시간']), v.hours])]));
    }

    // 푸터 연락처
    var foot = document.querySelector('[data-foot-slot]');
    if (foot) {
      foot.textContent = '';
      var li = function (label, node) { return el('li', {}, [el('span', {}, [label]), node]); };
      if (v.email) foot.appendChild(li('이메일', v.email));
      if (v.phone) foot.appendChild(li('전화', v.phone));
      if (v.hours) foot.appendChild(li('운영 시간', v.hours));
      if (v.instagram) foot.appendChild(li('인스타그램', el('a', { href: v.instagram, target: '_blank', rel: 'noopener' }, [v.instagram.replace(/^https?:\/\/(www\.)?/, '')])));
    }

    // 사업자 정보
    var biz = document.querySelector('[data-biz-slot]');
    if (biz) {
      biz.textContent = ['상호 echo-chamber(에코챔버)', v.ceo ? '대표 ' + v.ceo : '', v.bizNo ? '사업자등록번호 ' + v.bizNo : '', v.address ? '주소 ' + v.address : '']
        .filter(Boolean).join(' · ');
    }
  }
})();
