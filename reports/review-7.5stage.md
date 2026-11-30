# 7.5stage 독립 검토 보고서

- 검토일: 2026-11-30
- 검토 대상:
  - 커밋: `git log --oneline --grep "^7.5단계"` 8개 (5072a22, 542cbb8, 6bd677e, 163ac1a, 17501fa, 5ff4aa3, d3cc913, 0eb0afb)
  - 테스트·설정: `tests/api/gm-disabled.spec.ts`, `tests/api/gm.spec.ts`(머리말), `playwright.config.ts`, `.github/workflows/playwright.yml`, `utils/checks.ts`(`pre`·`stateOf`)
  - 스크립트: `scripts/ci-summary.ts`, `scripts/with-server.ts`, `scripts/bugs/repro.ts`(03), `scripts/stats/lib.ts`, `scripts/stats/run.ts`(gacha-009-010), `scripts/update-test-run.ts`(skip 처리)
  - 기록: `tc/testcases.csv`(TC-GM-016~018, TC-GACHA-009·010), `tc/test-run.csv`, `reports/runs/results-2026-11-30_102817.json`, `reports/stats/gacha-009-010-{main,recheck}-2026-11-30_*.json`, `reports/bugs/raw/repro-2026-11-30_104123.json`, `reports/bugs/raw/repro-2026-11-30_104204.json`, `reports/bugs/BUG-03.md`, `reports/bugs/BUG-05.md`, `reports/bugs/README.md`, `reports/scoring.md`, `reports/candidates.md`(C-03·C-05), `docs/test-result-definitions.md`, `docs/retro-log.md`, `CLAUDE.md`
  - 기준: `docs/game-design.md`, 결정 사항 D-07
- 검토 방법:
  - 각 커밋의 `git show`로 바뀐 줄을 직접 읽고, 기록(CSV·BUG 문서)의 수치를 원본 json 값과 하나씩 대조함
  - `tc/test-run.csv` 재적용: `node scripts/update-test-run.ts reports/runs/results-2026-11-30_102817.json` 을 스크래치 패드(저장소 밖) `test-run.copy.csv`에 적용 → 출력 "보관: 안 함 (tc/test-run.csv가 아닌 CSV)". `node scripts/compare-test-run.ts tc/test-run.csv <복사본> --all` 결과 **변경 0건** (지금 기록과 같음)
  - 5ff4aa3 전후 비교: 스크래치 패드(저장소 밖) `test-run.before-5ff4aa3.csv`·`test-run.at-5ff4aa3.csv`로 `compare-test-run.ts` → 결과·관련 후보·비고 변화는 TC-GM-016·017(N/A → Pass, 비고 비움) 4건뿐. 커밋 메시지 설명과 같음
  - 테스트는 다시 돌리지 않음 (서버 실행·결과 파일 대조로 충분하다고 판단). `../minigame-app`, `../minigame-secret`은 읽지 않음
  - 검토 뒤 `git status --short` 깨끗함 확인. 임시 파일 3개는 이름을 지정해 지움

## 먼저 확인된 정상 사항 (문제 없음)

