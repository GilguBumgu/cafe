# 꽃이 가는 카페 키오스크 · Firebase 연동 설계서

작성: 2026-12-17 · 대상 파일: `index.html` (한 파일짜리 웹앱, 약 1,800줄)

## 1. 목표

지금은 계산대 기기가 원본 기록을 들고 PeerJS(WebRTC)로 다른 기기와 직접 연결한다. 이걸 **Firebase Realtime Database(이하 RTDB)**가 원본을 들고, 기기 9대가 모두 RTDB에 붙는 구조로 바꾼다.

바꾸지 않는 것:
- 화면, 디자인, 문구, 애니메이션 전부
- 미리보기 모드(`DEMO`, `#demo`)와 같은 브라우저 연습 모드(`?local=1`)
- 역할 이름과 링크 형식 `?room=XXXXXX&role=counter`

바뀌는 것:
- 연결 방식: PeerJS → Firebase (방 코드 6자리)
- 원본 기록 위치: 계산대 localStorage → RTDB `/rooms/{방코드}`
- 동작 처리: 계산대가 `apply()`를 돌리던 방식 → 각 기기가 RTDB에 직접 쓰기(트랜잭션)

## 2. 지금 코드에서 알아야 할 곳

| 위치 | 하는 일 | 이번 작업 |
|---|---|---|
| `const LIB` (647줄 근처) | PeerJS, QR 라이브러리 주소 | PeerJS 빼고 Firebase SDK 추가 |
| `DEFAULT_STATE()` | 상태 기본값 (`schema:7`) | 그대로. RTDB 첫 생성 때 settings 기본값으로 씀 |
| `ROOM`, `ROLE`, `linkFor`, `go`, `newRoom` | 방 코드·역할·링크 | 방 코드를 **6자리**로 (`newRoom`, 입력칸 `maxlength`, 검사) |
| `apply(a, from)` (724줄~) | 모든 동작 처리 (place, pay, itemDone …) | 주문 하나를 바꾸는 부분을 **순수 함수로 분리** (아래 5장) |
| `send(a)` | 동작 보내기 | Firebase 모드면 `fbSend(a)`로 |
| `Net`, `startPeer`, `startLocal`, `flush`, `handleMsg`, `reply`, `sendAll`, `pushState` | 연결 계층 | `startPeer`를 `startFirebase`로 교체, 나머지는 demo/local용으로 남김 |
| `netBadge()` | 연결 상태 표시 | `.info/connected` 기준으로 |
| `STASH`, `offerStash`, `CAND`, `gotMine` | 계산대가 꺼졌을 때 다른 기기 기록 되찾기 | Firebase 모드에서는 **꺼 둠**(원본이 서버에 있으니 필요 없음) |
| `snapshot()`, `BKF`, `writeBackup()` | 1분 백업 | 그대로 유지(서버 장애 대비). 계산대만이 아니라 Firebase 모드에선 계산대·전광판 둘 다 |
| `render()` | 화면 다시 그리기 | 그대로. RTDB 변경이 오면 묶어서 한 번 호출 |

## 3. 데이터 구조 (RTDB)

```
/rooms/{ROOM}                 ROOM = 대문자·숫자 6자리 (예: K7QM2D)
  meta:      { createdAt, schema: 7, resetAt }
  settings:  { prices, soldout, flowerStock, rounds, grades, pin, shift, map, closed, closedAt }
  seq:       { cafe: 0, flower: 0 }          // 결제 번호 카운터
  stockUsed: 0                               // 잡아 둔 꽃 송이 수 (재고 검사용)
  orders/{orderId}: { ...지금 order 객체 그대로 }
  msgs/{msgId}:     { from, to, text, at }
  presence/{role}:  { screen, kind, lines, fopt, orderId, ts }   // 손님 키오스크 실시간 화면
  devices/{role}:   { online: true|false, at }                    // 기기 연결 표시
```

- 주문은 배열이 아니라 `orders/{id}` 객체로 저장한다. 화면에서 쓰는 `S.orders`는 받아서 배열로 만들어 둔다.
- `items` 배열은 RTDB에 그대로 넣어도 된다(인덱스 키로 저장됨). 읽을 때 배열로 돌아오는지 확인할 것.
- RTDB에 `undefined`를 쓰면 오류가 난다. 쓰기 전에 `undefined` 값을 지우는 `clean()`을 거칠 것.

## 4. 연결 흐름

