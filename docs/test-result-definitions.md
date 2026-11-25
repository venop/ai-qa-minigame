# 수행 결과 정의

TC 수행 결과는 `tc/test-run.csv`에 기록한다. TC 정의(`tc/testcases.csv`)와 따로 관리한다.
자동 테스트 결과는 `npm run test-run`(`scripts/update-test-run.ts`)이 이 기준으로 반영한다.

## 결과 값

| 결과 | 정의 | 필수 기록 |
| --- | --- | --- |
| Pass | 사전조건을 만들고, 모든 스텝을 수행했고, **처음 실행에서** 기대결과와 일치함 | - |
| Fail | 스텝을 수행했고, 기대결과와 다름 | 관련 후보·버그 번호(있으면) |
| Blocked | 다른 결함이나 환경 문제로 사전조건을 만들 수 없거나 스텝을 끝까지 수행할 수 없음 | 막은 원인(후보·버그 번호) |
| N/A | 이번 수행 범위에 해당하지 않음 | 사유 |
| Not Run | 범위에 해당하지만 아직 수행하지 않음 | 기획 확인 대기면 "기획 확인 필요"와 질문 번호 |

- `test.fail()`로 표시한 알려진 버그도 test-run.csv에는 **Fail + 관련 버그 번호**로 기록한다.
- 사전조건 단계에서 다른 버그를 만나면 Fail이 아니라 **Blocked**로 기록한다.
- **사전조건 실패는 항상 Blocked**: 일반 테스트든 `test.fail()`로 표시한 테스트든, 사전조건을 만들지 못해 멈췄으면 Blocked다.
  `test.fail()`의 버그 번호는 기대결과에 대한 것이므로 막은 원인으로 쓰지 않는다.

## 비고와 조사 메모

| 열 | 누가 쓰나 | 내용 | 다시 수행하면 |
| --- | --- | --- | --- |
| 비고 | 자동 TC: `npm run test-run`이 씀 / N/A·Not Run·수동 TC: 사람이 씀 | 자동 판정 문구 (test.fail 사유, 재시도·사전조건 실패 내용 등). N/A 사유, 기획 확인 대기 질문 번호, 수동 수행 결과 | 자동 TC는 **덮어씀** |
| 조사 메모 | 사람(또는 AI가 사람 대신)만 씀 | 첫 실패 조사 경위, 게임 문제 판단 근거, 시드 고정 TC가 확인한 분기, 사전조건 경로 변경 이유 등 남겨야 할 기록 | **그대로 둠** (스크립트가 읽지도 쓰지도 않음) |

- 자동 TC 행에 남겨야 할 내용은 비고가 아니라 조사 메모에 적는다. 비고에 적으면 다음 수행 때 지워진다.
- 조사 메모 열이 없으면 `npm run test-run`은 기록하지 않고 멈춘다.

## 판단이 애매한 경우

- **부분 통과 없음**: 일부 스텝만 기대와 달라도 Fail.
- **재시도로 통과 = Fail**: 처음 실행에서 실패하고 재실행(Playwright retries)이나 테스트 안의 재시도로 통과했으면 Fail로 기록한다.
  - 처음 실패 원인을 조사해서 `reports/candidates.md`에 후보로 올린다.
  - 조사 결과 테스트 코드 문제로 확인되면 테스트를 고친 뒤 다시 수행해 새 결과를 기록하고, 판단 근거를 비고에 남긴다.
  - 근거: 매 테스트는 reset으로 시작하므로 "신규 계정의 첫 시도"와 같은 상태다. 첫 시도에서만 실패하는 버그는 재시도로 Pass를 주면 가려진다.
- **통계 TC**: 한 번 걸리고 재검증(새 표본)에서 통과하면 Pass, 두 번 다 걸리면 Fail.
  통계 재검증은 TC에 정해 둔 절차이므로 위의 "재시도"로 보지 않는다.

## 알려진 버그 테스트 (`test.fail()`)

`test.fail()`은 어떤 assertion이 실패해도 "예상한 실패"로 처리하므로, 알려진 버그가 같은 TC의 다른 실패를 가릴 수 있다 (독립 검토 R-01·R-05). 그래서 아래처럼 쓴다.

- 알려진 버그의 **증상**을 확인하는 assertion은 `expect.soft`로 쓰고, 메시지 맨 앞에 버그 번호를 붙인다.
  - 예: `expect.soft(res.body, 'C-08: 1: give {gold:-1} 에러 body')`, `softError(res, 'INVALID_VALUE', label, { code: 'C-08' })`
  - 증상이 조건부일 때는 그 조건에서만 번호를 붙인다. 예: TC-CUR-032는 강화가 먼저 처리된 회차의 판매가에만 C-04를 붙인다.
