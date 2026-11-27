/**
 * 재현 원본(reports/bugs/raw/repro-*.json) 두 개 이상을 회차별로 비교한다.
 *
 * 사용: node scripts/bugs/compare-repro.ts <이전 원본...> <지금 원본>
 *   - 이전 원본을 여러 개 주면 뒤에 준 파일이 같은 버그를 덮는다 (예: 162113 전체 + 162204 BUG-02)
 *   - 비교 대상은 이전 원본 actual에 있던 키만. 지금 원본에만 있는 키(새로 기록한 값)는 "추가 키"로 따로 표시
 *   - 재현 여부(reproduced), 지금 원본의 outcome·사전조건 실패도 함께 출력
 */
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (files.length < 2) { console.error('사용: node scripts/bugs/compare-repro.ts <이전 원본...> <지금 원본>'); process.exit(1); }
const load = (f: string) => JSON.parse(readFileSync(f, 'utf8')).rounds as any[];
const now = load(files.at(-1)!);
const prev = new Map<string, any>();
const prevFrom = new Map<string, string>();
for (const f of files.slice(0, -1)) {
  const rs = load(f);
  for (const bug of new Set(rs.map((r) => r.bug))) for (const k of [...prev.keys()].filter((k) => k.startsWith(bug + '#'))) prev.delete(k);
  for (const r of rs) { prev.set(`${r.bug}#${r.round}`, r); prevFrom.set(r.bug, f.replaceAll('\\', '/').split('/').at(-1)!); }
}

/** a의 키만 기준으로 b와 다른 경로 목록 */
function diff(a: any, b: any, path = ''): string[] {
  if (a === null || typeof a !== 'object') return Object.is(a, b) ? [] : [`${path || '(값)'}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`];
  if (b === null || typeof b !== 'object') return [`${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`];
  return Object.keys(a).flatMap((k) => diff(a[k], b[k], path ? `${path}.${k}` : k));
}
const added = (a: any, b: any) => (b && typeof b === 'object' && !Array.isArray(b) ? Object.keys(b).filter((k) => !(k in (a ?? {}))) : []);

let same = 0;
let changed = 0;
for (const r of now) {
  const key = `${r.bug}#${r.round}`;
  const p = prev.get(key);
  const pre = (r.precondition ?? []).filter((c: any) => !c.ok).map((c: any) => `${c.what} ${JSON.stringify(c.actual)}≠${JSON.stringify(c.expected)}`);
  if (!p) { console.log(`${key}: 이전 기록 없음 (지금 ${r.outcome ?? r.reproduced})`); continue; }
  const d = diff(p.actual, r.actual);
  if (p.reproduced !== r.reproduced) d.unshift(`reproduced: ${p.reproduced} → ${r.reproduced}`);
  const extra = added(p.actual, r.actual);
  const tail = `${r.outcome ? ` [${r.outcome}]` : ''}${pre.length ? ` 사전조건 실패: ${pre.join(', ')}` : ''}${extra.length ? ` 추가 키: ${extra.join(', ')}` : ''}`;
  if (d.length) { changed++; console.log(`${key}: 다름 (이전 ${prevFrom.get(r.bug)})${tail}`); for (const x of d) console.log(`    ${x}`); }
  else { same++; console.log(`${key}: 같음${tail}`); }
}
console.log(`== 같음 ${same}, 다름 ${changed}, 전체 ${now.length}`);
