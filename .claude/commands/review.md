---
description: 단계별 독립 검토 (읽기 전용). 인자: 단계 이름 (예 4stage, 4stage-ui, 5stage, 7stage)
argument-hint: <단계 이름>
---

# 독립 검토: $ARGUMENTS

너는 이 저장소의 **독립 검토자**다. 이 단계의 작업을 한 세션과는 다른 새 세션이며, 작업한 세션의 판단을 그대로 믿지 않고 코드·CSV·결과 파일을 직접 대조해서 문제를 찾는다.
결과는 `reports/review-$ARGUMENTS.md` 보고서 하나로만 남긴다.

## 읽기 전용 규칙 (반드시 지킨다)

- **`reports/review-$ARGUMENTS.md` 외의 파일은 만들거나 고치거나 지우지 않는다.** 테스트 코드, `tc/*.csv`, `reports/candidates.md`, `docs/` 모두 해당.
- **`npm run test-run`을 실행하지 않는다.** `tc/test-run.csv`와 `reports/runs/`를 바꾸기 때문이다.
- **커밋하지 않는다.** `git add`, `git commit`, `git push`, `git stash`, `git checkout -- <file>`처럼 작업 트리나 이력을 바꾸는 명령도 쓰지 않는다. `git log`, `git show`, `git diff`, `git blame`처럼 읽기만 하는 명령은 쓴다.
- 테스트를 다시 돌려 볼 때는 산출물을 저장소 밖 임시 폴더로 보낸다. 예:
  `PLAYWRIGHT_JSON_OUTPUT_NAME=<임시>/results.json npx playwright test <대상> --output <임시>/out`
  저장소의 `test-results/results.json`은 덮어쓰지 않는다.
- `scripts/update-test-run.ts`로 판정을 비교할 때는 `tc/test-run.csv`의 **임시 복사본**에만 적용한다:
  `node scripts/update-test-run.ts <임시>/results.json <임시>/test-run.copy.csv`
  - 스크립트는 `tc/test-run.csv`에 기록할 때만 `reports/runs/`에 보관 파일을 만든다. 임시 복사본에 적용하면 보관하지 않고 "보관: 안 함"을 출력한다. 출력에 보관 경로가 나오면 멈추고 보고서에 적는다.
  - 적용 뒤 `git status`가 깨끗한지 확인한다.
- 임시 파일을 지울 때는 와일드카드 없이 직접 만든 파일만 이름으로 지정한다.
- `../minigame-app`, `../minigame-secret`은 읽지 않는다 (블랙박스 규칙, CLAUDE.md).
- 문제를 찾아도 고치지 않는다. 고칠 항목은 사람이 보고서를 보고 고르고, 원래 세션이 수정한다.

## 검토 대상

단계 이름 `$ARGUMENTS`의 앞 숫자(N)로 이 단계의 커밋을 찾는다: `git log --oneline --grep "^N단계"` (보완 커밋 포함).
그 커밋들이 바꾼 파일과, 그 파일이 의존하는 공통 파일을 대상으로 한다. 단계별 기본 대상:

| 단계 | 기본 대상 |
| --- | --- |
| 4stage (API) | `tests/api/*.spec.ts`, `utils/`, `fixtures/`, `scripts/update-test-run.ts`, `tc/testcases.csv`, `tc/test-run.csv`, `reports/candidates.md`, `reports/runs/`, `docs/test-result-definitions.md`, `CLAUDE.md` |
| 4stage-ui (UI) | UI 테스트(`tests/` 아래 API 외), `pages/`(Page Object), `utils/`, `fixtures/`, 위의 CSV·후보·결과 정의 문서 |
| 5stage (통계) | 통계 TC 테스트, 표본 수·합격 기준 계산, `stats-recheck` 처리, 위의 CSV·후보·결과 정의 문서 |
| 7stage (후보 정리) | `reports/candidates.md` **전체**, 후보를 가리키는 모든 TC·테스트·조사 메모·`reports/runs/` 근거 |
| 그 밖의 이름 | 위 방식으로 커밋을 찾아 바뀐 파일과 그 의존 파일 |

기획서 `docs/game-design.md`와 결정 사항(D-xx)은 모든 단계에서 기준으로 함께 읽는다.

## 확인할 것