1. 페이지 로드 → `ROOM`과 `ROLE`이 있고 `DEMO`·`?local=1`이 아니면 Firebase 모드.
2. Firebase SDK를 불러온 뒤 `signInAnonymously()`.
3. **계산대**: `/rooms/{ROOM}/meta`가 없으면 트랜잭션으로 만들고, `settings`를 `DEFAULT_STATE().settings`로 채우고, `seq`와 `stockUsed`를 0으로 둔다. 이미 있으면 그대로 이어서 쓴다. (계산대를 다른 기기로 바꿔도 같은 방 코드로 열면 이어짐)
4. **모든 기기**가 구독:
   - `settings`, `seq`, `meta` → `onValue`
   - `orders` → `onChildAdded` / `onChildChanged` / `onChildRemoved`로 `S.orders` 갱신
   - `msgs` → `query(limitToLast(80))` + `onValue`
   - `presence` → 계산대만 구독
   - `.info/connected` → `Net.open` 갱신 후 `netBadge()`
5. 변경이 들어오면 `requestAnimationFrame`으로 묶어서 `render()` 한 번. 손님 키오스크는 지금처럼 필요한 값이 바뀔 때만 다시 그린다(`lastFp` 비교 유지).
6. 연결 표시: `devices/{ROLE}`에 `{online:true, at:serverTimestamp()}`를 쓰고 `onDisconnect().set({online:false, at:serverTimestamp()})`. 손님 키오스크의 `presence/{ROLE}`도 `onDisconnect().remove()`.
7. 계산대 '기기 연결' 탭의 연결 상태는 `Net.seen` 대신 `devices`를 보고 표시한다.

## 5. 동작 처리 (핵심)

`apply()` 안에서 **주문 하나만 바꾸는 경우**를 순수 함수로 뽑는다.

```js
// 주문 하나에 동작을 적용한 새 주문을 돌려준다. 바꿀 게 없으면 null.
function reduceOrder(order, a, ctx){ /* ctx = { settings, from, now } */ }
```

- demo/local 모드: `apply()`가 `reduceOrder`를 불러서 `S.orders`를 바꾼다 (지금 동작과 같아야 함).
- Firebase 모드: `runTransaction(ref(db, rooms/ROOM/orders/id), cur => reduceOrder(cur, a, ctx) ?? undefined)`. `undefined`를 돌려주면 트랜잭션이 취소된다.

| 동작 | 누가 | Firebase에서 |
|---|---|---|
| `place` 카페 | 손님 키오스크 | 마감·품절을 `settings`로 확인 → `set(orders/id)` (status `pending`, `createdAt: serverTimestamp()`, `kiosk: ROLE`) |
| `place` 꽃 | 손님 키오스크 | 먼저 `stockUsed` 트랜잭션: `used + qty > flowerStock`이면 취소하고 키오스크에 "남은 꽃이 모자라요". 성공하면 `set(orders/id)` |
| `cancel`, `reject` | 키오스크, 계산대 | 주문 트랜잭션(pending일 때만 cancel). 꽃이면 성공 후 `stockUsed`를 qty만큼 되돌리는 트랜잭션 |
| `pay` | 계산대 | 아래 '번호 매기기' 참고 |
| `itemDone`, `pickup`, `recall`, `fready`, `fpick`, `delivered`, `setRound`, `back` | 제조·꽃·계산대 | 주문 트랜잭션 + `reduceOrder` |
| `deliverStart` (여러 건) | 꽃 | 주문마다 트랜잭션 |
| `settings` | 계산대, 제조(품절) | `update(settings, patch)`. `soldout`, `prices`처럼 객체인 값은 하위 키 하나만 바꿀 것 (`settings/soldout/tea`) |
| `msg` | 직원 화면 | `push(msgs, {from:ROLE, to, text, at: serverTimestamp()})` |
| `presence` | 손님 키오스크 | `set(presence/ROLE, data)` (지금처럼 바뀔 때만) |
| `reset` | 계산대 (비밀번호) | `orders`, `msgs`, `seq`, `stockUsed`, `presence` 지우고 `meta/resetAt` 갱신 |
| 새 동작 `wipe` | 계산대 (비밀번호) | 축제 끝난 뒤 `/rooms/{ROOM}` 통째로 삭제. 정산 탭에 '기록 지우기' 버튼, 마감 뒤에만 보이게 |

### 번호 매기기 (`pay`)

번호표 묶음과 화면 번호가 어긋나면 안 되므로 순서를 지킨다.

1. 주문 트랜잭션으로 `pending → paying`(임시 상태, `payBy: ROLE`)을 잡는다. 실패하면 멈춤.
2. `seq/{kind}` 트랜잭션으로 번호 `n`을 받는다 (`cafe`는 n, `flower`는 100+n).
3. 주문 트랜잭션으로 `paying → making|ready|prep`, `no`, `paidAt`, 꽃 배달이면 `round` 설정. 이 부분은 지금 `apply`의 `pay` 내용을 `reduceOrder`로 옮긴 것과 같다.
4. 2나 3이 실패하면 주문을 `pending`으로 되돌리고 계산대에 "결제 처리 중 문제가 생겼어요. 다시 눌러 주세요" 토스트.
5. 화면에서 `paying` 상태는 결제 대기와 같게 보이되 버튼을 잠근다.