- 그 밖의 확인(거부 여부, 상태 유지, 경계 안쪽 값 등)도 soft로 쓰고 **끝까지 실행**한다. 버그 번호는 붙이지 않는다.
- `npm run test-run`은 results.json의 에러 목록에서 **첫 줄에 버그 번호가 없는 실패**를 찾는다. 하나라도 있으면 Fail은 그대로 두고 비고에 `추가 실패: 원인 조사 필요 (<첫 실패>)`를 적는다.
  - assertion이 아닌 예외(TypeError, 반복 한도 초과 등)도 번호가 없으므로 추가 실패로 잡힌다.
  - 추가 실패가 나오면 새 후보인지 조사해 `reports/candidates.md`에 올리거나, 알려진 버그의 증상이면 메시지에 번호를 붙이고 근거를 조사 메모에 적는다.

## 실패 응답 확인

- 에러 응답(HTTP 400)을 확인하는 TC는 요청 전 `stateOf`로 state를 읽고, 응답 뒤 `expectStateUnchanged`로 GET /api/state **전체**가 같은지 확인한다 (GD-CUR-04, 독립 검토 R-06).

## 반복 한도 ("~가 나올 때까지 반복")

| 반복의 역할 | 한도를 넘으면 | 쓰는 함수 |
| --- | --- | --- |
| 사전조건 (상태를 만들기 위한 반복: 강화로 목표 단계 만들기, 시드 바꿔 등급 확보, 골드 소진, 실패 뒤 다시 준비) | **Blocked** | `failPrecondition` (`enhanceToLevel`, `obtainItemOfGrade`, `setGoldExact` 등) |
| 확인 대상 스텝 (TC 스텝에 적힌 "성공/실패가 나올 때까지 반복") | **Fail** | `failStep` ("스텝 반복 한도 초과: ...") |

## 결과 파일 보관

- `npm run test-run`은 기록에 쓴 `test-results/results.json`을 `reports/runs/results-<실행 시작 시각>.json`으로 복사해 보관한다 (독립 검토 R-03). test-run.csv의 자동 결과는 이 파일로 근거를 확인한다.
- 보관할 때 내 PC 경로와 사용자 이름은 지운다 (`scripts/sanitize-paths.ts`: 프로젝트 폴더 → `.`, 홈 폴더 → `~`, 사용자 이름 → `<user>`). 이미 있는 파일은 `node scripts/sanitize-paths.ts <파일>`로 정리한다.
- 영역별로 따로 실행하면 results.json이 덮어써지므로, 기록용 실행은 `npx playwright test tests/api`로 한 번에 한다.

## 자동 테스트에서 남기는 annotation

| type | 뜻 | 결과 반영 |
| --- | --- | --- |
| `precondition-failed` | 사전조건 실패. 설명에 `<단계>: <이유>` (예: `POST /api/gacha {count:1}: HTTP 400 {"error":"INSUFFICIENT_GEMS"}`) | **Blocked** (`test.fail()` 여부와 상관없이). 비고에 `사전조건 실패: <설명>`. 막은 원인 번호는 이 설명에 있는 것만 쓰고, 없으면 "막은 원인 확인 필요" |
| `fail` (`test.fail(true, '설명')`) | 알려진 버그로 실패 예상. 설명에 후보·버그 번호(C-xx) | Fail + 번호 |
| `fixme` (`test.fixme`) | 막혀서 수행 불가. 설명에 `BLOCKED: C-xx (사유)` | Blocked + 번호 |
| `retry` | 테스트 안에서 실패 후 다시 시도함 | Fail + 원인 조사 필요 |
| `stats-recheck` | 통계 TC 1차 판정에 걸려 새 표본으로 재검증함 | 재검증 통과면 Pass, 비고에 기록 |
| `seed-change`, `precondition` | TC 사전조건에 정해 둔 절차(시드 변경, 강화 반복, 골드 재지급 등) 기록 | 결과에 영향 없음 |
| `order-count` | 동시성 TC에서 관찰한 처리 순서별 횟수 기록 (TC-CUR-032) | 결과에 영향 없음 |
| `branch` | 시드 고정 TC에서 기대결과의 어느 분기를 확인했는지 기록 (GACHA) | 결과에 영향 없음 |

- 사전조건 실패는 `utils/checks.ts`의 `failPrecondition`(또는 이를 쓰는 `must`, `pre`, `utils/preconditions.ts`의 사전조건 함수, fixture의 reset)으로만 낸다. 이 함수가 `precondition-failed` annotation을 남긴다.
  - 판정 우선순위: `fixme` → `precondition-failed` → `test.fail()`(버그 번호 없는 실패가 있으면 비고에 "추가 실패") → 그 밖의 결과.
  - annotation 없이 "사전조건 실패" 메시지로 실패한 경우도 예비로 Blocked 처리한다.
- 막은 원인 번호(후보·버그)는 사람이 확인해 채운다.
- `npm run test-run`은 자동 TC의 비고를 자동 문구로 덮어쓴다. 사람이 남길 내용은 조사 메모에 적는다 (위 "비고와 조사 메모").
- 테스트 이름에 TC ID가 없는 테스트(공통 도구 확인 등)는 반영하지 않는다.
