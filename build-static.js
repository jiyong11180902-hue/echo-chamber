'use strict';
// GitHub Pages 같은 "서버가 없는" 호스팅용 정적 빌드.
// 사용법:  node build-static.js          → 이 폴더에 index.html, 404.html, robots.txt, sitemap.xml, llms.txt 를 만듭니다.
// 내용(문구·연락처·서비스·후기)은 data/*.json 에서 읽습니다. 로컬 어드민(127.0.0.1:3000/admin)에서 고친 뒤 이 명령을 다시 실행하세요.
// 상담 신청서(서버 필요)는 정적 페이지에 넣지 않고, 어드민에 입력한 카카오톡·전화·이메일·구글 설문지 버튼만 보여 줍니다.

const fs = require('fs');
const path = require('path');
const { renderIndex, renderLlmsTxt, renderNotFound } = require('./render');

const ROOT = __dirname;
const SITE_URL = (process.env.SITE_URL || 'https://echo-chamber.co.kr').replace(/\/$/, '');
const read = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name + '.json'), 'utf8')); } catch { return fallback; }
};
const site = { settings: read('settings', {}), services: read('services', []), reviews: read('reviews', []), content: read('content', {}) };

const tpl = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const out = (name, text) => fs.writeFileSync(path.join(ROOT, name), text);

// 기본 주소(https://아이디.github.io/echo-chamber/)처럼 하위 폴더에서도 열리도록 사이트 안 경로를 상대 경로로 바꿉니다.
const relative = (h) => h.replace(/(href|src)="\/(assets|uploads)\//g, '$1="$2/').replace(/href="\/"/g, 'href="./"');
// Firebase 설정(assets/firebase-config.js)의 apiKey·projectId 가 채워져 있으면 신청서를 켜고 Firestore 로 접수합니다.
const fbCfg = fs.readFileSync(path.join(ROOT, 'assets', 'firebase-config.js'), 'utf8');
const fbOn = ['apiKey', 'projectId', 'appId'].every((k) => new RegExp(k + "\\s*:\\s*'[^']+'").test(fbCfg));
// site-settings.js: 관리자(/manage)에서 저장한 연락처·사업자 정보를 홈페이지에 바로 반영합니다.
const FB_TAGS = '<script src="assets/firebase-config.js"></script>\n<script type="module" src="assets/firebase-inquiry.js"></script>\n<script src="assets/site-settings.js" defer></script>\n';
let html = relative(renderIndex(tpl('index.template.html'), site, SITE_URL, { static: true, firebase: fbOn }).replace('__FORMTOKEN__', ''));
if (fbOn) html = html.replace('</body>', FB_TAGS + '</body>');
if (/\{\{\w+\}\}/.test(html)) throw new Error('빌드 실패: 채워지지 않은 자리표시({{…}})가 남았습니다.');
if (/(href|src)="\/(assets|uploads)\//.test(html)) throw new Error('빌드 실패: 기본 주소에서 깨지는 절대 경로가 남았습니다.');
out('index.html', html);
// 404는 어느 깊이의 주소에서도 열리므로, 접속한 주소를 보고 사이트 기준 위치(base)를 정합니다.
// 정식 도메인이면 "/", 기본 주소(아이디.github.io/저장소이름/...)면 "/저장소이름/".
const BASE_SCRIPT = '<script>(function(){var s=location.pathname.split("/")[1];var b=/\\.github\\.io$/.test(location.hostname)&&s?"/"+s+"/":"/";document.write(\'<base href="\'+b+\'">\');})();</script>';
const notFound = relative(renderNotFound(tpl('404.template.html'), site)).replace('<head>', `<head>\n${BASE_SCRIPT}`);
if (/(href|src)="\/(assets|uploads)\//.test(notFound)) throw new Error('빌드 실패: 404.html에 절대 경로가 남았습니다.');
out('404.html', notFound);
out('robots.txt', `User-agent: *\nAllow: /\nDisallow: /manage/\nSitemap: ${SITE_URL}/sitemap.xml\n`);
out('llms.txt', renderLlmsTxt(site, SITE_URL));

let last = new Date().toISOString().slice(0, 10);
try {
  last = new Date(Math.max(...['settings', 'services', 'reviews', 'content'].map((n) => fs.statSync(path.join(ROOT, 'data', n + '.json')).mtimeMs))).toISOString().slice(0, 10);
} catch { /* 오늘 날짜 사용 */ }
out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE_URL}/</loc><lastmod>${last}</lastmod><priority>1.0</priority></url>\n</urlset>\n`);

const s = site.settings;
const channels = [['카카오톡', s.kakao], ['전화', s.phone], ['이메일', s.email], ['구글 설문지', s.googleForm]].filter(([, v]) => v).map(([k]) => k);
console.log(`정적 빌드 완료 → index.html (${html.length.toLocaleString()}자), 404.html, robots.txt, sitemap.xml, llms.txt`);
console.log(fbOn ? 'Firebase 상담 신청서: 켜짐 (Firestore 접수)' : 'Firebase 상담 신청서: 꺼짐 (assets/firebase-config.js 값이 비어 있음)');
if (fbOn && !s.retention) console.log('⚠ 개인정보 보유 기간이 비어 있어 동의 문구에 [대장 확인 필요]가 보입니다. 어드민에서 입력한 뒤 다시 빌드하세요.');
console.log(channels.length ? `상담 버튼: ${channels.join(', ')}` : '⚠ 상담 버튼이 없습니다. 어드민(사이트 문구)에서 카카오톡·전화·이메일·구글 설문지 중 하나 이상을 입력한 뒤 다시 빌드하세요.');
