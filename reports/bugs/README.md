# 버그 리포트 (7단계)

- 작성일: 2026-11-27
- 기준: reports/candidates.md (C-01~C-13), reports/scoring.md (채점 결과). 버그 번호는 후보 번호와 같음 (BUG-01 = C-01)
- 재현 확인: 2026-11-27, 지금 서버(`npm run start:gm`, GM_ENABLED=true, 뽑기 응답 약 0.31초)에서 각 리포트의 재현 절차를 다시 실행. 순서대로 하나씩 실행 (동시 실행 없음, 일부러 겹치게 보내는 BUG-03 요청만 예외)
  - BUG-01~10: `node scripts/bugs/repro.ts` (3회씩) → reports/bugs/raw/repro-2026-11-27_162113.json. BUG-02는 대조 경로를 고쳐 다시 실행 → reports/bugs/raw/repro-2026-11-27_162204.json
  - BUG-03 증상 ③: `node scripts/exploration/c03-symptom3.ts 3`
  - BUG-11: `node scripts/stats/run.ts gacha-006 --scale=0.1 --label=bugrepro --out=reports/bugs/raw` (원래 표본의 1/10, 지연 서버) → 서버를 지연 0으로 다시 켠 뒤 `--label=bugrepro-full`로 원래 규모(10만 표본) 다시 실행
  - BUG-12: GM reset 경로 `node scripts/exploration/c12-stale-item.ts 3`, 서버 재시작 경로 `--restart` 1회 (16:36, 사용자가 서버를 끄고 뽑기 지연 0으로 다시 켬)
  - 서버 재시작 전(16:36 전)에 한 확인은 기본 지연 서버(뽑기 응답 약 0.31초), 재시작 뒤 확인(BUG-12 재시작 경로, BUG-11 원래 규모)은 지연 0 서버(약 6ms)
  - BUG-13: `node scripts/exploration/c13-toast-after-success.ts 3`
  - 독립 검토(reports/review-7stage-bugs.md R-01·R-03) 반영 뒤 재실행: 지연 0 서버(응답 최대 17ms)에서 BUG-01~10 3회씩 → reports/bugs/raw/repro-2026-11-27_180206.json (BUG-03만 2/3, 나머지 회차별 값까지 이전과 같음, `node scripts/bugs/compare-repro.ts`로 비교), 기본 지연 서버(응답 약 0.31초)로 다시 켠 뒤 BUG-03만 3회 → reports/bugs/raw/repro-2026-11-27_180735.json (3/3, 16:21과 판정 값 같음). 지연 0의 BUG-03 차이는 BUG-03.md "환경에 따른 증상 정도 차이"
- 7.5단계 재확인 (2026-11-30): BUG-03을 새 판정 기준(기대 결과와 하나라도 다르면 재현, 기준 커밋 `d3cc913`)으로 `GACHA_DELAY_MS` 기본 300·0 두 조건에서 3회씩 → 둘 다 3/3. reports/bugs/raw/repro-2026-11-30_104123.json, repro-2026-11-30_104204.json
- 분류: "심은 버그 #N" = 채점 정답지와 일치. "기획 미반영" = 빌드 후 확정한 기획 결정(D-xx)이 게임에 반영되지 않음. "기획 공백" = 기획서에 규칙이 없음

## 요약 (심각도 순)

