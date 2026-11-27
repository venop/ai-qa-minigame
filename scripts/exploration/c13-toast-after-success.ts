/**
 * C-13 재현: 성공한 행동 뒤에도 앞 에러 문구(error-toast)가 약 3초 동안 남음 (D-09).
 *
 * 사용: node scripts/exploration/c13-toast-after-success.ts [반복=3]
 * 경로 (회차마다 reset으로 시작, 모두 순서대로):
 *   normal : 젬 100 상태(10연 ×3, 1회 ×2) → 10연 클릭("젬이 부족합니다") → 인벤토리 → 판매 클릭 → 상단 골드 갱신 시점에 문구 확인
 *   gm-give: GM 골드 -1 지급(INVALID_PARAM) → 골드 5 지급 성공 → 확인
 *   gm-pity: GM 천장 80(INVALID_PITY) → 1회 뽑기 성공 → 상단 젬 갱신 시점에 확인
 * 기록: 에러 표시부터 성공 화면 갱신까지(ms), 그 시점 문구 표시 여부, 에러 표시부터 문구가 사라질 때까지(ms)
 *   문구가 사라지는 시점은 waitFor({state:'hidden'})로 잰다 (고정 대기 없음)
 * 원본: reports/exploration/raw/c13-toast-after-success-<시각>.json
 */
import { chromium, selectors, type Page } from '@playwright/test';
import { BASE, post, saveRaw, type Call } from './lib.ts';

selectors.setTestIdAttribute('data-test');
const N = Number(process.argv[2] ?? 3);
const log: Call[] = [];
const out: string[] = [];
const rounds: any[] = [];

const changed = (page: Page, id: string, before: string) =>
  page.waitForFunction(([i, b]) => document.querySelector(`[data-test="${i}"]`)!.textContent !== b, [id, before] as const);

const paths: Record<string, { pre: () => Promise<void>; err: (p: Page) => Promise<void>; ok: (p: Page) => Promise<string> }> = {
  normal: {
    pre: async () => { for (const c of [10, 10, 10, 1, 1]) await post(log, '/api/gacha', { count: c }); },
    err: async (p) => { await p.getByTestId('btn-gacha-10').click(); },
    ok: async (p) => {
      await p.getByTestId('tab-inventory').click();
      const g = await p.getByTestId('gold').innerText();
      await p.getByTestId('btn-sell').first().click();
      await changed(p, 'gold', g);
      return `상단 골드 ${g} → ${await p.getByTestId('gold').innerText()}`;
    },
  },
  'gm-give': {
    pre: async () => {},
    err: async (p) => { await p.getByTestId('tab-gm').click(); await p.getByTestId('gm-gold-input').fill('-1'); await p.getByTestId('gm-give').click(); },
    ok: async (p) => {
      await p.getByTestId('gm-gold-input').fill('5');
      const g = await p.getByTestId('gold').innerText();
      await p.getByTestId('gm-give').click();
      await changed(p, 'gold', g);
      return `상단 골드 ${g} → ${await p.getByTestId('gold').innerText()}`;
    },
  },
  'gm-pity': {
    pre: async () => {},
    err: async (p) => { await p.getByTestId('tab-gm').click(); await p.getByTestId('gm-pity-input').fill('80'); await p.getByTestId('gm-set-pity').click(); },
    ok: async (p) => {
      await p.getByTestId('tab-gacha').click();
      const g = await p.getByTestId('gems').innerText();
      await p.getByTestId('btn-gacha-1').click();
      await changed(p, 'gems', g);
      return `상단 젬 ${g} → ${await p.getByTestId('gems').innerText()}`;
    },
  },
};

const browser = await chromium.launch();
for (const [name, path] of Object.entries(paths)) {
  for (let r = 1; r <= N; r++) {
    await post(log, '/api/gm/reset');
    await path.pre();
    const page = await browser.newPage();
    await page.goto(BASE);
    await page.getByTestId('inventory-count').waitFor();
    const toast = page.getByTestId('error-toast');
    await path.err(page);
    await toast.waitFor({ state: 'visible' });
    const t0 = Date.now();
    const errText = await toast.innerText();
    const okInfo = await path.ok(page);
    const tOk = Date.now() - t0;
    const visibleAfterOk = await toast.isVisible();
    await toast.waitFor({ state: 'hidden', timeout: 10_000 });
    const tHidden = Date.now() - t0;
    rounds.push({ path: name, r, errText, okInfo, msToSuccessRender: tOk, visibleAfterSuccess: visibleAfterOk, msToHidden: tHidden });
    out.push(`[${name} r${r}] 에러 "${errText}" → 성공(${okInfo}) 화면 갱신 ${tOk}ms 시점 문구 보임=${visibleAfterOk} | 문구 사라짐 ${tHidden}ms`);
    await page.close();
  }
}
await browser.close();
await post(log, '/api/gm/reset');
console.log(out.join('\n'));
console.log('원본: ' + saveRaw('c13-toast-after-success', { n: N, rounds, calls: log }));