| 항목 | 결과 |
| --- | --- |
| 회귀 결과 근거 | `reports/runs/results-2026-11-30_102817.json` stats: expected 122·unexpected 0·skipped 3·flaky 0, metadata actualWorkers 1. 커밋 메시지 수치와 같음. `test-results/results.json`도 같은 실행(startTime 같음) |
| TC-GM-016·017 처음 실행 Pass | 위 결과에서 두 TC 모두 expected/passed, 실패 0. 재적용 결과도 Pass로 같음 |
| TC-GM-016 확인 강도 | 4개 GM API를 `expect.soft`로 모두 404 확인, 뒤에 `GET /api/state` 전체를 `toEqual(before)`로 시작 전과 완전 비교 (GD-CUR-04 수준) |
| TC-GM-016·017 사전조건 | `beforeEach`에서 `GET /api/config`의 `gmEnabled === false`를 `pre`로 확인 → 3001에 GM 켜진 서버가 재사용돼도 Blocked로 멈춤 |
| 3001 서버 예외 문서화 | CLAUDE.md "서버 상태와 실행" 예외 문장, testcases.csv TC-GM-016·017 비고, spec 머리말이 서로 같은 내용 |
| webServer env | 3001에 `GM_ENABLED: 'false'`를 명시해 셸 값이 덮이지 않게 함 (TC-GM-016 사전조건 "false로"와 맞음) |
| `workers: 1`, `retries: 0`, `waitForTimeout` | 설정 유지. `gm-disabled.spec.ts`·`with-server.ts`에 고정 대기 없음 (`with-server.ts`의 50ms는 조건 확인 반복이고 최대 시간 있음) |
| TC-GACHA-010 기대값 | d3cc913에서 `기대결과` 열은 바뀌지 않음 (10%, 44.9%, 1% 그대로). 바뀐 것은 스텝(표본 3,006회)과 비고(판정 방법). 실제 결과에 맞춰 기대값을 바꾼 흔적 없음 |
| 판정 기준을 실행 전에 커밋 | d3cc913 커밋 시각 01:41:07Z(10:41:07 +0900) → BUG-03 원본 시작 01:41:23Z, 통계 1차 시작 01:42:11Z. 기준이 먼저 |
| TC-GACHA-010 수치 대조 | 조사 메모 수치가 원본 json과 같음: 조건부 S 0/1,386·0/1,406, P(X≤0) 8.92e-7·7.30e-7, 10번째 A 이상 1,671·1,666/3,006(55.59%·55.42%), 1차 low 칸 1~5·9, 재검증 low 칸 1~7·9, 전체 10번째 S 18·13, TC-GACHA-009 위반 0/3,006 두 번 |
| TC-GACHA-010 같은 방향 판정 | 새 규칙(항목 단위)으로 조건부 S(low), 10번째 A 이상(high), 1~5·9번째(low)가 두 번 다 같은 방향 → Fail. 결과 열 Fail과 맞음 |
| 통계 계산 | `sigma3Pct`가 N=1,002에서 5단계 값(7.2~12.8, 40.2~49.6)을 재현하는 식. `minNForZero(0.01)` = 528 (0.99^528 < 0.005). 기획 기대 10번째 A 이상 = 0.1 + 0.9^10 = 44.87%. 조건부 10번째 S 기대 1%는 기획(자연 S면 유지, 아니면 A로 교체)과 맞음. 11항목 오탐률 약 3.6%도 계산이 맞음 |
| 조건부 표본 부족 처리 | 528개 미만이면 `PreconditionError`(판정 불가)로 멈춤. 실제 1,386·1,406개로 충분 |
| BUG-03 새 판정 수치 대조 | 원본 json의 `server` 라벨("GACHA_DELAY_MS 없음(기본 300)", "GACHA_DELAY_MS=0"), 6회 모두 reproduced true, 사전조건 4개 ok. 지연 0 1회차 젬 2,700·인벤 3칸·`tenLostItems` 7, 나머지 9·1. 천장 직전 등급 C·B / C·C / C·C, B·C / C·C / C·C, pity 79. BUG-03.md 표와 모두 같음 |
| BUG-03 판정식 | 2건 동시의 pity 조건 "0, 또는 1이면서 S 1개 이상"은 79번째 자연 S 경우를 바르게 허용함 (7단계 검토 R-02 반영) |
| `ci-summary.ts` | test.fail 통과 TC의 "번호 없는 실패"를 따로 세고, test.fail인데 통과하면 "수정 여부 확인"으로 표시. 회귀 결과의 test.fail TC(TC-CUR-007·024·025·028·032 등)는 번호 없는 실패 0 |
| CI 토큰 | `persist-credentials: false`, `permissions: contents: read`. 워크플로에 토큰 값 노출 없음 |
| scoring.md BD 열 | "위 채점·분류는 바꾸지 않음"을 밝히고 열만 추가. 분류 열 변경 없음 |

## 발견 사항