| 번호 | 제목 | 심각도 | 분류 | 발견 방식 | 재현율 (2026-11-27) |
| --- | --- | --- | --- | --- | --- |
| [BUG-03](BUG-03.md) | 뽑기 처리 중 들어온 다른 요청(뽑기·판매·강화·지급·초기화)의 결과가 사라짐 | Critical | 심은 버그 #7 | API·TC 자동화 (4단계 TC-CUR-024·025·028). 판매·강화 소실은 AI 탐색 (6단계 CH-09) | 3/3 |
| [BUG-05](BUG-05.md) | 10연 10번째 칸의 S(천장 S 포함)가 A로 바뀜 | Critical | 심은 버그 #2 | API·TC 자동화 (4단계 TC-GACHA-011). 자연 S 범위는 통계 (5단계) | 3/3 |
| [BUG-11](BUG-11.md) | 등급 A 확률이 표기 9%보다 낮고(약 7%) B가 높음(약 32%) | Critical | 심은 버그 #1 | 통계 (5단계 TC-GACHA-006·026) | 통계 판정 4/4 (이번 원래 규모 χ² 586.6, A 7.04%) |
| [BUG-01](BUG-01.md) | "천장까지 남은 횟수"가 항상 1 적게 표시됨 | Major | 심은 버그 #8 | 수동·UI (1~2단계 스모크) | 3/3 |
| [BUG-02](BUG-02.md) | 젬이 뽑기 비용과 정확히 같으면 뽑기가 거부됨 | Major | 심은 버그 #3 | API·TC 자동화 (4단계 공통 도구 확인) | 3/3 |
| [BUG-04](BUG-04.md) | 강화한 아이템의 판매가가 강화 단계마다 10%씩 올라감 | Major | 심은 버그 #6 | API·TC 자동화 (4단계 TC-CUR-032) | 3/3 |
| [BUG-07](BUG-07.md) | +7에서 강화에 실패해도 단계가 떨어지지 않음 | Major | 심은 버그 #5 | API·TC 자동화 (4단계 TC-ENH-012) | 3/3 |
| [BUG-10](BUG-10.md) | 요청 처리 중 누른 버튼(뽑기·판매·강화)이 비활성화되지 않음 | Major | 추가 발견: 기획 미반영 (D-12) | API·TC 자동화 (4단계 UI TC-UI-018, Planner 화면 탐색에서 먼저 관찰) | 3/3 |
| [BUG-12](BUG-12.md) | 서버 재시작 뒤 열려 있던 화면에서 판매하면 다른 아이템이 팔림 | Major | 추가 발견: 기획 공백 (D-13) | AI 탐색 (6단계 CH-03·04) | GM reset 경로 3/3, 재시작 경로 1/1 (사용자가 재시작) |
| [BUG-06](BUG-06.md) | 판매 후 골드가 정확히 최대치가 되는 판매가 거부됨 | Minor | 심은 버그 #4 | API·TC 자동화 (4단계 TC-INV-017) | 3/3 |
| [BUG-08](BUG-08.md) | GM API 입력 오류 코드가 INVALID_VALUE가 아님 | Minor | 추가 발견: 기획 미반영 (D-04·05·06) | API·TC 자동화 (4단계 TC-GM-006 등) | 3/3 |
| [BUG-09](BUG-09.md) | GM seed가 "abc"·-1·1.5를 받아들이고 기존 시드를 바꿈 | Minor | 추가 발견: 기획 미반영 (D-05) | API·TC 자동화 (4단계 TC-GM-010·020) | 3/3 |
| [BUG-13](BUG-13.md) | 성공한 행동 뒤에도 앞 에러 문구가 약 3초 남음 | Minor | 추가 발견: 기획 미반영 (D-09) | AI 탐색 (6단계 CH-08) | 3/3 |

- 심각도별: Critical 3, Major 6, Minor 4
- 분류별: 심은 버그 8 (#1~#8 모두), 기획 미반영 4, 기획 공백 1
- 같은 유형 묶음 (수정 때 함께 점검 권장): 정확히 경계에서만 틀림 BUG-02·06·07 / 빌드 후 결정 미전달 BUG-08·09·10·13 / 연타·동시 요청 BUG-03·10

## 공통 환경
- 서버: 로컬 게임 서버 http://localhost:3000, `npm run start:gm` (GM_ENABLED=true). 서버 상태는 하나뿐이라 모든 재현은 `POST /api/gm/reset`으로 시작
- 클라이언트: API는 Node 26.13.1 fetch, 화면은 Playwright 1.65.1 Chromium 159.0.8154.6 (headless), Windows 11 Pro
- 서버 조건 `GACHA_DELAY_MS` (뽑기 지연, 7.5단계 확인 2026-11-30: minigame-app `server.js`, 값이 없으면 기본 300ms)
  - 기본 300: `npm run start:gm` 그대로 (뽑기 응답 약 0.31초). 7단계 16:36 전 확인과 CI(webServer)가 이 조건
  - 0: PowerShell에서 `$env:GACHA_DELAY_MS="0"` 후 `npm run start:gm` (7단계 16:36 사용자 재시작 뒤, 응답 약 6~17ms)
  - 7단계 당시 "블랙박스라 확인 못 함, BUG-03 재현에 이 지연이 필요"라고 적었으나 틀림: 지연 0에서도 BUG-03은 재현되고 소실 건수만 다름 (BUG-03.md "재현 확인 (7.5단계)")
