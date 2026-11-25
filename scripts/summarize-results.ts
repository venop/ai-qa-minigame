/**
 * Playwright JSON 결과(results.json)를 테스트별로 요약한다. 판정·기록은 하지 않는다 (기록은 npm run test-run).
 *
 * 사용:
 *   node scripts/summarize-results.ts [results.json] [--errors] [--ann[=type,type]] [--received]
 *     results.json   기본 test-results/results.json (reports/runs/*.json도 가능)
 *     --errors       실패 메시지 첫 줄을 모두 출력
 *     --ann          annotation 출력 (--ann=observation,precondition 처럼 type을 고를 수 있음)
 *     --received     실패 메시지의 "Received" 줄을 함께 출력
 *
 * 항상 출력: 테스트 이름, 기대 상태(expected/unexpected/skipped/flaky), 마지막 실행 상태,
 *           실패 수, 버그 번호(C-xx)가 없는 실패 수 (test.fail 테스트에서 "추가 실패" 여부를 보는 용도)
 */
import { readFileSync } from 'node:fs';

interface Annotation { type: string; description?: string }
interface PwError { message?: string }
interface PwResult { status: string; errors?: PwError[]; annotations?: Annotation[] }
interface PwTest { status: string; annotations?: Annotation[]; results: PwResult[] }
interface PwSpec { title: string; tests: PwTest[] }
interface PwSuite { specs?: PwSpec[]; suites?: PwSuite[] }

const args = process.argv.slice(2);
const path = args.find((a) => !a.startsWith('--')) ?? 'test-results/results.json';
const showErrors = args.includes('--errors');
const showReceived = args.includes('--received');
const annArg = args.find((a) => a.startsWith('--ann'));
const annTypes = annArg?.includes('=') ? annArg.split('=')[1].split(',') : null;

const BUG_ID = /C-\d{2,}/;
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');

const report = JSON.parse(readFileSync(path, 'utf8')) as { suites: PwSuite[] };
const counts: Record<string, number> = {};

function walk(suite: PwSuite) {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests) {
      const last = t.results[t.results.length - 1];
      const messages = (last?.errors ?? []).map((e) => strip(e.message ?? ''));
      const firstLines = messages.map((m) => m.split('\n')[0]);
      const untagged = firstLines.filter((m) => !BUG_ID.test(m));
      counts[t.status] = (counts[t.status] ?? 0) + 1;

      console.log(`${spec.title} | ${t.status} | ${last?.status ?? '-'} | 실패 ${firstLines.length} | 번호 없는 실패 ${untagged.length}`);
      if (showErrors) for (const m of firstLines) console.log(`  [err] ${m}`);
      if (showReceived) {
        for (const m of messages) for (const r of m.match(/Received[^\n]*/g) ?? []) console.log(`  [received] ${r.trim()}`);
      }
      if (annArg) {
        // 테스트 정의 annotation과 실행 annotation이 겹쳐 나오므로 type+설명 기준으로 한 번만 출력
        const seen = new Set<string>();
        for (const a of [...(t.annotations ?? []), ...(last?.annotations ?? [])]) {
          if (annTypes && !annTypes.includes(a.type)) continue;
          const key = `${a.type}\u0000${a.description ?? ''}`;
          if (seen.has(key)) continue;
          seen.add(key);
          console.log(`  [ann] ${a.type}${a.description ? `: ${a.description}` : ''}`);
        }
      }
    }
  }
  for (const s of suite.suites ?? []) walk(s);
}

report.suites.forEach(walk);
console.log(`합계: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
