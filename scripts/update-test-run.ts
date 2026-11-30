/**
 * test-results/results.json(Playwright JSON 리포터)을 읽어 tc/test-run.csv를 갱신한다.
 *
 *   npm run test-run                      # 기본 경로
 *   node scripts/update-test-run.ts <results.json> <test-run.csv>
 *
 * 기록에 쓴 results.json은 reports/runs/results-<실행 시작 시각>.json으로 복사해 보관한다 (절대 경로·사용자 이름은 지움).
 * 보관은 저장소의 tc/test-run.csv에 기록할 때만 한다. 다른 CSV 경로(검토용 임시 복사본 등)를 주면 보관하지 않는다
 * (독립 검토 4stage-ui R-01: 읽기 전용인 검토 세션이 reports/runs/에 파일을 만들지 않도록).
 * 연결: 테스트 이름(describe 포함)에 들어 있는 TC ID(TC-XXX-000)로 행을 찾는다.
 * 판정 기준: docs/test-result-definitions.md
 *   - 처음 실행에서 통과                     → Pass
 *   - 실패(타임아웃 포함)                    → Fail
 *   - annotation "precondition-failed"     → Blocked (test.fail() 여부와 상관없이), 비고에 "사전조건 실패: <단계>: <이유>"
 *                                            막은 원인 번호는 그 annotation 설명에서만 (없으면 "확인 필요")
 *   - annotation 없이 "사전조건 실패" 메시지로 실패 → Blocked (예비 판정, 막은 원인 번호는 annotation 또는 기존 값에서)
 *   - 재실행(flaky)이나 테스트 안 재시도(annotation "retry")로 통과
 *                                            → Fail, 비고에 재시도 횟수·첫 실패 내용·"원인 조사 필요"
 *   - 통계 재검증(annotation "stats-recheck") 후 통과 → Pass, 비고에 1차 판정 기록
 *   - test.fail()로 표시, 실제 실패          → Fail, 관련 버그는 annotation(type "fail" 등)의 설명에서
 *                                            에러 목록 중 첫 줄에 버그 번호가 없는 실패가 있으면 비고에 "추가 실패: 원인 조사 필요"
 *   - test.fail()로 표시, 실제 통과          → Fail, 비고에 "버그 수정 여부 확인 필요" (Playwright도 실패로 본다)
 *   - test.fixme()                           → Blocked, 사유는 fixme annotation 설명에서
 *   - test.describe.serial에서 앞 테스트 실패로 건너뜀 → Blocked, 비고에 "앞 TC(TC-XXX-000) 실패로 수행 못 함" (R-02)
 *   - test.skip()                            → 갱신하지 않고 경고만 출력
 * 쓰는 열: 수행일, 결과, 수행 방식, 관련 후보·버그, 비고(자동 판정 문구, 매번 덮어씀).
 * "조사 메모" 열(사람이 적는 조사 경위·확인 분기)은 읽지도 쓰지도 않는다. 열이 없으면 멈춘다.
 * 같은 TC ID가 여러 테스트(프로젝트)에 있으면 Fail > Blocked > Pass 순으로 나쁜 결과를 쓴다.
 * results.json에 없는 TC 행은 그대로 둔다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readCsv, writeCsv, type Row } from './csv.ts';
import { sanitizeJsonText } from './sanitize-paths.ts';

const resultsPath = process.argv[2] ?? 'test-results/results.json';
const RECORD_CSV = 'tc/test-run.csv';
const csvPath = process.argv[3] ?? RECORD_CSV;
/** 저장소의 기록 파일에 쓸 때만 근거를 보관한다 (대소문자 무시: Windows 경로) */
const isRecordCsv = resolve(csvPath).toLowerCase() === resolve(RECORD_CSV).toLowerCase();

const TC_ID = /TC-[A-Z]+-\d{3}/g;
const BUG_ID = /\b(?:C|BUG)-\d+\b/g;
/** 한 줄에 버그 번호가 있는지 판별 (g 플래그 없음: test()가 lastIndex에 영향받지 않게) */
const HAS_BUG_ID = /\b(?:C|BUG)-\d+\b/;

type Outcome = 'Pass' | 'Fail' | 'Blocked';
const SEVERITY: Record<Outcome, number> = { Pass: 0, Blocked: 1, Fail: 2 };

