/**
 * 7단계 버그 리포트 재현 확인 (reports/bugs/BUG-xx.md 의 "재현 절차"를 그대로 다시 실행).
 *
 * 사용: node scripts/bugs/repro.ts [버그 번호...] [--n=3]
 *   예) node scripts/bugs/repro.ts            모든 대상(01~10) 3회씩
 *       node scripts/bugs/repro.ts 02 05 --n=1
 * 대상: 01(화면) 02 03 04 05 06 07 08 09 10(화면)
 *   - 11(확률)은 node scripts/stats/run.ts gacha-006, 12는 scripts/exploration/c12-stale-item.ts,
 *     13은 scripts/exploration/c13-toast-after-success.ts, 03 증상 ③은 scripts/exploration/c03-symptom3.ts 로 확인한다.
 * - 서버 상태는 하나뿐이라 회차·버그마다 reset으로 시작하고 순서대로 실행한다.
 *   일부러 겹치게 보내는 곳(03 동시 요청)만 Promise.all로 동시에 보낸다.
 * - 판정(expect)은 하지 않는다. 회차마다 실제 값과 "버그 증상이 나왔는지(reproduced)"를 기록한다.
 * 원본: reports/bugs/raw/repro-<시각>.json
 */
import { chromium, selectors, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, ROOT, post, state, stamp, type Call } from '../exploration/lib.ts';

selectors.setTestIdAttribute('data-test');

const args = process.argv.slice(2);
const N = Number(args.find((a) => a.startsWith('--n='))?.slice(4) ?? 3);
const picked = args.filter((a) => /^\d+$/.test(a)).map((a) => a.padStart(2, '0'));

type Round = { bug: string; round: number; reproduced: boolean; actual: unknown; expected: string; log: Call[] };
const rounds: Round[] = [];
const grades = (items: any[]) => items.map((i) => i.grade).join('');
const inv = (s: any) => s.inventory.length;

const reset = (log: Call[]) => post(log, '/api/gm/reset');

/** 화면을 열고 첫 state가 그려질 때까지 기다린다 (초기 값 "-") */
async function openPage(page: Page) {
  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelector('[data-test="gems"]')!.textContent !== '-');
}

