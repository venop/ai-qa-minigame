# 4stage-ui 독립 검토 보고서

- 검토일: 2026-11-25
- 검토 대상:
  - 커밋: `01d55e9 4단계: UI 테스트` (`git log --oneline --grep "^4단계"` 중 UI 커밋. 그 뒤 커밋 `64ce306`(CSV CRLF)·`bff947b`(절차)는 UI 파일을 바꾸지 않음)
  - UI 테스트: `tests/ui/screens.spec.ts`, `tests/ui/error-messages.spec.ts`, `tests/ui/pity-display.spec.ts`, `tests/ui/double-click.spec.ts`
  - Page Object: `pages/game-page.ts`, `pages/gacha-panel.ts`, `pages/inventory-panel.ts`, `pages/rates-panel.ts`
  - 공통: `fixtures/index.ts`, `utils/checks.ts`, `utils/preconditions.ts`, `playwright.config.ts`, `scripts/update-test-run.ts`, `scripts/investigate-dblclick.cjs`, `scripts/set-memo.ts`
  - 기록: `tc/testcases.csv`, `tc/test-run.csv`, `reports/candidates.md`(C-03·C-04 추가분, C-10), `reports/suggestions.md`(S-02·S-03), `reports/runs/results-2026-11-25_145243.json`·`_150330.json`·`_150740.json`, `test-results/results.json`
  - 기준: `docs/game-design.md`(D-09 보완, D-14 추가), `docs/test-result-definitions.md`, `CLAUDE.md`, `docs/retro-log.md` 4단계 UI 절
- 검토 방법:
  - 검증 방식 UI인 TC 전체를 `tc/testcases.csv`에서 뽑아 자동화 1차 대상 Y 17개와 테스트 이름의 TC ID를 대조
  - `git show 01d55e9`로 `testcases.csv`·`test-run.csv`·`candidates.md`·`game-design.md` 변경분 확인
  - `node scripts/summarize-results.ts <파일> --errors --ann`으로 보관 결과 3개와 현재 `test-results/results.json`을 `test-run.csv` 결과·관련 후보·비고·조사 메모와 대조
  - `curl http://localhost:3000/` 응답 HTML의 `data-test` 값을 Page Object 로케이터와 대조 (동적 요소 `inventory-item`·`btn-enhance`·`btn-sell`·`gacha-result-item`·`item-level`은 HTML에 없고 테스트 통과로만 확인)
  - **재수행**: `PLAYWRIGHT_JSON_OUTPUT_NAME=<스크래치>/results.json npx playwright test tests/ui --output <스크래치>/out` → 17개 중 passed 16(test.fail 7개 포함 expected), skipped 1(TC-UI-011). 에러 메시지·annotation(observation, precondition 35회/36회/1회)이 보관 결과 `_150740.json`과 같음
  - `tc/test-run.csv`를 스크래치 폴더로 복사해 `node scripts/update-test-run.ts <스크래치>/results.json <스크래치>/test-run.copy.csv` 적용 → 원본 `tc/test-run.csv`와 **바이트 단위로 같음**(`diff` 결과 없음)
    - 주의: 이 스크립트가 저장소 안에 `reports/runs/results-2026-11-25_154440.json`을 자동으로 만들었음. 검토 세션이 만든 파일이라 그 파일 하나만 이름으로 지정해 지웠고, `git status`가 clean인 것을 확인함 (R-01)
  - 스크래치 폴더 산출물은 저장소 밖에 둠

## 먼저 확인된 정상 사항 (문제 없음)

