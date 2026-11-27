/**
 * CH-02 재실행에서 나온 차이 확인: reset 직후 첫 1회 뽑기 등급이 앞뒤 요청 패턴에 따라 달라지는지 (API, 순서대로).
 * - 행동 비교 반복(5회)에서는 첫 회가 두 번 모두 5/5 C였고, 등급 30회 반복에서는 등급이 섞였다.
 *   두 실험의 차이는 회차 끝의 GET /api/state 유무뿐이다.
 *
 * 사용: node scripts/exploration/ch02-first-grade-pattern.ts [반복=30]
 * 패턴 (회차마다 reset으로 시작):
 *   P1 reset → 1회 → 1회 → GET state        (행동 비교 반복과 같음)
 *   P2 reset → 1회 → 1회                    (등급 30회 반복과 같음)
 *   P3 reset → GET state → 1회
 *   P4 reset → 1회 → GET state
 * 원본: reports/exploration/raw/ch02-first-grade-pattern-<시각>.json
 */
import { post, api, saveRaw, countGrades, type Call } from './lib.ts';

const N = Number(process.argv[2] ?? 30);
const log: Call[] = [];
const one = async () => (await post(log, '/api/gacha', { count: 1 })).json.result.items[0].grade as string;
const get = () => api(log, 'GET', '/api/state');

const patterns: Record<string, () => Promise<string>> = {
  P1: async () => { await post(log, '/api/gm/reset'); const g = await one(); await one(); await get(); return g; },
  P2: async () => { await post(log, '/api/gm/reset'); const g = await one(); await one(); return g; },
  P3: async () => { await post(log, '/api/gm/reset'); await get(); return one(); },
  P4: async () => { await post(log, '/api/gm/reset'); const g = await one(); await get(); return g; },
};

const result: Record<string, { s: string; count: ReturnType<typeof countGrades> }> = {};
for (const [k, fn] of Object.entries(patterns)) {
  let s = '';
  for (let i = 0; i < N; i++) s += await fn();
  result[k] = { s, count: countGrades(s) };
  console.log(`${k} ${s} ${JSON.stringify(result[k].count)}`);
}
await post(log, '/api/gm/reset');
console.log('원본: ' + saveRaw('ch02-first-grade-pattern', { n: N, result, calls: log }));
