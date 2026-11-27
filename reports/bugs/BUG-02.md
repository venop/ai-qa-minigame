# BUG-02 젬이 뽑기 비용과 정확히 같으면 뽑기가 거부됨 (젬 100에서 1회, 젬 900에서 10연 → INSUFFICIENT_GEMS)

- 후보 번호: C-02
- 심각도: **Major**
  - 판단 근거 (QA, 2026-11-27): 유료 재화의 마지막 100젬(또는 900젬)을 쓸 수 없음. 젬을 0으로 만들 방법이 없어 CS로 이어짐
- 분류: 심은 버그 #3
- 발견 방식: API·TC 자동화 (4단계, 공통 도구 확인 테스트 "젬 0·인벤 33칸" 실패 → curl 재현, 2026-11-25)

## 환경
- 서버: 로컬 게임 서버 http://localhost:3000, `npm run start:gm` (GM_ENABLED=true). 뽑기 응답 약 0.31초
- 클라이언트: API 직접 호출 (Node 26.13.1 fetch), Windows 11 Pro. 브라우저 사용 안 함
- 발견일 2026-11-25 / 재현 확인일 **2026-11-27**

## 관련 기획
- GD-CUR-02 재화는 음수가 될 수 없다. 부족하면 거부하고 INSUFFICIENT_GEMS
- GD-GACHA-01 1회 젬 100, 10연 젬 900

## 사전조건
- 시작 상태 젬 3,000 (reset 직후). 시드 불필요 (등급과 무관)

## 재현 절차 (모든 요청은 순서대로)
- 경로 A (젬 100에서 1회)
  1. `POST /api/gm/reset`
  2. `POST /api/gacha {"count":10}` ×3 → `POST /api/gacha {"count":1}` ×2 (젬 100, 인벤 32칸)
  3. `POST /api/gacha {"count":1}`
- 경로 B (젬 900에서 10연)
  1. `POST /api/gm/reset`
  2. `POST /api/gacha {"count":10}` ×2 → `POST /api/gacha {"count":1}` ×3 (젬 900, 인벤 23칸)
  3. `POST /api/gacha {"count":10}`
- 대조 (젬 101에서 1회)
  1. `POST /api/gm/reset` → 10연 ×3 → 1회 ×2 (젬 100) → `POST /api/gm/give {"gems":1}` (젬 101)
  2. `POST /api/gacha {"count":1}`

## 기대 결과
- 경로 A: HTTP 200, 젬 **0**, 인벤 33칸
- 경로 B: HTTP 200, 젬 **0**, 인벤 33칸
- 대조: HTTP 200, 젬 1

## 실제 결과
- 경로 A: HTTP **400 {"error":"INSUFFICIENT_GEMS"}**, 젬 100·인벤 32칸 그대로
- 경로 B: HTTP **400 {"error":"INSUFFICIENT_GEMS"}**, 젬 900·인벤 23칸 그대로
- 대조: HTTP 200, 젬 1 (비용보다 1 많으면 정상)
- 참고: 골드가 강화 비용과 정확히 같을 때(골드 1,000, +0 강화)는 정상 처리되어 골드 0

## 재현율
- **3/3** (2026-11-27, `node scripts/bugs/repro.ts 02`)

## 영향
- 유저: 마지막 100젬·900젬을 쓸 수 없음. 젬이 항상 1 이상 남음. 유료 재화라 "젬이 있는데 뽑기가 안 된다" 문의가 생김
- 운영: 젬 0 상태를 만들 수 없어 젬 0 관련 기능(충전 유도, 부족 안내)의 검증이 막힘. 이번 수행에서도 TC-CUR-005, TC-UI-011이 Blocked

## 근거
- TC: TC-CUR-007 젬 정확히 비용만큼, TC-GACHA-003 10연 젬 정확히 900 (test-run.csv Fail). Blocked: TC-CUR-005, TC-UI-011
- 재현 확인 원본: reports/bugs/raw/repro-2026-11-27_162204.json (같은 날 162113 파일의 BUG-02 대조 경로는 스크립트 경로 오류로 젬 201에서 시작해 버리고 다시 실행함)
- 후보 기록: reports/candidates.md C-02

## 원인 추정 (블랙박스)
- 젬 비교가 `젬 >= 비용`이 아니라 `젬 > 비용`으로 구현된 것으로 **추정** (정확히 경계에서만 틀림). BUG-06(판매 한도)·BUG-07(+7 하락)과 같은 유형이라 비교 조건 전체 점검 권장
