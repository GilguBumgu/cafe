// 시험 공용 도구: 브라우저 컨텍스트(기기) 만들기, CDN 대체, 콘솔 오류 모으기
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8080/index.html';
const SDK_DIR = process.env.SDK_DIR || '';   // 인터넷(gstatic)이 막힌 곳에서만: 로컬로 묶은 SDK 폴더
const QR_JS = process.env.QR_JS || '';
const NS = 'demo-gaon-kiosk-default-rtdb';
// 꽃 주문 쉬는 시간(10:40~11:00, 11:55~)에 돌려도 결과가 같게, 시험 시계를 저녁 8시쯤으로 맞춘다
{ let d = 20 - new Date().getUTCHours(); if (d > 14) d -= 24; process.env.TZ = `Etc/GMT${d > 0 ? '-' : '+'}${Math.abs(d)}`; }
const errors = [], offline = new Set();
async function launch() { return chromium.launch(); }
async function device(browser, name, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 860 } });
  if (SDK_DIR) await ctx.route('https://www.gstatic.com/firebasejs/**', r => {
    const f = path.join(SDK_DIR, path.basename(new URL(r.request().url()).pathname));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) });
  });
  // 폰트·QR CDN이 막힌 환경이면 대체 (화면 동작과 무관)
  await ctx.route('https://cdn.jsdelivr.net/**', r => {
    const u = r.request().url();
    if (u.includes('qrcode') && QR_JS) return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(QR_JS) });
    if (u.endsWith('.css')) return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return r.fulfill({ status: 200, body: '' });
  });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() !== 'error') return; if (offline.has(name) && /ERR_INTERNET_DISCONNECTED/.test(m.text())) return; errors.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', e => errors.push(`[${name}] pageerror ${e.message}`));
  if (url) await page.goto(url);
  return { ctx, page, name };
}
const link = (room, role, extra = '&emu=1') => `${BASE}?room=${room}&role=${role}${extra}`;
async function db(p) {   // 에뮬레이터 관리자 읽기 (규칙 무시)
  const r = await fetch(`http://127.0.0.1:9000/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } });
  return r.json();
}
function newRoom() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 8; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
// 바깥 사람: 익명 로그인만 한 사용자 (방 코드를 모름). 규칙이 막는지 REST로 확인
async function outsider() {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
  const j = await r.json(); if (!j.idToken) throw new Error('익명 로그인 실패');
  const call = async (method, p, body) => {
    const res = await fetch(`http://127.0.0.1:9000/${p}.json?ns=${NS}&auth=${j.idToken}`, { method, headers: { 'content-type': 'application/json' },   // Bearer 머리글은 에뮬레이터가 관리자로 봐서 auth= 로 보냄
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => null) };
  };
  return { uid: j.localId, get: p => call('GET', p), put: (p, b) => call('PUT', p, b), del: p => call('DELETE', p) };
}
module.exports = { launch, device, link, db, newRoom, outsider, errors, offline, BASE };
