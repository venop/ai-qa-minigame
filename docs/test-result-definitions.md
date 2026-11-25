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

## 판단이 애매한 경우

- **부분 통과 없음**: 일부 스텝만 기대와 달라도 Fail.
- **재시도로 통과 = Fail**: 처음 실행에서 실패하고 재실행(Playwright retries)이나 테스트 안의 재시도로 통과했으면 Fail로 기록한다.
  - 처음 실패 원인을 조사해서 `reports/candidates.md`에 후보로 올린다.
  - 조사 결과 테스트 코드 문제로 확인되면 테스트를 고친 뒤 다시 수행해 새 결과를 기록하고, 판단 근거를 비고에 남긴다.
  - 근거: 매 테스트는 reset으로 시작하므로 "신규 계정의 첫 시도"와 같은 상태다. 첫 시도에서만 실패하는 버그는 재시도로 Pass를 주면 가려진다.
- **통계 TC**: 한 번 걸리고 재검증(새 표본)에서 통과하면 Pass, 두 번 다 걸리면 Fail.
  통계 재검증은 TC에 정해 둔 절차이므로 위의 "재시도"로 보지 않는다.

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
  - 판정 우선순위: `fixme` → `precondition-failed` → `test.fail()` → 그 밖의 결과.
  - annotation 없이 "사전조건 실패" 메시지로 실패한 경우도 예비로 Blocked 처리한다.
- 막은 원인 번호(후보·버그)는 사람이 확인해 채운다.
- `npm run test-run`은 비고를 자동 문구로 덮어쓴다. 사람이 적은 조사 경위·확인 분기 비고는 다시 수행한 뒤 확인해 복원한다.
- 테스트 이름에 TC ID가 없는 테스트(공통 도구 확인 등)는 반영하지 않는다.