계산대는 한 대라서 실제 경쟁은 거의 없지만, 같은 주문을 두 번 누르는 경우를 1번이 막는다.

### 재고

- `flowerLeft()`는 지금처럼 주문에서 계산해 화면에 쓴다.
- 주문을 받을지 말지는 `stockUsed` 트랜잭션으로만 정한다. 둘이 어긋나지 않게 `place`/`cancel`/`reject`에서 같이 움직일 것.

## 6. 오프라인과 끊김

- RTDB 웹 SDK는 페이지가 열려 있는 동안 쓰기를 메모리에 쌓아 두었다가 다시 연결되면 보낸다. 새로고침하면 사라지므로, 쌓인 쓰기가 있으면 `netBadge()`에 "연결 끊김 · 다시 연결되면 보내요"를 띄운다.
- 트랜잭션은 연결이 끊긴 동안 기다렸다가 재연결 후 서버 값으로 다시 돈다. 꽃 배달 담당 폰에서 '전달 완료'를 누른 뒤 화면에는 바로 반영돼 보이게 한다(로컬 결과 표시).
- `.info/connected`가 15초 이상 false면 화면 위에 작은 경고 줄을 띄운다.

## 7. 보안

- 익명 로그인 필수. 규칙은 함께 보낸 `database.rules.json`을 Firebase 콘솔 → Realtime Database → 규칙에 붙여 넣는다.
- 루트 읽기를 막아 두었으므로 방 목록은 볼 수 없고, 방 코드 6자리를 알아야 들어올 수 있다.
- 방 코드는 헷갈리는 글자(0·O·1·I) 없이 6자리로 만든다.
- `firebaseConfig`의 apiKey는 공개돼도 되는 값이다. 코드 맨 위 `FIREBASE_CONFIG` 상수에 넣는다.
- 받는 사람 학번·이름이 서버에 저장되므로, 축제 뒤 '기록 지우기'를 꼭 안내한다.

## 8. 계산대가 꺼졌을 때

원본이 서버에 있으므로 다른 기기에서 처음 화면 → 방 코드 → '이 코드로 계산대 다시 열기'만 하면 그대로 이어진다. `STASH`/`gotMine` 배너는 Firebase 모드에서 나오지 않게 한다.

## 9. 시험 방법

1. **Firebase Emulator** (`firebase-tools`, 자바 필요)로 Database·Auth 에뮬레이터를 띄우고 `connectDatabaseEmulator`, `connectAuthEmulator`로 연결하는 `?emu=1` 옵션을 둔다.
2. Playwright로 브라우저 **컨텍스트를 따로** 9개 열어(기기 9대 흉내) 아래를 자동 확인:
   - 카페 주문 → 결제 → 번호 1 → 제조 1·2·3 완료 → 전광판 호출 → 수령 완료
   - 쿠키만 주문 → 결제하자마자 준비 완료
   - 꽃 직접 가져가기 2송이 → 번호 101 → 포장 완료 → 가져감 (손편지 확인 팝업 포함)
   - 꽃 대신 전해 주기 → 회차 → 배달 시작 → 경로 표시 → 전달 완료
   - 꽃 재고 3송이로 설정 → 키오스크 두 대가 동시에 2송이씩 주문 → 한 건만 받아지는지
   - 주문 거절 → 키오스크에 이유 표시
   - 같은 주문 결제 버튼 빠르게 두 번 → 번호 하나만
   - 계산대 페이지 닫았다가 다른 컨텍스트에서 계산대 다시 열기 → 주문 그대로
   - 배달 폰 컨텍스트 오프라인(`context.setOffline(true)`) → 전달 완료 → 온라인 → 반영
   - 메시지 보내기 → 받는 화면 팝업
   - 미리보기(`#demo`)와 `?local=1`이 예전처럼 동작
3. 마지막으로 실제 Firebase 프로젝트에서 휴대폰 2대 + 노트북으로 한 바퀴.

## 10. 배포

- GitHub Pages에 `index.html` 하나를 올린다 (Firebase Hosting을 써도 된다).
- 배포 주소에서 Firebase 모드가 켜지는지, 미리보기 주소(`#demo`)는 Firebase 없이 도는지 확인.

## 11. 완료 기준

- 화면과 문구는 지금과 똑같다.
- 9장의 시험 항목이 모두 통과한다.
- 콘솔 오류가 없다.
- 방 코드 6자리, 기록 지우기 버튼, 연결 끊김 표시가 들어가 있다.
- `FIREBASE_CONFIG`만 바꾸면 다른 Firebase 프로젝트로도 돌아간다.
