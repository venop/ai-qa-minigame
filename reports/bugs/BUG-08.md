# BUG-08 GM API 입력 오류의 에러 코드가 기획(INVALID_VALUE)과 다름 (INVALID_PARAM·INVALID_PITY·INVALID_SEED)

- 후보 번호: C-08
- 심각도: **Minor**
  - 판단 근거 (AI 추정 2026-11-25, QA 확인 2026-11-27): QA용 GM API만 해당. 거부(400)와 상태 유지는 정상. 에러 코드로 판단하는 도구와 화면 문구만 어긋남
- 분류: 추가 발견 — 기획 미반영 (빌드 후 확정한 결정 D-04, D-05, D-06이 반영되지 않음)
- 발견 방식: API·TC 자동화 (4단계 TC-GM-006·012·013·014·019 첫 실행 실패 → API 직접 호출 재현, 2026-11-25)

## 환경
- 서버: 로컬 게임 서버 http://localhost:3000, `npm run start:gm` (GM_ENABLED=true)
- 클라이언트: API 직접 호출 (Node 26.13.1 fetch), Windows 11 Pro. 화면 확인은 Chromium 159.0.8154.6 (Playwright 1.65.1)
- 발견일 2026-11-25 / 재현 확인일 **2026-11-27**

## 관련 기획
- D-04, D-05, D-06 GM API 입력 오류는 공통 코드 INVALID_VALUE (2026-11-24 빌드 이후 확정)
- GD-UI-04 에러 문구 매핑 (INVALID_VALUE → "잘못된 값입니다")

## 사전조건
- 시작 상태 (reset 직후)

## 재현 절차 (각 줄마다 `POST /api/gm/reset` 후 1건)
| 요청 | 보낸 값 |
| --- | --- |
| `POST /api/gm/give` | `{"gold":-100}`, `{"gems":-1}`, `{"gold":"abc"}`, `{"gems":null}`, `{"gold":-1}` |
| `POST /api/gm/set-pity` | `{"count":80}`, `{"count":-1}`, `{"count":1.5}`, `{"count":"10"}`, `{}` |
| `POST /api/gm/seed` | `{"seed":null}`, `{}` |
- 화면: 접속 → GM 탭 → 골드 칸 "-100" → 지급

## 기대 결과
- 모두 HTTP 400 `{"error":"INVALID_VALUE"}`, 상태 변경 없음
- 화면: "잘못된 값입니다"

## 실제 결과
- give 5건: HTTP 400 `{"error":"`**INVALID_PARAM**`"}`
- set-pity 5건: HTTP 400 `{"error":"`**INVALID_PITY**`"}`
- seed 2건: HTTP 400 `{"error":"`**INVALID_SEED**`"}`
- 상태는 모두 유지 (마지막 state: 골드 10,000, 젬 3,000, pity 0, 인벤 0)
- 화면: "오류가 발생했습니다 (INVALID_PARAM)" (천장 칸은 INVALID_PITY, 시드 칸은 INVALID_SEED)

## 재현율
- **3/3** (2026-11-27, `node scripts/bugs/repro.ts 08`, 12개 입력 모두 매회 같은 코드)

## 영향
- 유저: 일반 유저에게는 영향 없음 (GM 모드 전용)
- 운영·QA: GM 화면이 정해진 문구 대신 일반 오류 문구를 보여 줌. INVALID_VALUE로 판정하는 자동화 도구·스크립트가 오동작함

## 근거
- TC: TC-GM-006 음수·잘못된 값 지급, TC-GM-010 잘못된 시드 값, TC-GM-012 범위 초과 80, TC-GM-013 범위 미만 -1, TC-GM-014 정수 아닌 값, TC-GM-019 give 경계 (-1·0·1) (test-run.csv Fail)
- 결과 파일: reports/runs/results-2026-11-25_134541.json
- 탐색 기록: reports/exploration/CH-08.md (화면 문구)
- 재현 확인 원본: reports/bugs/raw/repro-2026-11-27_162113.json
- 후보 기록: reports/candidates.md C-08

## 원인 추정 (블랙박스)
- API마다 에러 코드를 따로 정의했고, 빌드 이후 확정한 D-04~D-06(공통 INVALID_VALUE)이 개발에 전달되지 않은 것으로 **추정**. 기획-개발 확인 필요
