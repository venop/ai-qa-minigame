/**
 * 통계 TC 실행기 (5단계 확률 시뮬레이션).
 *
 *   node scripts/stats/run.ts <job> [--scale=1] [--label=main] [--out=reports/stats] [--no-seed] [--ref=<006 결과 json>]
 *
 * job:
 *   preflight     드라이런 사전 확인 (같은 시드 재현, C-02 경로 변경 후 인벤 50칸·젬 1, 큰 시드)
 *   gacha-006     TC-GACHA-006 기본 확률 (10연 1~9번째 칸). --no-seed면 시드 없는 대조 실행(관찰, 판정 없음)
 *   gacha-026     TC-GACHA-026 기본 확률 (1회 경로). --ref로 006 결과를 주면 2표본 카이제곱(참고)
 *   gacha-008     TC-GACHA-008 천장 포함 실제 S 확률, S 사이 간격
 *   gacha-009-010 TC-GACHA-009 10연 보장 위반, TC-GACHA-010 칸별 A 이상 비율 (같은 데이터)
 *   gacha-012     TC-GACHA-012 pity 79 10연
 *   enh           TC-ENH-007·008·009 단계별 강화 성공률 (같은 데이터)
 *   gm-002        TC-GM-002 reset 시 시드 해제
 *   c05-impact    C-05 영향 크기 관찰 (10연만 / 10연 80% 혼합, 판정 없음)
 *
 * --scale: 표본 규모 배율 (드라이런 0.01). --label: 결과 파일 이름에 붙음 (main, recheck 등).
 * 모든 요청은 순차. 시드는 반복 단위마다 새로 만들어 원본 표본(.jsonl)에 기록한다.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  BASE_P, CHI_CRIT_DF3, Client, GRADES, PITY_S_RATE, PreconditionError,
  binomVerdict, chiVerdict, emptyCounts, minNForZero, newSeed, pct, rangeVerdict, sigma3Pct, sigmaReference, twoSampleChi, writeResult,
  type Grade, type State, type Verdict,
} from './lib.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    scale: { type: 'string', default: '1' },
    label: { type: 'string', default: 'main' },
    out: { type: 'string', default: 'reports/stats' },
    'no-seed': { type: 'boolean', default: false },
    ref: { type: 'string' },
  },
});
const job = positionals[0];
const scale = Number(values.scale);
const seeded = !values['no-seed'];
const scaled = (n: number) => Math.max(1, Math.round(n * scale));
const api = new Client();
const isAplus = (g: Grade) => g === 'S' || g === 'A';

interface JobResult {
  tcs: string[];
  verdicts: Verdict[];
  aggregates: object;
  observations?: object;
  raw: object[];
}

function progress(msg: string) {
  process.stderr.write(`\r[${job}] ${msg}        `);
}

// ---------------------------------------------------------------------------

async function preflight(): Promise<JobResult> {
  const checks: { name: string; pass: boolean; detail: string }[] = [];
  // 1. 같은 시드 → 같은 10연 (큰 시드 포함)
  for (const s of [newSeed(), 2 ** 31 - 2]) {
    const runs: string[] = [];
    for (let k = 0; k < 2; k++) {
      await api.reset();
      await api.seed(s);
      runs.push((await api.gacha(10)).items.map((i) => i.grade).join(''));
    }
    checks.push({ name: `seed ${s} 재현`, pass: runs[0] === runs[1], detail: runs.join(' / ') });
  }
  // 2. TC-GACHA-006 경로 (give 1501): 40칸에서 10연 → 50칸, 젬 1
  await api.reset();
  await api.give({ gems: 1501 });
  let st!: State;
  for (let k = 0; k < 5; k++) { await api.setPity(0); st = (await api.gacha(10)).state; }
  checks.push({ name: '006 경로: 5번째 10연(인벤 40칸) 성공, 인벤 50·젬 1', pass: st.inventory.length === 50 && st.gems === 1, detail: `inv ${st.inventory.length}, gems ${st.gems}` });
  // 3. TC-GACHA-026 경로 (give 2001): 50번째 1회 성공, 젬 1, pity ≤ 49
  await api.reset();
  await api.give({ gems: 2001 });
  let maxPity = 0;
  for (let k = 0; k < 50; k++) { st = (await api.gacha(1)).state; maxPity = Math.max(maxPity, st.pity); }
  checks.push({ name: '026 경로: 50번째 1회 성공, 인벤 50·젬 1', pass: st.inventory.length === 50 && st.gems === 1, detail: `inv ${st.inventory.length}, gems ${st.gems}, 최대 pity ${maxPity}` });
  // 4. reset → set-pity → seed 순서에서 pity 유지 (c05-impact 경로)
  await api.reset();
  await api.setPity(42);
  await api.seed(newSeed());
  st = await api.state();
  checks.push({ name: 'set-pity 뒤 seed 해도 pity 유지', pass: st.pity === 42, detail: `pity ${st.pity}` });
  await api.reset();
  return { tcs: [], verdicts: [], aggregates: { checks }, raw: [] };
}

// ---------------------------------------------------------------------------

async function gacha006(): Promise<JobResult> {
  const units = scaled(2223);
  const counts = emptyCounts();
  const raw: object[] = [];
  for (let u = 0; u < units; u++) {
    const seed = seeded ? newSeed() : null;
    await api.reset();
    if (seed !== null) await api.seed(seed);
    await api.give({ gems: 1501 }); // C-02 경로 변경 (1500 → 1501)
    const tens: string[] = [];
    for (let k = 0; k < 5; k++) {
      await api.setPity(0);
      const { items } = await api.gacha(10);
      for (let i = 0; i < 9; i++) counts[items[i].grade]++;
      tens.push(items.map((x) => x.grade).join(''));
    }
    raw.push({ u, seed, tens });
    if (u % 50 === 0) progress(`${u}/${units}`);
  }
  const ref = sigmaReference(counts);
  if (!seeded) {
    // 시드 없는 대조 실행: 판정 없음
    const obs: Record<string, unknown> = { chi: chiVerdict('관찰', '시드 없는 대조', counts).verdict, sigmaReference: ref };
    if (values.ref) {
      const main = JSON.parse(readFileSync(values.ref, 'utf8'));
      const chi2 = twoSampleChi(counts, main.aggregates.counts);
      obs.twoSampleVsSeeded = { ref: values.ref, chi: Number(chi2.toFixed(3)), crit: CHI_CRIT_DF3, sameDistribution: chi2 < CHI_CRIT_DF3 };
    }
    return { tcs: [], verdicts: [], aggregates: { units, counts }, observations: obs, raw };
  }
  const { verdict } = chiVerdict('TC-GACHA-006', '카이제곱 적합도 (10연 1~9번째 칸)', counts);
  return { tcs: ['TC-GACHA-006'], verdicts: [verdict], aggregates: { units, counts }, observations: { sigmaReference: ref }, raw };
}

async function gacha026(): Promise<JobResult> {
  const units = scaled(2000);
  const counts = emptyCounts();
  const raw: object[] = [];
  let maxPity = 0;
  for (let u = 0; u < units; u++) {
    const seed = newSeed();
    await api.reset();
    await api.seed(seed);
    await api.give({ gems: 2001 }); // C-02 경로 변경 (2000 → 2001)
    let g = '';
    for (let k = 0; k < 50; k++) {
      const { items, state } = await api.gacha(1);
      counts[items[0].grade]++;
      g += items[0].grade;
      maxPity = Math.max(maxPity, state.pity);
    }
    raw.push({ u, seed, g });
    if (u % 20 === 0) progress(`${u}/${units}`);
  }
  const { verdict } = chiVerdict('TC-GACHA-026', '카이제곱 적합도 (1회 경로)', counts);
  const obs: Record<string, unknown> = { sigmaReference: sigmaReference(counts), maxPity };
  if (values.ref) {
    const main = JSON.parse(readFileSync(values.ref, 'utf8'));
    const chi2 = twoSampleChi(counts, main.aggregates.counts);
    obs.twoSampleVs006 = { ref: values.ref, chi: Number(chi2.toFixed(3)), crit: CHI_CRIT_DF3, sameDistribution: chi2 < CHI_CRIT_DF3 };
  }
  return { tcs: ['TC-GACHA-026'], verdicts: [verdict], aggregates: { units, counts }, observations: obs, raw };
}

async function gacha008(): Promise<JobResult> {
  const total = scaled(20000);
  await api.reset();
  let st: State = (await api.give({ gems: 996999 })).state;
  let pulls = 0, sCount = 0, since = 0, gives = 0, sold = 0, soldGold = 0;
  let pityMismatch = 0;
  const gaps: number[] = [];
  const raw: object[] = [];
  while (pulls < total) {
    // 판매 묶음(50번 뽑기)마다 새 시드. 재현에는 묶음 시작 pity도 필요
    const seed = newSeed();
    await api.seed(seed);
    const block = { pulls, pity: st.pity, seed, g: '' };
    const n = Math.min(50, total - pulls);
    for (let k = 0; k < n; k++) {
      if (st.gems < 200) { st = (await api.give({ gems: 996999 })).state; gives++; } // C-02: 젬 > 100이어야 뽑힘
      const prevPity = st.pity;
      const r = await api.gacha(1);
      st = r.state;
      const g = r.items[0].grade;
      block.g += g;
      pulls++; since++;
      if (g === 'S') { sCount++; gaps.push(since); since = 0; }
      const expectPity = g === 'S' ? 0 : prevPity + 1;
      if (st.pity !== expectPity) pityMismatch++;
    }
    raw.push(block);
    if (st.inventory.length >= 50 || pulls >= total) {
      for (const it of st.inventory) { const s = await api.sell(it.id); sold++; soldGold += s.gold; st = s.state; }
    }
    if ((pulls / 50) % 20 === 0) progress(`${pulls}/${total}`);
  }
  const maxGap = gaps.length ? Math.max(...gaps) : 0;
  const verdicts: Verdict[] = [
    rangeVerdict('TC-GACHA-008', 'S 비율', sCount, pulls, 1.6, 2.0),
    { tc: 'TC-GACHA-008', item: 'S 사이 간격 최대값', kind: 'det', pass: maxGap <= 80, observed: `최대 ${maxGap} (S ${gaps.length}개)`, criterion: '≤ 80' },
  ];
  const gapHist = { '1-20': 0, '21-40': 0, '41-60': 0, '61-79': 0, '80': 0 } as Record<string, number>;
  for (const x of gaps) gapHist[x <= 20 ? '1-20' : x <= 40 ? '21-40' : x <= 60 ? '41-60' : x < 80 ? '61-79' : '80']++;
  return {
    tcs: ['TC-GACHA-008'], verdicts,
    aggregates: { pulls, sCount, rate: pct(sCount / pulls), theory: pct(PITY_S_RATE), maxGap, gapHist, trailingSinceLastS: since },
    observations: { gives, sold, soldGold, finalGold: st.gold, pityMismatch },
    raw,
  };
}

async function gacha009010(): Promise<JobResult> {
  const units = scaled(334);
  const tens: string[] = [];
  const raw: object[] = [];
  for (let u = 0; u < units; u++) {
    const seed = newSeed();
    await api.reset();
    await api.seed(seed);
    const g: string[] = [];
    for (let k = 0; k < 3; k++) {
      await api.setPity(0);
      const { items } = await api.gacha(10);
      g.push(items.map((x) => x.grade).join(''));
    }
    tens.push(...g);
    raw.push({ u, seed, tens: g });
    if (u % 20 === 0) progress(`${u}/${units}`);
  }
  const n = tens.length;
  const violations = tens.filter((t) => ![...t].some((c) => isAplus(c as Grade)));
  const slotAplus = Array.from({ length: 10 }, (_, i) => tens.filter((t) => isAplus(t[i] as Grade)).length);
  const slot10S = tens.filter((t) => t[9] === 'S').length;
  // 조건부: 1~9번째에 A 이상(A·S)이 하나도 없는 10연. 기획상 10번째는 자연 S(1%)면 그대로 S, 아니면 A로 교체 → S 비율 1%
  const cond = tens.filter((t) => ![...t.slice(0, 9)].some((c) => isAplus(c as Grade)));
  const condS = cond.filter((t) => t[9] === 'S').length;
  const condMin = minNForZero(BASE_P.S);
  const verdicts: Verdict[] = [
    { tc: 'TC-GACHA-009', item: '10연 A 이상 보장 위반', kind: 'det', pass: violations.length === 0, observed: `위반 ${violations.length}/${n}`, criterion: '0건' },
  ];
  // 3σ 범위는 N으로 계산 (N=1,002에서 5단계 값 7.2~12.8, 40.2~49.6과 같음)
  const slotP = BASE_P.S + BASE_P.A;
  const tenthP = slotP + (1 - slotP) ** 10;
  for (let i = 0; i < 9; i++) verdicts.push(rangeVerdict('TC-GACHA-010', `${i + 1}번째 칸 A 이상`, slotAplus[i], n, ...sigma3Pct(slotP, n)));
  verdicts.push(rangeVerdict('TC-GACHA-010', '10번째 칸 A 이상', slotAplus[9], n, ...sigma3Pct(tenthP, n)));
  // 10번째 칸 S (7.5단계, 2026-11-30 QA 결정 ③ 조건부 판정, 5단계 독립 검토 R-04):
  // 전체 10연의 10번째 S(정규근사 3σ, np≈10)는 사실상 "S 1개 이상"이라 C-05를 못 잡았다. 1~9번째에 A 이상이 없는 10연만 모아
  // 10번째 S 비율을 이항 정확 검정(p=0.01, 양측 꼬리마다 0.005)으로 본다. X=0이 걸리려면 조건 표본이 condMin(528) 이상이어야 한다.
  if (cond.length < condMin) {
    throw new PreconditionError(`조건부 표본(1~9번째 A 이상 없음) ${cond.length}개 < ${condMin}개: --scale을 늘려 다시 실행 (판정 불가)`);
  }
  verdicts.push(binomVerdict('TC-GACHA-010', '10번째 칸 S (1~9번째 A 이상 없는 10연)', condS, cond.length, BASE_P.S));
  return {
    tcs: ['TC-GACHA-009', 'TC-GACHA-010'], verdicts,
    aggregates: { tenPulls: n, slotAplus, slot10S, violations, cond: { n: cond.length, minN: condMin, slot10S: condS } },
    raw,
  };
}

async function gacha012(): Promise<JobResult> {
  const units = scaled(1000);
  const raw: object[] = [];
  let firstS = 0, tenthAplus = 0, noAplus2to9 = 0, noAplus2to9TenthA = 0;
  for (let u = 0; u < units; u++) {
    const seed = newSeed();
    await api.reset();
    await api.seed(seed);
    await api.setPity(79);
    const { items, state } = await api.gacha(10);
    const g = items.map((x) => x.grade).join('');
    if (g[0] === 'S') firstS++;
    if (isAplus(g[9] as Grade)) tenthAplus++;
    if (![...g.slice(1, 9)].some((c) => isAplus(c as Grade))) {
      noAplus2to9++;
      if (g[9] === 'A') noAplus2to9TenthA++;
    }
    raw.push({ u, seed, g, pity: state.pity });
    if (u % 50 === 0) progress(`${u}/${units}`);
  }
  const verdicts: Verdict[] = [
    { tc: 'TC-GACHA-012', item: '첫 칸 S', kind: 'det', pass: firstS === units, observed: `${firstS}/${units}`, criterion: '모든 회차' },
    rangeVerdict('TC-GACHA-012', '10번째 칸 A 이상', tenthAplus, units, 7.2, 12.8),
  ];
  return {
    tcs: ['TC-GACHA-012'], verdicts,
    aggregates: { units, firstS, tenthAplus },
    observations: {
      // C-05 추정 원인 구분: 보장 검사가 천장 S를 A 이상으로 세지 않으면 2~9번째에 A 이상이 없을 때 10번째가 항상 A
      noAplus2to9, noAplus2to9TenthA,
      tenthAplusIfC05Hypothesis: pct(0.1 + 0.9 * 0.9 ** 8, 1),
    },
    raw,
  };
}

async function enh(): Promise<JobResult> {
  const P = [0.95, 0.9, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25, 0.15];
  const target = P.map((_, l) => scaled(l <= 6 ? 1000 : 5000));
  const tries = Array(10).fill(0);
  const succ = Array(10).fill(0);
  const byGrade: Record<string, { tries: number[]; succ: number[] }> = {};
  const transitions: Record<string, number> = {}; // "강화 전 → 강화 후(실패)" 관찰
  const raw: object[] = [];
  const needFrom = (l: number) => { for (let x = l; x < 10; x++) if (tries[x] < target[x]) return true; return false; };
  let units = 0, items = 0, gives = 0;
  let st!: State;
  while (needFrom(0)) {
    await api.reset();
    st = (await api.give({ gold: 99989999, gems: 2001 })).state;
    units++;
    while (st.inventory.length < 50 && needFrom(0)) {
      const seed = newSeed();
      await api.seed(seed);
      const r = await api.gacha(1);
      st = r.state;
      const { id, grade } = r.items[0];
      items++;
      byGrade[grade] ??= { tries: Array(10).fill(0), succ: Array(10).fill(0) };
      let level = 0;
      let log = '';
      // 표본이 더 필요한 단계가 현재 단계 이상에 남아 있을 때만 강화 (아니면 이 아이템은 그만)
      while (level < 10 && needFrom(level)) {
        if (st.gold < 100000) { st = (await api.give({ gold: 99989999 })).state; gives++; }
        const pre = level; // 강화 전 단계는 직전 state 기준 (result.level을 쓰지 않음)
        const e = await api.enhance(id);
        st = e.state;
        const now = st.inventory.find((x) => x.id === id)!.level;
        tries[pre]++; byGrade[grade].tries[pre]++;
        if (e.success) { succ[pre]++; byGrade[grade].succ[pre]++; }
        else { const k = `${pre}->${now}`; transitions[k] = (transitions[k] ?? 0) + 1; }
        log += `${pre}${e.success ? 'o' : 'x'}`;
        level = now;
      }
      raw.push({ unit: units, seed, grade, log });
    }
    progress(`items ${items}, tries ${tries.join('/')}`);
  }
  const ranges: [number, number][] = [
    [93.0, 97.0], [87.2, 92.8], [81.6, 88.4], [70.9, 79.1],
    [60.5, 69.5], [50.3, 59.7], [40.3, 49.7],
    [32.98, 37.02], [23.16, 26.84], [13.49, 16.51],
  ];
  const tcOf = (l: number) => (l <= 3 ? 'TC-ENH-007' : l <= 6 ? 'TC-ENH-008' : 'TC-ENH-009');
  const verdicts = ranges.map(([lo, hi], l) => rangeVerdict(tcOf(l), `+${l} 성공률 (기대 ${Math.round(P[l] * 100)}%)`, succ[l], tries[l], lo, hi));
  const gradeObs = Object.fromEntries(Object.entries(byGrade).map(([g, v]) => [g, v.tries.map((t, l) => (t ? `${v.succ[l]}/${t}=${pct(v.succ[l] / t, 1)}` : '-'))]));
  return {
    tcs: ['TC-ENH-007', 'TC-ENH-008', 'TC-ENH-009'], verdicts,
    aggregates: { tries, succ, target },
    observations: { units, items, gives, failTransitions: transitions, byGrade: gradeObs },
    raw,
  };
}

async function gm002(): Promise<JobResult> {
  await api.reset();
  await api.seed(12345);
  const x = (await api.gacha(10)).items.map((i) => i.grade).join('');
  const runs: string[] = [];
  for (let k = 0; k < 5; k++) {
    await api.reset();
    runs.push((await api.gacha(10)).items.map((i) => i.grade).join(''));
  }
  await api.reset();
  const differ = runs.filter((r) => r !== x).length;
  return {
    tcs: ['TC-GM-002'],
    verdicts: [{ tc: 'TC-GM-002', item: 'reset 후 시드 없는 10연이 X와 다름', kind: 'det', pass: differ >= 1, observed: `5번 중 ${differ}번 다름`, criterion: '1번 이상' }],
    aggregates: { x, runs },
    raw: [{ seed: 12345, x, runs }],
  };
}

async function c05Impact(): Promise<JobResult> {
  const target = scaled(50000);
  const patterns = ['ten', 'mix'] as const;
  const out: Record<string, object> = {};
  const raw: object[] = [];
  for (const pattern of patterns) {
    let pity = 0, pulls = 0, sCount = 0, units = 0;
    let pitySlots = 0, pitySlotS = 0, pitySlotTenth = 0, pitySlotTenthS = 0, pitySingle = 0, pitySingleS = 0;
    const counts = emptyCounts();
    while (pulls < target) {
      // reset 후 set-pity로 직전 pity를 이어감 (인벤 비우기용 reset, 천장은 연속)
      const seed = newSeed();
      await api.reset();
      await api.setPity(pity);
      await api.seed(seed);
      await api.give({ gems: 2001 });
      units++;
      let room = 50;
      const reqs: string[] = [];
      while (room > 0 && pulls < target) {
        const count: 1 | 10 = pattern === 'ten' ? 10 : room >= 10 && Math.random() < 0.8 ? 10 : 1;
        if (count > room) break;
        const before = pity;
        const { items, state } = await api.gacha(count);
        const g = items.map((x) => x.grade as Grade);
        // 천장 자리: 앞선 칸에 S 없이 80번째가 되는 칸
        for (let i = 0; i < g.length; i++) {
          if (before + i + 1 === 80) {
            if (count === 10) { pitySlots++; if (g[i] === 'S') pitySlotS++; if (i === 9) { pitySlotTenth++; if (g[i] === 'S') pitySlotTenthS++; } }
            else { pitySingle++; if (g[i] === 'S') pitySingleS++; }
            break;
          }
          if (g[i] === 'S') break;
        }
        for (const x of g) { counts[x]++; if (x === 'S') sCount++; }
        pulls += count; room -= count;
        pity = state.pity;
        reqs.push(`${count === 10 ? 'T' : '1'}:${before}:${g.join('')}`);
      }
      raw.push({ pattern, unit: units, seed, reqs });
      if (units % 20 === 0) progress(`${pattern} ${pulls}/${target}`);
    }
    const rate = sCount / pulls;
    out[pattern] = {
      pulls, sCount, rate: pct(rate), expected: pct(PITY_S_RATE),
      lowerByPp: Number(((PITY_S_RATE - rate) * 100).toFixed(3)),
      lowerRelative: pct((PITY_S_RATE - rate) / PITY_S_RATE, 1),
      counts,
      pitySlots10: { total: pitySlots, S: pitySlotS, tenthSlot: pitySlotTenth, tenthSlotS: pitySlotTenthS },
      pitySlots1: { total: pitySingle, S: pitySingleS },
    };
  }
  return { tcs: [], verdicts: [], aggregates: {}, observations: out, raw };
}

// ---------------------------------------------------------------------------

const jobs: Record<string, () => Promise<JobResult>> = {
  preflight, 'gacha-006': gacha006, 'gacha-026': gacha026, 'gacha-008': gacha008,
  'gacha-009-010': gacha009010, 'gacha-012': gacha012, enh, 'gm-002': gm002, 'c05-impact': c05Impact,
};
if (!job || !jobs[job]) {
  console.error(`사용: node scripts/stats/run.ts <${Object.keys(jobs).join('|')}> [--scale=1] [--label=main] [--out=dir] [--no-seed] [--ref=json]`);
  process.exit(1);
}

const startedAt = new Date();
let result: JobResult | undefined;
let error: string | undefined;
try {
  result = await jobs[job]();
} catch (e) {
  error = e instanceof PreconditionError ? `사전조건 실패: ${e.message}` : String((e as Error).stack ?? e);
}
const finishedAt = new Date();
process.stderr.write('\n');
const name = `${job}${seeded ? '' : '-noseed'}-${values.label}`;
const summary = {
  job, label: values.label, scale, seeded,
  startedAt: startedAt.toISOString(), finishedAt: finishedAt.toISOString(),
  durationSec: Number(((+finishedAt - +startedAt) / 1000).toFixed(1)),
  requests: api.requests, msPerRequest: Number((api.elapsedMs / Math.max(1, api.requests)).toFixed(3)),
  error,
  tcs: result?.tcs, verdicts: result?.verdicts, aggregates: result?.aggregates, observations: result?.observations,
  baseP: BASE_P, grades: GRADES,
};
const files = writeResult(values.out!, name, summary, result?.raw ?? []);
console.log(JSON.stringify({ ...summary, files, baseP: undefined, grades: undefined }, null, 2));
if (error) process.exitCode = 1;
