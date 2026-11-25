# 4단계 API 테스트 독립 검토 보고서

- 검토일: 2026-11-25
- 검토 대상: `tests/api/*.spec.ts`, `utils/`, `fixtures/`, `scripts/update-test-run.ts`, `tc/testcases.csv`, `tc/test-run.csv`, `reports/candidates.md`, `docs/test-result-definitions.md`, `CLAUDE.md`
- 검토 방법: 코드·CSV 대조, `testcases.csv` git 이력(4단계 커밋) 비교, `npx playwright test tests/api` 재수행 1회
  - 재수행 결과: 104 passed(이 중 `test.fail` 예상 실패 포함), 2 skipped(`test.fixme`), unexpected 0, flaky 0
  - 재수행 산출물은 임시 폴더로 보냄 (`--output`, `PLAYWRIGHT_JSON_OUTPUT_NAME`). 저장소의 `test-results/results.json`과 `tc/test-run.csv`는 건드리지 않음
  - `update-test-run.ts`는 `tc/test-run.csv`의 **임시 복사본**에만 적용해 비교함 (`npm run test-run`은 실행하지 않음)
- 코드를 가리킬 때는 TC ID와 테스트 이름을 씀 (CLAUDE.md 규칙)

## 먼저 확인된 정상 사항 (문제 없음)

| 항목 | 결과 |
| --- | --- |
| TC 누락 | 검증 방식 API이면서 자동화 1차 대상 Y인 TC 94개가 모두 테스트로 있음. 빠진 것, 남는 것, 중복 없음 |
| 기대값 변경 흔적 | 4단계 커밋(b56d734 ~ e174aad)에서 `기대결과` 열이 바뀐 TC 없음. 바뀐 것은 사전조건 시드 추가(TC-GACHA-011, TC-ENH-004, TC-ENH-006, 근거는 비고에 있음), 스텝 추가(TC-API-006 "10"), 1차 대상 N→Y 전환뿐 |
| test-run.csv와 결과 파일 | 최신 `results.json`과 이번 재수행 결과를 각각 복사본에 반영해 비교함. 결과·관련 후보·버그·비고 모두 현재 `test-run.csv`와 **완전히 같음** (차이 0행) |
| test.fail / test.fixme 번호 | 사용한 번호 C-02~C-09가 모두 candidates.md에 있고, 각 후보의 "재현 TC" 목록과 맞음. 후보 없이 `test.fail`로 처리한 테스트 없음 |
| CLAUDE.md 규칙 | `waitForTimeout` 사용 없음. 모든 spec이 `fixtures`의 `test`를 써서 auto fixture `resetServer`가 매번 reset함. `retries: 0`, `workers: 1`. `toBeTruthy`·`toBeDefined`처럼 존재만 보는 확인 없음 |
| 분기 기록 | 시드 고정 TC(GACHA-011·014·015·017·029·033, ENH-001·002·004·005·006·010·011·012·017·019)가 annotation `branch`를 남기고, 재수행 값이 조사 메모와 같음 (아래 R-10의 ENH-006 횟수만 다름) |

## 발견 사항

