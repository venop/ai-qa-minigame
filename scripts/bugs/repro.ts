/**
 * 7단계 버그 리포트 재현 확인 (reports/bugs/BUG-xx.md 의 "재현 절차"를 그대로 다시 실행).
 *
 * 사용: node scripts/bugs/repro.ts [버그 번호...] [--n=3] [--server=<서버 조건 라벨>]
 *   예) node scripts/bugs/repro.ts            모든 대상(01~10) 3회씩
 *       node scripts/bugs/repro.ts 02 05 --n=1
 * 대상: 01(화면) 02 03 04 05 06 07 08 09 10(화면)
 *   - 11(확률)은 node scripts/stats/run.ts gacha-006, 12는 scripts/exploration/c12-stale-item.ts,
 *     13은 scripts/exploration/c13-toast-after-success.ts, 03 증상 ③은 scripts/exploration/c03-symptom3.ts 로 확인한다.
 * - 서버 상태는 하나뿐이라 회차·버그마다 reset으로 시작하고 순서대로 실행한다.
 *   일부러 겹치게 보내는 곳(03 동시 요청)만 Promise.all로 동시에 보낸다.
 * - 판정(expect)은 하지 않는다. 회차마다 실제 값과 결과(outcome)를 기록한다.
 *   - 사전조건 실패: 시작 상태(젬·pity·골드·아이템 등)가 재현 절차의 사전조건과 다름. 재현 여부를 판단하지 않음 (reproduced=false)
 *   - 재현 / 재현 안 됨: 사전조건이 맞을 때만 증상이 나왔는지로 판단
 *   - 실행 오류: 예외로 회차를 끝내지 못함. 다음 회차·다음 버그는 계속 실행
 *   (2026-11-27 독립 검토 R-01: 시작 상태를 보지 않아 잘못된 경로도 재현=true가 찍히던 문제)
 * - 버그가 고쳐진 경우에도 멈추지 않고 "재현 안 됨"을 남긴다 (R-03). 화면 동작은 제한 시간 안에 끝낸다.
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
/** 서버 조건 라벨 (예: --server="GACHA_DELAY_MS=300"). 스크립트는 서버 설정을 알 수 없으므로 실행한 사람이 적고 원본에 남긴다 */
const SERVER = args.find((a) => a.startsWith('--server='))?.slice(9) ?? null;

/** 사전조건 확인 1건 */
type Check = { what: string; expected: unknown; actual: unknown; ok: boolean };
const chk = (what: string, actual: unknown, expected: unknown): Check => ({ what, expected, actual, ok: actual === expected });
type Outcome = '재현' | '재현 안 됨' | '사전조건 실패' | '실행 오류';
type CaseResult = { pre: Check[]; reproduced: boolean; actual: unknown };

type Round = { bug: string; round: number; outcome: Outcome; reproduced: boolean; precondition: Check[]; actual: unknown; expected: string; log: Call[] };
const rounds: Round[] = [];
const grades = (items: any[]) => items.map((i) => i.grade).join('');
const inv = (s: any) => s.inventory.length;

const reset = (log: Call[]) => post(log, '/api/gm/reset');

/** 화면 동작 제한 시간. 버그가 고쳐져 화면이 달라져도 라이브러리 기본 30초를 기다리지 않게 한다 */
const UI_TIMEOUT = 10_000;
async function newPage(browser: any): Promise<Page> {
  const page: Page = await browser.newPage();
  page.setDefaultTimeout(UI_TIMEOUT);
  return page;
}

/** 화면을 열고 첫 state가 그려질 때까지 기다린다 (초기 값 "-") */
async function openPage(page: Page) {
  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelector('[data-test="gems"]')!.textContent !== '-');
}

