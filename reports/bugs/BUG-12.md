# BUG-12 서버 재시작 뒤 열려 있던 화면에서 판매하면 화면에 보이는 것과 다른 아이템이 팔림 (화면 "C #3 · 100" → B가 팔려 300골드)

- 후보 번호: C-12
- 심각도: **Major**
  - 판단 근거 (기획, 2026-11-27): 기획에 명시된 규칙은 없지만, 표시와 처리 대상이 달라 유저가 보지 않은 아이템을 잃음. 안내 문구도 없음
- 분류: 추가 발견 — 기획 공백 (D-13은 "재시작하면 시작 상태"만 정하고, 재시작 전에 열린 화면의 요청 처리 규칙은 없음)
- 발견 방식: AI 탐색 (6단계 CH-03에서 GM reset 경로로 먼저 관찰 → 질문 Q-CH03-2 → CH-04에서 서버 재시작으로 확인 → 기획 판단으로 후보 등록, 2026-11-27)

## 환경
- 서버: 로컬 게임 서버 http://localhost:3000, `npm run start:gm` (GM_ENABLED=true). 재시작은 서버 창에서 Ctrl+C → `npm run start:gm` (사람이 함)
- 브라우저: Chromium 159.0.8154.6 (Playwright 1.65.1, headless), Windows 11 Pro
- 발견일 2026-11-27 / 재현 확인일: GM reset 경로 **2026-11-27 16:23**, 서버 재시작 경로 **2026-11-27 16:36**
- 이번 재시작 확인 때 사용자가 서버를 뽑기 지연 0으로 다시 켬 (사용자 설명. 재시작 뒤 1회 뽑기 응답 약 6ms). 이 버그는 뽑기 지연과 무관

## 관련 기획
- D-13 서버 데이터는 메모리에만 저장, 다시 켜면 시작 상태로 초기화
- D-05 (아이템 번호가 재시작·reset 뒤 1부터 다시 시작하는 것과 관련)
- GD-UI-02 인벤토리 화면

## 사전조건
- seed 12345 10연 (옛 #3 = C), seed 999 10연 (새 #3 = B)로 옛 화면과 새 상태의 #3이 항상 다름

## 재현 절차
1. `POST /api/gm/reset` → `POST /api/gm/seed {"seed":12345}` → `POST /api/gacha {"count":10}` (#3 = C)
2. 브라우저로 http://localhost:3000 접속 → `tab-inventory` 클릭. 3번째 줄 "C +0 #3 … 판매 🪙 100" 확인
3. 서버를 끄고 다시 켬 (Ctrl+C → `npm run start:gm`). **브라우저는 새로고침하지 않음**
4. `GET /api/state` → 시작 상태 확인 (골드 10,000, 젬 3,000, pity 0, 인벤 0)
5. `POST /api/gm/seed {"seed":999}` → `POST /api/gacha {"count":10}` → 새 아이템 #1C #2C **#3B** #4C #5C #6C #7A #8C #9C #10B
6. 열려 있던 화면에서 "C +0 #3 · 판매 🪙 100" 줄의 `btn-sell` 클릭
- GM reset 경로: 3~4번을 `POST /api/gm/reset`으로 대신 (같은 증상)
- 스크립트: `node scripts/exploration/c12-stale-item.ts --restart` (재시작 경로 1회, 사람이 서버를 끄고 켬) / `node scripts/exploration/c12-stale-item.ts 3` (GM reset 경로)

## 기대 결과
- 화면에 보인 아이템이 처리되거나, 처리할 수 없으면 거부하고 안내 (유저가 보지 않은 아이템은 처리되지 않음)

## 실제 결과
- 요청 `{"itemId":3}` → HTTP 200, result.gold **300** (새 #3인 **B**가 팔림), 골드 10,300
- 화면에 문구 없음. 판매 뒤 목록이 새 인벤(#3 없음)으로 바뀜
- 정상 범위: 재시작 직후 새 아이템이 생기기 전(인벤 0)에 옛 화면에서 조작하면 ITEM_NOT_FOUND로 거부되고 "아이템을 찾을 수 없습니다" 표시

## 재현율
- GM reset 경로: **3/3** (2026-11-27 16:23, `node scripts/exploration/c12-stale-item.ts 3`)
- 서버 재시작 경로: **1/1** (2026-11-27 16:36, `node scripts/exploration/c12-stale-item.ts --restart`, 사용자가 서버를 끄고 켬). 화면 "C +0 #3 · 판매 🪙 100" → 요청 {"itemId":3} → 200, result.gold 300, 문구 없음. 재시작 직후 state 골드 10,000·젬 3,000·pity 0·인벤 0 (D-13)
  - 이전 기록: 3/3 (2026-11-27 13:03·15:25·15:29) + CH-04 처음 탐색 1/1 (시드 없음, 화면 "A +1 #7 · 판매 1,000" → 100골드). 합계 재시작 경로 5/5

## 영향
- 유저: 서버 점검·재시작 중 화면을 열어 둔 유저가 보이는 것과 다른 아이템을 판매·강화함 (예: A를 판다고 생각했는데 C가 팔림. 원래 아이템은 재시작으로 이미 사라짐). 받은 골드도 표시와 다름
- 운영: 점검 뒤 "다른 아이템이 팔렸다" 문의가 생기는데, 서버 기록상 정상 요청이라 원인 추적·보상 판단이 어려움. 실제 서비스에서 데이터 유지 방식이 달라도 "번호 재사용 + 옛 화면"이 겹치면 같은 문제가 남음

## 근거
- 탐색 기록: reports/exploration/CH-04.md, reports/exploration/CH-03.md
- 재현 원본: reports/exploration/raw/c12-stale-item-2026-11-27_162300.json (GM reset, 이번 확인), reports/exploration/raw/c12-stale-item-restart-2026-11-27_163628.json (서버 재시작, 이번 확인), reports/exploration/raw/c12-stale-item-restart-2026-11-27_130350.json, …_152508.json, …_152934.json (서버 재시작)
- 스크립트: scripts/exploration/c12-stale-item.ts
- 후보 기록: reports/candidates.md C-12

## 원인 추정 (블랙박스)
- 재시작(또는 reset) 뒤 아이템 번호를 1부터 다시 쓰고, 화면은 재시작을 알지 못한 채 옛 번호로 요청하며, 서버는 번호만 보고 처리하는 것으로 **추정**. 같은 번호의 다른 아이템이 처리됨
