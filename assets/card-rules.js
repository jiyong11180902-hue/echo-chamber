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

  g.ECHO_CARDS = {
    RATIOS: RATIOS, KINDS: KINDS, MAX_CARDS: MAX_CARDS, MEDIA_DIR: MEDIA_DIR, MEDIA_PATH: MEDIA_PATH,
    ratioOk: ratioOk, youtubeId: youtubeId, safeSrc: safeSrc, safeLink: safeLink, guessKind: guessKind
  };
})(window);
