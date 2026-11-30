# 8stage 독립 검토 보고서

- 검토일: 2026-11-30
- 검토 대상: 8단계 커밋 3개(c56fbde, 960b97c, 7a27926)가 바꾼 파일 `README.md`, `.github/workflows/playwright.yml`, `CLAUDE.md`, `docs/retro-log.md`(8단계 절, 7단계 보완 절 정정 줄), `reports/scoring.md`(공개 안내). README 수치·사례의 근거 파일인 `tc/testcases.csv`, `tc/test-run.csv`, `reports/runs/`, `reports/stats/`, `reports/bugs/README.md`, `reports/candidates.md`, `reports/review-*.md`, `reports/suggestions.md`, `docs/game-design.md`, `.claude/settings.json`, `playwright.config.ts`, `scripts/with-server.ts`·`scripts/bugs/repro.ts`·`scripts/stats/run.ts`(README 실행 예시)
- 검토 방법:
  - `git log --grep "^8단계"`로 커밋을 찾고 `git show`로 diff 확인
  - README 4절 표의 수치를 CSV·결과 파일에서 직접 다시 셈 (스크래치 패드(저장소 밖) `count.mjs`, `res.mjs`, `chk.mjs`, `ab.mjs`로 읽기만 함)
  - README 5·6·8절의 사례를 커밋 이력(`git log -S`, `git show <커밋>:tc/testcases.csv`)과 회고 기록으로 대조
  - 공개 전 점검 재확인: `git grep`으로 HEAD 트리에서 PC 경로·토큰 패턴·이메일 검색
  - 재수행: 하지 않음. 이번 단계는 테스트 코드·TC·수행 기록을 바꾸지 않아(`tc/`, `tests/`, `utils/`, `pages/` 변경 없음) 재수행으로 확인할 대상이 없음. `npm run test-run`·`update-test-run.ts`도 실행하지 않음
  - 검토 뒤 `git status` 깨끗함 (이 보고서 작성 전 확인)

## 먼저 확인된 정상 사항 (문제 없음)

