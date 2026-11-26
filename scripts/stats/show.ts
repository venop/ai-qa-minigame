/**
 * 통계 결과 요약 출력: node scripts/stats/show.ts <결과.json> [...] [--obs]
 * 판정(verdicts) 한 줄씩, --obs면 aggregates·observations도 출력.
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const showObs = args.includes('--obs');
for (const f of args.filter((a) => !a.startsWith('--'))) {
  const s = JSON.parse(readFileSync(f, 'utf8'));
  console.log(`## ${s.job} [${s.label}] scale ${s.scale}${s.seeded ? '' : ' (시드 없음)'}: 요청 ${s.requests}건, ${s.durationSec}초, ${s.msPerRequest}ms/건${s.error ? `\n   ERROR ${s.error}` : ''}`);
  for (const v of s.verdicts ?? []) {
    console.log(`   ${v.pass ? 'PASS' : 'FAIL'} ${v.tc} ${v.item} [${v.kind}] ${v.observed} (기준 ${v.criterion})${v.direction ? ` 방향 ${v.direction}` : ''}`);
  }
  if (showObs) {
    if (s.aggregates) console.log('   aggregates', JSON.stringify(s.aggregates, (k, v) => (k === 'violations' && Array.isArray(v) && v.length > 20 ? `${v.length}건` : v)));
    if (s.observations) console.log('   observations', JSON.stringify(s.observations));
  }
}
