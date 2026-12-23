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
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;   // 하나만 돌리기: ONLY=계좌이체 node test/e2e.cjs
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

  // 기기 8대 (컨텍스트 8개 · 전광판 없음, 번호는 직원이 직접 부름). 5분 다시 부르기는 시험에서 6초 (계산대가 보냄)
  let C = await H.device(browser, 'counter', L('counter') + '&recallsec=6');
  await C.page.waitForSelector('text=기기 0대 연결됨', { timeout: 20000 });
  const D = {};
  for (const r of ['kiosk-1', 'kiosk-2', 'bar-1', 'bar-2', 'bar-3', 'flower-1', 'flower-2'])
    D[r] = await H.device(browser, r, L(r));
  const K1 = D['kiosk-1'].page, K2 = D['kiosk-2'].page;
  const callNo = pg => pg.evaluate(() => document.querySelector('#call.pcall.on .pc-tk b')?.textContent || '');
  const callOk = pg => pg.locator('#call.pcall.on [data-call-ok]').click({ timeout: 6000 });
  await test('기기 8대 연결 표시 (devices + onDisconnect)', async () => {
    await C.page.waitForSelector('text=기기 7대 연결됨', { timeout: 20000 });
  });
  await test('한 링크에 여러 대 접속 → 화면 공유 + 몇 대인지 표시 · 하나 닫으면 다시 줄어듦', async () => {
    const B2 = await H.device(browser, 'bar-1b', L('bar-1'));
    await B2.page.waitForSelector('#net', { timeout: 15000 });
    await D['bar-1'].page.waitForFunction(() => document.querySelector('#net').textContent.includes('이 화면 2대'), null, { timeout: 15000 });
    await C.page.waitForSelector('text=기기 8대 연결됨', { timeout: 15000 });
    await click(C.page, '[data-act=c-tab][data-k=devices]');
    await C.page.waitForFunction(() => [...document.querySelectorAll('.card.dev')].some(c => c.textContent.includes('연결됨 · 2대')), null, { timeout: 8000 });
    await click(C.page, '[data-act=c-tab][data-k=pay]');
    await B2.ctx.close();
    await C.page.waitForSelector('text=기기 7대 연결됨', { timeout: 15000 });
    await D['bar-1'].page.waitForFunction(() => !document.querySelector('#net').textContent.includes('2대'), null, { timeout: 15000 });
  });

  async function cafeOrder(k, kid, ids, way = 'cash') {
    await click(k, '[data-act=k-kind][data-kind=cafe]');
    for (const id of ids) {   // 'mango+' = 토핑 추가, 아망추·아이스초코는 토핑 창에서 고른다
      const base = id.replace('+', '');
      if (base === 'mango' || base === 'choco') {
        await click(k, `[data-act=k-addon][data-id=${base}]`);
        await click(k, `[data-act=k-addpick][data-id=${base}][data-add="${id.endsWith('+') ? 1 : 0}"]`);
      } else await click(k, `[data-act=k-add][data-id=${id}]`);
    }
    await click(k, '[data-act=k-go][data-s=confirm]');
    await click(k, '[data-act=k-order]');
    await click(k, `[data-act=k-place][data-v=${way}]`);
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
    await click(k, '[data-act=k-order]');
    await k.waitForSelector('[data-act=k-place]');
    if (!submit) return;
    await click(k, '[data-act=k-place][data-v=cash]');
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
    await Promise.all([click(K1, '[data-act=k-place][data-v=cash]'), click(K2, '[data-act=k-place][data-v=cash]')]);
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

  await test('카페 주문 (아이스초코 + 휘핑·초코시럽) → 결제 → 번호 1 → 제조 1·2·3 완료 → 마지막 완료 화면에 번호표·부를 말 → 6초 뒤 "다시 불러 주세요" → 수령 완료', async () => {
    const o = await cafeOrder(K1, 'kiosk-1', ['tea', 'choco+', 'ade']);
    if (o.total !== 1000 + 2000 + 1500) throw new Error('합계 ' + o.total);
    if (!o.items.some(l => l.menu === 'choco' && l.add)) throw new Error('토핑 저장 안 됨');
    const p = await pay(o.id);
    if (p.no !== 1) throw new Error('번호가 ' + p.no);
    await D['bar-2'].page.waitForFunction(() => document.body.innerText.includes('휘핑+초코시럽 추가'), null, { timeout: 6000 });
    await K1.waitForFunction(() => document.querySelector('.done-no')?.textContent.trim() === '1', null, { timeout: 6000 });
    for (const b of [1, 2, 3]) {
      const pg = D['bar-' + b].page;
      await pg.locator(`[data-act=b-done][data-id="${o.id}"][data-v="1"]`).click({ timeout: 8000 });
    }
    await until(async () => (await order(o.id)).status === 'ready', 6000, 'ready');
    // 마지막으로 완료를 누른 음료 화면(bar-3)에만 번호표 + 부를 말이 뜸. 키오스크·다른 제조 화면엔 안 뜸
    await D['bar-3'].page.waitForSelector('#call.pcall.on', { timeout: 6000 });
    if ((await callNo(D['bar-3'].page)) !== '1') throw new Error('번호표 ' + (await callNo(D['bar-3'].page)));
    const say = await D['bar-3'].page.innerText('#call .pc-say');
    if (!say.includes('1번 고객님, 주문하신 음료 나왔어요')) throw new Error('부를 말: ' + say);
    for (const r of ['bar-1', 'bar-2', 'kiosk-1']) if (await D[r].page.locator('#call.on').count()) throw new Error(r + '에도 호출 창이 뜸');
    await callOk(D['bar-3'].page);
    await D['bar-3'].page.waitForFunction(() => !document.querySelector('#call.on'), null, { timeout: 3000 });
    if (await D['bar-1'].page.locator('[data-act=recall]').count()) throw new Error('다시 호출 버튼이 남아 있음');
    // 시험에서는 6초 (실제 5분) 동안 안 가져가면 그 주문을 맡은 음료 화면 모두에 "다시 불러 주세요"
    await until(async () => ((await order(o.id)).calls || 0) >= 1, 25000, '자동 다시 부르기 알림');
    for (const b of [1, 2, 3]) await D['bar-' + b].page.waitForFunction(() => document.querySelector('#call.pcall.on .pc-t')?.textContent.includes('다시'), null, { timeout: 8000 });
    if (await K1.locator('#call.on').count()) throw new Error('키오스크에 호출 창이 뜸');
    await callOk(D['bar-1'].page);
    await D['bar-1'].page.locator(`[data-act=b-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'done', 6000, '수령 완료');
    for (const b of [2, 3]) await D['bar-' + b].page.waitForFunction(() => !document.querySelector('#call.on'), null, { timeout: 5000 });   // 받아 가면 다른 화면 창도 닫힘
  });

  await test('아망추 망고 추가 1 + 기본 1 → 3,500원 · 장바구니 두 줄 · 제조 화면 표시', async () => {
    await click(K2, '[data-act=k-kind][data-kind=cafe]');
    await click(K2, '[data-act=k-addon][data-id=mango]');
    await K2.waitForSelector('.addsheet img', { timeout: 3000 });
    await click(K2, '.as-box [data-act=k-addx]');
    if (await K2.locator('.addsheet').count()) throw new Error('토핑 창이 안 닫힘');
    await click(K2, '[data-act=k-home]');
    const o = await cafeOrder(K2, 'kiosk-2', ['mango+', 'mango']);
    if (o.total !== 3500 || o.items.length !== 2) throw new Error(`합계 ${o.total} 줄 ${o.items.length}`);
    const p = await pay(o.id);
    if (p.no !== 2) throw new Error('번호 ' + p.no);
    const B1 = D['bar-1'].page;
    await B1.waitForFunction(() => document.body.innerText.includes('망고 추가'), null, { timeout: 6000 });
    await B1.locator(`[data-act=b-done][data-id="${o.id}"][data-v="1"]`).click({ timeout: 6000 });
    await B1.waitForFunction(() => document.querySelector('#call.pcall.on .pc-tk b')?.textContent === '2', null, { timeout: 6000 });
    await callOk(B1);
    await B1.locator(`[data-act=b-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'done', 6000, '수령');
  });

  await test('꽃 직접 가져가기 + 손편지 2송이 → 음료와 이어진 번호 3 → 편지지 안내 → 꽃 화면에 번호표·부를 말 → 가져감', async () => {
    const o = await flowerOrder(K1, 'kiosk-1', { opt: 'f2', qty: 2 });
    if (o.total !== 4000) throw new Error('금액 ' + o.total);
    await C.page.waitForFunction(id => document.querySelector(`[data-act=c-pay][data-id="${id}"]`)?.textContent.includes('3번 번호표 + 편지지·봉투'), o.id, { timeout: 6000 });
    const p = await pay(o.id);
    if (p.no !== 3 || p.status !== 'prep') throw new Error(`번호 ${p.no} 상태 ${p.status}`);
    await K1.waitForFunction(() => document.querySelector('.done-no')?.textContent.trim() === '3' && document.body.innerText.includes('편지지와 봉투'), null, { timeout: 6000 });
    await C.page.waitForFunction(() => document.querySelector('.hand')?.textContent.includes('편지지·봉투도 함께'), null, { timeout: 6000 });
    const F = D['flower-1'].page;
    await F.locator('[data-act=f-tab][data-t=pick]').click({ timeout: 6000 });   // 꽃 화면은 배달 꽃 / 직접 가져가기 탭
    await F.locator(`[data-act=f-ready][data-id="${o.id}"]`).click({ timeout: 6000 });
    await F.waitForFunction(() => document.querySelector('#call.pcall.fl.on .pc-say')?.textContent.includes('3번 고객님, 주문하신 꽃 나왔어요'), null, { timeout: 8000 });
    await callOk(F);
    await until(async () => (await order(o.id)).status === 'ready', 5000, '포장 완료');
    await F.locator(`[data-act=f-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
    if (await F.locator('.lcheck').count()) throw new Error('직접 가져가는 편지 꽃에 편지 확인 창이 뜸 (편지는 손님이 직접 전함)');
    await until(async () => (await order(o.id)).status === 'done', 5000, '가져감');
    await F.locator('[data-act=f-tab][data-t=dlv]').click({ timeout: 6000 });
    if ((await H.db(`rooms/${room}/stockUsed`)) !== 2) throw new Error('stockUsed 어긋남');
  });

  let dOff, fid;
  await test('꽃 대신 전해 주기 → 번호표 없이 안내 + 배달 시각 4개 + 확인 QR → 배달 시작 → 경로 → 전달 완료 → 확인 화면', async () => {
    const cafeSeq0 = await H.db(`rooms/${room}/seq/cafe`);
    const o = await flowerOrder(K2, 'kiosk-2', { way: 'deliver', sid: '1203', name: '이하늘' });
    const p = await pay(o.id);
    if (p.no !== 301 || typeof p.round !== 'number') throw new Error(`번호 ${p.no} 회차 ${p.round}`);
    if ((await H.db(`rooms/${room}/seq/cafe`)) !== cafeSeq0) throw new Error('배달 주문이 번호표 묶음을 씀');
    // 키오스크: 큰 번호 대신 '안전하게 배달해 드릴게요' + 회차 2개 + 확인 QR
    await K2.waitForFunction(() => document.body.innerText.includes('안전하게 배달해 드릴게요') && !document.querySelector('.done-no') && document.querySelectorAll('.rounds span').length === 2 && document.querySelector('.rounds span.on') && document.querySelector('.trk .qr svg') && document.body.innerText.includes('궁금하다면'), null, { timeout: 6000 });
    fid = await H.db(`rooms/${room}/meta/fid`);
    const act = await H.db('active');
    if (!act || act.fid !== fid || JSON.stringify(act).includes(room)) throw new Error('지금 방 표시 이상 (방 코드가 보이면 안 됨) ' + JSON.stringify(act));
    if (await K2.evaluate(r => document.querySelector('.trk .qr') && document.body.innerHTML.includes('find=' + r), room)) throw new Error('키오스크 QR에 방 코드가 들어감');
    const mirror = await H.db(`find/${fid}/S1_2_이하늘`);
    const mv = mirror && mirror[o.id];
    if (!mv || mv.s !== 'prep' || mv.n !== 3 || mv.q !== 1 || JSON.stringify(mirror).includes('from')) throw new Error('확인 사본 이상 ' + JSON.stringify(mirror));
    // 손님 폰: 인쇄물 QR(?find=1 → 지금 방)로 들어가 받는 사람을 넣는다
    const G = await H.device(browser, 'guest-phone', H.BASE + '?find=1&emu=1', { viewport: { width: 390, height: 800 } });
    const GP = G.page;
    await GP.waitForSelector('[data-act=fd-sg][data-v="1"]', { timeout: 10000 });
    await click(GP, '[data-act=fd-sg][data-v="1"]'); await click(GP, '[data-act=fd-sc][data-v="2"]');
    await GP.fill('#fdname', '이하늘'); await click(GP, '#fdGo');
    await GP.waitForFunction(() => document.querySelector('.fd-r.prep')?.textContent.includes('배달 준비 중'), null, { timeout: 8000 });
    await GP.fill('#fdsn', '5'); await click(GP, '#fdGo');   // 번호를 잘못 넣어도 학년·반·이름이 맞으면 보여요
    await GP.waitForFunction(() => document.querySelector('.fd-r.prep'), null, { timeout: 6000 });
    await GP.fill('#fdsn', '1203'); await click(GP, '#fdGo');   // 학번을 넣어도 돼요
    await GP.waitForFunction(() => document.querySelector('.fd-r.prep'), null, { timeout: 6000 });
    await GP.fill('#fdname', '없는이름'); await click(GP, '#fdGo');
    await GP.waitForFunction(() => document.querySelector('.fd-r.none'), null, { timeout: 6000 });
    await GP.fill('#fdname', '이하늘'); await GP.fill('#fdsn', '3'); await click(GP, '#fdGo');
    await GP.waitForFunction(() => document.querySelector('.fd-r.prep'), null, { timeout: 6000 });
    await click(K2, '[data-act=k-home]');
    dOff = await flowerOrder(K1, 'kiosk-1', { way: 'deliver', sid: '12', name: '정민준' });   // 번호 없이
    { const v = await order(dOff.id); if (v.flower.grade !== 1 || v.flower.cls !== 2 || v.flower.sid) throw new Error('번호 없는 주문 저장 이상 ' + JSON.stringify(v.flower)); }
    await pay(dOff.id);
    await click(K1, '[data-act=k-home]');
    const F = D['flower-1'].page;
    for (const id of [o.id, dOff.id]) await F.locator(`[data-act=f-gsel][data-ids*="${id}"]`).click({ timeout: 6000 });
    await click(F, '[data-act=f-go]');
    await until(async () => (await order(o.id)).status === 'going' && (await order(dOff.id)).status === 'going', 5000, '배달 시작');
    await GP.waitForFunction(() => document.querySelector('.fd-r.going'), null, { timeout: 6000 });
    await F.waitForSelector('.rt-map', { timeout: 4000 });
    await F.waitForFunction(() => document.body.innerText.includes('1학년 2반 정민준') && document.body.innerText.includes('1203 이하늘'), null, { timeout: 4000 });
    await F.locator(`[data-act=f-done][data-ids*="${o.id}"]`).click({ timeout: 4000 });
    await until(async () => (await order(o.id)).status === 'done', 5000, '전달 완료');
    await GP.waitForFunction(() => document.querySelector('.fd-r.done')?.textContent.includes('배달 완료') && document.title.includes('전달 완료'), null, { timeout: 6000 });
    if (await GP.locator('text=보낸 사람 공개').count()) throw new Error('보낸 사람 정보 노출');
    // 배달 확인 화면 위: 지금까지 들어온 배달 꽃 · 준비 중 · 배달 중 · 배달 완료 + 시계 + 다음 배달까지
    await GP.waitForFunction(() => { const t = document.querySelector('.fd-top .fstat')?.innerText || ''; return /배달 완료 1/.test(t) && /배달 중 1/.test(t) && /들어온 배달 꽃 \d+건/.test(t); }, null, { timeout: 8000 });
    await GP.waitForSelector('.fd-top .clk');
    if (!(await GP.locator('.dlv-next, .dlv-now').count())) throw new Error('배달 시간 안내 없음');
    if (process.env.SHOT_DIR) { await GP.waitForTimeout(1200); await GP.screenshot({ path: process.env.SHOT_DIR + '/find.png' });
      const G2 = await H.device(browser, 'guest-phone2', H.BASE + '?find=1&emu=1&min=' + process.env.SHOT_MIN, { viewport: { width: 390, height: 800 } });
      await G2.page.waitForSelector('.fd-top .fstat', { timeout: 10000 }); await G2.page.waitForTimeout(1200); await G2.page.screenshot({ path: process.env.SHOT_DIR + '/find-going.png' }); await G2.ctx.close(); }
    await G.ctx.close();
  });

  await test('제조 화면 이름이 음료 이름으로 표시', async () => {
    for (const [r, t] of [['bar-1', '아이스티·아망추 제조'], ['bar-2', '아이스초코 제조'], ['bar-3', '청포도 에이드·디저트 제조']]) {
      const h = await text(D[r].page, '.s-top h1');
      if (h.trim() !== t) throw new Error(`${r}: ${h}`);
    }
  });

  await test('버터쿠키(1,000원)·초코칩 쿠키(1,500원)·휘낭시에(1,500원) 표시 · 메뉴 설명 다 보임 · 버터쿠키 2봉지 → 2,000원 · 에이드·디저트 화면이 완료 → "주문하신 디저트 나왔어요" → 수령', async () => {
    await click(K2, '[data-act=k-kind][data-kind=cafe]');
    if (!(await text(K2, '[data-k=mcookie] .pr')).includes('1,000원')) throw new Error('쿠키 가격 표시');
    if (!(await text(K2, '[data-k=mccookie] .pr')).includes('1,500원')) throw new Error('초코칩 쿠키 가격 표시');
    if (!(await text(K2, '[data-k=mfinancier] .pr')).includes('1,500원')) throw new Error('휘낭시에 가격 표시');
    { const bad = await K2.evaluate(() => [...document.querySelectorAll('.mitem')].filter(m => { const d = m.querySelector('.ds'), r = d.getBoundingClientRect(), mr = m.getBoundingClientRect(); return !d.offsetHeight || r.bottom > mr.bottom + 1 || r.right > mr.right + 1 }).map(m => m.dataset.k));
      if (bad.length) throw new Error('메뉴 설명이 안 보이거나 잘림: ' + bad.join(',')); }
    await click(K2, '[data-act=k-home]');
    const o = await cafeOrder(K2, 'kiosk-2', ['cookie', 'cookie']);
    if (o.total !== 2000 || o.items[0].menu !== 'cookie' || o.items[0].qty !== 2) throw new Error(`합계 ${o.total} ${JSON.stringify(o.items)}`);
    const p = await pay(o.id);
    const B3 = D['bar-3'].page;
    await B3.locator(`[data-act=b-done][data-id="${o.id}"][data-v="1"]`).click({ timeout: 6000 });
    await B3.waitForFunction(no => document.querySelector('#call.pcall.on .pc-say')?.textContent.includes(no + '번 고객님, 주문하신 디저트 나왔어요'), p.no, { timeout: 6000 });
    await callOk(B3);
    await B3.locator(`[data-act=b-pick][data-id="${o.id}"]`).click({ timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'done', 6000, '수령');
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
    const o = await cafeOrder(K1, 'kiosk-1', ['ade']);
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
    await until(async () => !(await H.db(`rooms/${room}/devices/counter`)), 8000, '계산대 끊김 표시');
    C = await H.device(browser, 'counter-2', L('counter'));
    await C.page.locator(`[data-act=c-pay][data-id="${pendingO.id}"]`).waitFor({ timeout: 15000 });
    await click(C.page, '[data-act=c-tab][data-k=orders]');
    const chip = await text(C.page, '[data-act=h-st][data-k=all]');
    if (!chip.includes(String(n))) throw new Error(`전체 주문 칩 "${chip}" ≠ ${n}`);
    await click(C.page, '[data-act=c-tab][data-k=pay]');
    const p = await pay(pendingO.id);
    if (p.no !== seq0 + 1) throw new Error(`이어 쓴 번호 ${p.no} (기대 ${seq0 + 1})`);
  });

  await test('관리자 채널: 비밀번호 정하기 → 링크로 열기 → 모든 역할 현황, 서버에 안 쓰고 기기 목록에 안 뜸, 키오스크 1대', async () => {
    const cp = C.page;
    await click(cp, '[data-act=c-tab][data-k=devices]');
    await cp.waitForSelector('.card.dev');
    const labels = await cp.$$eval('.card.dev h3', a => a.map(x => x.textContent));
    if (labels.some(l => /키오스크 2|관리자/.test(l))) throw new Error('기기 목록에 예비 키오스크·관리자가 보임: ' + labels);
    await click(cp, '[data-act=adm-open]');
    await cp.fill('#admpw', '123');
    await click(cp, '[data-act=adm-pw]');
    await cp.waitForSelector('text=6자 이상으로 정해 주세요');
    await cp.fill('#admpw', 'bumsoo-2026');
    await click(cp, '[data-act=adm-pw]');
    await cp.waitForSelector('.adm-gate .url');
    const url = await cp.textContent('.adm-gate .url');
    if (!/role=admin/.test(url)) throw new Error('관리자 링크 이상: ' + url);
    const staff0 = Object.keys((await H.db(`rooms/${room}/staff`)) || {}).length;
    const A = await H.device(browser, 'admin', url.trim() + (url.includes('emu=') ? '' : '&emu=1'));
    await A.page.waitForSelector('#admlogin', { timeout: 15000 });
    await A.page.fill('#admlogin', 'wrong-pass');
    await click(A.page, '[data-act=adm-login]');
    await A.page.waitForSelector('text=비밀번호가 달라요');
    await A.page.fill('#admlogin', 'bumsoo-2026');
    await click(A.page, '[data-act=adm-login]');
    await A.page.waitForSelector('.as-grid .as', { timeout: 8000 });
    const n = await A.page.$$eval('.as-grid .as', a => a.length);
    if (n < 10) throw new Error('현황 칸이 모자람: ' + n);
    // 새 주문이 실시간으로 계산대 칸에 뜨는지
    const o = await cafeOrder(K1, 'kiosk-1', ['tea']);
    await A.page.waitForFunction(() => [...document.querySelectorAll('.as')].find(s => s.textContent.includes('계산대'))?.textContent.includes('아이스티'), null, { timeout: 8000 });
    const staff1 = Object.keys((await H.db(`rooms/${room}/staff`)) || {}).length;
    const devs = (await H.db(`rooms/${room}/devices`)) || {};
    if (staff1 !== staff0) throw new Error('관리자가 직원으로 등록됨');
    if (devs.admin) throw new Error('관리자가 기기 목록에 기록됨');
    // 다시 열어도 이 폰에서는 비밀번호를 기억
    await A.page.reload(); await A.page.waitForSelector('.as-grid .as', { timeout: 15000 });
    await click(cp, '[data-act=c-tab][data-k=pay]');
    await cp.waitForFunction(() => [...document.querySelectorAll('[data-act=c-khome][data-to=kiosk-1]')].some(b => b.textContent.includes('주문 취소')), null, { timeout: 8000 });
    await click(cp, '[data-act=c-khome][data-to=kiosk-1]');   // 시험 주문 취소 + 키오스크 처음 화면으로
    await K1.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 8000 });
    await until(async () => (await order(o.id)).status === 'cancel', 6000, '시험 주문 취소');
    await A.ctx.close();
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
    await click(K1, '[data-act=k-add][data-id=tea]');
    await C.page.locator('[data-act=c-khome][data-to=kiosk-1]').click({ timeout: 8000 });
    await K1.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 6000 });
    const o = await cafeOrder(K1, 'kiosk-1', ['choco']);
    await C.page.waitForFunction(() => [...document.querySelectorAll('[data-act=c-khome][data-to=kiosk-1]')].some(b => b.textContent.includes('주문 취소')), null, { timeout: 8000 });
    await click(C.page, '[data-act=c-khome][data-to=kiosk-1]');
    await K1.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 6000 });
    await until(async () => (await order(o.id)).status === 'cancel', 6000, '결제 대기 주문 취소');
    if (await K2.locator('[data-act=k-kind]').count() === 0 && (await K2.locator('.k-main').count()) === 0) throw new Error('키오스크 2 화면 이상');
  });

  await test('보안: 바깥 사람(익명 로그인만)은 방 코드·주문·확인 번호 연결을 못 보고, 사본·지금 방을 못 바꿈', async () => {
    const X = await H.outsider();
    const act = await X.get('active');
    if (!act.ok || !act.body || act.body.fid !== fid || JSON.stringify(act.body).includes(room)) throw new Error('지금 방 읽기 ' + JSON.stringify(act));
    for (const p of ['', 'rooms', 'fidx', `fidx/${fid}`, `find/${fid}`, 'find', 'track'])
      if ((await X.get(p)).ok) throw new Error('읽기가 열려 있음: /' + p);
    const one = await X.get(`find/${fid}/S1_2_이하늘`);   // 받는 사람을 정확히 알면 상태만 보임 (의도한 기능)
    if (!one.ok || JSON.stringify(one.body).match(/이하늘|1203|from|kiosk/)) throw new Error('확인 사본 내용 ' + JSON.stringify(one.body));
    const tries = [
      ['put', `find/${fid}/S1_2_이하늘/fake`, { s: 'done' }], ['del', `find/${fid}`], ['put', `find/${fid}/_info`, { rounds: ['00:00'] }],
      ['put', 'active', { fid: 'a'.repeat(24) }], ['del', 'active'], ['put', `fidx/${'b'.repeat(24)}`, room], ['del', `fidx/${fid}`],
      ['put', 'rooms/AB', { x: 1 }], ['put', `rooms/${room}/staff/someoneelse`, true]];
    for (const [m, p, b] of tries) { const r = await X[m](p, b); if (r.ok) throw new Error(`막혀야 할 쓰기 성공: ${m} /${p}`); }
    if (!(await H.db(`fidx/${fid}`))) throw new Error('확인 번호 연결이 사라짐');
  });

  await test('보안: 방 코드를 안 사람이 이름 칸에 코드를 넣어도 화면에서 실행되지 않음 (XSS)', async () => {
    const X = await H.outsider();
    const evil = '<img src=x onerror="window.__pwn=1">';
    const id = 'evil' + Date.now();
    await X.put(`rooms/${room}/staff/${X.uid}`, true);
    const w = await X.put(`rooms/${room}/orders/${id}`, { id, kind: 'flower', status: 'prep', createdAt: Date.now(), paidAt: Date.now(), no: '<b>9</b>', round: '<i>', total: 0, kiosk: evil,
      flower: { opt: evil, qty: 1, way: 'deliver', to: 'student', sid: '12', name: '김하늘', grade: '<svg onload=window.__pwn=2>', cls: 2, anon: true, from: '' } });
    if (!w.ok) throw new Error('방 코드로 쓰기 ' + w.status);
    await X.put(`rooms/${room}/presence/kiosk-2`, { screen: evil, kind: 'cafe', ts: Date.now() });
    await X.put(`rooms/${room}/msgs/m${Date.now()}`, { from: evil, to: 'all', text: evil, at: Date.now() });
    await sleep(2500);
    for (const pg of [C.page, D['flower-1'].page, D['flower-2'].page, D['bar-1'].page]) {
      const bad = await pg.evaluate(() => window.__pwn || document.querySelector('img[src="x"],svg[onload]') ? 1 : 0);
      if (bad) throw new Error('삽입된 코드가 화면에 들어감');
    }
    await X.del(`rooms/${room}/orders/${id}`); await X.del(`rooms/${room}/presence/kiosk-2`);
  });

  await test('초기화(비밀번호) → 주문·메시지·번호·재고 비움, 설정은 남음', async () => {
    await click(C.page, '[data-act=c-tab][data-k=settings]');
    await C.page.fill('#pin', '0000'); await click(C.page, '[data-act=c-reset]');
    await until(async () => { const r = await H.db(`rooms/${room}`); return r && !r.orders && !r.msgs && r.seq.cafe === 0 && r.seq.flower === 0 && r.stockUsed === 0 && r.meta.resetAt > 0 && r.settings.flowerStock === 70; }, 6000, '초기화');
    await click(C.page, '[data-act=c-tab][data-k=pay]');
    await C.page.waitForFunction(() => document.body.innerText.includes('결제를 기다리는 주문이 없어요'), null, { timeout: 4000 });
    await until(async () => { const f = await H.db(`find/${fid}`); return f && Object.keys(f).join() === '_info'; }, 5000, '초기화 뒤 확인 사본은 공개 정보만');
    await until(async () => { const a = await H.db('active'); return a && a.fid === fid; }, 5000, '초기화 뒤 배달 확인 QR이 이 방을 가리킴');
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
    await D['bar-2'].page.waitForSelector('text=이 방의 기록이 지워졌어요', { timeout: 8000 });
    await sleep(1000);
    const left = await H.db(`rooms/${room}`);
    const keys = left ? Object.keys(left) : [];
    if (keys.some(k => k !== 'devices')) throw new Error('남은 데이터: ' + keys.join(','));
    for (const t of tokens) if (await H.db('track/' + t)) throw new Error('이 방의 배달 알림 사본이 남음');
    if (await H.db(`find/${fid}`)) throw new Error('이 방의 배달 확인 사본이 남음');
    if (await H.db(`fidx/${fid}`)) throw new Error('확인 번호 연결이 남음');
    const act = await H.db('active'); if (act && act.fid === fid) throw new Error('지운 방이 지금 방으로 남음');
  });

  await test('미리보기(#demo)가 예전처럼 동작 (Firebase 안 씀) · 교시 시간표 교대 알림', async () => {
    const d = await H.device(browser, 'demo', null);
    const fbReq = []; d.page.on('request', r => { if (r.url().includes('firebasejs')) fbReq.push(r.url()); });
    await d.page.goto(H.BASE + '#demo');
    await d.page.waitForSelector('#demobar button');
    await click(d.page, '[data-act=d-sample]');
    await d.page.waitForFunction(() => document.querySelector('#toast').textContent.includes('샘플 주문 13건'));
    await click(d.page, '[data-act=d-role][data-r=counter]');
    await click(d.page, '[data-act=c-pay]');
    await d.page.waitForSelector('.hand', { timeout: 3000 });
    await click(d.page, '[data-act=d-role][data-r=kiosk-1]');
    await click(d.page, '[data-act=k-kind][data-kind=cafe]');
    await click(d.page, '[data-act=d-role][data-r=counter]');
    await click(d.page, '[data-act=c-khome][data-to=kiosk-1]');
    await click(d.page, '[data-act=d-role][data-r=kiosk-1]');
    await d.page.waitForSelector('[data-act=k-kind][data-kind=cafe]', { timeout: 3000 });
    // 교시 시간표: 기본값은 학교 시간표, 미리보기는 A타임이 15분 뒤 끝남 → ?min=11 이면 4분 뒤 → 교대 알림
    await d.page.goto(H.BASE + '?view=counter&min=11#demo');
    await d.page.waitForSelector('#demobar button');
    const ban = await d.page.innerText('.shift');
    if (!/곧 교대해요 · \d분 뒤\(\d\d:\d\d\) A타임이 끝나요/.test(ban)) throw new Error('교대 알림: ' + ban);
    const src = await (await fetch(H.BASE)).text();
    if (!src.includes("periods:['08:45-09:35','09:45-10:45','11:00-12:00','12:00-12:25']")) throw new Error('기본 교시 시간표가 다름');
    if (!src.includes("rounds:['10:45','12:00']")) throw new Error('기본 배달 회차가 다름');
    if (fbReq.length) throw new Error('미리보기에서 Firebase를 불렀음');
    await d.ctx.close();
  });

  await test('12/20 수정: 배달 5분 전부터 키오스크 꽃 주문 막기 · 배달 중 노란 테두리 · 전광판 번호 · 쿠키 강조', async () => {
    const d = await H.device(browser, 'demo2', null);
    const p = d.page;
    // 미리보기: 다음 배달은 15분 뒤, B타임은 30분 뒤 시작 → 12분 앞당기면 막힘(18분 뒤 다시)
    await p.goto(H.BASE + '?view=kiosk-1&min=12#demo');
    await p.waitForSelector('.k-start .f.blk');
    if (await p.locator('[data-act=k-kind][data-kind=flower]').count()) throw new Error('막혔는데 꽃 버튼이 남음');
    const t = await p.innerText('.k-start .f.blk');
    if (!/지금은 배달 준비 중이라\s*1[78]분 뒤에 다시 주문할 수 있어요!/.test(t) || !/B타임 시작/.test(t)) throw new Error('막힘 안내: ' + t);
    await p.goto(H.BASE + '?view=kiosk-1&min=0#demo');
    await p.waitForSelector('[data-act=k-kind][data-kind=flower]:not([disabled])');
    if (await p.locator('.k-start .f.blk').count()) throw new Error('막힐 때가 아닌데 막힘');
    // 마지막 배달 5분 전부터는 꽃 주문 마감
    await p.goto(H.BASE + '?view=kiosk-1&min=87#demo');
    await p.waitForSelector('.k-start .f.blk');
    if (!/오늘 꽃 주문은 끝났어요/.test(await p.innerText('.k-start .f.blk'))) throw new Error('마감 안내가 없음');
    // 배달 시간(15~25분 뒤): 노란 테두리 + 문구
    await p.goto(H.BASE + '?view=flower-1&min=17#demo');
    await p.waitForSelector('.dlv-glow');
    const now = await p.innerText('.dlv-now');
    if (!now.includes('지금 배달 중이에요!') || !/다음 배달 시작까지\s*\d+분/.test(now)) throw new Error('배달 중 문구: ' + now);
    const fs = await p.innerText('.fstat');
    if (!/들어온 배달 꽃 \d+건/.test(fs) || !/준비 중/.test(fs) || !/배달 중/.test(fs) || !/배달 완료/.test(fs)) throw new Error('개수: ' + fs);
    await p.goto(H.BASE + '?view=flower-1#demo');
    await p.waitForSelector('.dlv-next');
    if (await p.locator('.dlv-glow').count()) throw new Error('배달 시간이 아닌데 테두리');
    // 쿠키 강조
    await p.goto(H.BASE + '?view=bar-3#demo');
    await p.waitForSelector('.it.ck .hl-ck');
    // 전광판: 준비 중 · 준비 완료 번호, 유튜브 주소 없으면 안내
    await p.goto(H.BASE + '?view=board#demo');
    await p.waitForSelector('#bdSide .bg-sec.rd .bg-nums b');
    await p.waitForSelector('.bd-empty');
    await click(p, '[data-act=d-role][data-r=counter]');
    await click(p, '[data-act=c-tab][data-k=settings]');
    await p.fill('[data-in=yt]', 'https://youtu.be/abcdEFGhijk?t=3');
    await p.locator('[data-in=yt]').blur();
    await click(p, '[data-act=d-role][data-r=board]');
    const ytOk = await p.getAttribute('iframe.bd-yt', 'src', { timeout: 5000 });
    if (!/^https:\/\/www\.youtube-nocookie\.com\/embed\/abcdEFGhijk\?/.test(ytOk)) throw new Error('유튜브 주소 변환: ' + ytOk);
    await d.ctx.close();
  });

  await test('12/19 수정: 현재 시각 · 배달 지도 확대 · 누끼 사진 · 저작권 표시 · 체험에서 계산기·메시지 저절로 닫힘', async () => {
    const d = await H.device(browser, 'v1219', null);
    const p = d.page;
    await p.addInitScript(() => { window.__said = []; try { speechSynthesis.speak = u => { if (u.text) window.__said.push(u.text); }; speechSynthesis.cancel = () => {}; } catch (e) {} });
    const tap = sel => p.evaluate(q => { const e = [...document.querySelectorAll(q)].find(x => x.offsetWidth); if (!e) throw new Error('없음 ' + q); e.click(); }, sel).then(() => p.waitForTimeout(350));
    await p.goto(H.BASE + '?tour=d1#demo'); await p.waitForSelector('#tour .tg-t');
    // 시계: 위 막대에 HH:MM 이 있고 1초 뒤 바뀜
    const clk = () => p.evaluate(() => document.querySelector('#app [data-clock]')?.textContent || '');
    const c1 = await clk(); if (!/^(오전|오후)(1[0-2]|[1-9]):\d\d:\d\d$/.test(c1)) throw new Error('시계가 12시간제가 아님: ' + c1);
    await p.waitForTimeout(1200); if ((await clk()) === c1) throw new Error('시계가 멈춰 있음');
    // 지도 확대
    await tap('#tour [data-act=tour-n]'); await tap('#tour [data-act=tour-n]'); await tap('[data-act=f-selround]');
    await tap('#tour [data-act=tour-x]');
    await tap('.rt-map[data-act=map-zoom]');
    await p.waitForSelector('#mapz .mz-in svg', { timeout: 3000 });
    await p.click('#mapz [data-z="1"]');
    const tf = await p.evaluate(() => document.querySelector('#mapz .mz-in').style.transform);
    if (!/scale\(1\.6/.test(tf)) throw new Error('확대 안 됨: ' + tf);
    await p.click('#mapz [data-z=x]');
    if (await p.$('#mapz')) throw new Error('지도 창이 안 닫힘');
    // 저작권 · 사진
    const html = await p.content();
    if (!/© 2026 FlowerCafe-Kiosk · Bumsoo Park - All rights reserved\./.test(await p.textContent('footer.cr'))) throw new Error('저작권 표시 없음');
    if (html.includes('data:image/jpeg')) throw new Error('흰 배경 jpeg 사진이 남아 있음');
    await d.ctx.close();
  });

  await test('안내서(guide.html) 이름 찾기 → 역할 표시 · 가이드 체험 끝까지 (키오스크·계산·음료·꽃·배달)', async () => {
    const d = await H.device(browser, 'guide', null);
    const p = d.page;
    const fbReq = []; p.on('request', r => { if (r.url().includes('firebasejs')) fbReq.push(r.url()); });
    await p.goto(H.BASE.replace('index.html', 'guide.html'));
    const look = async n => { await p.fill('#nm', n); await p.click('.go'); await p.waitForTimeout(300); return (await p.textContent('#res')).replace(/\s+/g, ' '); };
    if (!(await look('박범수')).includes('계산')) throw new Error('박범수 → 계산이 아님');
    const yj = await look('김 윤주'); if (!yj.includes('미소지기') || !yj.includes('1학년 배달')) throw new Error('김윤주 역할 틀림: ' + yj);
    if (!(await look('없는사람')).includes('못 찾았어요')) throw new Error('없는 이름 안내 없음');
    if ((await p.content()).includes('정시윤')) throw new Error('명단 이름이 페이지에 그대로 있음'); // 박범수는 저작권 표시에 일부러 들어가므로 다른 이름으로 확인
    const t = await p.getAttribute('a.btn.pri[href*="tour=counter"]', 'href'); if (!t) throw new Error('계산 체험 링크 없음');
    const tap = sel => p.evaluate(q => { const e = [...document.querySelectorAll(q)].find(x => x.offsetWidth); if (!e) throw new Error('없음 ' + q); e.click(); }, sel).then(() => p.waitForTimeout(350));
    const step = () => p.evaluate(() => document.querySelector('#tour .tg-n').textContent);
    const tour = async (key, fn, want) => {
      await p.goto(H.BASE + '?tour=' + key + '#demo'); await p.waitForSelector('#tour .tg-t');
      await fn(); const s = await step(); if (s !== want) throw new Error(key + ' 체험이 ' + s + '에서 멈춤 (기대 ' + want + ')');
    };
    const nx = () => tap('#tour [data-act=tour-n]');
    await tour('kiosk', async () => {
      await tap('.k-start .c'); await tap('[data-k=mmango]'); await tap('[data-act=k-addpick][data-add="1"]');
      await tap('[data-act=k-go][data-s=confirm]'); await tap('#orderBtn'); await tap('[data-act=k-place][data-v=cash]'); await tap('.demo-go'); await tap('.card.pay [data-act=c-pay]');
      await nx(); await nx(); await p.waitForTimeout(5500);
      await tap('.k-start .f'); await tap('[data-k=of2]'); await tap('[data-act=k-fway][data-v=deliver]'); await tap('[data-act=k-next][data-from=fopt]');
      await tap('[data-act=k-sg][data-v="1"]'); await tap('[data-act=k-sc][data-v="2"]'); await p.fill('#rname', '김하늘'); await p.waitForTimeout(300); await tap('#whoNext');
      await tap('[data-act=k-anon][data-v="1"]'); await tap('#fromNext'); await tap('[data-act=k-order]'); await tap('[data-act=k-place][data-v=transfer]'); await tap('.demo-go'); await tap('.card.pay [data-act=c-pay]');
      await nx(); await p.waitForSelector('.dl-done'); await nx();
    }, '22 / 22');
    await tour('counter', async () => {
      // 체험 중에는 안내하는 곳 밖(맨 위 검은 바·다른 버튼)은 안 눌림
      await p.evaluate(() => document.querySelector('#demobar [data-r="kiosk-1"]').click()); await p.waitForTimeout(300);
      if (!(await p.locator('.card.pay').count())) throw new Error('체험 중에 다른 버튼이 눌림');
      if (!(await p.evaluate(() => document.querySelector('#tour').classList.contains('nudge')))) throw new Error('막혔다는 표시가 없음');
      await nx(); await nx(); await tap('.calc-fab'); await nx(); if (await p.evaluate(() => !!document.querySelector('.calc'))) throw new Error('다음 단계에서 계산기가 안 닫힘'); await tap('.card.pay [data-act=c-pay]'); await nx(); await p.fill('.payer input', '김하늘'); await p.waitForFunction(() => document.querySelector('#tour .tg-n').textContent.startsWith('8')); await tap('.card.pay [data-act=c-pay]'); await nx(); await nx(); await nx(); }, '12 / 12');
    await tour('bar-2', async () => { await nx(); await nx(); await tap('.card.hl [data-act=b-done][data-v="1"]'); await p.waitForSelector('#call.pcall.on', { timeout: 3000 }); await tap('#call [data-call-ok]'); await tap('[data-act=b-pick]'); await nx(); await nx(); await nx(); }, '9 / 9');
    await tour('flower', async () => { await nx(); await tap('[data-act=f-ready]'); await p.waitForSelector('#call.pcall.on', { timeout: 3000 }); await tap('#call [data-call-ok]'); await tap('[data-act=f-pick]'); await p.waitForFunction(() => document.querySelector('#tour .tg-n').textContent.startsWith('5')); await nx(); }, '6 / 6');
    await tour('d1', async () => { await nx(); await nx(); await tap('[data-act=f-selround]'); await nx(); await tap('[data-act=f-go]'); await tap('[data-act=f-done]'); await tap('[data-act=f-done-ok]'); await nx(); }, '8 / 8');
    if (fbReq.length) throw new Error('체험에서 Firebase를 불렀음');
    await d.ctx.close();
  });

  await test('화면을 눌러도 스크롤이 위로 튀지 않음 (메뉴·받는 사람·계산대·꽃 목록) · 키오스크는 화면 전체가 안 밀림', async () => {
    const d = await H.device(browser, 'scroll', null, { viewport: { width: 1024, height: 560 } });
    const p = d.page;
    const tap = sel => p.evaluate(q => document.querySelector(q).click(), sel);   // 자동 스크롤 없이 그 자리에서 누르기
    await p.goto(H.BASE.replace('index.html', process.env.SCROLL_PAGE || 'index.html') + '#demo');
    await p.waitForSelector('[data-act=k-kind][data-kind=cafe]');
    await click(p, '[data-act=k-kind][data-kind=cafe]');
    // 한 화면에 다 담기: 넘칠 때만 안쪽 칸이 스크롤된다 → 그 칸(없으면 페이지)을 찾아 맨 아래로 내린 뒤 눌러도 제자리인지
    const pick = () => p.evaluate(() => {
      const c = [...document.querySelectorAll('.k-main, .k-main *, .s-body, .s-body *')].filter(e => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4)
        .sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight))[0];
      if (c) { const q = '.' + c.classList[0], i = [...document.querySelectorAll(q)].indexOf(c); window.__sc = [q, i]; c.scrollTop = c.scrollHeight; return c.scrollTop }
      window.__sc = null;
      window.scrollTo(0, document.body.scrollHeight); return -window.scrollY; });
    const top = () => p.evaluate(() => { const c = window.__sc && document.querySelectorAll(window.__sc[0])[window.__sc[1]]; return c ? c.scrollTop : -window.scrollY });
    // 내용이 줄어 끝 위치가 당겨진 만큼은 튄 게 아님 (맨 아래에 붙어 있으면 통과)
    const atEnd = () => p.evaluate(() => { const c = window.__sc && document.querySelectorAll(window.__sc[0])[window.__sc[1]]; return !!c && c.scrollTop >= c.scrollHeight - c.clientHeight - 2 });
    const doc = () => p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    if ((await doc()) > 2) throw new Error('메뉴 화면 전체가 밀림 ' + (await doc()));
    const t0 = await pick();
    await tap('[data-act=k-add][data-id=ade]');
    if (Math.abs((await top()) - t0) > 2 && !(await atEnd())) throw new Error(`메뉴 담기 뒤 ${t0} → ${await top()}`);
    await click(p, '[data-act=k-home]');
    await click(p, '[data-act=k-kind][data-kind=flower]');
    await click(p, '[data-act=k-fopt][data-id=f1]'); await click(p, '[data-act=k-fway][data-v=deliver]');
    await click(p, '[data-act=k-next][data-from=fopt]');
    const t1 = await pick();
    await tap('[data-act=k-sc][data-v="7"]');
    if (Math.abs((await top()) - t1) > 2 && !(await atEnd())) throw new Error(`반 고른 뒤 ${t1} → ${await top()}`);
    await click(p, '[data-act=d-sample]');
    await click(p, '[data-act=d-role][data-r=counter]');
    await click(p, '[data-act=c-tab][data-k=orders]');
    const w0 = await pick();
    await p.evaluate(() => document.querySelectorAll('[data-act=h-st]')[0].click());   // 같은 내용으로 다시 그리기
    const w1 = await top();
    if (Math.abs(w1 - w0) > 2) throw new Error(`계산대 ${w0} → ${w1}`);
    await click(p, '[data-act=d-role][data-r="flower-1"]');   // 꽃 화면: 칸 안 목록을 내려 둔 채 다시 그려져도 제자리
    const f0 = await pick(); if (f0 < 50) throw new Error('꽃 목록이 스크롤되지 않는 크기 ' + f0);
    await tap('[data-act=f-grade][data-g="1"]');
    if (Math.abs((await top()) - f0) > 2) throw new Error(`꽃 목록 ${f0} → ${await top()}`);
    await d.ctx.close();
  });

  await test('보안: 보안 정책(CSP)이 끼워 넣은 스크립트를 막고, 직원 화면은 다른 사이트 안에서 안 열림', async () => {
    const ctx = await browser.newContext(); const p = await ctx.newPage();
    await ctx.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    const blocked = []; p.on('console', m => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
    const pageErr = []; p.on('pageerror', e => pageErr.push(e.message));
    await p.goto(H.BASE + '#demo'); await p.waitForSelector('[data-act=k-kind]');
    if (blocked.length || pageErr.length) throw new Error('정상 화면에서 정책 위반/오류: ' + (blocked[0] || pageErr[0]));
    await p.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__inj=1'; document.body.appendChild(s);
      const d = document.createElement('div'); d.innerHTML = '<img src="data:," onerror="window.__inj2=1">'; document.body.appendChild(d); });
    await sleep(500);
    if (await p.evaluate(() => window.__inj || window.__inj2)) throw new Error('끼워 넣은 스크립트가 실행됨');
    if (!blocked.length) throw new Error('정책 위반 기록이 없음');
    const p2 = await ctx.newPage();   // 우리 정책이 없는 빈 페이지(다른 사이트 역할)에서 끼워 넣기
    await p2.setContent(`<iframe id=f src="${H.link('ABCDEFGH', 'counter', '&local=1')}" width=800 height=600></iframe>`);
    await p2.frameLocator('#f').locator('text=이 화면은 여기서 열 수 없어요').waitFor({ timeout: 10000 });
    await ctx.close();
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
    await click(kp, '[data-act=k-add][data-id=ade]');
    await click(kp, '[data-act=k-go][data-s=confirm]');
    await click(kp, '[data-act=k-order]');
    await click(kp, '[data-act=k-place][data-v=transfer]');
    await kp.waitForSelector('.acno');
    await click(kp, '[data-act=k-way][data-v=cash]');
    await ctxD.page.waitForSelector('.card.pay .payw.cash');
    await click(ctxD.page, '[data-act=c-pay]');
    await kp.waitForFunction(() => document.querySelector('.done-no')?.textContent.trim() === '1', null, { timeout: 6000 });
    if (fbReq.length) throw new Error('연습 모드에서 Firebase를 불렀음');
    await ctxD.ctx.close();
  });

  await test('12/23 수정: 결제 도중 꺼져 잠긴 주문 자동 풀림 · 되돌린 주문은 매출에서 빠지고 같은 번호로 재결제 · 쿠키 봉지 표시 · 연습 방이 열려도 배달 확인 QR 되찾기', async () => {
    const r = H.newRoom(), get = p => H.db(`rooms/${r}/${p}`);
    const c = await H.device(browser, 'fix-counter', H.link(r, 'counter')); await c.page.waitForSelector('text=기기 0대');
    const put = (id, o) => fetch(`http://127.0.0.1:9000/rooms/${r}/orders/${id}.json?ns=demo-gaon-kiosk-default-rtdb`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ id, createdAt: Date.now(), kiosk: 'kiosk-1', ...o }) });
    await put('stuck1', { kind: 'cafe', status: 'paying', payBy: 'counter', total: 1000, items: [{ menu: 'tea', qty: 1 }] });
    await until(async () => (await get('orders/stuck1/status')) === 'pending', 12000, '잠금 풀림');
    const payIt = async () => { await c.page.locator('[data-act=c-pay][data-id=stuck1]').click({ timeout: 6000 }); await until(async () => (await get('orders/stuck1/status')) === 'making', 6000, '결제'); return get('orders/stuck1/no'); };
    if ((await payIt()) !== 1) throw new Error('첫 번호');
    await click(c.page, '[data-act=c-tab][data-k=orders]'); await click(c.page, '[data-act=c-back][data-id=stuck1]');
    await until(async () => (await get('orders/stuck1/status')) === 'pending', 6000, '되돌리기');
    await click(c.page, '[data-act=c-tab][data-k=sales]');
    if ((await text(c.page, '.big-num')).trim() !== '0원') throw new Error('되돌린 주문이 매출에 남음');
    await click(c.page, '[data-act=c-tab][data-k=pay]');
    if ((await payIt()) !== 1 || (await get('seq/cafe')) !== 1) throw new Error('재결제 번호가 바뀜');
    const k = await H.device(browser, 'fix-kiosk', H.link(r, 'kiosk-1'));
    await click(k.page, '[data-act=k-kind][data-kind=cafe]'); await click(k.page, '[data-act=k-add][data-id=cookie]'); await click(k.page, '[data-act=k-go][data-s=confirm]');
    if (!(await text(k.page, '.sum')).includes('1봉지')) throw new Error('쿠키 단위');
    await put('dlv1', { kind: 'flower', status: 'prep', no: 301, paidAt: Date.now(), round: 0, total: 1500, flower: { opt: 'f1', qty: 1, way: 'deliver', to: 'student', name: '김하늘', grade: 1, cls: 2, anon: true } });
    const p = await H.device(browser, 'fix-practice', H.link(H.newRoom(), 'counter')); await p.page.waitForSelector('text=기기 0대');
    const fid = await get('meta/fid');
    await until(async () => (await H.db('active/fid')) === fid, 20000, 'QR 되찾기');
    for (const d of [c, k, p]) await d.ctx.close();
  });

  await test('계좌이체: 고르기 → 계좌번호·금액·안내 → 입금자명 적어야 확인 → 번호 · 방법 바꾸기 양쪽 반영 · 거절 문구 · 정산 나눠 집계 · 이체 중 3분 넘어도 주문 유지', async () => {
    const r = H.newRoom(), all = async () => Object.values((await H.db(`rooms/${r}/orders`)) || {});
    const c = await H.device(browser, 'tr-counter', H.link(r, 'counter')); await c.page.waitForSelector('text=기기 0대');
    const k = await H.device(browser, 'tr-kiosk', H.link(r, 'kiosk-1')), p = k.page;
    const put = async (id, way) => { await click(p, '[data-act=k-kind][data-kind=cafe]'); await click(p, `[data-act=k-add][data-id=${id}]`); await click(p, '[data-act=k-go][data-s=confirm]'); await click(p, '[data-act=k-order]'); await p.waitForSelector('.paysel'); if ((await all()).some(o => o.status === 'pending')) throw new Error('방법을 고르기 전에 주문이 들어감'); await click(p, `[data-act=k-place][data-v=${way}]`); await c.page.waitForSelector('.card.pay', { timeout: 6000 }); };
    await put('ade', 'transfer');
    const t = await p.innerText('.pay-box');
    for (const w of ['1,500원', '카카오뱅크', '직원에게 보여 주세요']) if (!t.includes(w)) throw new Error('안내에 없음: ' + w);
    if ((await p.innerText('.acno')).replace(/\D/g, '').length !== 13) throw new Error('계좌번호 자릿수');
    if (!(await c.page.innerText('.card.pay')).includes('계좌이체 확인함')) throw new Error('계산대 버튼 문구');
    await click(c.page, '[data-act=calc]'); if (await c.page.locator('.calc [data-act=calc-t]').count()) throw new Error('거스름돈에 계좌이체 주문이 나옴'); await click(c.page, '[data-act=calc]');
    // 휴대폰으로 이체하는 동안(5분) 키오스크를 안 눌러도 주문이 남아 있어야 한다
    await p.evaluate(() => { const d = Date.now; window.__now = d; Date.now = () => d() + 300000; }); await sleep(2500); await p.evaluate(() => { Date.now = window.__now; });
    if ((await all())[0].status !== 'pending') throw new Error('이체 중에 주문이 취소됨');
    // 입금자명을 적기 전에는 결제가 안 눌린다 → 적으면 켜지고, 마우스로 천천히 눌러도 클릭이 사라지지 않는다
    const cp = c.page; if (!(await cp.isDisabled('[data-act=c-pay]'))) throw new Error('입금자명 없이 결제 버튼이 켜져 있음');
    await cp.locator('.payer input').pressSequentially('김'); if (!(await cp.isDisabled('[data-act=c-pay]'))) throw new Error('한 글자에 켜짐');
    await cp.locator('.payer input').pressSequentially('하늘'); await sleep(5500);
    if ((await cp.inputValue('.payer input')) !== '김하늘') throw new Error('적던 이름이 사라짐');
    { const b = await cp.locator('[data-act=c-pay]').boundingBox(); await cp.mouse.move(b.x + 20, b.y + 20); await cp.mouse.down(); await sleep(200); await cp.mouse.up(); }
    await p.waitForSelector('.done-no', { timeout: 6000 });
    if (JSON.stringify(await H.db(`rooms/${r}`)).includes('김하늘')) throw new Error('입금자명이 서버에 저장됨');
    if ((await all())[0].payWay !== 'transfer') throw new Error('방법 저장 안 됨');
    await p.waitForSelector('.k-start', { timeout: 9000 });
    await put('tea', 'transfer');
    await click(c.page, '[data-act=c-way][data-v=cash]'); await p.waitForFunction(() => document.querySelector('.say')?.textContent.includes('현금을'), null, { timeout: 6000 });
    await click(p, '[data-act=k-way][data-v=transfer]'); await c.page.waitForSelector('.card.pay .payw.transfer', { timeout: 6000 });
    await click(p, '[data-act=k-way][data-v=cash]'); await c.page.waitForSelector('.card.pay .payw.cash', { timeout: 6000 });
    await click(c.page, '[data-act=c-pay]'); await p.waitForSelector('.done-no', { timeout: 6000 }); await p.waitForSelector('.k-start', { timeout: 9000 });
    await put('cookie', 'transfer'); await click(c.page, '[data-act=c-rej]'); await click(c.page, '[data-act=c-reject][data-w="입금이 확인되지 않아요"]');
    await p.waitForFunction(() => document.querySelector('.say')?.textContent.includes('입금이 확인되지'), null, { timeout: 6000 });
    await click(c.page, '[data-act=c-tab][data-k=sales]');
    const m = (await c.page.innerText('.paysum')).replace(/\s+/g, ' '); if (!m.includes('현금 1,000원') || !m.includes('계좌이체 1,500원')) throw new Error('정산: ' + m);
    const py = await c.page.innerText('#payers'); if (!py.includes('김하늘') || !py.includes('1,500원') || !py.includes('합계와 같아요')) throw new Error('입금자 목록: ' + py);
    // 되돌리면 목록에서도 빠지고, 다시 결제하면 한 번만 들어간다
    await click(c.page, '[data-act=c-tab][data-k=orders]'); await c.page.locator('tr', { hasText: '1,500원' }).first().locator('[data-act=c-back]').click(); await sleep(500);
    await click(c.page, '[data-act=c-tab][data-k=sales]'); if (await c.page.locator('#payers').count()) throw new Error('되돌린 입금이 남음');
    await click(c.page, '[data-act=c-tab][data-k=pay]'); await click(c.page, '[data-act=c-pay]'); await sleep(900); await click(c.page, '[data-act=c-tab][data-k=sales]');
    if ((await c.page.locator('.pyl li').count()) !== 1) throw new Error('다시 결제한 입금 수');
    if ((await text(c.page, '.big-num')).trim() !== '2,500원') throw new Error('합계');
    await click(c.page, '[data-act=c-closeask]'); await click(c.page, '[data-act=c-close]'); await c.page.waitForSelector('[data-act=c-copy]', { timeout: 6000 });
    await c.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: v => { window.__copied = v; return Promise.resolve(); } } })); await click(c.page, '[data-act=c-copy]');
    const csv = await c.page.evaluate(() => window.__copied || ''); if (!/현금 합계\t+1000\n계좌이체 합계\t+1500/.test(csv)) throw new Error('정산표: ' + csv.slice(-120));
    await click(c.page, '[data-act=py-copy]'); if (!(await c.page.evaluate(() => window.__copied)).includes('김하늘\t1500')) throw new Error('입금자 복사');
    await click(c.page, '[data-act=c-tab][data-k=devices]'); await click(c.page, '[data-act=c-links]'); const ln = await c.page.evaluate(() => window.__copied); for (const x of ['role=counter', 'role=kiosk-1', 'role=bar-3', 'role=flower-1', 'find=1']) if (!ln.includes(x)) throw new Error('전체 링크에 없음: ' + x);
    await click(c.page, '[data-act=c-tab][data-k=sales]'); await c.page.fill('#wpin', '0000'); await click(c.page, '[data-act=c-wipe]'); await sleep(1500);
    if (await c.page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('gaon-payer')))) throw new Error('기록 지우기 뒤 입금자명이 남음');
    for (const d of [c, k]) await d.ctx.close();
  });

  await test('새 규칙이면 계산대를 새로고침하거나 다른 기기로 열어도 "규칙이 옛날 버전" 안내가 안 뜸', async () => {
    const r = H.newRoom(), a = await H.device(browser, 'rule-1', H.link(r, 'counter')); await a.page.waitForSelector('text=기기 0대');
    await a.page.reload(); await a.page.waitForSelector('text=계산대 '); const b = await H.device(browser, 'rule-2', H.link(r, 'counter')); await sleep(2500);
    for (const d of [a, b]) { if (await d.page.locator('.rule-err').count()) throw new Error('안내가 잘못 뜸'); await d.ctx.close(); }
  });

  results.push(['콘솔 오류 없음 (모든 기기)', H.errors.length ? '실패' : '통과', H.errors.length ? H.errors.slice(0, 5).join(' | ') : '0건']);
  await browser.close();
  const w = Math.max(...results.map(r => r[0].length));
  console.log('\n항목'.padEnd(w + 2) + ' | 결과 | 비고');
  results.forEach(([n, ok, note]) => console.log(n.padEnd(w) + ' | ' + ok + ' | ' + note));
  require('fs').writeFileSync(__dirname + '/result.json', JSON.stringify(results, null, 1));
  process.exit(results.some(r => r[1] !== '통과') ? 1 : 0);
})().catch(e => { console.error('시험 도구 오류', e); process.exit(2); });