| 항목 | 결과 |
| --- | --- |
| 기대값 변경 | 8단계 커밋은 `tc/testcases.csv`·`tc/test-run.csv`를 바꾸지 않음 (커밋 stat) |
| TC 설계 수 | 179개, 영역별 CUR 37·GACHA 33·INV 25·UI 23·GM 22·API 20·ENH 19 → README와 같음 |
| 수행 결과 | `tc/test-run.csv` Pass 92 / Fail 29 / Blocked 2 / N/A 56, 수행 방식 모두 "자동" 123 → README와 같음 |
| Fail·Blocked 근거 | Fail 29행 모두 관련 후보 열 있음. Blocked 2행(TC-CUR-005, TC-UI-011) 모두 C-02 |
| N/A 사유 | 1차 범위 밖 54(사유 문구 7종 합계), 자동화 대상 아님 2 → README 4절 표와 같음 |
| Playwright 수 | `reports/runs/results-2026-11-30_110158.json` 테스트 125 = TC ID 113(중복 없음) + `common-tools.spec.ts` 12, expected 122·unexpected 0·skipped 3, duration 136.7초(2분 17초) → README·workflow 주석(R-12 반영)과 같음 |
| 기획 항목·결정 | `docs/game-design.md`의 GD ID 34종, D-01~D-14 |
| 버그 리포트 | `reports/bugs/README.md` Critical 3·Major 6·Minor 4 → README와 같음. 채점 표의 후보·심각도도 같음 |
| 개선 제안 | `reports/suggestions.md` S-01~S-08 (8개) |
| 독립 검토 | `reports/review-*.md` 7개, 발견 사항 91건(수정 필요 10·권장 32·참고 49) → README와 같음 |
| 후보 고정 | `git diff --numstat candidates-frozen HEAD -- reports/candidates.md` = 13줄 추가, 0줄 삭제. 추가 줄은 모두 "채점:" 줄. 태그 뒤 변경 커밋은 144e02d 하나 |
| C-02 등록 시점 | 8a8a641(11-25 10:13, 공통 도구)에서 등록, 경계값 규칙 커밋 6193a95(10:54)보다 먼저 → README 6절 문장과 같음 |
| C-06 경계 TC | TC-INV-017(정확히 최대치)은 50a73f7부터, TC-INV-023(최대치-1)은 6193a95에서 추가. 결과 TC-INV-017 Fail(C-06), 018·023 Pass → README 6절과 같음 |
| C-01 UI TC | TC-GACHA-020~023·032, TC-UI-001 모두 Fail(C-01) |
| C-11 재현 값 | `reports/bugs/BUG-11.md` χ² 586.6, A 7.040% → README와 같음 |
| workflow 토큰 제거 | `token:` 줄만 삭제, `persist-credentials: false`·`permissions: contents: read` 유지. 주석도 공개 저장소로 바뀜 |
| CLAUDE.md | 검증용 태그 푸시 예외(`--tags` 금지, 이름 지정)와 토큰 삭제 기록. 원격 태그는 로컬 `git tag`상 `candidates-frozen`만 있음(`tested-build`는 게임 저장소 태그) |
| scoring.md | 정답지 부록 앞에 안내 2줄 추가만, 원문 변경 없음 |
| 공개 전 점검 재확인 | HEAD 트리에서 PC 경로·사용자 폴더 이름·토큰 패턴(`ghp_`, `github_pat_`) 0건, 이메일은 커밋 서명용 noreply 외 0건 |
| 권한 규칙 설명 | README 7절의 deny(봉인 폴더, force/all/mirror push, `rm -rf`)·ask(commit, push, reset, rm, CLAUDE.md 수정)가 `.claude/settings.json`과 같음. 게임 폴더 차단은 01ce61d~6307939에 있었고 5072a22(7.5단계)에서 해제 → 2절 "봉인" 설명과 맞음 |
| README 실행 예시 | `with-server.ts --delay`, `stats/run.ts <job> --scale --label`, `repro.ts 02 05 --n=1` 인자가 스크립트 사용법과 같음. `GAME_DIR` 기본값 `../minigame-app`(설정 파일 기준)도 같음 |
| 커밋 전 확인 위반 횟수 | 회고에서 위반 기록은 7단계 보완 절 1건 → README 7절 "한 번 어김"과 같음 |
| 기록 언어 | 이번 단계에서 바뀐 README·회고·CLAUDE.md·scoring.md·workflow 주석에 영어 문장 없음. 영어는 도구 이름(planner, Job Summary 등), 심각도 값(Critical 등), 결과 값(Pass 등), 결과 파일 키(expected 등)만 |

## 발견 사항

