/**
 * 통계 TC 공통 도구: 순차 API 호출, 시드 생성, 카이제곱·3σ 계산, 결과 파일 저장.
 *
 * - 요청은 항상 await로 하나씩 보낸다 (동시 요청은 C-03 때문에 결과가 틀어짐).
 * - 200이 아닌 응답은 PreconditionError로 멈춘다 (어느 요청에서 멈췄는지 메시지에 남김).
 * 판정 기준: docs/test-result-definitions.md "통계 TC 재검사 규칙"
 */
import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';

export type Grade = 'S' | 'A' | 'B' | 'C';
export const GRADES: Grade[] = ['S', 'A', 'B', 'C'];
/** GD-GACHA-02 기본 확률 */
export const BASE_P: Record<Grade, number> = { S: 0.01, A: 0.09, B: 0.3, C: 0.6 };
/** 카이제곱 자유도 3, α 0.01 임계값 */
export const CHI_CRIT_DF3 = 11.34;
/** 천장 포함 실제 S 확률 이론값 = 1 / Σ0.99^k (k=0~79) */
export const PITY_S_RATE = 0.01 / (1 - 0.99 ** 80);

export interface Item { id: number; grade: Grade; level: number }
export interface State { gold: number; gems: number; pity: number; inventory: Item[] }

export class PreconditionError extends Error {}

export class Client {
  requests = 0;
  elapsedMs = 0;

  async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: any }> {
    const t = performance.now();
    const res = await fetch(BASE_URL + path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    this.elapsedMs += performance.now() - t;
    this.requests++;
    let json: any = text;
    try { json = JSON.parse(text); } catch { /* 본문 그대로 */ }
    return { status: res.status, body: json };
  }

  async must(path: string, body?: unknown): Promise<any> {
    const r = await this.call('POST', path, body);
    if (r.status !== 200) {
      throw new PreconditionError(`POST ${path} ${JSON.stringify(body ?? {})}: HTTP ${r.status} ${JSON.stringify(r.body)}`);
    }
    return r.body;
  }

  reset() { return this.must('/api/gm/reset'); }
  give(v: { gold?: number; gems?: number }) { return this.must('/api/gm/give', v); }
  seed(seed: number) { return this.must('/api/gm/seed', { seed }); }
  setPity(count: number) { return this.must('/api/gm/set-pity', { count }); }
  async gacha(count: 1 | 10): Promise<{ items: { id: number; grade: Grade }[]; state: State }> {
    const b = await this.must('/api/gacha', { count });
    return { items: b.result.items, state: b.state };
  }
  async enhance(itemId: number): Promise<{ success: boolean; level: number; state: State }> {
    const b = await this.must('/api/enhance', { itemId });
    return { success: b.result.success, level: b.result.level, state: b.state };
  }
  async sell(itemId: number): Promise<{ gold: number; state: State }> {
    const b = await this.must('/api/sell', { itemId });
    return { gold: b.result.gold, state: b.state };
  }
  async state(): Promise<State> {
    const r = await this.call('GET', '/api/state');
    if (r.status !== 200) throw new PreconditionError(`GET /api/state: HTTP ${r.status}`);
    return r.body;
  }
}

/** 재현용 시드: 1 ~ 2^31-1 무작위 정수 (연속 번호는 생성기에 따라 첫 값이 비슷할 수 있어 쓰지 않음, C-09 때문에 0 이상 정수만) */
export function newSeed(): number {
  return randomInt(1, 2 ** 31 - 1);
}

export function emptyCounts(): Record<Grade, number> {
  return { S: 0, A: 0, B: 0, C: 0 };
}

export interface ChiResult {
  chi: number;
  n: number;
  /** 가장 많이 벗어난 등급과 방향 (같은 방향 판단용) */
  worst: { grade: Grade; direction: 'high' | 'low'; z: number };
}

/** 카이제곱 적합도 */
export function chiSquare(counts: Record<Grade, number>, p: Record<Grade, number> = BASE_P): ChiResult {
  const n = GRADES.reduce((s, g) => s + counts[g], 0);
  let chi = 0;
  let worst = { grade: 'S' as Grade, direction: 'high' as 'high' | 'low', z: 0 };
  for (const g of GRADES) {
    const e = n * p[g];
    chi += (counts[g] - e) ** 2 / e;
    const z = (counts[g] - e) / Math.sqrt(e);
    if (Math.abs(z) > Math.abs(worst.z)) worst = { grade: g, direction: z >= 0 ? 'high' : 'low', z };
  }
  return { chi, n, worst };
}

/** 2표본 카이제곱 (2×4 분할표, 자유도 3) */
export function twoSampleChi(a: Record<Grade, number>, b: Record<Grade, number>): number {
  const na = GRADES.reduce((s, g) => s + a[g], 0);
  const nb = GRADES.reduce((s, g) => s + b[g], 0);
  const total = na + nb;
  let chi = 0;
  for (const g of GRADES) {
    const col = a[g] + b[g];
    if (col === 0) continue;
    const ea = (na * col) / total;
    const eb = (nb * col) / total;
    chi += (a[g] - ea) ** 2 / ea + (b[g] - eb) ** 2 / eb;
  }
  return chi;
}

/** 3σ 범위 [lo, hi] (비율) */
export function sigma3(p: number, n: number): [number, number] {
  const s = 3 * Math.sqrt((p * (1 - p)) / n);
  return [p - s, p + s];
}

