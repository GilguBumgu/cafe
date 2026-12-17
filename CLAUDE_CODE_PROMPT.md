# Claude Code에 붙여 넣을 프롬프트

먼저 이 폴더(`index.html`, `DESIGN.md`, `database.rules.json`)를 작업 폴더에 넣고, Claude Code를 그 폴더에서 연 다음, 아래 상자 안의 글을 그대로 붙여 넣으세요.
`firebaseConfig` 자리에는 Firebase 콘솔에서 복사한 값을 넣으세요.

---

```
학교 축제 부스 '꽃이 가는 카페' 주문 키오스크(index.html, 한 파일짜리 웹앱)의 기기 연결을
PeerJS에서 Firebase Realtime Database로 바꿔 줘. 설계는 DESIGN.md에 있어. 먼저 DESIGN.md와
index.html을 끝까지 읽고 시작해.

## 지켜야 할 것
- 화면, 디자인, 문구, 애니메이션은 바꾸지 마. 연결 계층과 동작 처리만 바꿔.
- 미리보기 모드(#demo)와 같은 브라우저 연습 모드(?local=1)는 Firebase 없이 지금처럼 돌아야 해.
- 한 파일(index.html) 구조를 유지해. 빌드 도구 쓰지 마.
- Firebase JS SDK는 gstatic CDN의 모듈 방식(firebase-app, firebase-auth, firebase-database)으로,
  지금 나와 있는 최신 안정 버전을 공식 릴리스 노트에서 확인해서 버전을 고정해 줘.
- 코드 맨 위에 FIREBASE_CONFIG 상수를 두고 아래 값을 넣어 줘:

firebaseConfig = {
  여기에 Firebase 콘솔에서 복사한 값을 붙여 넣기
}

## 할 일 (DESIGN.md 순서대로)
1. apply()에서 주문 하나를 바꾸는 부분을 reduceOrder(order, action, ctx) 순수 함수로 분리하고,
   demo/local 모드가 예전과 똑같이 동작하는지 먼저 확인해.
2. startPeer()를 startFirebase()로 바꿔: 익명 로그인 → 방 만들기/이어 쓰기 → 구독(settings, seq,
   meta, orders 자식 이벤트, msgs 최근 80개, 계산대만 presence) → .info/connected로 연결 표시.
3. send()가 Firebase 모드일 때 fbSend()로 가게 하고, 동작마다 DESIGN.md 5장 표대로 처리해.
   결제(pay)는 'paying' 임시 상태 → seq 트랜잭션 → 확정 순서를 꼭 지켜. 꽃 재고는 stockUsed 트랜잭션.
4. 방 코드를 6자리로 바꾸고(헷갈리는 글자 빼기), 정산 탭에 마감 뒤에만 보이는 '기록 지우기'(비밀번호 확인)를 넣어.
5. 기기 연결 표시는 devices/{role} + onDisconnect, 손님 키오스크 실시간 화면은 presence/{role}.
6. Firebase 모드에서는 STASH/gotMine 배너를 끄고, 1분 백업(snapshot, 백업 파일)은 계산대·전광판에서 유지해.
7. 연결 끊김 표시와 15초 넘게 끊겼을 때 경고 줄을 넣어.

## 시험
- firebase-tools 에뮬레이터(Database, Auth)를 띄우고 ?emu=1이면 에뮬레이터에 붙게 해.
- Playwright로 브라우저 컨텍스트를 따로 9개 열어서 DESIGN.md 9장의 시험 항목을 전부 자동으로 돌려 줘.
  실패하면 고치고 다시 돌려. 콘솔 오류가 하나도 없어야 해.
- 마지막에 시험 결과 표(항목, 통과 여부)와 바꾼 함수 목록을 보여 줘.

## 끝나면
- database.rules.json을 Firebase 콘솔 규칙에 붙여 넣으라고 알려 줘 (규칙을 바꿨다면 바뀐 파일로).
- GitHub Pages에 올릴 최종 index.html 위치를 알려 줘.
- 실제 Firebase 프로젝트에서 휴대폰 2대로 확인할 순서를 5줄 안으로 정리해 줘.
```

---

## Claude Code가 물어볼 수 있는 것

- **Java가 없다고 하면**: 에뮬레이터에 필요해요. "설치해 줘"라고 하면 설치해 줘요. 설치가 어렵다면 "에뮬레이터 없이 실제 Firebase 프로젝트로 시험해 줘"라고 하세요. 다만 시험 데이터가 실제 데이터베이스에 남으니 끝나고 '기록 지우기'를 눌러 주세요.
- **규칙을 바꾸자고 하면**: 이유를 듣고 괜찮으면 허락하세요. 단, `.read: true`처럼 누구나 읽게 여는 건 안 돼요.
