'use strict';
// GitHub Pages 같은 "서버가 없는" 호스팅용 정적 빌드.
// 사용법:  node build-static.js          → 이 폴더에 index.html, 404.html, robots.txt, sitemap.xml, llms.txt 를 만듭니다.
// 내용(문구·연락처·서비스·후기)은 data/*.json 에서 읽습니다. 로컬 어드민(127.0.0.1:3000/admin)에서 고친 뒤 이 명령을 다시 실행하세요.
// 상담 신청서(서버 필요)는 정적 페이지에 넣지 않고, 어드민에 입력한 카카오톡·전화·이메일·구글 설문지 버튼만 보여 줍니다.

const fs = require('fs');
const path = require('path');
const { renderIndex, renderLlmsTxt, renderNotFound, editableContent } = require('./render');

const ROOT = __dirname;
const SITE_URL = (process.env.SITE_URL || 'https://echo-chamber.co.kr').replace(/\/$/, '');
const read = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name + '.json'), 'utf8')); } catch { return fallback; }
};
const site = { settings: read('settings', {}), services: read('services', []), reviews: read('reviews', []), content: read('content', {}) };

const tpl = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const out = (name, text) => fs.writeFileSync(path.join(ROOT, name), text);

// 캐시 무력화: Cloudflare가 CSS·JS를 4시간 동안 브라우저에 저장하게 하므로,
// 파일 내용에서 만든 짧은 해시를 주소 끝(?v=…)에 붙여, 내용이 바뀐 파일은 항상 새로 받게 합니다.
const hashOf = (file) => require('crypto').createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
function versioned(html, baseDir) {
  // 홈페이지 편집 모드가 나중에 불러오는 data-upload·data-editor 주소에도 같은 버전을 붙입니다.
  return html.replace(/(href|src|data-upload|data-editor)="([^"?#:]+\.(?:css|js))(?:\?v=[0-9a-f]+)?"/g, (m, attr, ref) => {
    const file = path.resolve(baseDir, ref);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return m;
    return `${attr}="${ref}?v=${hashOf(file)}"`;
  });
}