/**
 * 3σ 범위를 % 값(소수 첫째 자리 반올림)으로. TC에 적힌 범위와 같은 규칙:
 * N=1,002에서 p=0.10 → 7.2~12.8, p=0.449 → 40.2~49.6 (5단계 testcases.csv 값과 같음)
 */
export function sigma3Pct(p: number, n: number): [number, number] {
  const [lo, hi] = sigma3(p, n);
  return [Math.round(lo * 1000) / 10, Math.round(hi * 1000) / 10];
}

/** 이항분포 꼬리 확률: low = P(X ≤ x), high = P(X ≥ x). 로그 공간에서 합산 */
export function binomTails(x: number, n: number, p: number): { low: number; high: number } {
  const logPmf: number[] = [];
  let lc = 0; // log C(n, k)
  for (let k = 0; k <= n; k++) {
    if (k > 0) lc += Math.log(n - k + 1) - Math.log(k);
    logPmf.push(lc + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }
  const sum = (from: number, to: number) => {
    let s = 0;
    for (let k = from; k <= to; k++) s += Math.exp(logPmf[k]);
    return Math.min(1, s);
  };
  return { low: sum(0, x), high: sum(x, n) };
}

/**
 * 이항 정확 검정 판정 (양측, 꼬리마다 alphaTail). 정규근사가 맞지 않는 작은 기대 개수(np 작음)용.
 * 낮은 쪽 꼬리가 P(X ≤ x) < alphaTail 이면 low, 높은 쪽이 P(X ≥ x) < alphaTail 이면 high로 걸림.
 */
export function binomVerdict(tc: string, item: string, hits: number, n: number, p: number, alphaTail = 0.005): Verdict {
  const { low, high } = binomTails(hits, n, p);
  const direction = low < alphaTail ? 'low' : high < alphaTail ? 'high' : undefined;
  return {
    tc, item, kind: 'prob', pass: direction === undefined,
    observed: `${hits}/${n} = ${pct(hits / n, 2)} (P(X≤${hits})=${low.toExponential(2)}, P(X≥${hits})=${high.toExponential(2)})`,
    criterion: `이항 정확 검정 p=${p}, 양측 꼬리마다 ${alphaTail} (α ${alphaTail * 2})`,
    direction,
  };
}

/** 이항 정확 검정에서 X=0이 낮은 쪽으로 걸릴 수 있는 최소 표본 수: (1-p)^n < alphaTail */
export function minNForZero(p: number, alphaTail = 0.005): number {
  return Math.ceil(Math.log(alphaTail) / Math.log(1 - p) + 1e-9);
}

export const pct = (x: number, digits = 3) => `${(x * 100).toFixed(digits)}%`;

export interface Verdict {
  tc: string;
  item: string;
  /** prob: 확률 판정(재검사 대상), det: 결정적 판정(재검사 없이 Fail) */
  kind: 'prob' | 'det';
  pass: boolean;
  observed: string;
  criterion: string;
  direction?: 'high' | 'low';
}

/** 비율 범위 판정 (범위는 % 값으로 받음: TC에 적힌 숫자 그대로) */
export function rangeVerdict(tc: string, item: string, hits: number, n: number, loPct: number, hiPct: number): Verdict {
  const r = hits / n;
  const v = r * 100;
  const pass = v >= loPct && v <= hiPct;
  return {
    tc, item, kind: 'prob', pass,
    observed: `${hits}/${n} = ${pct(r, 2)}`,
    criterion: `${loPct}~${hiPct}%`,
    direction: pass ? undefined : v < loPct ? 'low' : 'high',
  };
}

export function chiVerdict(tc: string, item: string, counts: Record<Grade, number>): { verdict: Verdict; chi: ChiResult } {
  const chi = chiSquare(counts);
  const pass = chi.chi < CHI_CRIT_DF3;
  return {
    chi,
    verdict: {
      tc, item, kind: 'prob', pass,
      observed: `χ²=${chi.chi.toFixed(3)} (N=${chi.n}, 최대 편차 ${chi.worst.grade} z=${chi.worst.z.toFixed(2)})`,
      criterion: `χ² < ${CHI_CRIT_DF3} (df 3, α 0.01)`,
      direction: pass ? undefined : chi.worst.direction,
    },
  };
}

/** 3σ 참고값 (판정 아님): 등급별 관측 비율과 범위 */
export function sigmaReference(counts: Record<Grade, number>) {
  const n = GRADES.reduce((s, g) => s + counts[g], 0);
  return GRADES.map((g) => {
    const [lo, hi] = sigma3(BASE_P[g], n);
    const r = counts[g] / n;
    return { grade: g, count: counts[g], rate: pct(r), range: `${pct(lo, 2)}~${pct(hi, 2)}`, inRange: r >= lo && r <= hi };
  });
}

export function timestamp(d = new Date()): string {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** reports/stats/<name>-<시각>.json(요약) + .jsonl(원본 표본) 저장. 경로 반환 */
export function writeResult(outDir: string, name: string, summary: object, raw: object[]): { json: string; jsonl: string } {
  mkdirSync(outDir, { recursive: true });
  const base = join(outDir, `${name}-${timestamp()}`);
  const json = `${base}.json`;
  const jsonl = `${base}.jsonl`;
  writeFileSync(json, JSON.stringify(summary, null, 2) + '\n');
  writeFileSync(jsonl, raw.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return { json: json.replaceAll('\\', '/'), jsonl: jsonl.replaceAll('\\', '/') };
}
