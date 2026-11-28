'use strict';
// echo-chamber 사이트 서버. Node.js 내장 모듈만 사용합니다(npm 설치 없음).
// 실행: node server.js   (기본 http://127.0.0.1:3000, 어드민 /admin)

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { renderIndex, renderLlmsTxt, renderNotFound } = require('./render');

const ROOT = __dirname;
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const UPLOADS = path.resolve(process.env.UPLOADS_DIR || path.join(ROOT, 'uploads'));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const SITE_URL = (process.env.SITE_URL || 'https://echo-chamber.co.kr').replace(/\/$/, '');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';

const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_JSON = 512 * 1024;
const MAX_UPLOAD = 3 * 1024 * 1024;
const MIN_FORM_MS = 2000;
const MAX_FORM_MS = 12 * 60 * 60 * 1000;
const STATUSES = ['신규', '연락함', '완료'];
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

// ---------- 데이터 저장소 ----------
const dataPath = (name) => path.join(DATA, name + '.json');
function readData(name, fallback) {
  try { return JSON.parse(fs.readFileSync(dataPath(name), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error('데이터 읽기 실패', name, e.message); return fallback; }
}
function writeData(name, value) {
  const tmp = dataPath(name) + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, dataPath(name));
}
const loadSite = () => ({ settings: readData('settings', {}), services: readData('services', []), reviews: readData('reviews', []), content: readData('content', {}) });

// ---------- 공통 도우미 ----------
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
};
function send(req, res, status, body, headers = {}) {
  const h = Object.assign({}, SECURITY_HEADERS, headers);
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const type = String(h['Content-Type'] || '');
  if (buf.length > 1024 && /text|json|xml|javascript|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding';
    const z = zlib.gzipSync(buf); h['Content-Length'] = z.length; res.writeHead(status, h); return res.end(req.method === 'HEAD' ? undefined : z);
  }
  h['Content-Length'] = buf.length; res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : buf);
}
const sendJSON = (req, res, status, obj, headers = {}) => send(req, res, status, JSON.stringify(obj), Object.assign({ 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, headers));
const fail = (req, res, status, msg) => sendJSON(req, res, status, { ok: false, error: msg });

function clientIp(req) {
  // Cloudflare Tunnel 뒤에서는 실제 방문자 IP가 cf-connecting-ip 에 들어옵니다.
  if (TRUST_PROXY && req.headers['cf-connecting-ip']) return String(req.headers['cf-connecting-ip']).trim();
  // 프록시(Tailscale 공개 주소 등)가 맨 뒤에 붙인 값이 실제 방문자 IP입니다. 앞쪽 값은 방문자가 꾸밀 수 있어 쓰지 않습니다.
  if (TRUST_PROXY && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',').pop().trim();
  return req.socket.remoteAddress || '';
}
// "이 PC에서 직접 연 것"만 참입니다. 터널·프록시를 거친 요청은 접속 주소가 127.0.0.1 이어도 외부로 봅니다.
const LOCAL_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
function isLocalDirect(req) {
  if (req.headers['x-forwarded-for'] || req.headers['x-forwarded-host'] || req.headers['cf-connecting-ip'] || req.headers['cf-ray']) return false;
  if (!LOCAL_HOSTS.has(String(req.headers.host || '').toLowerCase())) return false;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJSON(req) {
  if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error('JSON만 받습니다.'), { status: 415 });
  const buf = await readBody(req, MAX_JSON);
  try { return JSON.parse(buf.toString('utf8')); } catch { throw Object.assign(new Error('JSON 형식이 올바르지 않습니다.'), { status: 400 }); }
}

// 시간당 횟수 제한
function makeLimiter(max, windowMs) {
  const hits = new Map();
  return {
    blocked(key) { const now = Date.now(); const a = (hits.get(key) || []).filter((t) => now - t < windowMs); hits.set(key, a); return a.length >= max; },
    add(key) { const a = hits.get(key) || []; a.push(Date.now()); hits.set(key, a); }
  };
}
const loginLimiter = makeLimiter(5, 15 * 60 * 1000);
const inquiryLimiter = makeLimiter(5, 60 * 60 * 1000);
const setupLimiter = makeLimiter(10, 15 * 60 * 1000);

// ---------- 문자열 정리(입력 검증) ----------
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const cleanLines = (arr, max, maxLen) => (Array.isArray(arr) ? arr : []).map((x) => clean(x, maxLen)).filter(Boolean).slice(0, max);
const bool = (v) => v === true;

// ---------- 폼 시간 토큰(서버가 서명한 접수 시각, 너무 빠른 전송은 봇으로 간주) ----------
let formKey = null;
function getFormKey() {
  if (formKey) return formKey;
  let d = readData('formkey', null);
  if (!d || !d.k) { d = { k: crypto.randomBytes(32).toString('hex') }; writeData('formkey', d); }
  formKey = d.k; return formKey;
}
const signTs = (ts) => crypto.createHmac('sha256', getFormKey()).update(String(ts)).digest('hex').slice(0, 32);
const makeFormToken = () => { const ts = Date.now(); return ts + '.' + signTs(ts); };
function formTokenState(token) {
  const [ts, sig] = String(token || '').split('.');
  if (!/^\d{12,14}$/.test(ts || '') || !sig) return 'bad';
  const a = Buffer.from(sig), b = Buffer.from(signTs(ts));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return 'bad';
  const age = Date.now() - Number(ts);
  return age < MIN_FORM_MS ? 'fast' : age > MAX_FORM_MS ? 'old' : 'ok';
}

// ---------- 비밀번호·세션 ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(pw, Buffer.from(parts[1], 'hex'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(actual, expected);
}
const sessions = new Map();
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  return out;
}
function getSession(req) {
  const tok = parseCookies(req).ec_sid;
  if (!tok) return null;
  const exp = sessions.get(tok);
  if (!exp || exp < Date.now()) { sessions.delete(tok); return null; }
  return tok;
}
function cookieFlags(req) {
  const secure = COOKIE_SECURE || (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');
  return 'Path=/; HttpOnly; SameSite=Strict' + (secure ? '; Secure' : '');
}
function startSession(req) {
  const tok = crypto.randomBytes(32).toString('hex');
  sessions.set(tok, Date.now() + SESSION_MS);
  return `ec_sid=${tok}; Max-Age=${SESSION_MS / 1000}; ${cookieFlags(req)}`;
}
const endCookie = (req) => `ec_sid=; Max-Age=0; ${cookieFlags(req)}`;
const adminHash = () => (readData('admin', {}) || {}).passwordHash || '';
const validPassword = (pw) => typeof pw === 'string' && pw.length >= 8 && pw.length <= 200;

// ---------- 이미지 업로드 ----------
function sniffImage(buf) {
  if (buf.length > 12 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return '.jpg';
  if (buf.length > 12 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return '.png';
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return '.webp';
  return null;
}
const UPLOAD_URL = /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/;
const SITE_IMAGE_KEYS = ['heroImage', 'heroImageMobile', 'ogImage', 'logo', 'favicon'];
function cleanupUploads(reviews, settings) {
  // 후기 이미지뿐 아니라 사이트 이미지(히어로·OG·로고·favicon)도 "사용 중"으로 보호합니다.
  const urls = reviews.map((r) => r.image).concat(SITE_IMAGE_KEYS.map((k) => (settings || {})[k]));
  const used = new Set(urls.filter(Boolean).map((u) => path.basename(u)));
  for (const f of fs.readdirSync(UPLOADS)) {
    const full = path.join(UPLOADS, f);
    try { if (!used.has(f) && /^[a-f0-9]{24}\.(jpg|png|webp)$/.test(f) && Date.now() - fs.statSync(full).mtimeMs > 60 * 60 * 1000) fs.unlinkSync(full); } catch { /* 무시 */ }
  }
}

// ---------- 어드민 입력 정리 ----------
function sanitizeReviews(list, existing) {
  if (!Array.isArray(list) || list.length > 300) throw Object.assign(new Error('후기 목록 형식이 올바르지 않습니다.'), { status: 400 });
  const prev = new Map(existing.map((r) => [r.id, r]));
  const seen = new Set();
  return list.map((r, i) => {
    let id = clean(r.id, 24);
    if (!/^rv-[a-z0-9]{3,20}$/.test(id) || seen.has(id)) id = 'rv-' + crypto.randomBytes(5).toString('hex');
    seen.add(id);
    const image = clean(r.image, 80);
    if (image && !UPLOAD_URL.test(image)) throw Object.assign(new Error('이미지 경로가 올바르지 않습니다.'), { status: 400 });
    const rating = Math.max(0, Math.min(5, parseInt(r.rating, 10) || 0));
    const out = {
      id, name: clean(r.name, 60), company: clean(r.company, 80), industry: clean(r.industry, 30) || '기타', region: clean(r.region, 30),
      service: clean(r.service, 100), rating, body: clean(r.body, 1000), image, imageAlt: clean(r.imageAlt, 120),
      sample: bool(r.sample), order: i + 1, published: bool(r.published)
    };
    const old = prev.get(id); if (old && old.imagePrompt) out.imagePrompt = old.imagePrompt;
    if (!out.body) throw Object.assign(new Error(`후기 본문이 비어 있습니다. (${out.name || i + 1}번째)`), { status: 400 });
    return out;
  });
}
function sanitizeServices(list, existing) {
  if (!Array.isArray(list) || list.length !== existing.length) throw Object.assign(new Error('서비스 항목 수가 맞지 않습니다.'), { status: 400 });
  const ids = new Set(existing.map((s) => s.id));
  const seen = new Set();
  return list.map((s) => {
    const id = clean(s.id, 20);
    if (!ids.has(id) || seen.has(id)) throw Object.assign(new Error('알 수 없는 서비스 항목입니다.'), { status: 400 });
    seen.add(id);
    const name = clean(s.name, 60); const summary = clean(s.summary, 240);
    if (!name || !summary) throw Object.assign(new Error('서비스 이름과 설명은 비울 수 없습니다.'), { status: 400 });
    return { id, name, summary, highlights: cleanLines(s.highlights, 3, 60), deliverables: cleanLines(s.deliverables, 10, 100), steps: cleanLines(s.steps, 10, 100), published: bool(s.published) };
  });
}
const SETTING_LIMITS = { siteTitle: 120, metaDescription: 300, ogText: 100, slogan: 100, heroEyebrow: 60, heroHeadline: 120, heroSub: 400, heroPrimary: 30, heroSecondary: 30, heroNote: 160, sampleNotice: 300, email: 120, phone: 40, hours: 80, ceo: 40, bizNo: 40, address: 160, instagram: 200, kakao: 200, googleForm: 300, retention: 40, naverVerification: 200, googleVerification: 200, bingVerification: 200, heroImage: 200, heroImageMobile: 200, ogImage: 200, logo: 200, favicon: 200, heroImageAlt: 120 };
function sanitizeSettings(obj, existing) {
  const out = Object.assign({}, existing);
  for (const [k, max] of Object.entries(SETTING_LIMITS)) {
    if (!(k in obj)) continue;
    let v = clean(obj[k], max);
    if (k === 'heroHeadline') v = String(obj[k] == null ? '' : obj[k]).replace(/\r/g, '').replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
    out[k] = v;
  }
  for (const k of ['naverVerification', 'googleVerification', 'bingVerification']) {
    if (!out[k]) continue;
    const m = /content\s*=\s*["']([^"']+)["']/.exec(out[k]); // 태그 전체를 붙여 넣어도 값만 꺼냅니다
    out[k] = (m ? m[1] : out[k]).trim();
    if (!/^[A-Za-z0-9_\-.=]{8,150}$/.test(out[k])) throw Object.assign(new Error('소유 확인 코드는 영문·숫자·기호(_ - . =)만 쓸 수 있습니다. 발급 화면의 content 값만 붙여 넣어 주세요.'), { status: 400 });
  }
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw Object.assign(new Error('이메일 형식을 확인해 주세요.'), { status: 400 });
  if (out.instagram && !/^https:\/\//.test(out.instagram)) throw Object.assign(new Error('인스타그램 주소는 https:// 로 시작해야 합니다.'), { status: 400 });
  if (out.kakao && !/^https:\/\//.test(out.kakao)) throw Object.assign(new Error('카카오톡 채널 주소는 https:// 로 시작해야 합니다. (예: https://pf.kakao.com/_xxxx)'), { status: 400 });
  if (out.googleForm && !/^https:\/\//.test(out.googleForm)) throw Object.assign(new Error('구글 설문지 주소는 https:// 로 시작해야 합니다.'), { status: 400 });
  const IMG_LABEL = { heroImage: '히어로 이미지', heroImageMobile: '모바일 히어로 이미지', ogImage: '공유(OG) 이미지', logo: '로고', favicon: '파비콘' };
  for (const [k, label] of Object.entries(IMG_LABEL)) {
    if (out[k] && !UPLOAD_URL.test(out[k])) throw Object.assign(new Error(`${label} 주소가 올바르지 않습니다. 어드민에서 올린 이미지만 쓸 수 있습니다.`), { status: 400 });
  }
  if (!out.heroHeadline) throw Object.assign(new Error('히어로 헤드라인은 비울 수 없습니다.'), { status: 400 });
  return out;
}

// ---------- 상담 신청 ----------
function validateInquiry(b, content) {
  const errors = {};
  const c = content.contact || {};
  const services = cleanLines(b.services, 12, 60);
  if (!services.length) errors.services = '필수 항목입니다.';
  const name = clean(b.name, 40); if (!name) errors.name = '필수 항목입니다.';
  const company = clean(b.company, 80); if (!company) errors.company = '필수 항목입니다.';
  const industry = clean(b.industry, 30); if (!industry || !(c.industries || []).includes(industry)) errors.industry = '필수 항목입니다.';
  const phone = clean(b.phone, 20); const digits = phone.replace(/[\s-]/g, '');
  if (!phone) errors.phone = '필수 항목입니다.'; else if (!/^\+?\d{8,13}$/.test(digits)) errors.phone = '연락처 숫자만 입력해 주세요.';
  const email = clean(b.email, 120);
  if (!email) errors.email = '필수 항목입니다.'; else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = '이메일 형식을 확인해 주세요.';
  const url = clean(b.url, 200); if (url && !/^https?:\/\/[^\s]+$/i.test(url)) errors.url = 'https:// 로 시작하는 주소를 입력해 주세요.';
  const msgRaw = String(b.message == null ? '' : b.message).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r/g, '').trim().slice(0, 2000);
  if (!msgRaw) errors.message = '필수 항목입니다.';
  if (b.consent !== true) errors.consent = '개인정보 수집·이용 동의가 필요합니다.';
  const budget = clean(b.budget, 30); const start = clean(b.start, 30);
  return { errors, value: { services, name, company, industry, phone, email, url, budget: (c.budgets || []).includes(budget) ? budget : '', start: (c.starts || []).includes(start) ? start : '', message: msgRaw, marketing: b.marketing === true } };
}
const csvCell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
function inquiriesCsv(list) {
  const head = ['접수일시', '상태', '이름', '회사·브랜드', '업종', '연락처', '이메일', '요청 서비스', '홈페이지·SNS', '월 광고 예산', '시작 희망', '문의 내용', '소식 수신 동의'];
  const rows = list.map((q) => [q.createdAt, q.status, q.name, q.company, q.industry, q.phone, q.email, (q.services || []).join(' / '), q.url, q.budget, q.start, q.message, q.marketing ? '동의' : '']);
  return '﻿' + [head].concat(rows).map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ---------- API ----------
async function handleApi(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/inquiry' && m === 'POST') {
    const ip = clientIp(req);
    if (inquiryLimiter.blocked(ip)) return fail(req, res, 429, '신청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.');
    const b = await readJSON(req);
    if (b.website) return sendJSON(req, res, 200, { ok: true }); // 허니팟: 봇에게는 성공처럼 보이게 하고 저장하지 않음
    const ts = formTokenState(b._t);
    if (ts === 'fast') return fail(req, res, 400, '잠시 뒤 다시 시도해 주세요.');
    if (ts !== 'ok') return fail(req, res, 400, '페이지를 새로고침한 뒤 다시 시도해 주세요.');
    const { errors, value } = validateInquiry(b, readData('content', {}));
    if (Object.keys(errors).length) return sendJSON(req, res, 422, { ok: false, errors });
    inquiryLimiter.add(ip);
    const list = readData('inquiries', []);
    list.unshift(Object.assign({ id: 'q-' + crypto.randomBytes(6).toString('hex'), createdAt: new Date().toISOString(), status: '신규' }, value));
    writeData('inquiries', list);
    return sendJSON(req, res, 200, { ok: true });
  }

  if (p === '/api/admin/status' && m === 'GET') return sendJSON(req, res, 200, { ok: true, setup: !!adminHash(), authed: !!getSession(req), setupAllowed: isLocalDirect(req) || process.env.ALLOW_REMOTE_SETUP === '1' });

  if (p === '/api/admin/setup' && m === 'POST') {
    if (adminHash()) return fail(req, res, 409, '이미 비밀번호가 설정되어 있습니다.');
    if (!isLocalDirect(req) && process.env.ALLOW_REMOTE_SETUP !== '1') return fail(req, res, 403, '처음 비밀번호 설정은 서버 PC에서만 할 수 있습니다.');
    if (req.headers['x-requested-with'] !== 'ec-admin') return fail(req, res, 403, '잘못된 요청입니다.');
    if (setupLimiter.blocked(clientIp(req))) return fail(req, res, 429, '잠시 뒤 다시 시도해 주세요.');
    setupLimiter.add(clientIp(req));
    const b = await readJSON(req);
    if (!validPassword(b.password)) return fail(req, res, 400, '비밀번호는 8자 이상이어야 합니다.');
    writeData('admin', { passwordHash: hashPassword(b.password), createdAt: new Date().toISOString() });
    return sendJSON(req, res, 200, { ok: true }, { 'Set-Cookie': startSession(req) });
  }

  if (p === '/api/admin/login' && m === 'POST') {
    if (req.headers['x-requested-with'] !== 'ec-admin') return fail(req, res, 403, '잘못된 요청입니다.');
    const ip = clientIp(req);
    if (loginLimiter.blocked(ip)) return fail(req, res, 429, '로그인 실패가 많아 15분간 잠겼습니다.');
    const b = await readJSON(req);
    const h = adminHash();
    if (!h) return fail(req, res, 409, '먼저 비밀번호를 설정해 주세요.');
    if (typeof b.password !== 'string' || !verifyPassword(b.password, h)) { loginLimiter.add(ip); return fail(req, res, 401, '비밀번호가 맞지 않습니다.'); }
    return sendJSON(req, res, 200, { ok: true }, { 'Set-Cookie': startSession(req) });
  }

  if (!p.startsWith('/api/admin/')) return fail(req, res, 404, '없는 주소입니다.');

  // ===== 여기부터 로그인 필요 =====
  const tok = getSession(req);
  if (!tok) return fail(req, res, 401, '로그인이 필요합니다.');
  if (m !== 'GET' && req.headers['x-requested-with'] !== 'ec-admin') return fail(req, res, 403, '잘못된 요청입니다.');

  if (p === '/api/admin/logout' && m === 'POST') { sessions.delete(tok); return sendJSON(req, res, 200, { ok: true }, { 'Set-Cookie': endCookie(req) }); }

  if (p === '/api/admin/password' && m === 'POST') {
    const b = await readJSON(req);
    if (!verifyPassword(String(b.current || ''), adminHash())) return fail(req, res, 401, '현재 비밀번호가 맞지 않습니다.');
    if (!validPassword(b.next)) return fail(req, res, 400, '새 비밀번호는 8자 이상이어야 합니다.');
    writeData('admin', { passwordHash: hashPassword(b.next), createdAt: new Date().toISOString() });
    for (const k of sessions.keys()) if (k !== tok) sessions.delete(k);
    return sendJSON(req, res, 200, { ok: true });
  }

  if (p === '/api/admin/reviews') {
    if (m === 'GET') return sendJSON(req, res, 200, { ok: true, items: readData('reviews', []) });
    if (m === 'PUT') { const b = await readJSON(req); const items = sanitizeReviews(b.items, readData('reviews', [])); writeData('reviews', items); cleanupUploads(items, readData('settings', {})); return sendJSON(req, res, 200, { ok: true, items }); }
  }
  if (p === '/api/admin/services') {
    if (m === 'GET') return sendJSON(req, res, 200, { ok: true, items: readData('services', []) });
    if (m === 'PUT') { const b = await readJSON(req); const items = sanitizeServices(b.items, readData('services', [])); writeData('services', items); return sendJSON(req, res, 200, { ok: true, items }); }
  }
  if (p === '/api/admin/settings') {
    if (m === 'GET') return sendJSON(req, res, 200, { ok: true, item: readData('settings', {}) });
    if (m === 'PUT') { const b = await readJSON(req); const item = sanitizeSettings(b.item || {}, readData('settings', {})); writeData('settings', item); return sendJSON(req, res, 200, { ok: true, item }); }
  }
  if (p === '/api/admin/inquiries' && m === 'GET') return sendJSON(req, res, 200, { ok: true, items: readData('inquiries', []) });
  if (p === '/api/admin/inquiries.csv' && m === 'GET') {
    return send(req, res, 200, inquiriesCsv(readData('inquiries', [])), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="echo-chamber-inquiries-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  }
  const mq = p.match(/^\/api\/admin\/inquiries\/(q-[a-f0-9]{12})$/);
  if (mq) {
    const list = readData('inquiries', []); const idx = list.findIndex((q) => q.id === mq[1]);
    if (idx < 0) return fail(req, res, 404, '없는 신청입니다.');
    if (m === 'PATCH') { const b = await readJSON(req); if (!STATUSES.includes(b.status)) return fail(req, res, 400, '상태 값이 올바르지 않습니다.'); list[idx] = Object.assign({}, list[idx], { status: b.status }); writeData('inquiries', list); return sendJSON(req, res, 200, { ok: true, item: list[idx] }); }
    if (m === 'DELETE') { list.splice(idx, 1); writeData('inquiries', list); return sendJSON(req, res, 200, { ok: true }); }
  }
  if (p === '/api/admin/upload' && m === 'POST') {
    const buf = await readBody(req, MAX_UPLOAD);
    const ext = sniffImage(buf);
    if (!ext) return fail(req, res, 415, 'JPG, PNG, WEBP 이미지만 올릴 수 있습니다.');
    const name = crypto.randomBytes(12).toString('hex') + ext;
    fs.writeFileSync(path.join(UPLOADS, name), buf);
    return sendJSON(req, res, 200, { ok: true, url: '/uploads/' + name });
  }
  return fail(req, res, 404, '없는 주소입니다.');
}

// ---------- 정적 파일 ----------
function safeFile(baseDir, rel) {
  let dec;
  try { dec = decodeURIComponent(rel); } catch { return null; }
  if (dec.includes('\0') || dec.includes('\\')) return null;
  const parts = dec.split('/').filter(Boolean);
  if (parts.some((s) => s === '..' || s.startsWith('.'))) return null;
  const full = path.resolve(baseDir, ...parts);
  if (!full.startsWith(baseDir + path.sep)) return null;
  try { return fs.statSync(full).isFile() ? full : null; } catch { return null; }
}
function serveFile(req, res, file, cache) {
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext];
  if (!type) return notFound(req, res);
  send(req, res, 200, fs.readFileSync(file), { 'Content-Type': type, 'Cache-Control': cache });
}
function notFound(req, res) {
  const tpl = fs.readFileSync(path.join(ROOT, '404.template.html'), 'utf8');
  send(req, res, 404, renderNotFound(tpl, loadSite()), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
}

function sitemap() {
  let last = new Date().toISOString().slice(0, 10);
  try { last = new Date(Math.max(...['settings', 'services', 'reviews', 'content'].map((n) => fs.statSync(dataPath(n)).mtimeMs))).toISOString().slice(0, 10); } catch { /* 기본값 */ }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE_URL}/</loc><lastmod>${last}</lastmod><priority>1.0</priority></url>\n</urlset>\n`;
}

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  if (p.startsWith('/api/')) return handleApi(req, res, url);
  if (!['GET', 'HEAD'].includes(req.method)) return send(req, res, 405, 'Method Not Allowed', { 'Content-Type': MIME['.txt'], Allow: 'GET, HEAD' });

  if (p === '/' || p === '/index.html') {
    const html = renderIndex(fs.readFileSync(path.join(ROOT, 'index.template.html'), 'utf8'), loadSite(), SITE_URL).replace('__FORMTOKEN__', makeFormToken());
    return send(req, res, 200, html, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  }
  if (p === '/robots.txt') return send(req, res, 200, `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, { 'Content-Type': MIME['.txt'], 'Cache-Control': 'no-cache' });
  if (p === '/llms.txt') return send(req, res, 200, renderLlmsTxt(loadSite(), SITE_URL), { 'Content-Type': MIME['.txt'], 'Cache-Control': 'no-cache' });
  if (p === '/sitemap.xml') return send(req, res, 200, sitemap(), { 'Content-Type': MIME['.xml'], 'Cache-Control': 'no-cache' });
  if (p === '/favicon.ico') return send(req, res, 204, '', {});
  if (p === '/admin' || p === '/admin/') return send(req, res, 200, fs.readFileSync(path.join(ROOT, 'admin', 'index.html')), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  if (p.startsWith('/admin/')) { const f = safeFile(path.join(ROOT, 'admin'), p.slice(7)); if (f && f !== path.join(ROOT, 'admin', 'index.html')) return serveFile(req, res, f, 'no-cache'); return notFound(req, res); }
  if (p.startsWith('/assets/')) { const f = safeFile(path.join(ROOT, 'assets'), p.slice(8)); return f ? serveFile(req, res, f, p.startsWith('/assets/fonts/') ? 'public, max-age=2592000' : 'public, max-age=300') : notFound(req, res); }
  if (p.startsWith('/uploads/')) { const f = safeFile(UPLOADS, p.slice(9)); return f ? serveFile(req, res, f, 'public, max-age=604800, immutable') : notFound(req, res); }
  return notFound(req, res);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    const status = e.status || 500;
    if (status === 500) console.error('서버 오류', e);
    if (res.headersSent) return res.end();
    if ((req.url || '').startsWith('/api/')) return fail(req, res, status, status === 500 ? '서버에서 문제가 생겼습니다.' : e.message);
    send(req, res, status, status === 500 ? '서버 오류' : e.message, { 'Content-Type': MIME['.txt'] });
  });
});
server.requestTimeout = 30000;
server.listen(PORT, HOST, () => {
  console.log(`echo-chamber 사이트 서버 실행 중: http://${HOST}:${PORT}  (어드민: /admin)`);
  if (!adminHash()) console.log('어드민 비밀번호가 아직 없습니다. /admin 에 접속해 처음 비밀번호를 만들어 주세요.');
});
