# 미니 게임 QA 실습 저장소

## 대상
- 대상: http://localhost:3000 (내 PC의 로컬 게임 서버, `GM_ENABLED=true`)
- 기획서: `docs/game-design.md`

## 블랙박스 테스트
- `../minigame-app`, `../minigame-secret` 폴더는 **절대 읽지 않는다**.
- 게임은 브라우저와 API로만 확인한다.

## 서버 상태와 실행
- 서버 상태는 하나뿐이다. 모든 테스트는 시작 전에 `/api/gm/reset`을 부른다.
- 테스트는 순서대로 하나씩 실행한다 (`workers: 1`).

## 테스트 코드
- TypeScript로 작성한다.
- UI는 Page Object 패턴을 쓴다 (`pages/`).
- 로케이터 우선순위: `data-test` > `getByRole` > `getByText`.
- 고정 대기(`waitForTimeout`) 금지.

## 기대값과 보고
- 기획서와 다른 동작을 발견하면 기대값을 바꾸지 말고 보고한다.
- 로케이터를 고칠 때는 문서가 아니라 실제 화면에서 `data-test` 값을 확인하고, 그 근거를 보고한다.
- 재시도로 통과시킨 동작이 있으면 숨기지 말고 `test.info().annotations`에 기록한다.
- 리포트에서 코드를 가리킬 때는 줄 번호 대신 TC ID와 테스트 이름을 쓴다. TC ID는 한 번 붙이면 바꾸거나 다시 쓰지 않는다.
- 버그 후보는 `reports/candidates.md`에 기록한다.

## 회고
- 단계가 끝나면 `docs/retro-log.md`에 AI가 틀린 것, 잘한 것, QA가 막은 곳을 추가한다.

## 언어
- 모든 답변은 한국어로 한다.