// 기본 주소(https://아이디.github.io/echo-chamber/)처럼 하위 폴더에서도 열리도록 사이트 안 경로를 상대 경로로 바꿉니다.
const relative = (h) => h.replace(/(href|src)="\/(assets|uploads)\//g, '$1="$2/').replace(/href="\/"/g, 'href="./"');
// Firebase 설정(assets/firebase-config.js)의 apiKey·projectId 가 채워져 있으면 신청서를 켜고 Firestore 로 접수합니다.
const fbCfg = fs.readFileSync(path.join(ROOT, 'assets', 'firebase-config.js'), 'utf8');
const fbOn = ['apiKey', 'projectId', 'appId'].every((k) => new RegExp(k + "\\s*:\\s*'[^']+'").test(fbCfg));
// site-settings.js: 관리자(/manage)에서 저장한 연락처·사업자 정보를 홈페이지에 바로 반영합니다.
// site-content.js: 관리자에서 고친 홈페이지 문구(첫 화면·소개·서비스·약속·질문)를 바로 반영합니다.
// site-cards.js: 관리자 "슬라이드 카드"에서 정한 카드(순번·크기·주소·게시/정지)로 카드 벽과 시안 띠를 다시 채웁니다.
const FB_TAGS = '<script src="assets/firebase-config.js"></script>\n<script type="module" src="assets/firebase-inquiry.js"></script>\n<script src="assets/site-settings.js" defer></script>\n<script src="assets/site-content.js" defer></script>\n<script src="assets/card-rules.js" defer></script>\n<script src="assets/site-cards.js" data-upload="assets/card-upload.js" data-editor="assets/site-cards-edit.js" defer></script>\n';
let html = relative(renderIndex(tpl('index.template.html'), site, SITE_URL, { static: true, firebase: fbOn }).replace('__FORMTOKEN__', ''));
if (fbOn) html = html.replace('</body>', FB_TAGS + '</body>');
if (/\{\{\w+\}\}/.test(html)) throw new Error('빌드 실패: 채워지지 않은 자리표시({{…}})가 남았습니다.');
if (/(href|src)="\/(assets|uploads)\//.test(html)) throw new Error('빌드 실패: 기본 주소에서 깨지는 절대 경로가 남았습니다.');
html = versioned(html, ROOT);
// 2026-12-10 새 홈페이지(소리 울림·전략 중심): assets/home.json 의 처음 문구로 그립니다. 관리자 "새 홈페이지" 탭이 같은 칸을 고칩니다.
// (예전 홈페이지는 ../_backup-2026-12-10-v2/ 에 있고, 위 html 변수로 계속 만들 수 있습니다.)
const HOME = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'home.json'), 'utf8'));
const EchoHome = require('./assets/home-render.js');
{
  const { faviconTags, headExtra, jsonLd, esc } = require('./render');
  const c = HOME.content, st = site.settings;
  const orgId = SITE_URL + '/#organization';
  const ld = { '@context': 'https://schema.org', '@graph': [
    Object.assign({ '@type': ['ProfessionalService', 'Organization'], '@id': orgId, name: '에코챔버', alternateName: 'echo-chamber', url: SITE_URL, description: c.metaDesc, slogan: c.heroLine1 + ' ' + c.heroLine2,
      logo: SITE_URL + '/assets/brand/apple-touch-icon.png', areaServed: { '@type': 'Country', name: '대한민국' }, knowsLanguage: 'ko-KR',
      knowsAbout: ['소상공인 마케팅', '자영업 광고', '마케팅 진단', '브랜딩', '네이버 플레이스', '검색 최적화', '숏폼 광고'] },
      st.email ? { email: st.email } : {}, st.instagram ? { sameAs: [st.instagram] } : {}),
    { '@type': 'WebSite', '@id': SITE_URL + '/#website', url: SITE_URL, name: '에코챔버 echo-chamber', inLanguage: 'ko-KR', publisher: { '@id': orgId } },
    { '@type': 'FAQPage', '@id': SITE_URL + '/#faq', url: SITE_URL + '/#faq', inLanguage: 'ko-KR', mainEntity: (c.faq || []).map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }
  ] };
  const FB_HOME = fbOn ? '<script src="assets/firebase-config.js"></script>\n<script type="module" src="assets/firebase-inquiry.js"></script>\n<script src="assets/site-settings.js" defer></script>\n' : '';
  const map = { TITLE: esc(c.metaTitle), DESC: esc(c.metaDesc), CANON: esc(SITE_URL + '/'), TWCARD: headExtra(st, SITE_URL).includes('og:image') ? 'summary_large_image' : 'summary',
    FAVICON: faviconTags(st), HEADEXTRA: headExtra(st, SITE_URL), JSONLD: jsonLd(ld), BODY: EchoHome.page(c, { settings: st, form: fbOn }), FBTAGS: FB_HOME };
  let home = relative(tpl('home.template.html').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in map ? map[k] : m)));
  if (/\{\{\w+\}\}/.test(home)) throw new Error('빌드 실패: 새 홈페이지에 채워지지 않은 자리표시가 남았습니다.');
  if (/(href|src)="\/(assets|uploads)\//.test(home)) throw new Error('빌드 실패: 새 홈페이지에 절대 경로가 남았습니다.');
  html = versioned(home, ROOT);
}
out('index.html', html);
// 관리자 페이지(manage/index.html)도 같은 방식으로 버전을 붙입니다(원본을 고치는 것은 ?v= 값뿐).
const managePath = path.join(ROOT, 'manage', 'index.html');
if (fs.existsSync(managePath)) fs.writeFileSync(managePath, versioned(fs.readFileSync(managePath, 'utf8'), path.dirname(managePath)));
// 404는 어느 깊이의 주소에서도 열리므로, 접속한 주소를 보고 사이트 기준 위치(base)를 정합니다.
// 정식 도메인이면 "/", 기본 주소(아이디.github.io/저장소이름/...)면 "/저장소이름/".
const BASE_SCRIPT = '<script>(function(){var s=location.pathname.split("/")[1];var b=/\\.github\\.io$/.test(location.hostname)&&s?"/"+s+"/":"/";document.write(\'<base href="\'+b+\'">\');})();</script>';
const notFound = relative(renderNotFound(tpl('404.template.html'), site)).replace('<head>', `<head>\n${BASE_SCRIPT}`);
if (/(href|src)="\/(assets|uploads)\//.test(notFound)) throw new Error('빌드 실패: 404.html에 절대 경로가 남았습니다.');
out('404.html', versioned(notFound, ROOT));
// AI 학습용 로봇만 막습니다. 검색 로봇과, 사람이 묻는 질문에 답하려고 페이지를 여는 AI 비서(ChatGPT-User 등)는 허용합니다.
const AI_TRAIN_BOTS = ['GPTBot', 'ClaudeBot', 'anthropic-ai', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'Bytespider', 'meta-externalagent', 'cohere-training-data-crawler'];
out('robots.txt', `User-agent: *\nAllow: /\nDisallow: /manage/\nDisallow: /admin/\n\n${AI_TRAIN_BOTS.map((b) => `User-agent: ${b}`).join('\n')}\nDisallow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
out('llms.txt', renderLlmsTxt(site, SITE_URL));
// 관리자 "홈페이지 문구" 편집 화면의 처음 값(빌드 당시 홈페이지에 들어간 문구).
out('assets/site-content.json', JSON.stringify(editableContent(site), null, 1) + '\n');
// 관리자 "슬라이드 카드" 탭의 처음 목록: 지금 홈페이지에 들어간 예시 모형 카드(첫 화면 카드 벽·업종별 시안 띠).
// 같은 카드가 반복 재생용으로 두 번 들어 있으므로 data-slot 기준으로 한 번씩만 넣습니다.
const FRAG = JSON.parse(tpl('partials/home-fragments.json'));
const cardList = (fragment, area) => {
  const seen = new Map();
  for (const m of fragment.matchAll(/<div class="mc (m-[a-z]+)( ar-([0-9]+))?[^"]*" data-slot="([a-z0-9-]+)"/g)) {
    if (!seen.has(m[4])) seen.set(m[4], { id: m[4], kind: 'mock', mock: m[1], ratio: area === 'hero' ? (m[3] || '45') : '', wide: false, published: true, link: '', title: '', src: '' });
  }
  if (!seen.size) throw new Error(`빌드 실패: ${area} 예시 카드를 찾지 못했습니다.`);
  return [...seen.values()].map((c, i) => Object.assign(c, { order: i + 1 }));
};
out('assets/site-cards-default.json', JSON.stringify({ hero: cardList(FRAG.wall, 'hero'), scene: cardList(FRAG.scene, 'scene') }, null, 1) + '\n');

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