| 번호 | 파일·TC ID | 문제 | 근거 | 등급 |
| --- | --- | --- | --- | --- |
| R-01 | `tests/api/gm-disabled.spec.ts` TC-GM-016 "GM 꺼짐 시 404", TC-GM-017 "GM 꺼짐 시 일반 API" | 파일 안의 `stateOf`가 `pre()`(사전조건 실패 → Blocked)를 쓰는데, 사전조건이 아닌 **확인 스텝**에도 쓰임. TC-GM-016 스텝 2 `GET /api/state`(`expect(await stateOf(api), '2: ...')`)와 TC-GM-017 뽑기 뒤 `GET /api/state`가 실패하면 Fail이 아니라 Blocked로 기록됨 (결과 정의: 스텝을 수행했고 기대와 다름 = Fail) | `utils/checks.ts`의 `pre` → `failPrecondition`, `scripts/update-test-run.ts` 머리말 "annotation precondition-failed → Blocked". 공통 `stateOf`도 주석이 "사전조건 단계 GET /api/state" | 수정 필요 |
| R-02 | `tests/api/gm-disabled.spec.ts` (`test.describe.serial`), `scripts/update-test-run.ts` | serial이라 TC-GM-016이 실패하면 TC-GM-017은 skipped가 되는데, `update-test-run.ts`는 skipped를 갱신하지 않고 경고만 출력함 → TC-GM-017 행에 이전 Pass와 이전 수행일이 그대로 남음. Blocked(막은 원인: TC-GM-016 실패)로 남길 경로가 없음. 또한 017은 젬 차이만 보므로 016 실패(예: give 반영)와 독립적이라, 실행 순서 고정만 필요하고 "016 실패 시 017 건너뜀"은 꼭 필요하지 않음 (판단) | `update-test-run.ts` 115행 근처 `if (t.status === 'skipped' || !last) return 'skip'`, 머리말 "test.skip() → 갱신하지 않고 경고만". spec 머리말 "serial이라 016이 실패하면 017은 실행되지 않는다(skipped)" | 권장 |
| R-03 | `tc/testcases.csv` TC-GACHA-010 "보장 교체 위치는 10번째" | `테스트 스텝`은 3,006회로 바뀌었는데 `기대결과` 열에는 N=1,002 범위 "3σ 7.2~12.8%"가 그대로 있음. 실제 판정은 N=3,006 범위(1~9번째 8.4~11.6%, 10번째 A 이상 42.1~47.6%)와 조건부 이항 검정이며, 이것은 비고에만 있음. 기대값(10%·44.9%·1%) 자체는 그대로라 기대값 변경은 아님 | d3cc913 `git show -- tc/testcases.csv`. 결과 json criterion "8.4~11.6%", "42.1~47.6%", "이항 정확 검정 p=0.01" | 권장 |
| R-04 | `tc/test-run.csv` TC-GACHA-010, TC-GACHA-009 | TC-GACHA-010 행의 수행일은 2026-11-26, `비고`(판정 사유)는 5단계 수치·옛 범위(40.2~49.6%)이고, 2026-11-30 새 기준 재수행은 `조사 메모` 끝에만 덧붙음. 최신 수행의 판정 사유가 비고 열에 없음. TC-GACHA-009도 같은 데이터로 0/3,006·0/3,006을 다시 확인했지만 행은 11-26 값 그대로이고 재수행 사실은 010 메모에만 있음 | 0eb0afb `git show -- tc/test-run.csv` (조사 메모만 바뀜). 메모에 "결과 열은 5단계 Fail 그대로" | 권장 |
| R-05 | `docs/test-result-definitions.md` "통계 TC 재검사 규칙" | 기존 문장 "재검증은 모든 항목을 다시 통과해야 한다"와 새 표 3행(1차에 걸린 항목은 모두 통과, 새로 걸린 항목은 추가 재검증 1회 → 통과하면 Pass)이 서로 맞지 않음. 기존 문장을 고치거나 새 표가 우선한다고 밝혀야 함 | d3cc913 diff: 기존 문장은 남기고 표만 추가 | 권장 |
| R-06 | `reports/bugs/BUG-03.md` "재현율", `reports/bugs/README.md` 요약 표 | "## 재현율" 절은 2026-11-27 값(3/3)만 있고 7.5단계 새 기준 결과는 아래 "재현 확인 (7.5단계)" 절에만 있음. 같은 절의 "지연 0 서버 … 증상 ① 2/3" 줄은 옛 판정 결과인데 그 줄 자체에는 "새 기준이면 3/3" 표시가 없음 (처리 메모는 몇 줄 아래에 있음) | `grep -n "재현율\|2/3" reports/bugs/BUG-03.md` | 참고 |
| R-07 | `reports/runs/results-2026-11-30_102817.json`, 커밋 5ff4aa3 메시지 | 회귀 수행의 서버 조건이 기록에 없음: webServer가 새로 켰는지 이미 켜진 서버를 재사용했는지(로컬 `reuseExistingServer: true`), 게임 빌드가 `tested-build`인지, `GACHA_DELAY_MS`. 결과 json에 `config.webServer` 정보 없음. 커밋 메시지의 "tested-build"는 파일로 확인할 수 없음 | `node -e`로 결과 json의 config 확인 → webServer 없음, metadata는 actualWorkers만 | 참고 |
| R-08 | `scripts/stats/run.ts`, `reports/stats/gacha-009-010-*-2026-11-30_*.json` | `repro.ts`에는 `--server` 라벨을 넣었지만 통계 결과 json에는 서버 조건(`GACHA_DELAY_MS`) 필드가 없음. 지연 0 조건은 test-run 메모의 문장과 msPerRequest 5.8ms 정황으로만 확인됨. 또한 BUG-03의 "기본 300" 조건은 사람이 적은 라벨과 curl 응답 시간뿐이고 응답 시간 출력은 저장되지 않음 | 통계 json 최상위 키(job·label·scale·seeded·…·baseP·grades)에 서버 조건 없음. BUG-03.md "기본 300 서버는 셸에서 직접 켬(응답 시간은 curl로 확인)" | 참고 |
| R-09 | `scripts/with-server.ts` | `with-server.ts`는 `node server.js`에 `GM_ENABLED=true`를 넣어 켜고, webServer·문서는 `npm run start:gm`을 씀. 두 실행이 같은 조건이라는 근거가 기록에 없음 (앱 코드는 이 검토에서 읽지 않아 같은지 다른지 판단하지 않음) | `with-server.ts`의 `spawn(process.execPath, ['server.js'], …)` | 참고 |
| R-10 | `tc/test-run.csv` TC-GM-018, `tc/testcases.csv` TC-GM-016·017 | TC-GM-018은 N/A "자동화 대상 아님 (서버 재시작 필요, 수동 실행)"인데, 수동 실행이 이번 범위 안이면 결과 정의상 Not Run이 맞음. 7.5단계에서 webServer를 여러 개 켜는 방식이 생겨 "서버 재시작 필요" 사유도 약해짐. 또 TC-GM-016·017은 `자동화 1차 대상` N인데 자동 수행·기록됨 (범위 열과 실제가 다름) | test-run.csv 153행 근처 TC-GM-018, testcases.csv TC-GM-016·017 `API,Y,N` | 참고 |
| R-11 | `tc/test-run.csv` TC-GACHA-010 조사 메모, `docs/test-result-definitions.md` 예시 | 일반 문장에 영어 방향 값이 섞임: "둘 다 low", "1차 1~5·9번째 low", "둘 다 high", 예시 "1~9번째 2칸 low, 10번째 A 이상 high". 같은 문서 다른 곳은 "낮음/높음"을 씀. json의 `direction` 값을 인용하는 경우면 코드 표기(`low`)로 구분하는 것이 좋음 | 0eb0afb·d3cc913 diff 검색 | 참고 |
| R-12 | `.github/workflows/playwright.yml` | timeout 주석이 "로컬 전체 실행 약 2분 17초(123개 …)"인데 TC-GM-016·017 추가 뒤 회귀 결과는 125개(expected 122 + skipped 3) | 워크플로 주석, 결과 json stats | 참고 |
| R-13 | `docs/retro-log.md` | 7.5단계 회고 절이 아직 없음 (언어 설정 절에 7.5단계 3번 턴 이야기만 있음). 단계가 끝났다면 CLAUDE.md "회고" 규칙상 추가 필요 | `grep -n "^## " docs/retro-log.md` 마지막이 "설정: 응답 언어 고정" | 참고 |

## 등급별 개수

| 등급 | 개수 | 번호 |
| --- | --- | --- |
| 수정 필요 | 1 | R-01 |
| 권장 | 4 | R-02, R-03, R-04, R-05 |
| 참고 | 8 | R-06, R-07, R-08, R-09, R-10, R-11, R-12, R-13 |

## 가장 먼저 고칠 3개

1. **R-01**: `gm-disabled.spec.ts`의 스텝 확인용 `GET /api/state`를 `pre`가 아닌 `expect`로 바꿔, 확인 스텝 실패가 Blocked로 기록되지 않게 한다 (TC-GM-016 스텝 2, TC-GM-017 뽑기 뒤 조회).
2. **R-02**: TC-GM-016 실패 때 TC-GM-017이 skipped로 이전 Pass를 남기지 않게 한다 (serial 대신 순서만 고정하거나, skipped를 Blocked로 기록하는 경로 마련).
3. **R-05 + R-03**: 결과 정의의 "재검증은 모든 항목을 다시 통과" 문장을 새 항목 단위 표와 맞추고, TC-GACHA-010 `기대결과` 열의 범위를 N=3,006 판정과 맞게 적는다 (기대값 숫자는 그대로).
