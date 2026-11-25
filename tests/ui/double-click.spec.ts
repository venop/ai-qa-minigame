import { test, expect } from '../../fixtures';
import { GamePage } from '../../pages/game-page';
import { stateOf } from '../../utils/checks';
import type { Request, Route } from '@playwright/test';

/**
 * 버튼 연타 UI 테스트 (GD-UI-02, D-12: 요청 처리 중에는 버튼 비활성화, 응답 후 다시 활성화).
 *
 * 방식:
 * - page.on('request')로 POST /api/gacha 요청 수를 센다.
 * - page.route로 /api/gacha 요청을 붙잡아 두고(응답 안 함) 처리 중 상태를 관찰한다. 고정 대기 없음.
 * - dblclick()으로 빠르게 두 번 클릭한다 (click() 두 번은 비활성화 시 대기에 걸리므로 쓰지 않음).
 * - 붙잡은 요청을 모두 풀어 준 뒤 버튼·상단 젬·GET /api/state를 확인한다.
 *
 * 알려진 버그 C-10(처리 중 버튼 비활성화 없음): 요청 수·disabled 확인은 expect.soft + "C-10:".
 * 스텝 3·4의 젬·인벤 확인은 요청이 2건 이상 나갔을 때만 "C-10:"을 붙인다 (그 경우에만 C-10 때문에 값이 달라짐).
 * 나머지는 번호 없이 soft로 끝까지 실행.
 *
 * 관찰 기록: 요청이 여러 건 나가면 응답별 상태 코드·아이템 id를 annotation "observation"에 남긴다.
 * (C-03 때문에 여러 건이 처리돼도 최종 state가 1건 처리와 같아 보일 수 있어서, 아이템 유실 여부를 기록으로 남긴다. 결과 판정에는 쓰지 않음)
 */

test.fail(
  'TC-UI-018 1회 뽑기 버튼 연타',
  { annotation: { type: 'C-10', description: 'C-10: 뽑기 요청 처리 중에 버튼이 비활성화되지 않아 연타 시 요청이 중복 전송됨 (D-12)' } },
  async ({ page, api }) => {
    const game = new GamePage(page);
    await game.open();

    const gachaRequests: Request[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/gacha') gachaRequests.push(r);
    });

    const held: Route[] = [];
    let released = false;
    await page.route('**/api/gacha', async (route) => {
      if (released) return route.continue();
      held.push(route);
    });

    // 1: 1회 버튼 빠르게 두 번 클릭
    await game.gacha.btn1.dblclick();

    // 2: 응답을 붙잡은 상태에서 1회 버튼 상태
    await expect.poll(() => held.length, '붙잡은 /api/gacha 요청').toBeGreaterThan(0);
    await expect.soft(game.gacha.btn1, 'C-10: 2: 응답 대기 중 1회 버튼 disabled (D-12)').toBeDisabled();

    // 3: 응답을 풀어 준 뒤
    released = true;
    for (const route of held.splice(0)) await route.continue();
    const responses = await Promise.all(gachaRequests.map((r) => r.response()));
    // 요청이 2건 이상 나갔으면 젬·인벤 값은 C-10의 결과로 달라질 수 있다 (증상이 조건부 → 그 조건에서만 번호, R-04).
    // 1건이었는데 값이 다르면 C-10과 무관한 실패이므로 번호를 붙이지 않는다
    const c10 = gachaRequests.length > 1 ? 'C-10: ' : '';
    await expect.soft(game.gacha.btn1, '3: 응답 후 1회 버튼 enabled').toBeEnabled();
    await expect.soft(game.gems, `${c10}3: 상단 젬 "2,900"`).toHaveText('2,900');

    // 4: GET /api/state
    const state = await stateOf(api);
    expect.soft(state.gems, `${c10}4: state.gems (차감액 = 100 한 번)`).toBe(2900);
    expect.soft(state.inventory, `${c10}4: 인벤 1칸`).toHaveLength(1);

    // 1: 요청 수 (응답까지 끝난 뒤에 센다: 두 번째 클릭의 요청이 늦게 나와도 포함되도록)
    expect.soft(gachaRequests.length, 'C-10: 1: /api/gacha 요청 수').toBe(1);

    if (gachaRequests.length > 1) {
      const detail = await Promise.all(
        responses.map(async (res, i) => {
          if (!res) return `#${i + 1}: 응답 없음`;
          const body = await res.json().catch(() => null);
          const ids = body?.result?.items?.map((it: { id: number }) => it.id).join(',') ?? '-';
          return `#${i + 1}: HTTP ${res.status()} 아이템 id ${ids} 응답 state.gems ${body?.state?.gems ?? '-'}`;
        }),
      );
      test.info().annotations.push({
        type: 'observation',
        description: `C-03(관찰): /api/gacha ${gachaRequests.length}건: ${detail.join(' / ')} → 최종 state gems ${state.gems}, 인벤 ${state.inventory.length}칸 (id ${state.inventory.map((i) => i.id).join(',')})`,
      });
    }

    await page.unroute('**/api/gacha');
  },
);
