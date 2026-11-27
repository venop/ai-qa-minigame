# BUG-09 GM seed API가 0 이상 정수가 아닌 값("abc", -1, 1.5)을 받아들이고 기존 시드를 바꿈

- 후보 번호: C-09
- 심각도: **Minor**
  - 판단 근거 (AI 추정 2026-11-25, QA 확인 2026-11-27): QA용 GM API만 해당. 다만 잘못된 값을 넣은 테스트가 의도와 다른 시드로 조용히 실행되어 테스트 신뢰성에 영향
- 분류: 추가 발견 — 기획 미반영 (빌드 후 확정한 결정 D-05가 반영되지 않음)
- 발견 방식: API·TC 자동화 (4단계 TC-GM-010·020 첫 실행 실패 → API 직접 호출 재현, 2026-11-25)

## 환경
- 서버: 로컬 게임 서버 http://localhost:3000, `npm run start:gm` (GM_ENABLED=true). 뽑기 응답 약 0.31초
- 클라이언트: API 직접 호출 (Node 26.13.1 fetch), Windows 11 Pro. 화면 확인은 Chromium 159.0.8154.6 (Playwright 1.65.1)
- 발견일 2026-11-25 / 재현 확인일 **2026-11-27**

## 관련 기획
- D-05 seed는 0 이상 정수. 그 외는 INVALID_VALUE (2026-11-24 빌드 이후 확정)
- GD-GM-03 같은 시드면 같은 결과, reset하거나 새 시드를 줄 때까지 유지

## 사전조건
- 시작 상태 (reset 직후)

## 재현 절차 (모든 요청은 순서대로)
- 경로 A (잘못된 값 거부 여부): 값마다 `POST /api/gm/reset` → `POST /api/gm/seed {"seed":"abc"}` / `{"seed":-1}` / `{"seed":1.5}`
- 경로 B (기존 시드 유지 여부)
  1. `POST /api/gm/reset` → `POST /api/gm/seed {"seed":12345}` → `POST /api/gacha {"count":10}` → 등급 기록 (기준)
  2. `POST /api/gm/reset` → `POST /api/gm/seed {"seed":12345}`
  3. `POST /api/gm/seed {"seed":"abc"}` → `{"seed":-1}` → `{"seed":1.5}`
  4. `POST /api/gacha {"count":10}` → 등급을 1번과 비교

## 기대 결과
- 경로 A: 모두 HTTP 400 `{"error":"INVALID_VALUE"}`
- 경로 B: 잘못된 시드가 거부되어 seed 12345 유지 → 4번 등급 = 1번 등급 (**CBCCCBACCC**)

## 실제 결과
- 경로 A: 모두 HTTP **200** `{"result":{"seed":"abc"}}` / `{"result":{"seed":-1}}` / `{"result":{"seed":1.5}}`
- 경로 B: 1번 CBCCCBACCC, 4번 **CSCCCBCCCA** (기존 시드가 바뀜)
- 화면 GM 탭 시드 칸(type=text)에서도 "abc"·"-1"·"1.5" 모두 200, 에러 문구 없음 ("1.5"는 문자열로 전송됨)
- 정상 범위: seed 0·1은 200이고 재현됨, null·{}는 거부됨 (에러 코드는 BUG-08)

## 재현율
- **3/3** (2026-11-27, `node scripts/bugs/repro.ts 09`)

## 영향
- 유저: 일반 유저에게는 영향 없음 (GM 모드 전용)
- 운영·QA: 시드 입력 실수(문자열, 소수)가 에러 없이 받아들여져 재현 테스트가 의도와 다른 난수로 실행됨. 버그 재현 절차를 공유할 때 "같은 시드인데 결과가 다르다"는 혼선이 생김. 이번 수행의 사전조건 도구는 정수 시드만 쓰고 분기를 확인하므로 기존 결과에는 영향 없음

## 근거
- TC: TC-GM-010 잘못된 시드 값, TC-GM-020 seed 경계 (-1·0·1) (test-run.csv Fail)
- 탐색 기록: reports/exploration/CH-08.md (화면 시드 칸)
- 재현 확인 원본: reports/bugs/raw/repro-2026-11-27_162113.json
- 후보 기록: reports/candidates.md C-09

## 원인 추정 (블랙박스)
- seed 검사가 "값이 있는지(null·누락 아님)"만 보고 "0 이상 정수인지"는 보지 않는 것으로 **추정**. 빌드 이후 확정한 D-05가 개발에 전달되지 않았을 가능성 있음. 기획-개발 확인 필요
