/**
 * Playwright JSON 결과(results.json)를 GitHub Actions Job Summary용 Markdown으로 만든다.
 * 판정·기록은 하지 않는다 (공식 기록은 npm run test-run, tc/test-run.csv).
 *
 * 사용:
 *   node scripts/ci-summary.ts [results.json] >> "$GITHUB_STEP_SUMMARY"
 *     results.json   기본 test-results/results.json
 *
 * 출력:
 *   - 상태별 합계와 실행 시간
 *   - 예상 밖 결과(unexpected·flaky): test.fail 테스트가 통과한 경우 포함 (버그 수정 신호)
 *   - test.fail로 "통과"(= 예상대로 실패)한 TC와 버그 번호(C-xx)
 *   - 건너뛴 TC
 * test.fail 테스트는 알려진 버그와 다른 이유로 실패해도 초록으로 집계되므로,
 * 실패 메시지에 버그 번호가 없는 경우를 "번호 없는 실패"로 따로 표시한다.
 */
import { readFileSync, existsSync } from 'node:fs';

interface Annotation { type: string; description?: string }
interface PwError { message?: string }
interface PwResult { status: string; errors?: PwError[]; annotations?: Annotation[] }
interface PwTest { status: string; annotations?: Annotation[]; results: PwResult[] }
interface PwSpec { title: string; file: string; tests: PwTest[] }
interface PwSuite { specs?: PwSpec[]; suites?: PwSuite[] }
interface PwReport { suites: PwSuite[]; stats: { duration: number; expected: number; unexpected: number; skipped: number; flaky: number } }

const path = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'test-results/results.json';

if (!existsSync(path)) {
  console.log('## Playwright 결과\n\n결과 파일이 없습니다 (`' + path + '`). 테스트 단계 전에 실패했을 수 있습니다.');
  process.exit(0);
}

const BUG_ID = /C-\d{2,}/g;
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

const report = JSON.parse(readFileSync(path, 'utf8')) as PwReport;

interface Row { title: string; file: string; status: string; last: string; bugs: string[]; untagged: number; firstError: string }
const rows: Row[] = [];
const isKnownFail = (anns: Annotation[]) => anns.some((a) => a.type === 'fail');
const knownFail = new Set<Row>();

function walk(suite: PwSuite) {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests) {
      const last = t.results[t.results.length - 1];
      const anns = [...(t.annotations ?? []), ...(last?.annotations ?? [])];
      const bugs = new Set<string>();
      for (const a of anns) for (const m of `${a.type} ${a.description ?? ''}`.match(BUG_ID) ?? []) bugs.add(m);
      const firstLines = (last?.errors ?? []).map((e) => strip(e.message ?? '').split('\n')[0]);
      const row: Row = {
        title: spec.title,
        file: spec.file,
        status: t.status,
        last: last?.status ?? '-',
        bugs: [...bugs].sort(),
        untagged: firstLines.filter((m) => !/C-\d{2,}/.test(m)).length,
        firstError: firstLines[0] ?? '',
      };
      rows.push(row);
      if (isKnownFail(anns)) knownFail.add(row);
    }
  }
  for (const s of suite.suites ?? []) walk(s);
}
report.suites.forEach(walk);

const s = report.stats;
const out: string[] = [];
out.push('## Playwright 결과');
out.push('');
out.push(`| expected | unexpected | flaky | skipped | 실행 시간 |`);
out.push(`|---|---|---|---|---|`);
out.push(`| ${s.expected} | ${s.unexpected} | ${s.flaky} | ${s.skipped} | ${(s.duration / 1000).toFixed(1)}s |`);
out.push('');
out.push('> CI 결과는 참고용이다. 공식 수행 기록은 `tc/test-run.csv` (docs/test-result-definitions.md 기준).');
out.push('');

const unexpected = rows.filter((r) => r.status === 'unexpected' || r.status === 'flaky');
out.push(`### 예상 밖 결과 (${unexpected.length})`);
out.push('');
if (unexpected.length === 0) out.push('없음');
else {
  out.push('| TC | 파일 | 상태 | 비고 |');
  out.push('|---|---|---|---|');
  for (const r of unexpected) {
    const note = knownFail.has(r) && r.last === 'passed'
      ? `test.fail인데 통과 (${r.bugs.join(', ') || '번호 없음'} 수정 여부 확인)`
      : cell(r.firstError);
    out.push(`| ${cell(r.title)} | ${r.file} | ${r.status} | ${note} |`);
  }
}
out.push('');

const knownExpected = [...knownFail].filter((r) => r.status === 'expected');
out.push(`### test.fail로 통과한 TC: 알려진 버그 (${knownExpected.length})`);
out.push('');
if (knownExpected.length === 0) out.push('없음');
else {
  out.push('| TC | 파일 | 버그 번호 | 번호 없는 실패 |');
  out.push('|---|---|---|---|');
  for (const r of knownExpected) {
    out.push(`| ${cell(r.title)} | ${r.file} | ${r.bugs.join(', ') || '없음'} | ${r.untagged > 0 ? `${r.untagged}건: ${cell(r.firstError)}` : '0'} |`);
  }
  const byBug: Record<string, number> = {};
  for (const r of knownExpected) for (const b of r.bugs.length ? r.bugs : ['번호 없음']) byBug[b] = (byBug[b] ?? 0) + 1;
  out.push('');
  out.push(`버그별: ${Object.entries(byBug).sort().map(([b, n]) => `${b} ${n}건`).join(', ')}`);
  out.push('');
  out.push('> 한 TC에 버그 번호가 여러 개일 수 있어 합계가 TC 수보다 클 수 있음');
}
out.push('');

const skipped = rows.filter((r) => r.status === 'skipped');
out.push(`### 건너뛴 TC (${skipped.length})`);
out.push('');
if (skipped.length === 0) out.push('없음');
else for (const r of skipped) out.push(`- ${r.title} (${r.file})`);

console.log(out.join('\n'));