| 번호 | 파일·TC ID | 문제 | 근거 | 등급 |
| --- | --- | --- | --- | --- |
| R-01 | `README.md` 5절 "이 방식이 없었다면 놓쳤을 버그" 표의 "경계값 세 지점 규칙" 행, `docs/retro-log.md` 7단계 "방식별 기여" 마지막 줄 | "경계값 세 지점 규칙이 없었다면 #3, #4, #5를 놓쳤을 것", "경계 바로 옆만 봤다면 모두 Pass"라고 썼지만, 세 버그를 잡은 정확히 경계 TC(TC-CUR-007, TC-INV-017, TC-ENH-012)는 모두 규칙 커밋보다 먼저 3단계 초안에 있었고 처음부터 1차 대상(Y)이었음. 경계 바로 옆 TC(TC-CUR-008, TC-ENH-011, TC-INV-018)도 초안에 있었음. 규칙으로 추가된 것은 이 중 TC-INV-023 하나뿐임. 그래서 "규칙이 없었다면 놓쳤을 것"은 근거가 없음. 8단계 회고에서 C-06 이야기 제목은 같은 이유로 고쳤지만, 같은 주장을 하는 이 표와 7단계 회고 줄은 남아 있음. "#3은 규칙이 있었다면 반드시 잡혔을 유형"도 가정 문장임 | `git log -S "<ID>," -- tc/testcases.csv`의 첫 커밋: TC-CUR-007·TC-INV-017·TC-ENH-012·TC-CUR-008·TC-ENH-011·TC-INV-018 = 50a73f7(11-24 21:14), TC-INV-023 = 6193a95(11-25 10:54, 규칙 커밋). `git show 50a73f7:tc/testcases.csv`와 `266ff0e`(1차 범위 확정)에서 TC-CUR-007·TC-INV-017·TC-ENH-012가 모두 `API,Y,Y` | 수정 필요 |
| R-02 | `README.md` 6절 "C-11: 통계로만 보이는 버그" | "TC-GACHA-006과 TC-GACHA-026 모두 1차와 재검증에서 걸림. A 6.82~7.16%, B 31.97~32.21%"라고 썼지만, 7.16%와 31.97%는 판정에 쓰지 않은 시드 없는 대조 실행(관찰) 값임. 1차·재검증 네 결과만 보면 A 6.82~7.07%, B 32.14~32.21% | `reports/stats/`의 rate 값: 006 main A 6.927%·B 32.168%, 006 recheck 6.820%·32.165%, 026 main 7.067%·32.210%, 026 recheck 7.060%·32.141%, 006 noseed-main 7.155%·31.970%. `tc/test-run.csv` TC-GACHA-006 조사 메모도 noseed를 "대조 실행(관찰)"으로 구분함 | 권장 |
| R-03 | `README.md` 5절 같은 표 "통계" 행 | "4단계까지 자동 TC 123개 어디에서도 드러나지 않았음"이라고 썼지만, 4단계 끝의 123은 Playwright 테스트 수(TC 111 + 공통 도구 확인 12)임. 같은 README 4절의 "TC 수행 123"(Playwright TC 113 + 통계 10)과 숫자는 같은데 뜻이 달라, 읽는 사람이 통계 TC까지 포함된 수로 오해할 수 있음 | `reports/runs/results-2026-11-25_171721.json`: 테스트 123, TC ID 111, 비TC 12. `results-2026-11-30_110158.json`: 125 = 113 + 12 | 권장 |
| R-04 | `README.md` 8절 "AI가 반복한 실수" 첫 줄, 7절 "한국어 훅" 행 | "답변이 영어로 바뀜 4회 → 훅으로 막음"이라고 썼지만, 회고에는 훅을 넣은 뒤에도 7.5단계에 다시 영어로 바뀌었고 `language` 설정과 PostToolBatch 훅으로 보완했다고 적혀 있음. 7절은 "규칙 문장만으로는 4번"으로 범위를 밝혔지만, 8절은 횟수와 해결을 함께 단정함 | `docs/retro-log.md` "설정: 응답 언어 고정" 절: "한국어 훅이 있어도 한 턴 안에서 도구를 길게 이어 쓰면 영어로 바뀜", "7.5단계 3번(webServer) 턴 중간 … 답변이 영어로 바뀜" | 권장 |
| R-05 | `README.md` 9절 "대상 범위" 셋째 줄, 4절 표 | "TC 179개 중 56개(1차 범위 밖)는 수행하지 않았습니다"라고 썼지만, 56개는 1차 범위 밖 54 + 자동화 대상 아님 2이고, 4절 표도 그렇게 나눔. 또 1차 대상(Y)은 111개인데 수행은 123개임 (1차 N인 통계 TC 10개와 TC-GM-016·017도 수행). "1차 범위 = 수행 범위"로 읽히는데 실제와 다름 (TC-GM-016·017 부분은 7.5단계 검토 R-10에서 이미 지적됨) | `tc/testcases.csv` 자동화 1차 대상 Y 111(API 94 + UI 17). Playwright 대상 중 1차 N은 TC-GM-016·017, 통계 10개는 `N/Y/통계` | 참고 |
| R-06 | `README.md` 6절 "추가 발견과 구현자 결정" 표의 C-12 행 | 기획 결정 칸이 "(규칙 없음)"뿐이지만, `reports/bugs/README.md`는 "기획 공백 (D-13)", `reports/candidates.md` C-12는 "관련: D-13", `scoring.md`는 "D-13은 재시작하면 시작 상태만 정함"으로 씀. README만 D-13을 빼서 문서끼리 표기가 다름 | 세 파일의 C-12 줄 (`grep D-13`) | 참고 |
| R-07 | `README.md` 8절 "AI가 막은 것" 표 | 행 순서가 3·4·5·7.5·7.5·7로 단계 순서가 어긋남 ("QA가 막은 것" 표는 단계 순서) | 표 내용 | 참고 |
| R-08 | `docs/retro-log.md` 8단계 절 "AI가 틀린 것" | "README 초안의 사실 관계를 QA가 7곳 지적함" 아래 하위 항목은 5개이고, 이어서 따로 쓴 항목 3개(C-06 제목, 역할 분담 단정, CI 시간)를 더하면 8개라 7곳이 어느 것인지 알 수 없음 | 회고 8단계 절 | 참고 |
| R-09 | `README.md` 10절 "로컬 실행" | 외부 사용자용 예시인데, `npm run test-run`은 `tc/test-run.csv`와 `reports/runs/`를, `stats/run.ts`는 기본값으로 `reports/stats/`를, `repro.ts`는 `reports/bugs/raw/`를 바꿈. 받아서 그대로 실행하면 공식 기록과 원본 파일이 바뀐다는 안내가 없음 (CLAUDE.md는 공식 기록을 `tc/test-run.csv`로 정함) | `scripts/stats/run.ts` 사용법 `--out=reports/stats` 기본값, `scripts/bugs/repro.ts` "원본: reports/bugs/raw/repro-<시각>.json", `package.json` `test-run` | 참고 |
| R-10 | `README.md` 4절 "CI 실행" 행 | 3분 4초(#13)는 검토자가 확인할 수 없었음 (이 환경에 `gh` 없음). 8단계의 #16~#18은 성공 여부만 회고에 있고 시간은 없음. 회고에는 QA가 준 값으로 기록되어 있어 출처는 있음 | `which gh` → 없음, 회고 8단계 절 "QA가 #13 값(3분 4초)을 줌" | 참고 |

## 등급별 개수

| 등급 | 개수 | 번호 |
| --- | --- | --- |
| 수정 필요 | 1 | R-01 |
| 권장 | 3 | R-02, R-03, R-04 |
| 참고 | 6 | R-05, R-06, R-07, R-08, R-09, R-10 |

## 가장 먼저 고칠 3개

1. **R-01**: README 5절의 "경계값 세 지점 규칙이 없었다면 #3·#4·#5를 놓쳤을 것"을 이력에 맞게 고친다. 세 버그를 잡은 정확히 경계 TC는 3단계 초안부터 있었고, 규칙이 더한 것은 최대치-1 TC-INV-023으로 "정확히 경계에서만 틀린다"는 진단을 완성한 정도다. 7단계 회고의 같은 줄에는 C-06 때처럼 정정 줄을 덧붙인다.
2. **R-02**: C-11 수치 범위를 1차·재검증 값(A 6.82~7.07%, B 32.14~32.21%)으로 고치거나, 시드 없는 대조 실행 값이 섞였다고 밝힌다.
3. **R-04**: 영어 전환 횟수와 해결을 회고와 맞춘다 (훅 뒤에도 1번 더 바뀌었고, `language` 설정과 PostToolBatch 훅으로 보완했다는 점).