1. **TC 누락·중복**: 이 단계 범위(기능·검증 방식·자동화 1차 대상 Y)의 TC가 모두 테스트로 있는지, 남거나 중복된 것은 없는지.
2. **기대값 변경 흔적**: 이 단계 커밋에서 `testcases.csv`의 `기대결과`가 바뀐 TC. 바뀌었다면 근거(기획·결정 사항)가 비고에 있는지, 실제 결과에 맞춰 바꾼 것은 아닌지.
3. **기록과 근거 대조**: `tc/test-run.csv`의 결과·관련 후보·비고가 결과 파일(`test-results/results.json`, `reports/runs/`)과 맞는지. 근거 파일이 없는 행이 있는지.
4. **알려진 버그 테스트(`test.fail()`)**: 알려진 증상만 버그 번호를 단 soft 확인인지, 나머지 확인이 끝까지 실행되는지, 다른 실패를 가릴 수 있는 구조는 없는지 (`docs/test-result-definitions.md` "알려진 버그 테스트").
5. **판정 규칙**: Pass/Fail/Blocked/N/A/Not Run이 결과 정의대로인지. 사전조건 실패 = Blocked, 확인 대상 스텝의 반복 한도 초과 = Fail, 재시도 통과 = Fail.
6. **확인 강도**: 실패 응답 뒤 state 전체 비교(GD-CUR-04), 존재만 보는 확인(`toBeTruthy` 등), 응답 값과 state 값을 섞어 쓰는 곳.
7. **경계값**: CLAUDE.md "경계마다 (경계-1, 경계, 경계+1) 세 지점"이 1차 범위에서 지켜지는지.
8. **시드·분기**: 시드 고정 TC가 의도한 분기를 타는지, 조사 메모의 분기·횟수 기록이 재수행 값과 같은지.
9. **CLAUDE.md 규칙**: `waitForTimeout` 금지, fixture reset, `workers: 1`, 로케이터 우선순위(UI), TC ID 표기, annotation 기록.
10. **후보 기록**: 이 단계에서 추가·변경한 후보의 재현 절차, 정상 범위, 관련 TC, 심각도 근거.
11. **기록 언어**: 기록 파일과 보고서(이 단계에서 바뀐 `reports/`, `docs/`, 탐색 기록 등)에 영어 문장이 섞였는지. 코드·명령어·에러 코드·파일 이름·data-test 값은 그대로 두는 것이 맞고, 그 밖의 영어 문장·일반 용어가 있으면 위치를 적는다 (CLAUDE.md 첫 줄).

### 7stage일 때 추가로 (봉인 해제 전 후보 목록 전체 검토)

- `reports/candidates.md`의 **모든 후보**를 하나씩 본다 (이 단계에서 바뀐 것만이 아님).
- **중복 후보**: 원인이 같아 보이는 후보 (예: 같은 종류의 경계 비교 오류, 같은 API의 에러 코드 문제). 합칠지 나눌지 판단 근거.
- **근거가 약한 후보**: 재현 절차가 관찰 몇 줄뿐인 것, 자동 테스트 근거 없이 직접 호출에만 기댄 것, 재현 TC가 없거나 맞지 않는 것, "정상 범위"가 없는 것, 추정을 사실처럼 쓴 것.
- **심각도 일관성**: 비슷한 영향의 후보끼리 심각도가 맞는지, 근거 문장이 있는지.
- **연결 일관성**: 후보의 재현 TC ↔ `test.fail`/`test.fixme` annotation ↔ `test-run.csv` 관련 후보 열이 서로 맞는지. 고쳐졌을 가능성(`test.fail`인데 통과)이 있는 후보.
- 블랙박스 규칙상 앱 코드는 보지 않는다. 후보 판단은 기획서·API 응답·테스트 결과로만 한다.

## 보고서 형식 (`reports/review-$ARGUMENTS.md`)

```
# <단계> 독립 검토 보고서

- 검토일:
- 검토 대상: (파일·폴더 목록)
- 검토 방법: (대조한 것, 재수행 여부와 결과 요약, 임시 폴더로 보낸 산출물)

## 먼저 확인된 정상 사항 (문제 없음)
| 항목 | 결과 |

## 발견 사항
| 번호 | 파일·TC ID | 문제 | 근거 | 등급 |
(번호는 R-01부터. 등급은 수정 필요 / 권장 / 참고)

## 등급별 개수
| 등급 | 개수 | 번호 |

## 가장 먼저 고칠 3개
```

- 코드를 가리킬 때는 줄 번호 대신 **TC ID와 테스트 이름**을 쓴다 (CLAUDE.md).
- 근거 칸에는 직접 확인한 사실(명령 결과, 파일 내용, 커밋)을 적는다. 추정은 "추정"이라고 밝힌다.
- 보고서에는 절대 경로와 사용자 이름을 쓰지 않는다. 저장소 밖 파일은 '스크래치 패드(저장소 밖) 파일명'으로만 적는다 (예: 스크래치 패드(저장소 밖) `repro.mjs`). 저장소 안 파일은 저장소 기준 상대 경로로 적는다.
- 7stage 보고서에는 "후보별 판단" 표(후보 번호 / 중복 여부 / 근거 강도 / 심각도 의견 / 권장 조치)를 발견 사항 앞에 둔다.

검토를 마치면 보고서 경로와 등급별 개수만 짧게 알려 준다.