| 항목 | 결과 |
| --- | --- |
| TC 누락·중복 | 검증 방식 UI·1차 Y 17개(TC-GACHA-020~023·032, TC-UI-001·004·011·012·013·016·017·018·019·020·021·022)가 모두 테스트로 있고, 테스트 이름의 TC ID 중복 없음. 1차 N인 UI TC는 모두 test-run.csv에 N/A + 사유 |
| 기대값 변경 | 이번 커밋에서 `기대결과`가 바뀐 TC는 TC-UI-004 하나. 비고 "기획 확인 후 D-14로 결정, TC 수정", 같은 커밋에 `game-design.md` D-14 추가, `retro-log.md` "QA가 막은 곳"에 QA 결정으로 기록됨. 실제 결과에 맞춰 AI가 바꾼 흔적 없음 |
| `64ce306` CSV 변경 | `git diff --ignore-cr-at-eol 01d55e9 64ce306 -- tc/` 결과 없음 → 줄바꿈만 바뀌고 내용 변경 없음 |
| 기록과 근거 | test-run.csv의 UI 17행(결과·관련 후보·비고)이 `_150740.json` 및 재수행 결과와 일치. TC-UI-018 조사 메모의 첫 실행(`_145243.json`: 번호 없는 실패 2건 → C-10 등록 → `_150330.json` 재수행)도 파일로 확인됨 |
| 재수행 재현성 | 재수행 결과·annotation이 보관 결과와 같음. TC-UI-020 "강화 35회, 새 아이템 0개"(조사 메모와 같음), TC-UI-016 "시도 36회", TC-UI-018 observation(아이템 id 1·2, 최종 id 2만) 모두 같음 |
| `test.fail()` 구조 (C-01) | pity-display 6개 TC 모두 C-01 증상만 `expect.soft` + "C-01:"이고, 나머지(TC-GACHA-023 결과 S·state.pity 0, TC-UI-001 골드·젬, TC-GACHA-021 HTTP 상태·젬)는 번호 없이 soft로 끝까지 실행됨. 보관 결과·재수행 모두 번호 없는 실패 0건 |
| 판정 규칙 | TC-UI-011은 `test.fixme` + "BLOCKED: C-02" → Blocked/C-02. TC-UI-018은 첫 실행 실패 뒤 test.fail로 다시 수행했고 Fail/C-10으로 기록 (재수행 통과 처리 없음). 사전조건은 `must`/`pre`/`failPrecondition`(TC-UI-004의 UI 1회 뽑기 포함)으로 Blocked 경로를 탐 |
| 실패 응답 확인 강도 | GD-UI-04의 에러 TC 5개 모두 `expectErrorShown`에서 HTTP 400·body `{error}`·토스트 보이는지·문구·`data-code`, 그리고 `expectStateUnchanged`로 GET /api/state **전체** 비교(GD-CUR-04) |
| 경계값 (천장 표시) | GD-GACHA-05 남은 횟수: pity 0·1(TC-GACHA-020·032), 78·79(TC-GACHA-032·022), S 뒤 초기화(TC-GACHA-023)로 0 경계와 79 경계의 세 지점이 모두 있음 |
| 시드 고정 분기 | TC-UI-020(seed 12345)이 아이템 1개로 +0~+9를 모두 확인한 경로가 조사 메모·보관 결과·재수행에서 같음. TC-UI-021은 seed-change 없이 첫 시드(12345)에서 C·B·A 확보 |
| CLAUDE.md 규칙 | `waitForTimeout`·`setTimeout` 사용 없음(`grep`), fixture `resetServer` auto, `workers: 1`·`retries: 0`, `testIdAttribute: 'data-test'`, 로케이터는 모두 `getByTestId`(아이템 선택만 `data-item-id` 속성 결합), 테스트 이름에 TC ID |
| 로케이터 근거 | `game-page.ts` 주석의 근거(Planner DOM, GET / HTML)와 실제 GET / 응답의 `data-test` 값(gold, gems, pity-box, pity-remaining, tab-*, inventory-count, error-toast, panel-*, rates-table 등)이 일치 |
| C-10 후보 기록 | 재현 절차, 정상 범위, 관련 TC(TC-UI-018), 심각도 근거(C-03과 겹친 영향), 발견 경위가 모두 있음. test.fail annotation `C-10` ↔ test-run.csv 관련 후보 `C-10` ↔ 후보의 재현 TC가 서로 맞음 |
| C-03 보완 | 기존 문장을 지우지 않고 "QA 확인 전 추정이었음"으로 표시하고 화면 재현 근거를 덧붙임 |

## 발견 사항