const cases: Record<string, { expected: string; run: (log: Call[], browser: any) => Promise<{ reproduced: boolean; actual: unknown }> }> = {
  // BUG-01: 천장까지 남은 횟수
  '01': {
    expected: 'pity 0 → 80, pity 79 → 1 (80 − pity)',
    run: async (log, browser) => {
      const page: Page = await browser.newPage();
      await reset(log);
      await openPage(page);
      const at0 = await page.getByTestId('pity-remaining').innerText();
      const box0 = await page.getByTestId('pity-box').innerText();
      await post(log, '/api/gm/set-pity', { count: 79 });
      await openPage(page);
      const at79 = await page.getByTestId('pity-remaining').innerText();
      const s = await state(log);
      await page.close();
      return { reproduced: at0 === '79' && at79 === '0', actual: { pity0: at0, pity0Box: box0, pity79: at79, statePity: s.pity } };
    },
  },
  // BUG-02: 젬 = 비용이면 거부
  '02': {
    expected: '젬 100에서 1회 → 200·젬 0 / 젬 900에서 10연 → 200·젬 0 / 젬 101에서 1회 → 200·젬 1',
    run: async (log) => {
      await reset(log);
      for (const c of [10, 10, 10, 1, 1]) await post(log, '/api/gacha', { count: c });
      const g100 = (await state(log)).gems;
      const one = await post(log, '/api/gacha', { count: 1 });
      const after1 = await state(log);
      await reset(log);
      for (const c of [10, 10, 1, 1, 1]) await post(log, '/api/gacha', { count: c });
      const g900 = (await state(log)).gems;
      const ten = await post(log, '/api/gacha', { count: 10 });
      const after10 = await state(log);
      await reset(log);
      for (const c of [10, 10, 10, 1, 1]) await post(log, '/api/gacha', { count: c });
      await post(log, '/api/gm/give', { gems: 1 });
      const g101 = (await state(log)).gems;
      const ctl = await post(log, '/api/gacha', { count: 1 });
      return {
        reproduced: one.status === 400 && one.json.error === 'INSUFFICIENT_GEMS' && ten.status === 400 && ten.json.error === 'INSUFFICIENT_GEMS' && ctl.status === 200,
        actual: {
          gems100_1shot: { before: g100, status: one.status, body: one.json, gemsAfter: after1.gems, invAfter: inv(after1) },
          gems900_10shot: { before: g900, status: ten.status, body: ten.json, gemsAfter: after10.gems, invAfter: inv(after10) },
          gems101_1shot: { before: g101, status: ctl.status, gemsAfter: ctl.json.state?.gems },
        },
      };
    },
  },
  // BUG-03 증상 ①: 동시 뽑기
  '03': {
    expected: '1회 10건 동시 → 젬 2,000·인벤 10칸 / pity 78에서 1회 2건 동시 → 젬 2,800, 두 번째는 S(최종 pity 0)',
    run: async (log) => {
      await reset(log);
      const res = await Promise.all(Array.from({ length: 10 }, () => post(log, '/api/gacha', { count: 1 })));
      const s = await state(log);
      await reset(log);
      await post(log, '/api/gm/set-pity', { count: 78 });
      const two = await Promise.all([post(log, '/api/gacha', { count: 1 }), post(log, '/api/gacha', { count: 1 })]);
      const s2 = await state(log);
      return {
        reproduced: s.gems === 2900 && inv(s) === 1 && s2.gems === 2900,
        actual: {
          ten: { statuses: res.map((r) => r.status), respGems: [...new Set(res.map((r) => r.json.state?.gems))], ids: res.map((r) => r.json.result?.items?.[0]?.id), finalGems: s.gems, finalInv: s.inventory.map((i: any) => i.id) },
          pity78x2: { statuses: two.map((r) => r.status), grades: two.map((r) => r.json.result?.items?.[0]?.grade), finalGems: s2.gems, finalPity: s2.pity, finalInv: inv(s2) },
        },
      };
    },
  },
  // BUG-04: 강화 판매가
  '04': {
    expected: '+1 C 판매 result.gold 100',
    run: async (log) => {
      await reset(log);
      await post(log, '/api/gm/seed', { seed: 12345 });
      const ten = await post(log, '/api/gacha', { count: 10 });
      const enh = await post(log, '/api/enhance', { itemId: 1 });
      const sell = await post(log, '/api/sell', { itemId: 1 });
      return {
        reproduced: enh.json.result?.level === 1 && sell.json.result?.gold === 110,
        actual: { item1Grade: ten.json.result.items[0].grade, enhance: enh.json.result, sellStatus: sell.status, sellGold: sell.json.result?.gold, goldAfter: sell.json.state?.gold },
      };
    },
  },
  // BUG-05: 10연 보장이 천장 S를 A로 덮음
  '05': {
    expected: '10연 10번째(80회째) S, pity 0',
    run: async (log) => {
      await reset(log);
      await post(log, '/api/gm/set-pity', { count: 70 });
      await post(log, '/api/gm/seed', { seed: 12346 });
      const ten = await post(log, '/api/gacha', { count: 10 });
      await reset(log);
      await post(log, '/api/gm/set-pity', { count: 70 });
      await post(log, '/api/gm/seed', { seed: 12346 });
      const singles: string[] = [];
      const pities: number[] = [];
      for (let k = 0; k < 10; k++) {
        const r = await post(log, '/api/gacha', { count: 1 });
        singles.push(r.json.result.items[0].grade);
        pities.push(r.json.state.pity);
      }
      const g = grades(ten.json.result.items);
      return {
        reproduced: g.endsWith('A') && ten.json.state.pity === 0 && singles[9] === 'S',
        actual: { tenShot: g, tenPity: ten.json.state.pity, singles: singles.join(''), singlePities: pities },
      };
    },
  },
  // BUG-06: 판매 후 정확히 최대치면 GOLD_CAP
  '06': {
    expected: '골드 99,999,899에서 C 판매 → 200, 골드 99,999,999',
    run: async (log) => {
      await reset(log);
      await post(log, '/api/gm/seed', { seed: 12345 });
      await post(log, '/api/gacha', { count: 10 });
      await post(log, '/api/gm/give', { gold: 99989899 });
      const before = (await state(log)).gold;
      const sell = await post(log, '/api/sell', { itemId: 1 });
      const after = await state(log);
      await reset(log);
      await post(log, '/api/gm/seed', { seed: 12345 });
      await post(log, '/api/gacha', { count: 10 });
      await post(log, '/api/gm/give', { gold: 99989898 });
      const ctl = await post(log, '/api/sell', { itemId: 1 });
      return {
        reproduced: sell.status === 400 && sell.json.error === 'GOLD_CAP' && ctl.status === 200,
        actual: { goldBefore: before, status: sell.status, body: sell.json, goldAfter: after.gold, invAfter: inv(after), control_99999898: { status: ctl.status, gold: ctl.json.state?.gold } },
      };
    },
  },
  // BUG-07: +7 실패 시 유지
  '07': {
    expected: '+7에서 실패 → result.level 6, state level 6',
    run: async (log) => {
      await reset(log);
      await post(log, '/api/gm/give', { gold: 99989999 });
      await post(log, '/api/gm/seed', { seed: 12345 });
      await post(log, '/api/gacha', { count: 1 });
      const path: string[] = [];
      let n = 0;
      let level = 0;
      while (level < 7 && n < 100) {
        const r = await post(log, '/api/enhance', { itemId: 1 });
        n++;
        level = r.json.result.level;
        path.push(`${r.json.result.success ? 'O' : 'X'}${level}`);
      }
      const at7 = await post(log, '/api/enhance', { itemId: 1 });
      const s = await state(log);
      return {
        reproduced: at7.json.result?.success === false && at7.json.result?.level === 7 && s.inventory[0].level === 7,
        actual: { attemptsTo7: n, path: path.join(' '), at7: at7.json.result, stateLevel: s.inventory[0].level },
      };
    },
  },
  // BUG-08: GM 입력 오류 코드
  '08': {
    expected: '모두 400 INVALID_VALUE',
    run: async (log) => {
      const inputs: [string, unknown][] = [
        ['/api/gm/give', { gold: -100 }], ['/api/gm/give', { gems: -1 }], ['/api/gm/give', { gold: 'abc' }], ['/api/gm/give', { gems: null }], ['/api/gm/give', { gold: -1 }],
        ['/api/gm/set-pity', { count: 80 }], ['/api/gm/set-pity', { count: -1 }], ['/api/gm/set-pity', { count: 1.5 }], ['/api/gm/set-pity', { count: '10' }], ['/api/gm/set-pity', {}],
        ['/api/gm/seed', { seed: null }], ['/api/gm/seed', {}],
      ];
      const out: string[] = [];
      let allWrong = true;
      for (const [path, body] of inputs) {
        await reset(log);
        const r = await post(log, path, body);
        out.push(`${path} ${JSON.stringify(body)} → ${r.status} ${r.json.error}`);
        if (r.status !== 400 || r.json.error === 'INVALID_VALUE') allWrong = false;
      }
      const s = await state(log);
      return { reproduced: allWrong, actual: { results: out, stateAfterLast: s } };
    },
  },
  // BUG-09: seed가 잘못된 값을 받아들임
  '09': {
    expected: 'seed "abc"·-1·1.5 → 400 INVALID_VALUE, 기존 시드 유지',
    run: async (log) => {
      const out: string[] = [];
      let accepted = 0;
      for (const v of ['abc', -1, 1.5]) {
        await reset(log);
        const r = await post(log, '/api/gm/seed', { seed: v });
        out.push(`${JSON.stringify(v)} → ${r.status} ${JSON.stringify(r.json)}`);
        if (r.status === 200) accepted++;
      }
      await reset(log);
      await post(log, '/api/gm/seed', { seed: 12345 });
      const base = grades((await post(log, '/api/gacha', { count: 10 })).json.result.items);
      await reset(log);
      await post(log, '/api/gm/seed', { seed: 12345 });
      for (const v of ['abc', -1, 1.5]) await post(log, '/api/gm/seed', { seed: v });
      const after = grades((await post(log, '/api/gacha', { count: 10 })).json.result.items);
      return { reproduced: accepted === 3 && base !== after, actual: { results: out, seed12345: base, afterBadSeeds: after } };
    },
  },
  // BUG-10: 처리 중 누른 버튼이 비활성화되지 않음
  '10': {
    expected: '응답 대기 중 누른 버튼 비활성화, 다시 눌러도 요청 1건',
    run: async (log, browser) => {
      const res: Record<string, unknown> = {};
      let allActive = true;
      for (const kind of ['gacha', 'sell', 'enhance'] as const) {
        await reset(log);
        if (kind !== 'gacha') {
          await post(log, '/api/gm/seed', { seed: 12345 });
          await post(log, '/api/gacha', { count: 10 });
        }
        const page: Page = await browser.newPage();
        await openPage(page);
        let btn;
        if (kind === 'gacha') btn = page.getByTestId('btn-gacha-1');
        else {
          await page.getByTestId('tab-inventory').click();
          btn = page.getByTestId('inventory-item').nth(2).getByTestId(kind === 'sell' ? 'btn-sell' : 'btn-enhance');
        }
        let count = 0;
        const held: (() => Promise<void>)[] = [];
        await page.route(`**/api/${kind}`, (route) => { count++; held.push(() => route.continue()); });
        await btn.click();
        await expectCount(() => count >= 1);
        const disabledWhileWaiting = await btn.isDisabled();
        await btn.click();
        await expectCount(() => count >= 2, 2000);
        const requests = count;
        for (const h of held) await h();
        await page.unroute(`**/api/${kind}`);
        await page.waitForLoadState('networkidle');
        await page.close();
        res[kind] = { disabledWhileWaiting, requests };
        if (disabledWhileWaiting || requests < 2) allActive = false;
      }
      return { reproduced: allActive, actual: res };
    },
  },
};

