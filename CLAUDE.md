모든 답변, 진행 안내, 기록 파일은 한국어로 작성한다. 코드·명령어·에러 코드·파일 이름은 그대로 둔다.

# 미니 게임 QA 실습 저장소

## 대상
- 대상: http://localhost:3000 (내 PC의 로컬 게임 서버, `GM_ENABLED=true`)
- 기획서: `docs/game-design.md`

## 블랙박스 테스트
- `../minigame-secret` 폴더는 **절대 읽지 않는다**.
- (7단계까지) `../minigame-app` 폴더도 읽지 않았고, 게임은 브라우저와 API로만 확인했다.
- candidates-frozen(3dbe855) 이후 블랙박스 단계 종료. 7.5단계부터 minigame-app 접근 허용.

## 서버 상태와 실행
- 서버 상태는 하나뿐이다. 모든 테스트는 시작 전에 `/api/gm/reset`을 부른다.
  - 예외: GM 꺼짐 서버(포트 3001, `GM_ENABLED=false`, 두 번째 webServer)는 reset을 못 하므로 reset 대신 각 TC에서 시작 전후 state를 비교한다. 3001 서버는 `tests/api/gm-disabled.spec.ts`(TC-GM-016 → 017, `test.describe.serial`)만 쓴다.
- 테스트는 순서대로 하나씩 실행한다 (`workers: 1`).
- 탐색 차터는 서버가 하나라 반드시 순서대로 실행한다. 한 차터(또는 스크립트)가 끝난 것을 확인한 뒤 다음을 시작하고, 백그라운드로 넘어간 실행은 끝났거나 멈춘 것을 확인한 뒤 다음을 시작한다. 기록에 실행 방식(순서대로/동시)을 적는다.

## 테스트 코드
- TypeScript로 작성한다.
- UI는 Page Object 패턴을 쓴다 (`pages/`).
- 로케이터 우선순위: `data-test` > `getByRole` > `getByText`.
- 고정 대기(`waitForTimeout`) 금지.

## TC 작성 규칙
- 숫자, 한도, 범위, 비용, 확률 구간이 있는 기획 항목은 경계값 TC가 필수다. 경계마다 (경계-1, 경계, 경계+1) 세 지점을 확인한다.
- 허용값이 정해진 입력(예: count 1·10)은 허용값 바로 옆 값을 경계값으로 분류한다.

## 기대값과 보고
- 기획서와 다른 동작을 발견하면 기대값을 바꾸지 말고 보고한다.
- 로케이터를 고칠 때는 문서가 아니라 실제 화면에서 `data-test` 값을 확인하고, 그 근거를 보고한다.
- 재시도로 통과시킨 동작이 있으면 숨기지 말고 `test.info().annotations`에 기록한다.
- 리포트에서 코드를 가리킬 때는 줄 번호 대신 TC ID와 테스트 이름을 쓴다. TC ID는 한 번 붙이면 바꾸거나 다시 쓰지 않는다.
- 버그 후보는 `reports/candidates.md`에 기록한다.

## 수행 결과 기록
- 수행 결과는 `tc/test-run.csv`에 기록한다. 기준은 `docs/test-result-definitions.md`를 따른다.
- Pass: 사전조건·모든 스텝 수행, **처음 실행에서** 기대결과와 일치
- Fail: 스텝을 수행했고 기대결과와 다름 (`test.fail()` 알려진 버그도 Fail + 버그 번호). 부분 통과 없음
- Blocked: 다른 결함·환경 문제로 사전조건을 만들 수 없거나 스텝을 끝까지 못 함. 막은 원인 번호 필수. 사전조건 단계에서 만난 다른 버그는 Blocked
- N/A: 이번 수행 범위 밖. 사유 필수
- Not Run: 범위 안인데 아직 안 함. 기획 확인 대기면 비고에 "기획 확인 필요"와 질문 번호
- 재실행이나 테스트 안 재시도로 통과하면 Fail. 첫 실패 원인을 조사해 `reports/candidates.md`에 올린다 (테스트 코드 문제로 확인되면 고친 뒤 재수행, 근거를 비고에)
- 통계 TC는 한 번 걸리고 재검증 통과면 Pass, 두 번 다 걸리면 Fail

## 독립 검토
- 각 단계가 끝나고 커밋한 뒤, **새 세션**에서 `/review <단계>`(예: `/review 4stage-ui`, `/review 5stage`)로 독립 검토를 한다. 보고서는 `reports/review-<단계>.md`.
- 검토 세션은 보고서만 쓴다 (다른 파일 수정, `npm run test-run`, 커밋 금지).
- 수정은 원래 세션이 사람이 고른 항목만 한다. 고르지 않은 항목은 손대지 않는다.
- 7단계 봉인 해제 전에는 `/review 7stage`로 후보 목록(`reports/candidates.md`) 전체를 독립 검토한다 (중복 후보, 근거가 약한 후보 포함).

## git
- 원격에 푸시할 때는 main만 푸시한다 (`--all`, `--mirror` 금지).
  - 예외: 검증용 태그(`candidates-frozen`, `tested-build`)는 푸시한다. 태그 이름을 하나씩 지정한다 (`--tags` 금지).
- `backup/` 브랜치는 로컬 전용이다 (예: `backup/before-history-cleanup`는 이력 정리 전 상태라 정리 전 결과 파일이 남아 있음).

## CI
- GitHub Actions(`.github/workflows/playwright.yml`)가 minigame-app `tested-build`를 받아 webServer로 서버를 켜고 `tests/api`, `tests/ui`를 실행한다. CI 결과는 참고용이고 공식 기록은 `tc/test-run.csv`다.
- CI 토큰 `GAME_REPO_TOKEN`: minigame-app 읽기 전용, 만료 2026-12-30. 8단계 공개 전환 뒤 토큰 삭제.
- Job Summary 작성: `node scripts/ci-summary.ts [results.json]` (test.fail로 통과한 TC와 버그 번호 포함)

## 작업 방식
- 파일 수정은 편집 도구(Edit/Write)로 한다. sed 같은 셸 명령으로 고치지 않는다. CSV 줄바꿈은 `.gitattributes`(`*.csv text eol=crlf`)가 맞춘다.
- 반복해서 쓰는 코드는 `node -e`로 쓰지 말고 `scripts/` 아래 파일로 만들어 `node scripts/...`로 실행한다.
  - 결과 요약: `node scripts/summarize-results.ts [results.json] [--errors] [--ann[=type,...]] [--received]`
  - 조사 메모 기록: `node scripts/set-memo.ts <TC_ID> <메모> [--append]`
  - 기록 비교(다시 수행한 결과가 이전 기록과 같은지): `node scripts/compare-test-run.ts <이전 test-run.csv> [지금 test-run.csv] [--all]`
- 커밋 전에는 반드시 멈추고, 테스트 결과 요약과 바뀐 파일 목록(`git diff --stat`)을 보여준 뒤 사용자가 승인하면 커밋한다. auto 모드에서도 동일.

## 회고
- 단계가 끝나면 `docs/retro-log.md`에 AI가 틀린 것, 잘한 것, QA가 막은 곳을 추가한다.

## 언어
- 모든 답변은 한국어로 한다.
