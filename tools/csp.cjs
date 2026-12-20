// index.html·guide.html 안의 <script> 블록 해시로 보안 정책(CSP)을 다시 만든다.
// 스크립트를 고친 뒤에는 꼭 실행: node tools/csp.cjs  (두 파일 모두 갱신)
// (해시가 안 맞으면 브라우저가 스크립트를 막아서 화면이 안 떠요)
const fs = require('fs'), crypto = require('crypto'), path = require('path');
for (const name of ['index.html', 'guide.html']) {
const P = path.join(__dirname, '..', name);
if (!fs.existsSync(P)) continue;
let s = fs.readFileSync(P, 'utf8');
const hashes = [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
if (!hashes.length) throw new Error('인라인 스크립트를 못 찾음');
const policy = name === 'guide.html' ? [
  // 안내서: 서버에 아무것도 보내지 않는다
  "default-src 'self'", `script-src ${hashes.join(' ')}`,
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net", "font-src 'self' data: https:", "img-src 'self' data:",
  "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'", "worker-src 'none'", "manifest-src 'none'"
].join('; ') : [
  "default-src 'self'",
  `script-src ${hashes.join(' ')} https://www.gstatic.com/firebasejs/13.5.1/`,
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src 'self' data: https:",
  "img-src 'self' data: blob:",
  // Firebase: 실시간 DB(싱가포르)·익명 로그인 · 127.0.0.1 은 자동 시험용 에뮬레이터
  "connect-src 'self' https://*.firebasedatabase.app wss://*.firebasedatabase.app https://*.firebaseio.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com http://127.0.0.1:9000 ws://127.0.0.1:9000 http://127.0.0.1:9099",
  // 전광판: 유튜브 영상(쿠키 없는 주소)만 넣을 수 있게
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src https://www.youtube-nocookie.com https://www.youtube.com", "worker-src 'none'", "manifest-src 'none'"
].join('; ');
const re = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/;
if (!re.test(s)) throw new Error('CSP meta 태그가 없음');
s = s.replace(re, `$1${policy}$2`);
fs.writeFileSync(P, s);
console.log('CSP 갱신:', name, '인라인 스크립트', hashes.length, '개');
}
