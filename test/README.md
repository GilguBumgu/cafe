# 자동 시험 (Firebase 에뮬레이터 + Playwright, 기기 9대)

1. `npm i -g firebase-tools` (Java 25 이상 필요)
2. 이 폴더 위(`cafe/`)에서 에뮬레이터: `firebase emulators:start --only auth,database --project demo-gaon-kiosk`
3. 다른 창에서 정적 서버: `python3 -m http.server 8080 --bind 127.0.0.1`
4. `npm i playwright` 후 `node test/e2e.cjs`

- 키오스크·계산대 주소 끝에 `&emu=1`이 붙으면 에뮬레이터에 붙어요 (실제 Firebase를 건드리지 않음).
- 인터넷이 막힌 곳에서는 `SDK_DIR=<firebase-app.js 등을 묶은 폴더>`로 gstatic 대신 로컬 SDK를 씁니다.
- 결과는 `test/result.json`에도 남아요.
