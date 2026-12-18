# 꽃이 가는 카페 · Firebase 연동 작업 폴더

| 파일 | 내용 |
|---|---|
| `index.html` | 지금 키오스크 전체 코드 (미리보기 최신본) |
| `DESIGN.md` | Firebase 연동 설계서. Claude Code가 이걸 보고 작업해요 |
| `CLAUDE_CODE_PROMPT.md` | Claude Code에 붙여 넣을 프롬프트 |
| `database.rules.json` | Firebase 보안 규칙 (콘솔에 붙여 넣기) |
| `handouts/` | 인쇄물: 배달 확인 안내문(QR), 손편지 쓰는 법, 카드 견본 (A4 PDF 그대로 인쇄) |

## 순서

1. **Firebase 콘솔** (console.firebase.google.com)
   1. 프로젝트 추가 → 이름 `gaon-kiosk` → 애널리틱스는 꺼도 돼요
   2. 빌드 → Realtime Database → 데이터베이스 만들기 → 위치 **싱가포르(asia-southeast1)** → 잠금 모드
   3. 빌드 → Authentication → 시작하기 → 로그인 방법 → **익명** 사용 설정
   4. Realtime Database → 규칙 탭 → `database.rules.json` 내용을 통째로 붙여 넣고 게시
   5. 톱니바퀴 → 프로젝트 설정 → 내 앱 → `</>` 웹 앱 등록 → `firebaseConfig` 복사
2. `CLAUDE_CODE_PROMPT.md`의 상자 안 글에 `firebaseConfig`를 넣고 Claude Code에 붙여 넣기
3. Claude Code가 끝나면 나온 `index.html`을 GitHub Pages에 올리기
4. 휴대폰 2대 + 노트북으로 실제 주문 한 바퀴 돌려 보기
5. 축제가 끝나면 계산대 정산 탭에서 정산표를 받고 **기록 지우기**

## 손님 폰 배달 확인 (`?find=1`)

- 인쇄물 QR은 `https://flowercafe-gaon.web.app/?find=1` 로 고정돼 있어요. 계산대를 켜면 그 방이 '지금 방'으로 잡혀서 QR이 자동으로 그 방을 봐요.
- 키오스크 배달 완료 화면의 QR은 방 코드가 들어간 주소라 언제나 그 방을 봐요.
- 확인 화면에는 받는 사람(학년·반·이름)으로 찾은 상태·회차·송이만 나오고, 보낸 사람은 서버 사본에도 저장하지 않아요.
- 배달 시간이 바뀌면 `handouts/find-poster.html` 아래쪽 4개 시간을 고친 뒤 다시 인쇄하세요.

## 보안 (2026-12-18 점검)

| 지키는 것 | 어떻게 |
|---|---|
| 주문·이름 기록 | 방 코드(8자리, 약 1조 가지)를 아는 기기만 읽고 씀. 방 목록은 아무도 못 봄 |
| 방 코드 | 손님 화면·QR·인쇄물·`active`에는 방 코드가 아니라 공개용 확인 번호(24자)만 나감 |
| 배달 확인 사본 | 받는 사람 칸을 정확히 알아야 읽힘(목록 불가). 쓰기는 그 방 직원 기기만 (`rooms/방/staff/uid` 등록) |
| 화면에 코드 끼워 넣기(XSS) | 서버 값은 아는 칸만 정해진 모양으로 걸러서 씀 + 이름은 모두 이스케이프 |
| 외부 스크립트 | 보안 정책(CSP): 이 파일 안 스크립트(해시 일치)와 Firebase SDK만 실행. QR 라이브러리는 파일 안에 넣음 |
| 다른 사이트에 끼워 넣기 | 직원·손님 화면은 iframe 안에서 안 열림 |
| 주소 새어 나감 | `referrer=strict-origin` (방 코드가 든 주소를 다른 사이트로 안 보냄), 검색 엔진 수집 금지 |

- **index.html의 `<script>`를 고친 뒤에는 꼭** `node tools/csp.cjs` 를 실행해 보안 정책 해시를 갱신하세요. 안 하면 화면이 안 떠요.
- 화면 코드(HTML·JS)는 브라우저가 받아야 실행되므로 누구나 볼 수 있어요. 코드 안에 비밀은 없어요 (Firebase apiKey는 공개용 식별자).
- 방 코드는 마스터 키예요. 직원 링크·방 코드는 단체방에 올리지 말고, 키오스크는 화면 고정(안내 모드)으로 주소창을 숨기세요.


## 관리자 채널 (주인만, 보기 전용)

- 계산대 **기기 연결** 탭 맨 아래 **관리자 채널 → 열기**에서 관리자 비밀번호(6자 이상)를 처음 한 번 정하면 링크·QR이 보여요.
- 내 폰으로 열고 같은 비밀번호를 넣으면 그 폰이 기억해요. **잠그기**로 잊게 할 수 있어요.
- 키오스크·계산대·제조 3줄·꽃 1·2학년·직접 가져가기·전광판·메시지·최근 주문과 매출을 실시간으로 보여요. 오래 기다리는 주문은 빨갛게 표시해요.
- 서버에 아무것도 쓰지 않아요 (직원 등록·연결 표시 없음) → 다른 기기의 기기 목록에 안 떠요.
- 미리보기: `index.html?admin=1#demo` → 위 막대의 **관리자**.
- 손님 키오스크는 1대(`kiosk-1`)만 써요. `role=kiosk-2`는 고장 대비 예비 주소로만 남아 있고 목록에는 안 보여요.

## 친구용 안내서 (guide.html)

- 주소: `https://flowercafe-gaon.web.app/guide.html`
- 이름을 적으면 1·2교시 / 3·4교시 역할과 "설명 보기", "실제로 해 보기" 버튼이 나온다.
- 명단은 이름 그대로 넣지 않고 `sha256("gaon-cafe-2026|이름")` 앞 16자리만 넣는다. 명단이 바뀌면 이 표(`ROSTER`)만 바꾸면 된다.
- "실제로 해 보기"는 `index.html?tour=역할#demo`로 열린다. Firebase를 쓰지 않는 미리보기 위에 할 일을 한 단계씩 짚어 준다.
  역할: `kiosk`(미소지기), `counter`, `bar-1`·`bar-2`·`bar-3`, `flower`(꽃 안내), `d1`·`d2`(배달), `board`
- 안내서 그림은 `guide/*.jpg` (미리보기 화면을 찍은 것).
- 스크립트를 고치면 `node tools/csp.cjs` (index.html, guide.html 둘 다 갱신).

## 배포 (Firebase Hosting)

- 주소: `https://flowercafe-gaon.web.app` (프로젝트 `gaon-kiosk`, 사이트 `flowercafe-gaon`)
- `claude/adoring-bell-sk3oe3` 브랜치에 올리면 `.github/workflows/deploy.yml`이 자동 배포한다.
  저장소 비밀 값 `FIREBASE_SERVICE_ACCOUNT_GAON_KIOSK`가 있어야 하고, 없으면 배포를 건너뛴다.
- 손으로 배포: `firebase deploy --only hosting` (보안 규칙은 `firebase deploy --only database`)
- 올라가는 파일은 `firebase.json`의 `hosting.ignore`로 거른다 (test, tools, 문서, 로그는 안 올라감).