/** 조건이 참이 될 때까지 짧게 확인 (요청 도착 확인용, 최대 timeout). 고정 대기 아님 */
async function expectCount(cond: () => boolean, timeout = 5000) {
  const until = Date.now() + timeout;
  while (!cond() && Date.now() < until) await new Promise((r) => setImmediate(r));
}

const targets = picked.length ? picked : Object.keys(cases);
const browser = targets.some((t) => t === '01' || t === '10') ? await chromium.launch() : null;
const started = new Date();
for (const bug of targets) {
  const c = cases[bug];
  if (!c) { console.log(`BUG-${bug}: 이 스크립트 대상 아님`); continue; }
  let ok = 0;
  for (let r = 1; r <= N; r++) {
    const log: Call[] = [];
    const { reproduced, actual } = await c.run(log, browser);
    rounds.push({ bug: `BUG-${bug}`, round: r, reproduced, actual, expected: c.expected, log });
    if (reproduced) ok++;
    console.log(`BUG-${bug} #${r} 재현=${reproduced} ${JSON.stringify(actual)}`);
  }
  console.log(`== BUG-${bug} 재현율 ${ok}/${N} (기대: ${c.expected})`);
}
await browser?.close();
await post([], '/api/gm/reset');

const dir = join(ROOT, 'reports', 'bugs', 'raw');
mkdirSync(dir, { recursive: true });
const file = join(dir, `repro-${stamp(started)}.json`);
writeFileSync(file, JSON.stringify({ started: started.toISOString(), finished: new Date().toISOString(), n: N, rounds }, null, 2) + '\n');
console.log('원본:', file.slice(ROOT.length + 1).replaceAll('\\', '/'));
