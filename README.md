# 꽃이 가는 카페 · Firebase 연동 작업 폴더

| 파일 | 내용 |
|---|---|
| `index.html` | 지금 키오스크 전체 코드 (미리보기 최신본) |
| `DESIGN.md` | Firebase 연동 설계서. Claude Code가 이걸 보고 작업해요 |
| `CLAUDE_CODE_PROMPT.md` | Claude Code에 붙여 넣을 프롬프트 |
| `database.rules.json` | Firebase 보안 규칙 (콘솔에 붙여 넣기) |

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
