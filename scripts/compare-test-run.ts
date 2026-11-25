/**
 * 두 test-run.csv의 기록을 TC별로 비교한다 (다시 수행한 결과가 이전 기록과 같은지 확인하는 용도).
 *
 * 사용: node scripts/compare-test-run.ts <이전 test-run.csv> [지금 test-run.csv=tc/test-run.csv] [--all]
 *   기본은 결과·관련 후보·버그·비고만 비교한다 (수행일 제외). --all이면 모든 열을 비교한다.
 */
import { readCsv } from './csv.ts';

const args = process.argv.slice(2);
const all = args.includes('--all');
const [prevPath, curPath = 'tc/test-run.csv'] = args.filter((a) => !a.startsWith('--'));
if (!prevPath) {
  console.error('사용: node scripts/compare-test-run.ts <이전 test-run.csv> [지금 test-run.csv] [--all]');
  process.exit(1);
}

const prev = readCsv(prevPath);
const cur = readCsv(curPath);
const columns = all ? cur.header.filter((h) => h !== 'TC_ID') : ['결과', '관련 후보·버그', '비고'];
const before = new Map(prev.rows.map((r) => [r['TC_ID'], r]));

let changes = 0;
for (const row of cur.rows) {
  const p = before.get(row['TC_ID']);
  if (!p) {
    console.log(`${row['TC_ID']}: 이전 파일에 없는 행`);
    changes++;
    continue;
  }
  for (const k of columns) {
    if ((p[k] ?? '') !== (row[k] ?? '')) {
      console.log(`${row['TC_ID']} ${k}: ${JSON.stringify(p[k] ?? '')} → ${JSON.stringify(row[k] ?? '')}`);
      changes++;
    }
  }
}
for (const id of before.keys()) {
  if (!cur.rows.some((r) => r['TC_ID'] === id)) {
    console.log(`${id}: 지금 파일에 없는 행`);
    changes++;
  }
}
console.log(`비교 열: ${columns.join(', ')} / 변경 ${changes}건`);