const cases: Record<string, { expected: string; run: (log: Call[], browser: any) => Promise<CaseResult> }> = {
  // BUG-01: 천장까지 남은 횟수
  '01': {
    expected: 'pity 0 → 80, pity 79 → 1 (80 − pity)',
    run: async (log, browser) => {
      const page = await newPage(browser);
      await reset(log);
      const s0 = await state(log);
      await openPage(page);
      const at0 = await page.getByTestId('pity-remaining').innerText();
      const box0 = await page.getByTestId('pity-box').innerText();
      await post(log, '/api/gm/set-pity', { count: 79 });
      const s = await state(log);
      await openPage(page);
      const at79 = await page.getByTestId('pity-remaining').innerText();
      await page.close();
      return {
        pre: [chk('시작 pity', s0.pity, 0), chk('set-pity 79 뒤 pity', s.pity, 79)],
        reproduced: at0 === '79' && at79 === '0',
        actual: { pity0: at0, pity0Box: box0, pity79: at79, statePity0: s0.pity, statePity: s.pity },
      };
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
        // 시작 젬이 100·900·101이 아니면 경로가 틀어진 것이므로 재현 여부를 판단하지 않는다 (R-01)
        pre: [chk('1회 전 젬', g100, 100), chk('10연 전 젬', g900, 900), chk('대조 1회 전 젬', g101, 101)],
        reproduced:
          one.status === 400 && one.json.error === 'INSUFFICIENT_GEMS' &&
          ten.status === 400 && ten.json.error === 'INSUFFICIENT_GEMS' &&
          ctl.status === 200 && ctl.json.state?.gems === 1,
        actual: {
          gems100_1shot: { before: g100, status: one.status, body: one.json, gemsAfter: after1.gems, invAfter: inv(after1) },
          gems900_10shot: { before: g900, status: ten.status, body: ten.json, gemsAfter: after10.gems, invAfter: inv(after10) },
          gems101_1shot: { before: g101, status: ctl.status, gemsAfter: ctl.json.state?.gems },
        },
      };
    },
  },
  // BUG-03 증상 ①: 동시 뽑기
  // 판정 (7.5단계, 2026-11-30 QA 결정): 기획 기대값과 하나라도 다르면 재현. 소실 건수는 판정과 분리해 actual.severity에 기록.
  //   이전 판정(7단계 원본 raw/repro-2026-11-27_*.json): 젬 2,900·인벤 1칸(전부 소실)일 때만 재현 → 일부 소실(지연 0)을 놓침.
  //   천장 직전 2건은 등급·pity도 판정 (7단계 독립 검토 R-02). 79번째가 자연 S(약 1%)면 80번째는 보장 대상이 아니라
  //   최종 pity 1이 되므로, 기대 상태는 "S 1개 이상 + 최종 pity 0 또는 1"로 본다.
  '03': {
    expected: '1회 10건 동시 → 10건 모두 200, 젬 2,000·인벤 10칸 / pity 78에서 1회 2건 동시 → 2건 모두 200, 젬 2,800·인벤 2칸, S 1개 이상, 최종 pity 0 (79번째가 자연 S면 1)',
    run: async (log) => {
      await reset(log);
      const s0 = await state(log);
      const res = await Promise.all(Array.from({ length: 10 }, () => post(log, '/api/gacha', { count: 1 })));
      const s = await state(log);
      await reset(log);
      await post(log, '/api/gm/set-pity', { count: 78 });
      const s1 = await state(log);
      const two = await Promise.all([post(log, '/api/gacha', { count: 1 }), post(log, '/api/gacha', { count: 1 })]);
      const s2 = await state(log);
      const tenOk = res.filter((r) => r.status === 200).length;
      const twoOk = two.filter((r) => r.status === 200).length;
      const twoGrades = two.map((r) => r.json.result?.items?.[0]?.grade);
      const twoS = twoGrades.filter((g) => g === 'S').length;
      const mismatches = [
        tenOk !== 10 && `10건 동시: 200 응답 ${tenOk}건 (기대 10)`,
        s.gems !== 2000 && `10건 동시: 최종 젬 ${s.gems} (기대 2000)`,
        inv(s) !== 10 && `10건 동시: 최종 인벤 ${inv(s)}칸 (기대 10)`,
        twoOk !== 2 && `2건 동시: 200 응답 ${twoOk}건 (기대 2)`,
        s2.gems !== 2800 && `2건 동시: 최종 젬 ${s2.gems} (기대 2800)`,
        inv(s2) !== 2 && `2건 동시: 최종 인벤 ${inv(s2)}칸 (기대 2)`,
        twoS < 1 && `2건 동시: 등급 ${twoGrades.join('·')}에 S 없음 (기대 80회째 천장 S)`,
        !(s2.pity === 0 || (s2.pity === 1 && twoS >= 1)) && `2건 동시: 최종 pity ${s2.pity} (기대 0, 79번째 자연 S면 1)`,
      ].filter((m): m is string => typeof m === 'string');
      return {
        pre: [
          chk('10건 동시 전 젬', s0.gems, 3000), chk('10건 동시 전 인벤', inv(s0), 0),
          chk('2건 동시 전 젬', s1.gems, 3000), chk('2건 동시 전 pity', s1.pity, 78),
        ],
        reproduced: mismatches.length > 0,
        actual: {
          mismatches,
          severity: {
            // 10건 동시: 200 응답을 받았는데 인벤에 없는 아이템 수 / 차감되지 않은 뽑기 수
            tenLostItems: tenOk - inv(s),
            tenUnchargedDraws: (s.gems - (3000 - 100 * tenOk)) / 100,
            // 2건 동시: 같은 규칙
            twoLostItems: twoOk - inv(s2),
            twoUnchargedDraws: (s2.gems - (3000 - 100 * twoOk)) / 100,
          },
          ten: { statuses: res.map((r) => r.status), respGems: [...new Set(res.map((r) => r.json.state?.gems))], ids: res.map((r) => r.json.result?.items?.[0]?.id), finalGems: s.gems, finalInv: s.inventory.map((i: any) => i.id) },
          pity78x2: { statuses: two.map((r) => r.status), grades: twoGrades, finalGems: s2.gems, finalPity: s2.pity, finalInv: inv(s2) },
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
        // "+1 C"가 만들어졌는지는 사전조건 (강화 실패·등급 다름이면 판매가를 비교할 수 없음)
        pre: [chk('id 1 등급', ten.json.result?.items?.[0]?.grade, 'C'), chk('강화 뒤 단계', enh.json.result?.level, 1)],
        reproduced: sell.json.result?.gold === 110,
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
      const p1 = (await state(log)).pity;
      await post(log, '/api/gm/seed', { seed: 12346 });
      const ten = await post(log, '/api/gacha', { count: 10 });
      await reset(log);
      await post(log, '/api/gm/set-pity', { count: 70 });
      const p2 = (await state(log)).pity;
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
        pre: [chk('10연 전 pity', p1, 70), chk('1회×10 전 pity', p2, 70)],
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
      const g1 = await post(log, '/api/gacha', { count: 10 });
      await post(log, '/api/gm/give', { gold: 99989899 });
      const before = (await state(log)).gold;
      const sell = await post(log, '/api/sell', { itemId: 1 });
      const after = await state(log);
      await reset(log);
      await post(log, '/api/gm/seed', { seed: 12345 });
      const g2 = await post(log, '/api/gacha', { count: 10 });
      await post(log, '/api/gm/give', { gold: 99989898 });
      const ctlBefore = (await state(log)).gold;
      const ctl = await post(log, '/api/sell', { itemId: 1 });
      return {
        pre: [
          chk('판매 전 골드', before, 99999899), chk('id 1 등급', g1.json.result?.items?.[0]?.grade, 'C'),
          chk('대조 판매 전 골드', ctlBefore, 99999898), chk('대조 id 1 등급', g2.json.result?.items?.[0]?.grade, 'C'),
        ],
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
      const gold0 = (await state(log)).gold;
      await post(log, '/api/gm/seed', { seed: 12345 });
      await post(log, '/api/gacha', { count: 1 });
      const path: string[] = [];
      let n = 0;
      let level = 0;
      while (level < 7 && n < 100) {
        const r = await post(log, '/api/enhance', { itemId: 1 });
        n++;
        if (r.status !== 200) { path.push(`E${r.status}`); break; }
        level = r.json.result.level;
        path.push(`${r.json.result.success ? 'O' : 'X'}${level}`);
      }
      if (level !== 7) return { pre: [chk('시작 골드', gold0, 99999999), chk('+7 도달', level, 7)], reproduced: false, actual: { attemptsTo7: n, path: path.join(' ') } };
      const at7 = await post(log, '/api/enhance', { itemId: 1 });
      const s = await state(log);
      return {
        pre: [chk('시작 골드', gold0, 99999999), chk('+7 도달', level, 7)],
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
      // 입력마다 reset 직후 요청 1건이라 시작 상태에 따라 결과가 달라지지 않음 → 사전조건 확인 없음
      return { pre: [], reproduced: allWrong, actual: { results: out, stateAfterLast: s } };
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
      // 시작 상태 확인 대신 seed 12345만 넣은 결과(base)를 대조로 둔다 → 사전조건 확인 없음
      return { pre: [], reproduced: accepted === 3 && base !== after, actual: { results: out, seed12345: base, afterBadSeeds: after } };
    },
  },
  // BUG-10: 처리 중 누른 버튼이 비활성화되지 않음
  '10': {
    expected: '응답 대기 중 누른 버튼 비활성화, 다시 눌러도 요청 1건',
    run: async (log, browser) => {
      const res: Record<string, unknown> = {};
      const pre: Check[] = [];
      let allActive = true;
      for (const kind of ['gacha', 'sell', 'enhance'] as const) {
        await reset(log);
        if (kind !== 'gacha') {
          await post(log, '/api/gm/seed', { seed: 12345 });
          await post(log, '/api/gacha', { count: 10 });
        }
        const s0 = await state(log);
        const page = await newPage(browser);
        await openPage(page);
        let btn;
        if (kind === 'gacha') {
          pre.push(chk('gacha: 시작 젬', s0.gems, 3000));
          btn = page.getByTestId('btn-gacha-1');
        } else {
          await page.getByTestId('tab-inventory').click();
          const shown = await page.getByTestId('inventory-item').count();
          pre.push(chk(`${kind}: 인벤 (state)`, inv(s0), 10), chk(`${kind}: 인벤 (화면)`, shown, 10));
          btn = page.getByTestId('inventory-item').nth(2).getByTestId(kind === 'sell' ? 'btn-sell' : 'btn-enhance');
        }
        if (!pre.every((p) => p.ok)) { await page.close(); res[kind] = { skipped: '사전조건 실패' }; allActive = false; continue; }
        let count = 0;
        const held: (() => Promise<void>)[] = [];
        await page.route(`**/api/${kind}`, (route) => { count++; held.push(() => route.continue()); });
        await btn.click();
        await expectCount(() => count >= 1);
        const disabledWhileWaiting = await btn.isDisabled();
        // 버그가 고쳐져 disabled이면 두 번째 클릭을 하지 않는다 (클릭이 활성화를 기다리며 멈추지 않게, R-03).
        // disabled가 아니어도 클릭이 막히면 제한 시간 안에 끝내고 막힌 이유를 남긴다
        let secondClick = 'disabled라 누르지 않음';
        if (!disabledWhileWaiting) {
          try {
            await btn.click({ timeout: 3000 });
            secondClick = '누름';
          } catch (e) {
            secondClick = `누르지 못함: ${String((e as Error).message).split('\n')[0]}`;
          }
          await expectCount(() => count >= 2, 2000);
        }
        const requests = count;
        for (const h of held) await h();
        await page.unroute(`**/api/${kind}`);
        await page.waitForLoadState('networkidle');
        await page.close();
        res[kind] = { disabledWhileWaiting, secondClick, requests };
        if (disabledWhileWaiting || requests < 2) allActive = false;
      }
      return { pre, reproduced: allActive, actual: res };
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
  const tally: Record<Outcome, number> = { '재현': 0, '재현 안 됨': 0, '사전조건 실패': 0, '실행 오류': 0 };
  for (let r = 1; r <= N; r++) {
    const log: Call[] = [];
    let res: CaseResult;
    let outcome: Outcome;
    try {
      res = await c.run(log, browser);
      outcome = !res.pre.every((p) => p.ok) ? '사전조건 실패' : res.reproduced ? '재현' : '재현 안 됨';
    } catch (e) {
      res = { pre: [], reproduced: false, actual: { error: String((e as Error).stack ?? e) } };
      outcome = '실행 오류';
    }
    const reproduced = outcome === '재현';
    rounds.push({ bug: `BUG-${bug}`, round: r, outcome, reproduced, precondition: res.pre, actual: res.actual, expected: c.expected, log });
    tally[outcome]++;
    const failedPre = res.pre.filter((p) => !p.ok).map((p) => `${p.what} ${JSON.stringify(p.actual)}≠${JSON.stringify(p.expected)}`);
    console.log(`BUG-${bug} #${r} ${outcome}${failedPre.length ? ` (${failedPre.join(', ')})` : ''} ${JSON.stringify(res.actual)}`);
  }
  const others = (['재현 안 됨', '사전조건 실패', '실행 오류'] as const).filter((k) => tally[k]).map((k) => `${k} ${tally[k]}`);
  console.log(`== BUG-${bug} 재현율 ${tally['재현']}/${N}${others.length ? ` (${others.join(', ')})` : ''} (기대: ${c.expected})`);
}
await browser?.close();
await post([], '/api/gm/reset');

const dir = join(ROOT, 'reports', 'bugs', 'raw');
mkdirSync(dir, { recursive: true });
const file = join(dir, `repro-${stamp(started)}.json`);
writeFileSync(file, JSON.stringify({ started: started.toISOString(), finished: new Date().toISOString(), n: N, server: SERVER, rounds }, null, 2) + '\n');
console.log('원본:', file.slice(ROOT.length + 1).replaceAll('\\', '/'));
