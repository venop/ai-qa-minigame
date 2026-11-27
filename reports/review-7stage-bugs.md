# 7stage-bugs 독립 검토 보고서

- 검토일: 2026-11-27
- 검토 대상
  - 커밋 23a8aca "7단계: 버그 리포트": `reports/bugs/BUG-01.md`~`BUG-13.md`, `reports/bugs/README.md`, `reports/bugs/raw/`(repro 2개, gacha-006 bugrepro 2쌍), `reports/exploration/raw/`(c03-symptom3·c12-stale-item·c12-stale-item-restart·c13-toast-after-success 이번 확인 4개), `scripts/bugs/repro.ts`
  - 커밋 c03163f "7단계: 버그 리포트 회고": `docs/retro-log.md` 7단계 버그 리포트 절
  - 기준·대조: `reports/candidates.md`(C-01~C-13), `reports/scoring.md`, `tc/test-run.csv`, `tests/api/enhance.spec.ts`(TC-ENH-012), 테스트의 후보 annotation, `reports/stats/`, `reports/runs/`, `docs/game-design.md`
- 검토 방법
  - `git log --oneline --grep "^7단계"`로 커밋 4개 확인. 이 검토는 버그 리포트 커밋 2개(23a8aca, c03163f)를 대상으로 하고, 후보 목록 전체 검토는 `reports/review-7stage.md`가 이미 다룸
  - 리포트마다 "실제 결과"·"재현율" 숫자를 원본 json의 회차별 값과 하나씩 대조 (스크래치 패드(저장소 밖) `sum.mjs`로 rounds 요약 출력)
  - 리포트의 근거 TC·결과 파일·탐색 원본이 저장소에 있는지, `test-run.csv` 결과·관련 후보 열과 맞는지 확인
  - 심각도·분류를 `reports/candidates.md`·`reports/scoring.md`와 대조
  - `scripts/bugs/repro.ts`의 판정식(reproduced)이 리포트의 기대·실제 결과를 실제로 확인하는지 코드로 확인
  - 재수행: **하지 않음** (서버 재시작이 필요한 BUG-12, 지연 서버가 필요한 BUG-03이 있고, 이번 검토는 기록과 원본의 대조로 충분하다고 판단). `npm run test-run`, `update-test-run.ts` 실행 없음. 검토 뒤 `git status` 깨끗함 (이 보고서 제외)

## 먼저 확인된 정상 사항 (문제 없음)

| 항목 | 결과 |
| --- | --- |
| 리포트 숫자 ↔ 원본 (BUG-01·03①·04·05·06·07·08·09·10) | `repro-2026-11-27_162113.json` 3회 값과 모두 일치 (예: BUG-05 10연 BCBBCCBCCA·pity 0, 1회 경로 BCBBCCBCCS·pity 71→…→79→0 / BUG-07 경로 O1…O6 X6×8 O7, +7 실패 level 7 / BUG-09 CBCCCBACCC → CSCCCBCCCA) |
| BUG-02 원본 | `repro-2026-11-27_162204.json` 3회 모두 젬 100·900에서 400 INSUFFICIENT_GEMS, 대조 젬 101 → 200·젬 1. 162113의 대조 경로 오류(시작 젬 201)를 리포트 근거 칸·README·회고에 숨기지 않고 적음 |
| BUG-03 증상 ③ | `c03-symptom3-2026-11-27_162256.json` 18회(API 지급·판매·강화·초기화, 화면 판매·초기화 각 3회): 최종 gold 10,000·#7 있음·#1 level 0·pity 11·인벤 11, 대조 값(골드 11,000 / #7 없음 / level 1 / 시작 상태)이 리포트 기대값과 일치. 화면 "🪙 10,000"·"인벤토리 11/50" 일치 |
| BUG-11 원본 | ① scale 0.1, N 9,990, A 7.457%, χ² 50.928, A z −5.14 / ② scale 1, N 100,035, A 7.040%, B 32.163%, χ² 586.588, A z −20.67, 6.011ms/요청. 리포트 표와 일치. ① 지속 시간 343.6초 ÷ 뽑기 1,110회 ≈ 0.31초로 README의 "뽑기 응답 약 0.31초"도 원본으로 뒷받침됨 |
| BUG-12 원본 | GM reset 3회·재시작 1회 모두 화면 "C +0 #3 … 판매 🪙 100" → {"itemId":3} → 200·gold 300·문구 없음·최종 10,300. 재시작 직후 state 골드 10,000·젬 3,000·pity 0·인벤 0. 이전 재시작 원본 3개(130350·152508·152934)도 저장소에 있음 |
| BUG-13 원본 | 일반 90~125ms 보임·2,476~2,968ms 사라짐, GM 지급 55~65·2,921~2,933, GM 천장 380~383·2,733~2,741. 리포트와 일치 |
| 근거 파일 존재 | 리포트가 가리키는 `reports/runs/results-2026-11-25_{134541,145243,150740}.json`, `reports/stats/` 9쌍, 탐색 원본, 스크립트(`scripts/investigate-dblclick.cjs`, `scripts/exploration/*.ts`, `scripts/stats/run.ts`) 모두 있음 |
| 근거 TC ↔ test-run.csv | 리포트에 Fail로 적힌 TC(BUG-01 6개, BUG-02 2개, BUG-03 3개, BUG-04 3개, BUG-05 3개, BUG-06·07 각 1개, BUG-08 6개, BUG-09 2개, BUG-10 1개, BUG-11 2개)가 모두 Fail이고 관련 후보 열이 해당 C-xx. Blocked(TC-CUR-005, TC-UI-011)·Pass(TC-INV-018·023, TC-ENH-011·019, TC-INV-009, TC-UI-021)·N/A(TC-UI-010)도 리포트와 일치 |
| 심각도·분류 ↔ 후보 | 13개 모두 `candidates.md` 심각도(Critical 3 / Major 6 / Minor 4)·판단 주체·날짜와 같음. 분류(심은 버그 8, 기획 미반영 4, 기획 공백 1)는 `scoring.md`와 같음 |
| 블랙박스 규칙 | 원인은 모두 "추정"으로 표시, 앱 코드 근거 없음. `../minigame-app`·`../minigame-secret` 경로 언급 없음 |
| 실행 방식 기록 | README에 "순서대로 하나씩, BUG-03 겹치는 요청만 예외"와 서버 재시작 전후 조건(0.31초 / 6ms)을 적음 (CLAUDE.md 탐색 실행 규칙) |
| 경로·개인 정보 | 새 파일에 절대 경로·사용자 이름 없음 (raw json 경로는 저장소 기준 상대 경로) |
| 고정 대기 | `scripts/bugs/repro.ts`에 `waitForTimeout`·setTimeout 대기 없음. 요청 도착은 조건 확인(`expectCount`), 화면은 `waitForFunction`으로 기다림. 로케이터는 `data-test`(getByTestId)만 사용 |

