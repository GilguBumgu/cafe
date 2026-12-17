// 꽃이 가는 카페 · Firebase 연동 자동 시험 (DESIGN.md 9장)
// 준비: firebase emulators:start --only auth,database  +  이 폴더 위에서 정적 서버(127.0.0.1:8080)
// 실행: node test/e2e.cjs     (gstatic이 막힌 환경이면 SDK_DIR=묶은 SDK 폴더)
const H = require('./harness.cjs');
const results = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 10000, what = '') {
  const t = Date.now(); let last;
  while (Date.now() - t < ms) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await sleep(150); }
  throw new Error('시간 초과: ' + what + (last instanceof Error ? ' · ' + last.message : ''));
}
async function test(name, fn) {
  const t = Date.now();
  try { await fn(); results.push([name, '통과', ((Date.now() - t) / 1000).toFixed(1) + 's']); }
  catch (e) { results.push([name, '실패', e.message.split('\n')[0]]); }
}
const click = (p, sel) => p.locator(sel).first().click();
const text = (p, sel) => p.locator(sel).first().textContent();

(async () => {
  const browser = await H.launch();
  const room = H.newRoom();
  const L = r => H.link(room, r);
  const orders = async () => Object.values((await H.db(`rooms/${room}/orders`)) || {});
  const order = id => H.db(`rooms/${room}/orders/${id}`);
  const latest = async kiosk => (await orders()).filter(o => o.kiosk === kiosk).sort((a, b) => b.createdAt - a.createdAt)[0];

  // 기기 9대 (컨텍스트 9개)
  let C = await H.device(browser, 'counter', L('counter'));
  await C.page.waitForSelector('text=기기 0대 연결됨', { timeout: 20000 });
  const D = {};
  for (const r of ['kiosk-1', 'kiosk-2', 'bar-1', 'bar-2', 'bar-3', 'flower-1', 'flower-2', 'board'])
    D[r] = await H.device(browser, r, L(r));
  const K1 = D['kiosk-1'].page, K2 = D['kiosk-2'].page;
  await test('기기 9대 연결 표시 (devices + onDisconnect)', async () => {
    await C.page.waitForSelector('text=기기 8대 연결됨', { timeout: 20000 });
  });

  async function cafeOrder(k, kid, ids) {
    await click(k, '[data-act=k-kind][data-kind=cafe]');
    for (const id of ids) await click(k, `[data-act=k-add][data-id=${id}]`);
    await click(k, '[data-act=k-go][data-s=confirm]');
    await click(k, '[data-act=k-order]');
    await k.waitForSelector('.pay-box .say');
    return until(async () => { const o = await latest(kid); return o && o.status === 'pending' && Date.now() - o.createdAt < 8000 && o; }, 8000, '주문 저장');
  }
  async function flowerOrder(k, kid, { opt = 'f1', qty = 1, way = 'pickup', sid, name, submit = true }) {
    await click(k, '[data-act=k-kind][data-kind=flower]');
    await click(k, `[data-act=k-fopt][data-id=${opt}]`);
    for (let i = 1; i < qty; i++) await click(k, '[data-act=k-fq][data-d="1"]');
    await click(k, `[data-act=k-fway][data-v=${way}]`);
    await click(k, '[data-act=k-next][data-from=fopt]');
    if (way === 'deliver') {
      // sid: '1203' = 1학년 2반 3번, '12' = 1학년 2반 (번호 모름)
      await click(k, `[data-act=k-sg][data-v="${sid[0]}"]`);
      await click(k, `[data-act=k-sc][data-v="${sid[1]}"]`);
      if (sid.length > 2) await k.fill('#sn', String(+sid.slice(2)));
      await k.fill('#rname', name);
      await click(k, '#whoNext');
      await click(k, '[data-act=k-anon][data-v="1"]');
      await click(k, '#fromNext');
    }
    await k.waitForSelector('[data-act=k-order]');
    if (!submit) return;
    await click(k, '[data-act=k-order]');
    return until(async () => { const o = await latest(kid); return o && o.status === 'pending' && o; }, 8000, '꽃 주문 저장');
  }
  async function pay(id) {
    await C.page.locator(`[data-act=c-pay][data-id="${id}"]`).click({ timeout: 8000 });
    return until(async () => { const o = await order(id); return o && o.no && o; }, 8000, '번호 매기기');
  }
  const setStock = async n => {
    await click(C.page, '[data-act=c-tab][data-k=settings]');
    await C.page.fill('input[data-in=stock]', String(n));
    await C.page.locator('input[data-in=stock]').blur();
    await until(async () => (await H.db(`rooms/${room}/settings/flowerStock`)) === n, 5000, '재고 설정');
    await click(C.page, '[data-act=c-tab][data-k=pay]');
  };

  await test('꽃 재고 3송이 · 키오스크 두 대가 동시에 2송이씩 → 한 건만 받음', async () => {
    await setStock(3);
    await K1.waitForFunction(() => document.body.innerText.includes('남은 꽃 3송이'));
    await K2.waitForFunction(() => document.body.innerText.includes('남은 꽃 3송이'));
    await flowerOrder(K1, 'kiosk-1', { qty: 2, submit: false });
    await flowerOrder(K2, 'kiosk-2', { qty: 2, submit: false });
    await Promise.all([click(K1, '[data-act=k-order]'), click(K2, '[data-act=k-order]')]);
    await sleep(2500);
    const fl = (await orders()).filter(o => o.kind === 'flower');
    if (fl.length !== 1) throw new Error('꽃 주문 ' + fl.length + '건 저장됨');
    if ((await H.db(`rooms/${room}/stockUsed`)) !== 2) throw new Error('stockUsed가 2가 아님');
    const loser = fl[0].kiosk === 'kiosk-1' ? K2 : K1, winner = fl[0].kiosk === 'kiosk-1' ? K1 : K2;
    await loser.waitForFunction(() => document.querySelector('#toast').textContent.includes('남은 꽃이 모자라요'), null, { timeout: 4000 });
    // 이긴 쪽이 취소하면 잡아 둔 송이가 돌아와야 한다
    await click(winner, '[data-act=k-cancel]');
    await until(async () => (await H.db(`rooms/${room}/stockUsed`)) === 0 && (await order(fl[0].id)).status === 'cancel', 6000, '취소 후 재고 반환');
    await click(loser, '[data-act=k-home]');
    await setStock(70);
  });

  await test('카페 주문 → 결제 → 번호 1 → 제조 1·2·3 완료 → 전광판 호출 → 수령 완료', async () => {
    const o = await cafeOrder(K1, 'kiosk-1', ['tea', 'choco', 'ade']);
    const p = await pay(o.id);
    if (p.no !== 1) throw new Error('번호가 ' + p.no);
    await K1.waitForFunction(() => document.querySelector('.done-no')?.textContent.trim() === '1', null, { timeout: 6000 });
    for (const b of [1, 2, 3]) {
      const pg = D['bar-' + b].page;
      await pg.locator(`[data-act=b-done][data-id="${o.id}"][data-v="1"]`).click({ timeout: 8000 });
    }
    await until(async () => (await order(o.id)).status === 'ready', 6000, 'ready');
    const B = D.board.page;
    await B.waitForFunction(() => [...document.querySelectorAll('.bs-prev .bd-ready span')].some(s => s.textContent === '1'), null, { timeout: 6000 });
    await B.waitForFunction(() => document.querySelector('#toast').textContent.includes('1번 고객님'), null, { timeout: 6000 });
    await D['bar-1'].page.locator(`[data-act=b-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'done', 6000, '수령 완료');
  });

  await test('쿠키만 주문 → 결제하자마자 준비 완료', async () => {
    const o = await cafeOrder(K2, 'kiosk-2', ['cookie1']);
    const p = await pay(o.id);
    if (p.status !== 'ready' || p.no !== 2) throw new Error(`상태 ${p.status}, 번호 ${p.no}`);
    await D.board.page.waitForFunction(() => [...document.querySelectorAll('.bs-prev .bd-ready span')].some(s => s.textContent === '2'), null, { timeout: 6000 });
    await D['bar-1'].page.locator(`[data-act=b-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
  });

  await test('꽃 직접 가져가기 2송이 → 101 → 포장 완료 → 가져감 (손편지 확인 팝업)', async () => {
    const o = await flowerOrder(K1, 'kiosk-1', { opt: 'f2', qty: 2 });
    const p = await pay(o.id);
    if (p.no !== 101 || p.status !== 'prep') throw new Error(`번호 ${p.no} 상태 ${p.status}`);
    const F = D['flower-1'].page;
    await F.locator(`[data-act=f-ready][data-id="${o.id}"]`).click({ timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'ready', 5000, '포장 완료');
    await F.locator(`[data-act=f-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
    await F.locator(`[data-act=f-pick-ok][data-id="${o.id}"]`).click({ timeout: 4000 });   // 손편지 확인 팝업
    await until(async () => (await order(o.id)).status === 'done', 5000, '가져감');
    if ((await H.db(`rooms/${room}/stockUsed`)) !== 2) throw new Error('stockUsed 어긋남');
  });

  let dOff;
  await test('꽃 대신 전해 주기 → 번호표 없이 안내 + 알림 QR → 배달 시작 → 경로 → 전달 완료 → 손님 폰 알림', async () => {
    const flowerSeq0 = await H.db(`rooms/${room}/seq/flower`);
    const o = await flowerOrder(K2, 'kiosk-2', { way: 'deliver', sid: '1203', name: '이하늘' });
    const p = await pay(o.id);
    if (p.no !== 301 || typeof p.round !== 'number') throw new Error(`번호 ${p.no} 회차 ${p.round}`);
    if ((await H.db(`rooms/${room}/seq/flower`)) !== flowerSeq0) throw new Error('배달 주문이 꽃 번호표 묶음을 씀');
    // 키오스크: 큰 번호 대신 '안전하게 배달해 드릴게요' + QR
    await K2.waitForFunction(() => document.body.innerText.includes('안전하게 배달해 드릴게요') && !document.querySelector('.done-no') && document.querySelector('.trk .qr svg'), null, { timeout: 6000 });
    if (!p.track) throw new Error('알림 토큰 없음');
    const tr = await H.db('track/' + p.track);
    if (!tr || tr.status !== 'prep' || JSON.stringify(tr).includes('1203') || JSON.stringify(tr).includes('이하늘')) throw new Error('알림 사본 이상 ' + JSON.stringify(tr));
    // 손님 폰 (QR 링크)
    const G = await H.device(browser, 'guest-phone', H.BASE + '?track=' + p.track + '&emu=1', { viewport: { width: 390, height: 800 } });
    await G.page.waitForFunction(() => document.body.innerText.includes('안전하게 배달해 드릴게요'), null, { timeout: 10000 });
    await click(K2, '[data-act=k-home]');
    dOff = await flowerOrder(K1, 'kiosk-1', { way: 'deliver', sid: '12', name: '정민준' });   // 번호 없이
    { const v = await order(dOff.id); if (v.flower.grade !== 1 || v.flower.cls !== 2 || v.flower.sid) throw new Error('번호 없는 주문 저장 이상 ' + JSON.stringify(v.flower)); }
    await pay(dOff.id);
    await click(K1, '[data-act=k-home]');
    const F = D['flower-1'].page;
    for (const id of [o.id, dOff.id]) await F.locator(`[data-act=f-gsel][data-ids*="${id}"]`).click({ timeout: 6000 });
    await click(F, '[data-act=f-go]');
    await until(async () => (await order(o.id)).status === 'going' && (await order(dOff.id)).status === 'going', 5000, '배달 시작');
    await G.page.waitForFunction(() => document.body.innerText.includes('배달하러 가고 있어요'), null, { timeout: 6000 });
    await F.waitForSelector('.rt-map', { timeout: 4000 });
    await F.waitForFunction(() => document.body.innerText.includes('1학년 2반 정민준') && document.body.innerText.includes('1203 이하늘'), null, { timeout: 4000 });
    await F.locator(`[data-act=f-done][data-ids*="${o.id}"]`).click({ timeout: 4000 });
    await until(async () => (await order(o.id)).status === 'done', 5000, '전달 완료');
    await G.page.waitForFunction(() => document.body.innerText.includes('꽃이 전해졌어요') && document.title.includes('전달 완료'), null, { timeout: 6000 });
    await G.ctx.close();
  });

  await test('제조 화면 이름이 음료 이름으로 표시', async () => {
    for (const [r, t] of [['bar-1', '아이스티·아망추 제조'], ['bar-2', '초코라떼 제조'], ['bar-3', '청포도 에이드 제조']]) {
      const h = await text(D[r].page, '.s-top h1');
      if (h.trim() !== t) throw new Error(`${r}: ${h}`);
    }
  });

  await test('배달 폰 오프라인 → 전달 완료 → (15초 경고 줄) → 온라인 → 반영', async () => {
    const Fd = D['flower-1'], F = Fd.page;
    H.offline.add('flower-1');   // 일부러 끊은 동안 브라우저가 찍는 네트워크 로그는 앱 오류가 아님
    await Fd.ctx.setOffline(true);
    await F.waitForFunction(() => document.querySelector('#net')?.textContent.includes('끊김'), null, { timeout: 15000 });
    await F.locator(`[data-act=f-done][data-ids*="${dOff.id}"]`).click({ timeout: 4000 });
    // 화면에는 바로 반영 (전달 완료 버튼이 사라짐)
    await F.waitForFunction(id => !document.querySelector(`[data-act=f-done][data-ids*="${id}"]`), dOff.id, { timeout: 3000 });
    await F.waitForFunction(() => document.querySelector('#net')?.textContent.includes('다시 연결되면 보내요'), null, { timeout: 3000 });
    await sleep(1500);
    if ((await order(dOff.id)).status !== 'going') throw new Error('오프라인인데 서버에 반영됨');
    await F.waitForSelector('#fbwarn', { timeout: 20000 });
    await Fd.ctx.setOffline(false);
    await sleep(500); H.offline.delete('flower-1');
    await until(async () => (await order(dOff.id)).status === 'done', 20000, '온라인 뒤 반영');
    await F.waitForFunction(() => !document.querySelector('#fbwarn'), null, { timeout: 5000 });
  });

  await test('주문 거절 → 키오스크에 이유 표시', async () => {
    const o = await cafeOrder(K2, 'kiosk-2', ['mango']);
    await C.page.locator(`[data-act=c-rej][data-id="${o.id}"]`).click({ timeout: 6000 });
    await C.page.locator(`[data-act=c-reject][data-id="${o.id}"][data-w="현금이 부족해요"]`).click();
    await K2.waitForFunction(() => document.querySelector('.say')?.textContent.includes('현금이 부족해요'), null, { timeout: 6000 });
    const v = await order(o.id);
    if (v.status !== 'cancel' || v.rejectWhy !== '현금이 부족해요') throw new Error('서버 상태 ' + v.status);
  });

  await test('같은 주문 결제 버튼 빠르게 두 번 → 번호 하나만', async () => {
    const before = await H.db(`rooms/${room}/seq/cafe`);
    const o = await cafeOrder(K1, 'kiosk-1', ['cookie2']);
    await C.page.locator(`[data-act=c-pay][data-id="${o.id}"]`).waitFor({ timeout: 6000 });
    await C.page.evaluate(id => { const b = document.querySelector(`[data-act=c-pay][data-id="${id}"]`); b.click(); b.click(); setTimeout(() => b.click(), 30); }, o.id);
    await until(async () => (await order(o.id)).no, 6000, '번호');
    await sleep(1500);
    const after = await H.db(`rooms/${room}/seq/cafe`), v = await order(o.id);
    if (after !== before + 1 || v.no !== after) throw new Error(`seq ${before}→${after}, 번호 ${v.no}`);
  });

  await test('계산대 페이지 닫았다가 다른 컨텍스트에서 다시 열기 → 주문 그대로', async () => {
    const pendingO = await cafeOrder(K2, 'kiosk-2', ['tea']);   // 결제 대기 하나 남겨 두기
    const n = (await orders()).length, seq0 = await H.db(`rooms/${room}/seq/cafe`);
    await C.ctx.close();
    await until(async () => (await H.db(`rooms/${room}/devices/counter/online`)) === false, 8000, '계산대 끊김 표시');
    C = await H.device(browser, 'counter-2', L('counter'));
    await C.page.locator(`[data-act=c-pay][data-id="${pendingO.id}"]`).waitFor({ timeout: 15000 });
    await click(C.page, '[data-act=c-tab][data-k=orders]');
    const chip = await text(C.page, '[data-act=h-st][data-k=all]');
    if (!chip.includes(String(n))) throw new Error(`전체 주문 칩 "${chip}" ≠ ${n}`);
    await click(C.page, '[data-act=c-tab][data-k=pay]');
    const p = await pay(pendingO.id);
    if (p.no !== seq0 + 1) throw new Error(`이어 쓴 번호 ${p.no} (기대 ${seq0 + 1})`);
  });

  await test('메시지 보내기 → 받는 화면 팝업', async () => {
    const B2 = D['bar-2'].page;
    await click(B2, '[data-act=m-open]');
    await click(B2, '[data-act=m-to][data-to=counter]');
    await click(B2, '[data-act=m-quick][data-t="얼음이 부족해요"]');
    await C.page.waitForFunction(() => document.querySelector('.msg-pop')?.textContent.includes('얼음이 부족해요'), null, { timeout: 6000 });
    const F2 = D['flower-2'].page;   // 나에게 온 게 아니면 팝업이 뜨지 않아야 한다
    await sleep(800);
    if (await F2.locator('.msg-pop').count()) throw new Error('다른 기기에도 팝업이 뜸');
  });

  await test('키오스크 실시간 화면(presence) · 계산대에 표시', async () => {
    await K1.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 8000 });   // 완료 화면이면 5초 뒤 시작 화면
    await click(K1, '[data-act=k-kind][data-kind=cafe]');
    await C.page.waitForFunction(() => document.body.innerText.includes('메뉴 고르는 중'), null, { timeout: 8000 });
    await click(K1, '[data-act=k-home]');
  });

  await test('계산대 → 손님 키오스크 처음 화면으로 (메뉴 화면 · 결제 대기는 주문 취소)', async () => {
    await click(K1, '[data-act=k-kind][data-kind=cafe]');
    await click(K1, '[data-act=k-add][data-id=choco]');
    await C.page.locator('[data-act=c-khome][data-to=kiosk-1]').click({ timeout: 8000 });
    await K1.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 6000 });
    const o = await cafeOrder(K1, 'kiosk-1', ['choco']);
    await C.page.waitForFunction(() => [...document.querySelectorAll('[data-act=c-khome][data-to=kiosk-1]')].some(b => b.textContent.includes('주문 취소')), null, { timeout: 8000 });
    await click(C.page, '[data-act=c-khome][data-to=kiosk-1]');
    await K1.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'cancel', 6000, '결제 대기 주문 취소');
    if (await K2.locator('[data-act=k-kind]').count() === 0 && (await K2.locator('.k-main').count()) === 0) throw new Error('키오스크 2 화면 이상');
  });

  await test('초기화(비밀번호) → 주문·메시지·번호·재고 비움, 설정은 남음', async () => {
    await click(C.page, '[data-act=c-tab][data-k=settings]');
    await C.page.fill('#pin', '0000'); await click(C.page, '[data-act=c-reset]');
    await until(async () => { const r = await H.db(`rooms/${room}`); return r && !r.orders && !r.msgs && r.seq.cafe === 0 && r.seq.flower === 0 && r.stockUsed === 0 && r.meta.resetAt > 0 && r.settings.flowerStock === 70; }, 6000, '초기화');
    await click(C.page, '[data-act=c-tab][data-k=pay]');
    await C.page.waitForFunction(() => document.body.innerText.includes('결제를 기다리는 주문이 없어요'), null, { timeout: 4000 });
    const o = await cafeOrder(K2, 'kiosk-2', ['ade']);
    if ((await pay(o.id)).no !== 1) throw new Error('초기화 뒤 번호가 1이 아님');
  });

  await test('마감 뒤에만 기록 지우기 · 비밀번호 확인 → 서버에서 방 삭제, 다른 기기 안내', async () => {
    await click(C.page, '[data-act=c-tab][data-k=sales]');
    const tokens = (await orders()).map(o => o.track).filter(Boolean);
    if (await C.page.locator('[data-act=c-wipe]').count()) throw new Error('마감 전에 버튼이 보임');
    await click(C.page, '[data-act=c-closeask]'); await click(C.page, '[data-act=c-close]');
    await C.page.locator('[data-act=c-wipe]').waitFor({ timeout: 5000 });
    await C.page.fill('#wpin', '1234'); await click(C.page, '[data-act=c-wipe]');
    await C.page.waitForFunction(() => document.querySelector('#toast').textContent.includes('비밀번호가 달라요'));
    if (!(await H.db(`rooms/${room}/meta`))) throw new Error('틀린 비밀번호로 지워짐');
    await C.page.fill('#wpin', '0000'); await click(C.page, '[data-act=c-wipe]');
    await C.page.waitForSelector('text=기록을 모두 지웠어요', { timeout: 8000 });
    await K1.waitForSelector('text=이 방의 기록이 지워졌어요', { timeout: 8000 });
    await D.board.page.waitForSelector('text=이 방의 기록이 지워졌어요', { timeout: 8000 });
    await sleep(1000);
    const left = await H.db(`rooms/${room}`);
    const keys = left ? Object.keys(left) : [];
    if (keys.some(k => k !== 'devices')) throw new Error('남은 데이터: ' + keys.join(','));
    for (const t of tokens) if (await H.db('track/' + t)) throw new Error('이 방의 배달 알림 사본이 남음');
  });

  await test('미리보기(#demo)가 예전처럼 동작 (Firebase 안 씀)', async () => {
    const d = await H.device(browser, 'demo', null);
    const fbReq = []; d.page.on('request', r => { if (r.url().includes('firebasejs')) fbReq.push(r.url()); });
    await d.page.goto(H.BASE + '#demo');
    await d.page.waitForSelector('#demobar button');
    await click(d.page, '[data-act=d-sample]');
    await d.page.waitForFunction(() => document.querySelector('#toast').textContent.includes('샘플 주문 12건'));
    await click(d.page, '[data-act=d-role][data-r=counter]');
    await click(d.page, '[data-act=c-pay]');
    await d.page.waitForSelector('.hand', { timeout: 3000 });
    await click(d.page, '[data-act=d-role][data-r=kiosk-1]');
    await click(d.page, '[data-act=k-kind][data-kind=cafe]');
    await click(d.page, '[data-act=d-role][data-r=counter]');
    await click(d.page, '[data-act=c-khome][data-to=kiosk-1]');
    await click(d.page, '[data-act=d-role][data-r=kiosk-1]');
    await d.page.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 3000 });
    if (fbReq.length) throw new Error('미리보기에서 Firebase를 불렀음');
    await d.ctx.close();
  });

  await test('같은 브라우저 연습 모드(?local=1)가 예전처럼 동작', async () => {
    const ctxD = await H.device(browser, 'local-counter', null);
    const fbReq = []; ctxD.ctx.on('request', r => { if (r.url().includes('firebasejs')) fbReq.push(r.url()); });
    const lr = H.newRoom();
    await ctxD.page.goto(H.link(lr, 'counter', '&local=1'));
    const kp = await ctxD.ctx.newPage();
    kp.on('pageerror', e => H.errors.push('[local-kiosk] ' + e.message));
    kp.on('console', m => { if (m.type() === 'error') H.errors.push('[local-kiosk] ' + m.text()); });
    await kp.goto(H.link(lr, 'kiosk-1', '&local=1'));
    await kp.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 8000 });
    await click(kp, '[data-act=k-kind][data-kind=cafe]');
    await click(kp, '[data-act=k-add][data-id=cookie1]');
    await click(kp, '[data-act=k-go][data-s=confirm]');
    await click(kp, '[data-act=k-order]');
    await click(ctxD.page, '[data-act=c-pay]');
    await kp.waitForFunction(() => document.querySelector('.done-no')?.textContent.trim() === '1', null, { timeout: 6000 });
    if (fbReq.length) throw new Error('연습 모드에서 Firebase를 불렀음');
    await ctxD.ctx.close();
  });

  results.push(['콘솔 오류 없음 (모든 기기)', H.errors.length ? '실패' : '통과', H.errors.length ? H.errors.slice(0, 5).join(' | ') : '0건']);
  await browser.close();
  const w = Math.max(...results.map(r => r[0].length));
  console.log('\n항목'.padEnd(w + 2) + ' | 결과 | 비고');
  results.forEach(([n, ok, note]) => console.log(n.padEnd(w) + ' | ' + ok + ' | ' + note));
  require('fs').writeFileSync(__dirname + '/result.json', JSON.stringify(results, null, 1));
  process.exit(results.some(r => r[1] !== '통과') ? 1 : 0);
})().catch(e => { console.error('시험 도구 오류', e); process.exit(2); });