| 번호 | 파일·TC ID | 문제 | 근거 | 등급 |
| --- | --- | --- | --- | --- |
| R-01 | gm.spec.ts · TC-GM-012 범위 초과 80, TC-GM-013 범위 미만 -1, TC-GM-019 give 경계 (-1·0·1), TC-GM-020 seed 경계 (-1·0·1) | 스텝 1의 에러 코드를 `expectError`(hard)로 확인해서, 알려진 버그(C-08/C-09) 때문에 거기서 멈춤. 뒤의 확인은 **한 번도 실행되지 않음**: GM-012·013은 "pity 10 유지"(GD-CUR-04·D-06), GM-019는 give 0·1 경계, GM-020은 seed 0 재현·seed 1. 이 단계에 두 번째 버그가 생겨도 C-08/C-09 Fail에 묻힘 | 최신 results.json·재수행 모두 실패 위치가 스텝 1 (`Error: 에러 body`, `1: seed -1 HTTP 상태`). 그런데 test-run.csv 조사 메모("pity 10 유지는 정상", "스텝 2·3은 정상")와 candidates C-08·C-09 "정상 범위"는 자동 테스트가 아니라 직접 호출에만 근거함. 같은 파일의 TC-GM-006·TC-GM-014는 `softInvalid`(soft)로 끝까지 확인함 | 수정 필요 |
| R-02 | reports/candidates.md · C-02 "영향" | "Blocked (젬이 정확히 0이어야 함): TC-CUR-005, **TC-GACHA-019**, TC-UI-011"이라고 적혀 있지만 TC-GACHA-019는 사전조건 경로를 바꿨고(젬 99 → give 2 → 101) 지금은 Pass임. 후보 기록과 수행 기록이 서로 맞지 않음 | testcases.csv TC-GACHA-019 사전조건·비고(6193a95에서 변경), test-run.csv TC-GACHA-019 = Pass, gacha.spec.ts "TC-GACHA-019 실패한 뽑기는 천장을 소모하지 않음"이 일반 test로 통과 | 수정 필요 |
| R-03 | test-results/results.json ↔ tc/test-run.csv (CUR·GACHA·ENH 행) | 최신 results.json(2026-11-25 13:16 KST 시작)에는 api-contract·gm·inventory의 44개 테스트만 있음. currency·gacha·enhance(TC 50개)의 test-run.csv 행은 지금 저장소에 없는 이전 실행에서 기록된 것이라, 저장소 안의 결과 파일로는 근거를 확인할 수 없음 | results.json `stats.expected=44`. 이번 재수행 결과를 복사본에 반영했을 때는 같은 값이 나왔으므로 **값은 맞음**. 근거 파일만 빠진 상태. `tests/api` 전체를 한 번에 수행한 뒤 `npm run test-run`을 다시 돌릴 것을 권함 | 수정 필요 |
| R-04 | enhance.spec.ts · TC-ENH-012 +7 실패 시 하락 (`enhanceUntilFail(..., renew=false)`) | +7에서 강화에 성공하면(+8) 다음 줄 `enhanceToLevel(api, id, 7)`이 "이미 +8 (목표 +7)"로 `failPrecondition`을 냄 → Blocked. TC 절차("실패가 나올 때까지 반복")를 끝까지 따를 수 없는 경로임. 지금은 seed 12345의 +7 첫 시도가 실패라 이 경로를 타지 않을 뿐임 | utils/preconditions.ts `enhanceToLevel`은 `item.level > targetLevel`이면 사전조건 실패를 냄. 재수행 branch: "+7 강화 1회째 실패". 시드가 바뀌거나 C-07이 고쳐져 진행 경로가 바뀌면 바로 드러남 | 권장 |
| R-05 | `test.fail` 테스트 전체 (TC-CUR-007·024·025·028·032, TC-GACHA-003·011, TC-INV-015·016·017, TC-ENH-012, TC-GM-006·010·012·013·014·019·020) | `test.fail`은 어떤 assertion이 실패해도 "예상한 실패"로 처리함. 알려진 증상(예: C-04의 result.gold 130)이 아닌 다른 이유로 실패해도 기존 버그 번호로 Fail이 기록되어, 같은 TC에서 생긴 새 버그가 가려짐 | update-test-run.ts `judge`는 `expectedStatus === 'failed'`이고 `status === 'expected'`이면 실패 위치를 보지 않고 Fail + 기존 번호를 씀. 예: TC-CUR-032는 인벤 0칸·재강화 ITEM_NOT_FOUND를 hard로 확인하는데, 여기서 동시성 버그가 생겨도 C-04로 기록됨. 실패 메시지가 알려진 증상인지 확인하는 장치(afterEach에서 오류 메시지 검사, 또는 알려진 증상만 마지막 확인으로 분리)를 권함 | 권장 |
| R-06 | 실패 응답 TC의 GD-CUR-04 일부 확인: TC-CUR-004(4회째), TC-CUR-006, TC-CUR-008, TC-CUR-010, TC-GACHA-004, TC-GACHA-019 스텝 1, TC-INV-002, TC-INV-005, TC-INV-013, TC-INV-018, TC-ENH-003, TC-ENH-016, TC-API-005, TC-API-006, TC-API-008, TC-API-009 | 실패 뒤에 testcases.csv에 적힌 필드 1~2개만 확인하고 나머지 상태(pity·inventory 내용·다른 재화)는 보지 않음. 코드는 TC 기대결과와 같지만, GD-CUR-04("재화, 인벤토리, 천장 카운터가 하나도 바뀌지 않는다")를 어기는 버그는 통과할 수 있음. 예: 젬 부족 거부 때 pity만 올라가는 버그 → TC-CUR-008·TC-GACHA-004 통과. 없는 itemId 강화 때 골드가 차감되는 버그 → TC-API-008 통과 | 같은 영역의 TC-CUR-015~020, TC-INV-008, TC-ENH-014, TC-API-019는 `expect(after).toEqual(before)`로 전체 일치를 확인함. 같은 방식(전후 state 완전 일치)을 추가할 것을 권함. 기대값을 늘리는 것이므로 testcases.csv 기대결과 보완이 먼저 필요함 (QA 판단) | 권장 |
| R-07 | enhance.spec.ts · TC-ENH-002 +9 → +10 성공 (`pre(!!body?.result.success)`), TC-ENH-005 단계별 비용 (`pre(n < 400)`), TC-ENH-010 +0 실패 시 유지 (`pre(items < 29)`), `enhanceUntilFail`(TC-ENH-011·012·019, `failPrecondition`) | "성공/실패가 나올 때까지 반복"은 **스텝**인데, 반복 한도를 넘으면 사전조건 실패(Blocked)로 기록됨. 확률 버그(예: +9 성공률 0%, +0 실패 없음)가 Fail이 아니라 Blocked "막은 원인 확인 필요"로 나옴 | docs/test-result-definitions.md: Blocked는 "다른 결함·환경 문제로 사전조건을 만들 수 없거나 스텝을 끝까지 못 함". 스텝 자체가 기대와 다르게 끝나지 않는 것은 Fail에 가까움. 시드 고정이라 지금은 결정적으로 1회에 끝남 | 권장 |
| R-08 | currency.spec.ts · TC-CUR-032 같은 아이템 판매·강화 동시 요청 | 스텝 4 "처리 순서가 양쪽 모두 나오도록"을 확인하지 않음 (annotation `order-count`로 기록만 함). 모든 회차가 판매 먼저 처리되면 C-04가 드러나지 않아 `test.fail`이 예상 외로 통과하고, "버그 수정 여부 확인 필요"로 잘못 기록됨 | 재수행 order-count: 판매→강화 전송 10회 모두 판매 먼저, 강화→판매 전송 10회 모두 강화 먼저. 전송 순서에 기대고 있음. 양쪽 순서가 각각 1회 이상 나왔는지 확인하는 assertion 추가를 권함 | 권장 |
| R-09 | reports/candidates.md · C-01 | 관련 TC(TC-GACHA-020~023, TC-UI-001)가 없음. 재현 절차가 관찰 2줄뿐임(reset·set-pity 등 단계 없음). "정상 범위" 항목이 없음("서버 pity 값은 정상"이라는 판단만 있음) | test-run.csv에는 TC-GACHA-020~023·TC-UI-001이 C-01로 연결됨. 다른 후보(C-03, C-05~C-09)는 재현 절차·정상 범위를 따로 적어 둠 | 권장 |
| R-10 | tc/test-run.csv 조사 메모 · TC-ENH-006, testcases.csv 비고 · TC-ENH-006 | 시도 횟수가 기록마다 다름: testcases.csv 비고 "+9까지 34회", test-run 조사 메모 "강화 35회로 +10 도달", 재수행 annotation "아이템 1 +9 강화: 시도 20회" | 시드 고정이라 횟수는 결정적이어야 함. 재수행 annotation `precondition`: "시도 20회, 골드 재지급 0회" | 권장 |
| R-11 | 경계값 세 지점 (1차 범위) · TC-ENH-015, TC-ENH-018, TC-INV-021, TC-INV-022, TC-INV-019·024·025 | 경계 +1 지점(+0 비용 1,001, +9 비용 10,001, 남은 칸 11·2)과 S 판매 GOLD_CAP 경계가 1차 범위 밖(N/A)이라, 1차 자동화는 경계마다 두 지점만 확인함. C-02·C-06·C-07이 모두 "정확히 경계에서만 틀림" 유형이고, C-06은 판매 경계 버그인데도 S 판매 경계는 자동화되지 않음 | CLAUDE.md "경계마다 (경계-1, 경계, 경계+1) 세 지점". TC는 있으나 test-run.csv에서 "1차 범위 밖 (2차 이후 자동화)". 2차 범위로 먼저 올릴 것을 권함 | 권장 |
| R-12 | enhance.spec.ts · TC-ENH-005 단계별 비용 +0~+9 | 다음 회차의 "강화 전 level"을 `body.result.level`(응답 값)로 잡음. 응답 level과 state level이 다른 버그가 있으면 비용 기대값이 틀린 기준으로 계산됨 | `level = body.result.level`. `body.state.inventory`의 해당 아이템 level을 쓰거나 둘이 같은지 확인할 것을 권함 (TC-API-015가 1회는 확인함) | 참고 |
| R-13 | gacha.spec.ts · TC-GACHA-019 실패한 뽑기는 천장을 소모하지 않음 | 스텝 2 `give {gems:2}` 뒤에 젬 101이 되었는지 확인하지 않음 (`must`는 HTTP 200만 봄). 스텝 1 뒤의 젬 99 유지도 확인하지 않음 | 스텝 3 성공이 젬 101 상태를 전제로 함. `pre(gems === 101)` 추가를 권함 | 참고 |
| R-14 | scripts/update-test-run.ts `judge` | (1) 사전조건 실패를 찾을 때 `last.annotations ?? t.annotations`를 씀. 빈 배열은 nullish가 아니라서 result 쪽이 `[]`이면 test 쪽을 보지 않음 (86행은 둘을 합침). (2) "사전조건 실패" 메시지 예비 판정(Blocked)이 `test.fail` 분기 뒤에 있어서, `test.fail` 테스트에는 적용되지 않음 | 지금 results.json은 runtime annotation이 result·test 양쪽에 다 들어 있고, 모든 사전조건 실패가 `failPrecondition`을 거치므로 현재 결과에는 영향 없음 (복사본 비교 차이 0) | 참고 |
| R-15 | `test.fail` annotation 형식 (모든 test.fail 테스트) ↔ docs/test-result-definitions.md | 문서는 `fail` annotation(`test.fail(true, '설명')`) 설명에 C-xx를 적는다고 정하지만, 테스트는 `{ type: 'C-02', description }` 같은 별도 annotation을 씀. Playwright가 붙이는 `fail` annotation에는 설명이 없어 비고가 "test.fail()로 표시한 알려진 실패"로만 남고 사유가 빠짐 | 버그 번호는 BUG_ID 정규식이 모든 annotation 설명에서 뽑아서 관련 후보·버그 열은 맞게 채워짐. 문서와 코드 중 한쪽으로 맞출 것을 권함 | 참고 |
| R-16 | reports/candidates.md · C-02, C-04 | "정상 범위"가 따로 적혀 있지 않고 "비교"나 본문 안에 섞여 있음 (C-02: 젬 101 성공·골드 1,000 정상, C-04: +0 정상·실패해 +0인 B 300 정상). C-02에는 정상 확인 TC(TC-CUR-035, TC-GACHA-027) 연결이 없음 | 다른 후보(C-03, C-05~C-09)는 "정상 범위" 항목이 따로 있음 | 참고 |
| R-17 | 시드 고정 + 두 분기 기대결과 TC · TC-ENH-001, TC-ENH-017, TC-GACHA-015 (TC-GACHA-014·029는 S 없음 분기만) | 시드가 고정이라 기대결과의 한 분기만 확인함 (ENH-017 실패→8 분기, GACHA-015 "A가 S" 분기, ENH-001 실패 분기). 조사 메모에 확인한 분기를 적어 둔 것은 규칙에 맞음 | 재수행 branch 값이 조사 메모와 같음. 다른 분기는 다른 TC가 맡는다고 메모에 적힌 경우(GACHA-014 → 017)도 있으나 ENH-017 실패 분기는 맡는 TC가 없음 | 참고 |
| R-18 | inventory.spec.ts · TC-INV-015 강화한 아이템 판매가 | TC 사전조건에 없는 골드 재지급(give 1,000)을 `enhanceToLevel`이 함. 판매 전 state를 다시 읽으므로 판정에는 영향 없음. annotation `precondition`에 남아 있음 | 재수행: "시도 5회, 골드 재지급 1회(총 1000)". testcases.csv 사전조건에 "골드 부족 시 give 재지급"을 적어 두면 TC와 코드가 같아짐 | 참고 |
| R-19 | gacha.spec.ts · TC-GACHA-033 10연 보장 교체 (천장 무관), TC-GACHA-011 | TC-GACHA-033 기대결과 1에 "result.items[0]~[8]에 A 이상 없음(시드 확인)"이 있는데, 코드는 이를 `pre`(사전조건 실패 → Blocked)로 처리함. 보장 아이템을 1~9번째에 넣는 버그가 Fail이 아니라 Blocked로 나올 수 있음 | testcases.csv 비고가 "사전조건 실패로 멈춤"이라고 정해 두어 TC와는 맞음. 기대결과와 비고의 표현 충돌만 정리하면 됨 | 참고 |
| R-20 | fixtures/index.ts `resetServer`, common-tools.spec.ts "젬 N·인벤 33칸" | fixture는 reset의 HTTP 200만 보고 초기 상태는 확인하지 않음 (TC 아닌 "fixture가 시작 전에 reset한다"와 TC-GM-001이 따로 확인). common-tools 반복문의 `await api.reset()`은 결과를 확인하지 않음 | reset이 200이면서 상태를 일부만 초기화하는 버그는 TC-GM-001 한 곳에서만 잡힘. 결과 판정에는 영향 없음 (common-tools는 TC ID가 없어 반영되지 않음) | 참고 |
| R-21 | tc/test-run.csv · TC-UI-011 | 결과 Blocked(C-02), 수행 방식 "자동", 수행일 2026-11-25인데 이 TC의 자동 테스트가 없음 (UI, 4단계 API 범위 밖) | 비고는 사람이 쓴 문구. 수행 방식을 "수동"으로 하거나 수행일을 비우는 쪽이 기록 기준에 맞음 | 참고 |
| R-22 | TC-GM-015 GM 켜짐, TC-API-007 있는 itemId | 상태 코드만 확인함 | testcases.csv 기대결과 자체가 "모두 HTTP 200"/"둘 다 HTTP 200"이라 TC와 코드는 같음. 응답 내용은 다른 TC(GM-003·007·011, API-015·016)가 확인함 | 참고 |