interface Annotation {
  type: string;
  description?: string;
}
interface PwResult {
  status: string;
  retry: number;
  error?: { message?: string };
  errors?: { message?: string }[];
  annotations?: Annotation[];
}
interface PwTest {
  projectName: string;
  expectedStatus: string;
  status: 'expected' | 'unexpected' | 'flaky' | 'skipped';
  annotations?: Annotation[];
  results: PwResult[];
}
interface PwSpec {
  title: string;
  tests: PwTest[];
}
interface PwSuite {
  title: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}

interface Verdict {
  outcome: Outcome;
  bugs: string[];
  notes: string[];
  title: string;
  /** false면 Fail/Blocked여도 기존 "관련 후보·버그" 값을 이어 쓰지 않는다 */
  keepPrevBugs?: boolean;
}

const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');
/** 에러 메시지 요약: 첫 줄 + Expected/Received 줄 */
const firstLine = (s: string | undefined) => {
  const lines = stripAnsi(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const values = lines.filter((l) => /^(Expected|Received)/.test(l)).slice(0, 2);
  return [lines[0] ?? '', ...values].join(' ').slice(0, 200);
};
const uniq = <T>(xs: T[]) => [...new Set(xs)];

function judge(t: PwTest, title: string, earlierFailed: string[] = []): Verdict | 'skip' {
  const last = t.results[t.results.length - 1];
  const annotations = [...(t.annotations ?? []), ...t.results.flatMap((r) => r.annotations ?? [])];
  // observation annotation의 번호는 판정 원인이 아니라 관찰 연결이므로 "C-03(관찰)"로 쓴다 (R-05).
  // 같은 번호가 판정 annotation에도 있으면 그쪽(번호만)을 쓴다
  const judged = uniq(annotations.filter((a) => a.type !== 'observation').flatMap((a) => a.description?.match(BUG_ID) ?? []));
  const observed = uniq(annotations.filter((a) => a.type === 'observation').flatMap((a) => a.description?.match(BUG_ID) ?? []))
    .filter((id) => !judged.includes(id))
    .map((id) => `${id}(관찰)`);
  const bugs = [...judged, ...observed];
  const notes: string[] = [];
  // 테스트 안에서 실패 후 다시 시도한 기록. 하나라도 있으면 "처음 실행에서 통과"가 아니다
  const retries = annotations.filter((a) => a.type === 'retry');
  const rechecks = annotations.filter((a) => a.type === 'stats-recheck');

  const fixme = annotations.find((a) => a.type === 'fixme');
  if (fixme) {
    notes.unshift(`test.fixme: ${fixme.description ?? '(사유 없음)'}`);
    return { outcome: 'Blocked', bugs, notes, title };
  }
  // test.describe.serial에서 앞 테스트가 실패해 건너뛴 테스트 (7.5단계 독립 검토 R-02).
  // 직접 건너뛴 test.skip()(annotation "skip")과 구분: skip annotation이 없고, 같은 describe의 앞 테스트가 실패했을 때만.
  // 예전 결과를 남기지 않고 Blocked로 쓴다 (스텝을 수행하지 못함)
  if (t.status === 'skipped' && earlierFailed.length > 0 && !annotations.some((a) => a.type === 'skip')) {
    notes.push(`앞 TC(${earlierFailed.join(', ')}) 실패로 수행 못 함`, '막은 원인(후보·버그 번호) 확인 필요');
    return { outcome: 'Blocked', bugs: [], notes, title, keepPrevBugs: false };
  }
  if (t.status === 'skipped' || !last) return 'skip';

  // 사전조건 실패(utils/checks.ts의 failPrecondition)는 test.fail() 여부와 상관없이 Blocked.
  // 막은 원인 번호는 이 annotation 설명에 있는 것만 쓴다 (test.fail()의 버그 번호는 막은 원인이 아님)
  const preFailed = (last.annotations ?? t.annotations ?? []).filter((a) => a.type === 'precondition-failed');
  if (preFailed.length > 0) {
    for (const a of preFailed) notes.push(`사전조건 실패: ${a.description ?? '(설명 없음)'}`);
    const causes = uniq(preFailed.flatMap((a) => a.description?.match(BUG_ID) ?? []));
    if (causes.length === 0) notes.push('막은 원인(후보·버그 번호) 확인 필요');
    return { outcome: 'Blocked', bugs: causes, notes, title, keepPrevBugs: false };
  }

  if (t.expectedStatus === 'failed') {
    const mark = annotations.find((a) => a.type === 'fail');
    const reason = mark?.description ? ` (${mark.description})` : '';
    if (t.status === 'expected') {
      notes.unshift(`test.fail()로 표시한 알려진 실패${reason}`);
      // 알려진 버그 증상은 assertion 메시지 맨 앞에 버그 번호("C-08: ...")를 붙인다 (utils/checks.ts).
      // 버그 번호가 없는 실패가 하나라도 있으면 알려진 버그가 아닌 다른 실패가 섞인 것 → 원인 조사 필요
      const errors = last.errors?.length ? last.errors : last.error ? [last.error] : [];
      const unknown = errors.filter((e) => !HAS_BUG_ID.test(stripAnsi(e.message ?? '').split('\n')[0]));
      if (unknown.length > 0) {
        notes.push(`추가 실패: 원인 조사 필요 (${firstLine(unknown[0].message)}${unknown.length > 1 ? ` 외 ${unknown.length - 1}건` : ''})`);
      }
    } else {
      notes.unshift(`test.fail()로 표시했으나 통과함 → 버그 수정 여부 확인 필요${reason}`);
    }
    return { outcome: 'Fail', bugs, notes, title };
  }

  if (t.status === 'flaky') {
    notes.push(`재실행 ${last.retry}회 후 통과 (첫 실패: ${firstLine(t.results[0].error?.message)}) → 원인 조사 필요`);
    for (const a of retries) notes.push(`테스트 안 재시도: ${a.description ?? ''}`);
    return { outcome: 'Fail', bugs, notes, title };
  }
  if (t.status === 'expected') {
    if (retries.length > 0) {
      for (const a of retries) notes.push(`테스트 안 재시도로 통과: ${a.description ?? ''}`);
      notes.push('원인 조사 필요');
      return { outcome: 'Fail', bugs, notes, title };
    }
    for (const a of rechecks) notes.push(`통계 재검증 통과: ${a.description ?? ''}`);
    return { outcome: 'Pass', bugs: [], notes, title };
  }

  const message = last.error?.message ?? last.errors?.[0]?.message;
  if (stripAnsi(message ?? '').includes('사전조건 실패')) {
    notes.push(`${firstLine(message)} → 막은 원인(후보·버그 번호) 확인 필요`);
    return { outcome: 'Blocked', bugs, notes, title };
  }
  notes.push(`${last.status}: ${firstLine(message)}`);
  for (const a of retries) notes.push(`테스트 안 재시도: ${a.description ?? ''}`);
  return { outcome: 'Fail', bugs, notes, title };
}

// ---------- results.json 읽기 ----------
if (!existsSync(resultsPath)) {
  console.error(`${resultsPath}가 없습니다. 먼저 npx playwright test를 실행하세요 (--reporter를 직접 지정하면 json 리포터가 빠집니다).`);
  process.exit(1);
}
const report = JSON.parse(readFileSync(resultsPath, 'utf8'));
const runDate = new Date(report.stats?.startTime ?? Date.now());
const pad = (n: number) => String(n).padStart(2, '0');
const date = `${runDate.getFullYear()}-${pad(runDate.getMonth() + 1)}-${pad(runDate.getDate())}`;

// 근거 보관: 기록에 쓴 results.json을 실행 시각별로 reports/runs/에 복사한다 (같은 실행은 한 번만, 경로 정리 후)
// tc/test-run.csv가 아닌 CSV에 적용할 때는 보관하지 않는다
const ARCHIVE_DIR = 'reports/runs';
const stamp = `${date}_${pad(runDate.getHours())}${pad(runDate.getMinutes())}${pad(runDate.getSeconds())}`;
const archivePath = isRecordCsv ? `${ARCHIVE_DIR}/results-${stamp}.json` : null;
if (archivePath) {
  mkdirSync(ARCHIVE_DIR, { recursive: true });
  // 내 PC 경로·사용자 이름은 상대 경로로 바꿔 저장한다 (scripts/sanitize-paths.ts)
  if (!existsSync(archivePath)) writeFileSync(archivePath, sanitizeJsonText(readFileSync(resultsPath, 'utf8')), 'utf8');
}

const verdicts = new Map<string, Verdict[]>();
const warnings: string[] = [];

function walk(suite: PwSuite, path: string[]) {
  const here = suite.title ? [...path, suite.title] : path;
  /** 같은 describe 안에서 앞서 실패한(unexpected) 테스트의 TC ID. serial 건너뜀 판정용 */
  const failedSoFar: string[] = [];
  for (const spec of suite.specs ?? []) {
    const title = [...here.slice(1), spec.title].join(' › '); // 첫 단계는 파일명이라 제외
    const ids = uniq([...here, spec.title].join(' ').match(TC_ID) ?? []);
    const failedHere = spec.tests.some((t) => t.status === 'unexpected');
    if (ids.length === 0) {
      if (failedHere) failedSoFar.push(spec.title);
      continue; // 공통 도구 확인 테스트 등 TC가 아닌 테스트
    }
    for (const t of spec.tests) {
      const v = judge(t, title, [...failedSoFar]);
      if (v === 'skip') {
        warnings.push(`건너뜀(test.skip 등) - 갱신 안 함: ${title}`);
        continue;
      }
      for (const id of ids) verdicts.set(id, [...(verdicts.get(id) ?? []), v]);
    }
    if (failedHere) failedSoFar.push(...ids);
  }
  for (const s of suite.suites ?? []) walk(s, here);
}
for (const s of report.suites ?? []) walk(s, []);

// ---------- test-run.csv 갱신 ----------
const MEMO_COLUMN = '조사 메모';
const table = readCsv(csvPath);
if (!table.header.includes(MEMO_COLUMN)) {
  console.error(`${csvPath}에 "${MEMO_COLUMN}" 열이 없습니다. 사람이 적은 메모를 비고와 섞지 않도록 열을 먼저 추가하세요.`);
  process.exit(1);
}
/** 이 스크립트가 쓰는 열. 그 밖의 열(조사 메모 등)은 그대로 둔다 */
const WRITABLE = new Set(['수행일', '결과', '수행 방식', '관련 후보·버그', '비고']);
const byId = new Map<string, Row>(table.rows.map((r) => [r['TC_ID'], r]));
const summary: Record<string, number> = {};

for (const [id, vs] of verdicts) {
  const row = byId.get(id);
  if (!row) {
    warnings.push(`test-run.csv에 없는 TC ID: ${id} (${vs[0].title})`);
    continue;
  }
  const worst = vs.reduce((a, b) => (SEVERITY[b.outcome] > SEVERITY[a.outcome] ? b : a));
  const prev = row['결과'];
  const prevBugs = row['관련 후보·버그'];
  const notes = uniq(vs.flatMap((v) => (v.outcome === worst.outcome ? v.notes : [])));
  if (worst.outcome === 'Pass' && (prev === 'Fail' || prev === 'Blocked')) {
    notes.push(`이전 결과 ${prev}${prevBugs ? `(${prevBugs})` : ''}`);
  }

  const bugs = uniq(vs.flatMap((v) => (v.outcome === worst.outcome ? v.bugs : []))).join(', ');
  const keepPrev = vs.every((v) => v.outcome !== worst.outcome || v.keepPrevBugs !== false);
  const update: Row = {
    수행일: date,
    결과: worst.outcome,
    '수행 방식': '자동',
    // Fail/Blocked인데 annotation에 버그 ID가 없으면 기존 연결을 유지한다
    '관련 후보·버그': bugs || (worst.outcome === 'Pass' || !keepPrev ? '' : prevBugs),
    비고: notes.join(' / '),
  };
  for (const [k, v] of Object.entries(update)) {
    if (!WRITABLE.has(k)) throw new Error(`쓰면 안 되는 열: ${k}`);
    row[k] = v;
  }
  summary[worst.outcome] = (summary[worst.outcome] ?? 0) + 1;
}

writeCsv(csvPath, table);

const total: Record<string, number> = {};
for (const r of table.rows) total[r['결과']] = (total[r['결과']] ?? 0) + 1;
console.log(`${csvPath} 갱신 (${date}, results: ${resultsPath}, 보관: ${archivePath ?? `안 함 (${RECORD_CSV}가 아닌 CSV)`})`);
console.log('  이번에 갱신:', Object.keys(summary).length ? summary : '없음');
console.log('  전체 결과  :', total);
for (const w of warnings) console.warn('  [경고]', w);
