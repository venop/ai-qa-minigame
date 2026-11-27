/**
 * CH-02 reset 직후 첫 행동 재현 (API, 모든 요청을 순서대로).
 *
 * 사용: node scripts/exploration/ch02-first-action.ts [반복=5] [등급반복=30]
 * 1. 행동 7종마다 [reset → 사전조건 → 행동 1번째 → 같은 행동 2번째 → state]를 반복
 * 2. 1회 뽑기 첫 회 등급: [reset → 1회 → 1회]와 [reset → give {gold:1} → 1회]를 등급반복만큼
 *    등급은 응답 result.items[0].grade 하나만 읽어 문자열로 이어 붙이고, 개수는 그 문자열에서 센다
 * 원본: reports/exploration/raw/ch02-first-action-<시각>.json
 */
import { post, state, saveRaw, countGrades, type Call } from './lib.ts';

const ROUNDS = Number(process.argv[2] ?? 5);
const GRADE_ROUNDS = Number(process.argv[3] ?? 30);
const log: Call[] = [];

type Action = { name: string; pre: () => Promise<unknown>; act: () => Promise<Call> };
const actions: Action[] = [
  { name: 'gacha1', pre: async () => {}, act: () => post(log, '/api/gacha', { count: 1 }) },
  { name: 'gacha10', pre: async () => {}, act: () => post(log, '/api/gacha', { count: 10 }) },
  { name: 'enhance', pre: () => post(log, '/api/gacha', { count: 1 }), act: () => post(log, '/api/enhance', { itemId: 1 }) },
  { name: 'sell', pre: () => post(log, '/api/gacha', { count: 10 }), act: () => post(log, '/api/sell', { itemId: 1 }) },
  { name: 'give', pre: async () => {}, act: () => post(log, '/api/gm/give', { gold: 1, gems: 1 }) },
  { name: 'set-pity', pre: async () => {}, act: () => post(log, '/api/gm/set-pity', { count: 78 }) },
];

const summary = (c: Call) => {
  const j = c.json;
  const r = j?.result ?? j?.error;
  const items = j?.result?.items?.map((i: any) => `${i.id}${i.grade}`).join(',');
  return `${c.status} ${items ? 'items ' + items : JSON.stringify(r)} | gold ${j?.state?.gold} gems ${j?.state?.gems} pity ${j?.state?.pity}`;
};

const out: string[] = [];
const results: any = { rounds: ROUNDS, gradeRounds: GRADE_ROUNDS, actions: {}, seed: [], grades: {} };

for (const a of actions) {
  results.actions[a.name] = [];
  for (let r = 1; r <= ROUNDS; r++) {
    await post(log, '/api/gm/reset');
    await a.pre();
    const first = await a.act();
    const second = await a.act();
    const st = await state(log);
    results.actions[a.name].push({ first: summary(first), second: summary(second), final: { gold: st.gold, gems: st.gems, pity: st.pity, inv: st.inventory.length } });
    out.push(`[${a.name} r${r}] 1번째 ${summary(first)}\n            2번째 ${summary(second)}`);
  }
}

// seed: 첫 행동으로 줄 때와 두 번째 행동으로 줄 때 10연 결과 비교
const ten = async () => (await post(log, '/api/gacha', { count: 10 })).json.result.items.map((i: any) => i.grade).join('');
for (let r = 1; r <= ROUNDS; r++) {
  await post(log, '/api/gm/reset');
  const s1 = await post(log, '/api/gm/seed', { seed: 777 });
  const x = await ten();
  await post(log, '/api/gm/reset');
  await post(log, '/api/gm/seed', { seed: 777 });
  const s2 = await post(log, '/api/gm/seed', { seed: 777 });
  const y = await ten();
  results.seed.push({ firstStatus: s1.status, first: x, secondStatus: s2.status, second: y });
  out.push(`[seed r${r}] 1번째 ${s1.status} → ${x} | 2번째 ${s2.status} → ${y} | 같음 ${x === y}`);
}

// 1회 뽑기 첫 회 등급 (응답 result.items[0].grade만 읽음)
const one = async () => (await post(log, '/api/gacha', { count: 1 })).json.result.items[0].grade as string;
let a1 = '', a2 = '', g1 = '';
for (let i = 0; i < GRADE_ROUNDS; i++) { await post(log, '/api/gm/reset'); a1 += await one(); a2 += await one(); }
for (let i = 0; i < GRADE_ROUNDS; i++) { await post(log, '/api/gm/reset'); await post(log, '/api/gm/give', { gold: 1 }); g1 += await one(); }
results.grades = {
  resetFirst: { s: a1, count: countGrades(a1) },
  resetSecond: { s: a2, count: countGrades(a2) },
  giveFirst: { s: g1, count: countGrades(g1) },
};
for (const [k, v] of Object.entries(results.grades) as any) out.push(`[등급 ${k}] ${v.s} ${JSON.stringify(v.count)}`);

await post(log, '/api/gm/reset');
const file = saveRaw('ch02-first-action', { results, calls: log });
console.log(out.join('\n'));
console.log('원본: ' + file);
