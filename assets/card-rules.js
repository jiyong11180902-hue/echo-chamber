/*
 * 슬라이드 카드 공통 규칙(홈페이지 site-cards.js 와 관리자 manage.js 가 함께 씁니다).
 * 카드 크기 목록, 허용하는 이미지·동영상 주소, 클릭 주소, 유튜브 주소 해석을 한곳에서 정합니다.
 */
(function (g) {
  'use strict';
  // 첫 화면 카드 벽에서 고를 수 있는 크기(가로:세로)
  var RATIOS = [
    ['45', '4:5 세로'], ['34', '3:4 세로'], ['35', '3:5 길쭉한 세로'], ['916', '9:16 숏폼'],
    ['11', '1:1 정사각'], ['43', '4:3 가로'], ['169', '16:9 넓은 가로']
  ];
  var KINDS = ['mock', 'image', 'video', 'youtube'];
  var MAX_CARDS = 40;
  // 관리자에서 올린 파일은 저장소의 media/cards/ 폴더에 들어갑니다.
  var MEDIA_DIR = 'media/cards/';
  var MEDIA_PATH = /^media\/cards\/[a-z0-9-]{4,60}\.(webp|jpg|jpeg|png|gif|mp4|webm)$/;
  var IMAGE_EXT = /\.(webp|jpe?g|png|gif|avif)(\?[^\s]*)?$/i;
  var VIDEO_EXT = /\.(mp4|webm)(\?[^\s]*)?$/i;
  var HTTPS = /^https:\/\/[^\s"'<>\\]{4,500}$/;

  function ratioOk(r) { return RATIOS.some(function (x) { return x[0] === r; }); }

  // 유튜브 주소(watch?v=, youtu.be/, shorts/, embed/)에서 영상 번호 11자리를 꺼냅니다.
  function youtubeId(u) {
    if (typeof u !== 'string' || !HTTPS.test(u)) return '';
    var m = u.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/);
    return m ? m[1] : '';
  }

  // 카드 종류별로 쓸 수 있는 주소만 돌려줍니다. 맞지 않으면 빈 문자열.
  function safeSrc(kind, src) {
    if (typeof src !== 'string') return '';
    src = src.trim();
    if (kind === 'youtube') return youtubeId(src) ? src : '';
    var local = MEDIA_PATH.test(src);
    if (!local && !HTTPS.test(src)) return '';
    if (kind === 'image') return (local ? !VIDEO_EXT.test(src) : true) ? src : '';
    if (kind === 'video') return VIDEO_EXT.test(src) ? src : '';
    return '';
  }

  // 클릭 주소: https 주소 또는 홈페이지 안 위치(#contact 등)만 허용합니다.
  function safeLink(l) {
    if (typeof l !== 'string') return '';
    l = l.trim();
    if (!l) return '';
    if (/^#[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(l)) return l;
    return HTTPS.test(l) ? l : '';
  }

  // 주소를 보고 카드 종류를 짐작합니다(관리자 "주소로 추가").
  function guessKind(u) {
    if (youtubeId(u)) return 'youtube';
    if (!HTTPS.test(u || '')) return '';
    if (VIDEO_EXT.test(u)) return 'video';
    return 'image';
  }

  var TITLE_MAX = 80;
  var LINK_MAX = 500;

  // 저장된 카드 한 장을 정리합니다(맞지 않는 값은 기본값). 쓸 수 없는 카드는 null.
  function normCard(c, area, i) {
    if (!c || typeof c !== 'object' || KINDS.indexOf(c.kind) < 0) return null;
    var n = {
      id: String(c.id || '').slice(0, 60), kind: c.kind, mock: typeof c.mock === 'string' ? c.mock : '',
      src: typeof c.src === 'string' ? c.src : '', ratio: area === 'hero' ? (ratioOk(c.ratio) ? c.ratio : '45') : '',
      wide: area === 'scene' && c.wide === true, order: typeof c.order === 'number' && c.order % 1 === 0 ? c.order : i + 1,
      published: c.published === true, link: typeof c.link === 'string' ? c.link : '', title: typeof c.title === 'string' ? c.title : ''
    };
    if (!n.id) return null;
    if (n.kind !== 'mock' && !safeSrc(n.kind, n.src)) return null;
    return n;
  }

  // 저장할 모양(필요한 값만, 종류에 맞게).
  function packCard(c, area) {
    return {
      id: c.id, kind: c.kind, mock: c.kind === 'mock' ? c.mock : '', src: c.kind === 'mock' ? '' : c.src,
      ratio: area === 'hero' ? c.ratio : '', wide: area === 'scene' ? !!c.wide : false, order: c.order,
      published: !!c.published, link: c.link || '', title: c.title || ''
    };
  }

  // 순번 순서(같은 순번이면 목록 순서).
  function sortCards(list) {
    return list.map(function (c, i) { return { c: c, i: i }; })
      .sort(function (a, b) { return (Number(a.c.order) || 0) - (Number(b.c.order) || 0) || a.i - b.i; })
      .map(function (x) { return x.c; });
  }

  // 카드 한 장 검사. 문제가 있으면 안내 문장, 없으면 빈 문자열.
  function checkCard(c, area) {
    if (typeof c.order !== 'number' || c.order % 1 !== 0 || c.order < 1 || c.order > 999) return '순번은 1~999 사이 숫자로 넣어 주세요.';
    if (c.link && !safeLink(c.link)) return '클릭 주소는 https:// 로 시작하는 주소(또는 #contact 같은 홈페이지 안 위치)로 넣어 주세요.';
    if ((c.link || '').length > LINK_MAX) return '클릭 주소가 너무 깁니다.';
    if ((c.title || '').length > TITLE_MAX) return '설명은 ' + TITLE_MAX + '자 이하로 써 주세요.';
    if (area === 'hero' && !ratioOk(c.ratio)) return '크기를 다시 골라 주세요.';
    if (c.kind !== 'mock' && !safeSrc(c.kind, c.src)) return '이미지·동영상 주소가 올바르지 않습니다.';
    return '';
  }

  g.ECHO_CARDS = {
    RATIOS: RATIOS, KINDS: KINDS, MAX_CARDS: MAX_CARDS, MEDIA_DIR: MEDIA_DIR, MEDIA_PATH: MEDIA_PATH, TITLE_MAX: TITLE_MAX, LINK_MAX: LINK_MAX,
    ratioOk: ratioOk, youtubeId: youtubeId, safeSrc: safeSrc, safeLink: safeLink, guessKind: guessKind,
    normCard: normCard, packCard: packCard, sortCards: sortCards, checkCard: checkCard,
    MOCK_LABEL: {
      'm-build': '분양 모델하우스', 'm-search': '검색 광고', 'm-short': '숏폼 영상', 'm-rep': '성과 리포트', 'm-card': '카드뉴스',
      'm-clinic': '병원 블로그', 'm-shop': '쇼핑몰 상세', 'm-lp': '랜딩페이지', 'm-ig': '인스타그램', 'm-yt': '유튜브'
    },
    KIND_LABEL: { mock: '예시 모형', image: '이미지', video: '동영상', youtube: '유튜브' }
  };
})(window);