## 등급별 개수

| 등급 | 개수 | 번호 |
| --- | --- | --- |
| 수정 필요 | 3 | R-01, R-02, R-03 |
| 권장 | 8 | R-04, R-05, R-06, R-07, R-08, R-09, R-10, R-11 |
| 참고 | 11 | R-12 ~ R-22 |
| 합계 | 22 | |

## 가장 먼저 고칠 3개

1. **R-01** TC-GM-012·013·019·020: 스텝 1을 soft 확인(`softInvalid`/`expect.soft`)으로 바꿔 뒤 스텝(pity 유지, give 0·1, seed 0·1)이 자동으로 실행되게 할 것. 지금은 C-08·C-09의 "정상 범위"와 조사 메모가 자동 테스트 근거 없이 쓰여 있고, 같은 TC에 두 번째 버그가 생겨도 가려짐.
2. **R-03** `tests/api` 전체를 한 번에 수행해 results.json을 새로 만들고 `npm run test-run`으로 다시 기록할 것. 지금 CUR·GACHA·ENH 50개 행은 저장소 안에 근거 결과 파일이 없음 (이번 재수행 결과는 기록과 같았음).
3. **R-02** candidates.md C-02 "영향"의 Blocked 목록에서 TC-GACHA-019를 빼고 "사전조건 경로 변경" 목록으로 옮길 것. 후보 기록이 test-run.csv(Pass)와 맞지 않음.