## 발견 사항

| 번호 | 파일·TC ID | 문제 | 근거 | 등급 |
| --- | --- | --- | --- | --- |
| R-01 | `scripts/bugs/repro.ts` BUG-02 판정 (`'02'` 케이스) | 회고에 적은 원인("판정식이 대조 경로의 시작 젬을 보지 않아 잘못된 경로도 재현=true")이 **경로만 고치고 판정식은 그대로**. 지금 코드도 `reproduced`에 시작 젬(g100=100, g900=900, g101=101)과 대조의 판매 후 젬(1)을 넣지 않음. 경로가 다시 틀어지거나 서버 시작 상태가 바뀌어도 재현=true가 찍힘 | 커밋된 코드의 판정식: `one.status === 400 && … && ten.status === 400 && … && ctl.status === 200`. 162113 원본은 before 201·gemsAfter 101인데 reproduced true로 기록됨 | 권장 |
| R-02 | `scripts/bugs/repro.ts` BUG-01·03 판정 | 같은 유형: 판정이 리포트의 기대결과 일부만 확인함. BUG-01은 pity 0 때 state.pity를 기록하지 않음(리포트 "2번: state.pity 0"은 이번 원본에 없음, statePity는 set-pity 79 뒤 값만 있음). BUG-03 천장 직전 2건은 gems만 보고 등급(C·B)·pity 79는 판정에 없음 | 원본 BUG-01 `statePity: 79` 1개만. BUG-03 판정 `s.gems === 2900 && inv(s) === 1 && s2.gems === 2900`. 다만 원본 actual에는 등급·pity가 남아 있어 리포트 숫자 자체는 확인 가능 (BUG-01 state.pity 0만 미확인) | 참고 |
| R-03 | `scripts/bugs/repro.ts` BUG-10 (`'10'` 케이스) | 버그가 고쳐져 버튼이 disabled가 되면 두 번째 `btn.click()`이 활성화를 기다리다 기본 제한 시간(라이브러리 기본 30초) 뒤 예외로 끝날 것으로 **추정**. "재현=false"로 기록되지 않고 스크립트가 멈추므로, 수정 확인용으로 다시 쓸 때 결과 파일이 안 남음 | 코드: disabled 확인 뒤 조건 없이 `await btn.click()`. `force`·`trial`·disabled 분기 없음. 실제 disabled 상태로 실행해 보지는 않음 (재수행 안 함) | 권장 |
| R-04 | `reports/bugs/BUG-07.md` 실제 결과·근거 | "비용 8,000은 정상 차감"·기대 "골드 8,000 차감"을 적었지만, 이번 재현 원본(`repro.ts` 07은 골드 미기록)과 재현 TC TC-ENH-012(level만 확인)에는 골드 확인이 없음. 후보 C-07은 근거로 TC-ENH-005를 들었는데 BUG-07 근거 칸에는 TC-ENH-005가 빠짐 | `candidates.md` C-07 "비용은 +7 실패에서도 8,000 정상 차감 (TC-ENH-005)". TC-ENH-012 본문은 `result.level`·`levelOf` 두 확인뿐. BUG-07 근거 TC 목록: TC-ENH-012, 011, 019, 006 | 권장 |
| R-05 | `reports/bugs/BUG-11.md` 환경 | 재확인 ② 시각을 "16:37~16:39"로 적었으나 원본 startedAt은 07:36:38Z(16:36:38). README·BUG-12의 "16:36 재시작"과는 이어지지만 시작 시각이 1분 다름 | `gacha-006-bugrepro-full-2026-11-27_163932.json` startedAt 2026-11-27T07:36:38.206Z, finishedAt 07:39:32.503Z | 참고 |
| R-06 | `reports/bugs/README.md` 공통 환경 ↔ `BUG-11.md` 환경 | README는 "서버 내부 설정(뽑기 지연 등)은 블랙박스라 확인 못 함", BUG-11은 "5단계 측정: GACHA_DELAY_MS=0으로 실행"이라고 설정 이름을 적음. 실행 명령으로 아는 값과 내부 설정을 구분해 적지 않아 서로 어긋나 보임 | 두 파일의 해당 문장. BUG-01~10 환경도 "지연 설정값은 블랙박스라 확인 못 함" | 참고 |
| R-07 | `reports/bugs/BUG-03.md` 제목·증상 번호 ↔ `candidates.md` C-03 | BUG-03 제목은 "뽑기·판매·강화·지급·초기화", 후보 C-03 제목은 "뽑기·판매·지급·초기화"(강화 없음). 또 리포트 재현 절차에 증상 ①·③만 있고 ②가 없음 (②에 해당하는 10연 2건 동시는 "이전 기록"으로만 남음). 읽는 사람이 ② 누락으로 볼 수 있음 | C-03 제목 줄과 BUG-03 제목. BUG-03 "재현율" 절의 이전 기록 줄. 후보는 태그 고정(`candidates-frozen`)이라 후보 쪽은 고치지 않는 것이 맞고, 리포트 쪽에서 번호 연결만 밝히면 됨 | 참고 |
| R-08 | `scripts/bugs/repro.ts` 실행 순서 | 대상 키 '10'이 정수 모양 키라 `Object.keys`에서 맨 앞에 와, 번호를 안 주면 BUG-10 → 01 → … 순서로 실행됨. 결과에는 영향 없지만 README "BUG-01~10"과 원본 순서가 다름 | 162113 원본 rounds 첫 항목이 BUG-10 #1. 회고의 "첫 실행이 BUG-10에서 멈춤"도 이 순서 때문 | 참고 |
| R-09 | `reports/bugs/BUG-05.md` 영향 ↔ `reports/scoring.md` | 같은 수치를 다른 기준으로 적음: BUG-05는 "1~9번째에 A가 없을 확률 0.93^9 ≈ 52%"(실제 A 7% 기준), scoring은 "시드 없이 TC-GACHA-011이 약 60% 확률로 Pass"(기획 A 9% 기준 0.91^9 ≈ 43% → Pass 약 57%로 **추정**). 기준 확률을 밝히지 않아 서로 다른 값으로 읽힘 | 두 파일의 해당 문장. 0.93^9 = 0.520, 0.91^9 = 0.428 (직접 계산) | 참고 |
| R-10 | `reports/bugs/*.md`, `README.md` 기록 언어 | 영어 일반 용어 몇 개: 심각도 라벨 Critical/Major/Minor(README 요약 표·각 리포트), "headless"(환경 줄), "Planner"(발견 방식). 나머지(`data-test` 값, 에러 코드, disabled·success 같은 응답 필드, 파일 이름)는 그대로 두는 것이 맞음. 심각도 라벨은 앞 단계 후보 기록에서도 같은 표기라 일관성은 있음 | `reports/bugs/*.md`에서 백틱·경로를 뺀 영어 단어 검색 결과 | 참고 |

## 등급별 개수

| 등급 | 개수 | 번호 |
| --- | --- | --- |
| 수정 필요 | 0 | — |
| 권장 | 3 | R-01, R-03, R-04 |
| 참고 | 7 | R-02, R-05, R-06, R-07, R-08, R-09, R-10 |

## 가장 먼저 고칠 3개

1. **R-01** `repro.ts` BUG-02 판정식에 시작 젬(100·900·101)과 대조 결과 젬(1)을 넣기. 회고에서 찾은 원인이 코드에는 아직 남아 있음
2. **R-04** BUG-07의 "비용 8,000 정상 차감" 근거로 TC-ENH-005를 근거 칸에 추가하거나, 이번 재현에서 골드를 기록하기
3. **R-03** `repro.ts` BUG-10에서 버튼이 disabled이면 두 번째 클릭을 하지 않고 "재현=false"로 기록하게 하기 (수정 확인 때 같은 스크립트를 다시 쓸 수 있게)