| 번호 | 파일·TC ID | 문제 | 근거 | 등급 |
| --- | --- | --- | --- | --- |
| R-01 | `scripts/update-test-run.ts`, `.claude/commands/review.md` | 검토 절차는 "`update-test-run.ts`는 test-run.csv 임시 복사본에만 적용"하라고 하지만, 스크립트는 CSV 경로와 상관없이 항상 저장소 안 `reports/runs/results-<시각>.json`에 보관 파일을 쓴다. 읽기 전용이어야 할 검토 세션이 저장소 파일을 만들게 됨 | 이번 검토에서 임시 복사본에 적용했는데 `reports/runs/results-2026-11-25_154440.json`이 생김(`git status`에 `??`로 표시). `update-test-run.ts`의 "근거 보관" 부분이 `ARCHIVE_DIR = 'reports/runs'`로 고정돼 있음. 검토 세션이 만든 파일이라 그 파일만 지웠고 clean 확인 | 수정 필요 |
| R-02 | `docs/test-result-definitions.md` "결과 파일 보관" | "기록용 실행은 `npx playwright test tests/api`로 한 번에 한다"가 UI 추가 뒤에도 그대로임. 실제 UI 기록은 `tests/ui`만 따로 실행해 `test-results/results.json`을 덮어썼고(현재 파일은 UI 17개뿐), API 행의 근거는 `_134541.json`에만 있음. 결과는 맞지만 문서와 실제 절차가 다름 | `summarize-results.ts test-results/results.json` → 합계 expected 16, skipped 1 (UI만). test-run.csv 조사 메모 TC-UI-018 "tests/ui 17개 전체 실행" | 권장 |
| R-03 | `tests/ui/screens.spec.ts` TC-UI-020 강화 버튼 성공 확률·비용 표시 | TC 스텝 2·3("+0~+9를 모두 확인할 때까지 2 반복")이 TC에는 **테스트 스텝**으로 적혀 있는데, 테스트는 한도 초과를 `failPrecondition`(Blocked)으로 처리함. 결과 정의 "반복 한도" 표는 "TC 스텝에 적힌 반복 → Fail(`failStep`)"이라 문서 규칙과 다름. QA 결정이라는 근거는 `retro-log.md`와 test-run.csv 조사 메모에만 있고 `testcases.csv`(사전조건·스텝·비고)나 결과 정의 문서에는 없음 | `testcases.csv` TC-UI-020 스텝 3 원문, `docs/test-result-definitions.md` "반복 한도" 표, `retro-log.md` "TC-UI-020의 강화 반복을 사전조건(한도 초과 Blocked)으로 정하고". 현재는 35회로 끝나 판정 영향 없음 | 권장 |
| R-04 | `tests/ui/double-click.spec.ts` TC-UI-018 1회 뽑기 버튼 연타 | 스텝 3·4(상단 젬 "2,900", state.gems 2900, 인벤 1칸)는 요청이 2건 나갔을 때 C-10의 결과로 달라질 수 있는데 번호가 없음. 지금은 C-03이 2건을 1건처럼 만들어 통과하지만, C-03만 고쳐지면 gems 2800·인벤 2칸이 되어 "추가 실패"로 잡힘(가려지지는 않으나 원인이 C-10인 실패를 새 원인처럼 보고함). 결과 정의 "증상이 조건부일 때는 그 조건에서만 번호"에 해당하는 경우로 보임 | 테스트 코드: 스텝 3·4 메시지에 번호 없음, 요청 수 확인만 "C-10:". `_150740.json` observation "2건 … 최종 state gems 2900, 인벤 1칸 (id 2)" | 권장 |
| R-05 | `tests/ui/double-click.spec.ts` TC-UI-018, `tc/test-run.csv` | 응답 2건으로 받은 아이템 id 1이 state에서 사라지는 유실(C-03)이 이 TC에서 매번 관찰되지만 test-run.csv 관련 후보는 `C-10`만 있음. C-03 후보 본문에는 TC-UI-018 화면 재현이 추가됐으나 C-03 머리글 "재현 TC"(TC-CUR-024·025·028)에는 TC-UI-018이 없음. 연결을 찾을 때 한쪽에서만 보임 | `candidates.md` C-03 "관련:" 줄, test-run.csv TC-UI-018 관련 후보 열 | 참고 |
| R-06 | `scripts/investigate-dblclick.cjs`, `reports/candidates.md` C-10 | C-10 근거 표의 "요청이 나간 시점의 1회 버튼: enabled"는 `request` 이벤트 뒤에 비동기로 `isDisabled()`를 불러 잰 값이라 정확히 요청 시점 값이 아님. 또 `waitForLoadState('networkidle')`는 이미 load가 끝난 페이지에서는 바로 끝나므로 주석("처리가 끝날 때까지 기다린다")과 다르게 동작할 수 있음(지금은 `r.response()`를 기다려서 결과에는 영향 없음, 추정). 스크립트 출력(5회×2번)은 파일로 남아 있지 않음 | 스크립트 코드. 응답을 붙잡은 TC-UI-018(`_145243`·`_150330`·`_150740`·재수행)이 "대기 중 enabled"를 직접 보여주므로 C-10 자체 근거는 충분 | 참고 |
| R-07 | `tests/ui/screens.spec.ts` TC-UI-021 판매 버튼 금액 표시 | 메시지는 "화면 등급 = state"인데 비교 대상은 GET /api/state가 아니라 사전조건 뽑기 **응답**의 `state.inventory`(S는 `obtainItemOfGrade` 응답)임. 응답 값과 state 값을 섞어 씀 | 테스트 코드: `picked`는 `body.state.inventory`에서 고름, 화면 확인 전에 `stateOf` 호출 없음 | 참고 |
| R-08 | `tests/ui/error-messages.spec.ts` TC-UI-016 MAX_LEVEL 문구 | 화면 단계 "+10" 확인이 하드 `expect`이고 TC 기대결과(문구)에 없는 확인이라, 단계 표시 형식이 달라지면 MAX_LEVEL 문구를 보기 전에 Fail로 끝남(사전조건 확인으로 보면 Blocked, 기대결과로 보면 soft가 맞음). 단계 표기 형식은 기획서에 없음(TC-UI-007 비고) | 테스트 코드, `testcases.csv` TC-UI-016·TC-UI-007 | 참고 |
| R-09 | `tests/ui/screens.spec.ts` TC-UI-019 인벤토리 칸 수 표시 n/50 | 스텝 4의 API 뽑기(TC **스텝**에 적힌 조작)를 `must`로 불러, 실패하면 Fail이 아니라 Blocked가 됨. 또 칸 수 표시는 0·9·10·50만 확인하고 경계 이웃 1·49는 없음(TC-INV-004 50칸 화면은 N/A) | 테스트 코드, `testcases.csv` TC-UI-019 스텝 4 | 참고 |
| R-10 | `docs/test-result-definitions.md` "자동 테스트에서 남기는 annotation" | TC-UI-018이 쓰는 `observation` 타입이 표에 없음 (재수행에서 `update-test-run.ts`는 결과에 영향 없이 처리함) | 문서 표, `_150740.json` annotation | 참고 |
| R-11 | GD-UI-04 에러 TC (TC-UI-012·013·017·022) | UI 에러 문구 TC는 한 지점만 확인(골드 0, 인벤 50, 골드 최대치, 젬 99). 비용·한도 경계 세 지점은 API TC(TC-CUR-010, TC-INV-005·018·024, TC-ENH-016 등)가 맡고 있어 1차 범위 기준으로는 문제 아님. TC-UI-011(젬 0)은 C-02로 Blocked라 젬 경계 문구는 99만 확인됨 | `testcases.csv` 해당 행 | 참고 |

## 등급별 개수

| 등급 | 개수 | 번호 |
| --- | --- | --- |
| 수정 필요 | 1 | R-01 |
| 권장 | 3 | R-02, R-03, R-04 |
| 참고 | 7 | R-05, R-06, R-07, R-08, R-09, R-10, R-11 |

## 가장 먼저 고칠 3개

1. **R-01**: `update-test-run.ts`의 보관 경로를 옵션으로 받거나(예: CSV 경로가 `tc/test-run.csv`가 아니면 보관 안 함), 검토 절차의 비교 방법을 바꿀 것. 지금은 검토 세션이 지시대로 해도 저장소 파일이 생김.
2. **R-03**: TC-UI-020 강화 반복을 Blocked로 본 QA 결정을 `testcases.csv`(사전조건으로 옮기거나 비고에 근거) 또는 결과 정의 "반복 한도"에 남길 것. 지금은 문서 규칙대로 읽으면 Fail이어야 함.
3. **R-02**: 결과 정의의 기록용 실행 명령을 API·UI 함께 기록하는 현재 방식에 맞게 고칠 것 (UI만 따로 돌리면 results.json에서 API 근거가 빠지는 점 포함).
