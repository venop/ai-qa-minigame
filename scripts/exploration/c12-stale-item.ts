/**
 * C-12 재현: 서버 재시작(또는 GM reset) 뒤 열려 있던 화면에서 조작하면 화면에 보이는 것과 다른 아이템이 처리됨.
 * 시드를 고정해 결정적으로 재현한다 (독립 검토 R-07):
 *   옛 화면: seed 12345 10연 → #3 = C (판매 🪙 100)
 *   새 상태: seed 999 10연   → #3 = B (판매가 300)
 *
 * 사용:
 *   node scripts/exploration/c12-stale-item.ts [반복=3]           GM reset 경로 (자동)
 *   node scripts/exploration/c12-stale-item.ts --restart           서버 재시작 경로 (1회, 사람이 서버를 끄고 켬)
 *     - 화면을 열어 둔 뒤 "서버를 재시작하세요"를 출력하고, 서버가 꺼졌다가 다시 켜질 때까지 0.5초 간격으로 확인한다
 *       (재시작을 기다리는 용도의 확인 간격이며 테스트 코드가 아님)
 * 흐름: reset → seed 12345 → 10연 → 접속, 인벤토리 탭 → (reset 또는 재시작) → seed 999 → 10연
 *       → 새로고침 없이 옛 화면의 3번째 줄("C +0 #3 · 판매 🪙 100") 판매 클릭 → 응답·state·화면 기록
 * 원본: reports/exploration/raw/c12-stale-item-<시각>.json
 */
import { chromium, selectors } from '@playwright/test';
import { BASE, post, state, saveRaw, type Call } from './lib.ts';

selectors.setTestIdAttribute('data-test');

const RESTART = process.argv.includes('--restart');
const N = RESTART ? 1 : Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 3);
const log: Call[] = [];
const out: string[] = [];
const rounds: any[] = [];
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const up = async () => { try { return (await fetch(BASE + '/api/state')).ok; } catch { return false; } };

async function waitRestart() {
  console.log('>>> 지금 서버를 재시작하세요 (서버 창에서 Ctrl+C → npm run start:gm). 꺼짐과 켜짐을 기다립니다 (최대 10분).');
  const until = Date.now() + 10 * 60_000;
  while (await up()) { if (Date.now() > until) throw new Error('서버가 꺼지지 않음'); await delay(500); }
  console.log('>>> 서버 꺼짐 확인');
  while (!(await up())) { if (Date.now() > until) throw new Error('서버가 다시 켜지지 않음'); await delay(500); }
  console.log('>>> 서버 켜짐 확인');
}

const browser = await chromium.launch();
for (let r = 1; r <= N; r++) {
  await post(log, '/api/gm/reset');
  await post(log, '/api/gm/seed', { seed: 12345 });
  await post(log, '/api/gacha', { count: 10 });
  const page = await browser.newPage();
  await page.goto(BASE);
  await page.getByTestId('tab-inventory').click();
  const row = page.getByTestId('inventory-item').nth(2);
  const shown = (await row.innerText()).replace(/\n/g, ' ');

  let afterRestart: any = null;
  if (RESTART) { await waitRestart(); afterRestart = await state(log); } else await post(log, '/api/gm/reset');
  await post(log, '/api/gm/seed', { seed: 999 });
  const ten = await post(log, '/api/gacha', { count: 10 });
  const newInv = ten.json.result.items.map((i: any) => `#${i.id}${i.grade}`).join(',');

  const sp = page.waitForResponse((x) => x.url().endsWith('/api/sell'));
  await row.getByTestId('btn-sell').click();
  const res = await sp;
  const body = await res.json();
  await page.waitForLoadState('networkidle');
  const toastVisible = await page.getByTestId('error-toast').isVisible();
  const st = await state(log);
  const rec = {
    path: RESTART ? 'restart' : 'gm-reset', r, shownRow: shown, afterRestart, newInventory: newInv,
    request: res.request().postData(), status: res.status(), result: body.result ?? body.error,
    toastVisible, finalGold: st.gold, finalInventory: st.inventory.map((i: any) => `#${i.id}${i.grade}`).join(','),
    screenAfter: (await page.getByTestId('topbar').innerText()).replace(/\n/g, ' '),
  };
  rounds.push(rec);
  out.push(`[${rec.path} r${r}] 화면 줄 "${shown}" → 요청 ${rec.request} → ${rec.status} ${JSON.stringify(rec.result)} | 문구 ${toastVisible ? '있음' : '없음'} | 새 인벤 ${newInv} → 최종 ${rec.finalInventory}, 골드 ${st.gold}` + (afterRestart ? ` | 재시작 직후 state gold ${afterRestart.gold} gems ${afterRestart.gems} pity ${afterRestart.pity} inv ${afterRestart.inventory.length}` : ''));
  await page.close();
}
await browser.close();
await post(log, '/api/gm/reset');
console.log(out.join('\n'));
console.log('원본: ' + saveRaw(RESTART ? 'c12-stale-item-restart' : 'c12-stale-item', { n: N, rounds, calls: log }));
