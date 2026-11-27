/**
 * C-03 증상 ③ 재현: 뽑기 처리 중에 들어온 다른 요청(지급·판매·강화·초기화)의 결과가 사라짐.
 *
 * 사용: node scripts/exploration/c03-symptom3.ts [반복=3]
 * - API 경로: 회차마다 reset → seed 12345 → 10연(id 1~10, #7 = A) → [1회 뽑기 요청을 보내고, 100ms 뒤 다른 요청 1건] → state
 *   이 스크립트에서 일부러 겹치게 보내는 곳은 이 두 요청뿐이다. 겹침을 만들려고 100ms 고정 지연을 쓴다 (테스트 코드 아님).
 *   대조: 같은 사전조건에서 뽑기가 끝난 뒤 같은 요청을 보냄 (순서대로)
 * - 화면 경로: reset → seed 12345 → 10연 → 접속 → 1회 뽑기 클릭 → 응답 전 (a) 인벤토리에서 #7 판매 클릭 / (b) GM 탭 초기화 클릭
 * 원본: reports/exploration/raw/c03-symptom3-<시각>.json
 */
import { chromium, selectors } from '@playwright/test';
import { BASE, post, state, saveRaw, type Call } from './lib.ts';

selectors.setTestIdAttribute('data-test'); // 게임 화면은 data-test 속성을 씀 (playwright.config와 같게)

const N = Number(process.argv[2] ?? 3);
const log: Call[] = [];
const out: string[] = [];
const rounds: any[] = [];
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function prep() {
  await post(log, '/api/gm/reset');
  await post(log, '/api/gm/seed', { seed: 12345 });
  await post(log, '/api/gacha', { count: 10 });
}
const kinds: Record<string, () => Promise<Call>> = {
  give: () => post(log, '/api/gm/give', { gold: 1000 }),
  sell: () => post(log, '/api/sell', { itemId: 7 }),
  enhance: () => post(log, '/api/enhance', { itemId: 1 }),
  reset: () => post(log, '/api/gm/reset'),
};
const brief = (st: any) => ({
  gold: st.gold, gems: st.gems, pity: st.pity, inv: st.inventory.length,
  has7: st.inventory.some((i: any) => i.id === 7), lv1: st.inventory.find((i: any) => i.id === 1)?.level ?? null,
});

for (const [kind, act] of Object.entries(kinds)) {
  for (let r = 1; r <= N; r++) {
    await prep();
    const g = post(log, '/api/gacha', { count: 1 }); // 겹치게 보냄 (기다리지 않음)
    await delay(100);
    const other = await act();
    const gacha = await g;
    const fin = brief(await state(log));
    // 대조: 순서대로 (뽑기 끝난 뒤 같은 요청)
    await prep();
    await post(log, '/api/gacha', { count: 1 });
    await act();
    const ctrl = brief(await state(log));
    rounds.push({ path: 'api', kind, r, otherStatus: other.status, otherResult: other.json.result ?? other.json.error, otherStateGold: other.json.state?.gold, gachaStatus: gacha.status, final: fin, control: ctrl });
    out.push(`[API ${kind} r${r}] ${kind} 응답 ${other.status} ${JSON.stringify(other.json.result ?? other.json.error)} (응답 state gold ${other.json.state?.gold}) | 뽑기 ${gacha.status} → 최종 ${JSON.stringify(fin)} | 대조(순서대로) ${JSON.stringify(ctrl)}`);
  }
}

// 화면 경로
const browser = await chromium.launch();
for (const kind of ['sell', 'reset'] as const) {
  for (let r = 1; r <= N; r++) {
    await prep();
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('inventory-count').waitFor();
    const gp = page.waitForResponse((x) => x.url().endsWith('/api/gacha'));
    await page.getByTestId('btn-gacha-1').click();
    let op;
    if (kind === 'sell') {
      await page.getByTestId('tab-inventory').click();
      op = page.waitForResponse((x) => x.url().endsWith('/api/sell'));
      await page.getByTestId('inventory-item').filter({ has: page.getByTestId('item-id').getByText('#7', { exact: true }) }).getByTestId('btn-sell').click();
    } else {
      await page.getByTestId('tab-gm').click();
      op = page.waitForResponse((x) => x.url().endsWith('/api/gm/reset'));
      await page.getByTestId('gm-reset').click();
    }
    const [gr, orr] = await Promise.all([gp, op]);
    await page.waitForLoadState('networkidle');
    const otherJson = await orr.json();
    const screen = { top: (await page.getByTestId('topbar').innerText()).replace(/\n/g, ' '), tab: (await page.getByTestId('tab-inventory').innerText()).replace(/\n/g, ' ') };
    const fin = brief(await state(log));
    rounds.push({ path: 'ui', kind, r, otherStatus: orr.status(), otherResult: otherJson.result ?? otherJson.error, gachaStatus: gr.status(), screen, final: fin });
    out.push(`[화면 ${kind} r${r}] ${kind} 응답 ${orr.status()} ${JSON.stringify(otherJson.result ?? otherJson.error)} | 뽑기 ${gr.status()} | 화면 ${screen.top} / ${screen.tab} | 최종 ${JSON.stringify(fin)}`);
    await page.close();
  }
}
await browser.close();
await post(log, '/api/gm/reset');
console.log(out.join('\n'));
console.log('원본: ' + saveRaw('c03-symptom3', { n: N, rounds, calls: log }));
