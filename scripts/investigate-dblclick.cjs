/**
 * TC-UI-018 첫 실패 조사용 (C-10, C-03 근거).
 * 응답을 붙잡지 않은 실제 연타(dblclick)에서 /api/gacha 요청 수, 요청 시점 버튼 상태, 최종 젬·인벤을 확인한다.
 *
 * 사용: node scripts/investigate-dblclick.cjs [회수=5]
 * - 서버 상태를 바꾸므로 회차마다 reset하고, 끝나면 다시 reset한다.
 * - 테스트가 아니라 조사 스크립트라 판정(expect)은 하지 않고 관찰값만 출력한다.
 * - 처리가 끝날 때까지 기다리는 데 waitForLoadState('networkidle')를 쓴다 (고정 대기 아님).
 */
const { chromium } = require('@playwright/test');

const BASE = 'http://localhost:3000';
const ROUNDS = Number(process.argv[2] ?? 5);
const btn = '[data-test="btn-gacha-1"]';
const isGacha = (r) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/gacha';

(async () => {
  const browser = await chromium.launch();
  for (let round = 1; round <= ROUNDS; round++) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await ctx.request.post(`${BASE}/api/gm/reset`);
    await page.goto(BASE);
    await page.waitForFunction(() => document.querySelector('[data-test="gems"]').textContent !== '-');

    const reqs = [];
    const disabledAtRequest = [];
    page.on('request', (r) => {
      if (!isGacha(r)) return;
      reqs.push(r);
      disabledAtRequest.push(page.locator(btn).isDisabled().catch(() => null));
    });

    await page.locator(btn).dblclick();
    await page.waitForLoadState('networkidle');

    const bodies = await Promise.all(
      reqs.map(async (r) => {
        const res = await r.response();
        const b = await res.json();
        return `HTTP ${res.status()} id ${b.result?.items?.map((i) => i.id)}`;
      }),
    );
    const disabled = await Promise.all(disabledAtRequest);
    const state = await (await ctx.request.get(`${BASE}/api/state`)).json();
    const screenGems = await page.locator('[data-test="gems"]').innerText();
    console.log(
      `round ${round}: 요청 ${reqs.length}건 [${bodies.join(' / ')}], 요청 시점 버튼 disabled [${disabled.join(', ')}]` +
        ` → state gems ${state.gems}, 인벤 ${state.inventory.length}칸 (id ${state.inventory.map((i) => i.id)}), 화면 젬 ${screenGems}`,
    );
    await ctx.close();
  }
  const r = await fetch(`${BASE}/api/gm/reset`, { method: 'POST' });
  console.log(`종료 reset HTTP ${r.status}`);
  await browser.close();
})();
