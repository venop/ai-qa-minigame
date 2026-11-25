import { test, expect } from '../../fixtures';
import { GamePage, formatNumber } from '../../pages/game-page';
import type { GameApi, GameState } from '../../utils/game-api';
import { expectStateUnchanged, must, pre, stateOf } from '../../utils/checks';
import {
  DEFAULT_SEED,
  enhanceToLevel,
  fillInventory,
  makeGemsZeroInventory33,
  makeGoldZeroInventory10,
  makeInventory50,
  obtainItemOfGrade,
} from '../../utils/preconditions';
import type { Locator, Response } from '@playwright/test';

/**
 * 에러 문구 UI 테스트 (GD-UI-04).
 * 사전조건은 GM API로 만들고, 화면에서는 에러를 일으키는 조작 하나만 한다.
 *
 * 확인 (모든 TC 공통):
 * - 응답이 HTTP 400 {error: code}
 * - error-toast가 보이고 문구가 GD-UI-04 표와 같음, data-code = code
 *   (토스트는 약 3초 뒤 자동으로 숨겨지지만 D-09에서 허용. 숨겨져도 data-code가 남으므로 보이는지 먼저 확인)
 * - GET /api/state 전체가 조작 전과 같음 (GD-CUR-04)
 * - 상단 골드·젬이 state 값과 같음
 */

async function expectErrorShown(
  game: GamePage,
  api: GameApi,
  before: GameState,
  target: Locator,
  path: '/api/gacha' | '/api/enhance' | '/api/sell',
  code: string,
  message: string,
) {
  const res: Response = await game.clickAndWaitApi(target, path);
  expect.soft(res.status(), `${path} HTTP 상태`).toBe(400);
  expect.soft(await res.json(), `${path} 에러 body`).toEqual({ error: code });

  await expect(game.errorToast, '에러 문구 표시').toBeVisible();
  await expect.soft(game.errorToast, '에러 문구').toHaveText(message);
  await expect.soft(game.errorToast, '에러 코드 (data-code)').toHaveAttribute('data-code', code);

  await expectStateUnchanged(api, before, '');
  await expect.soft(game.gold, '상단 골드 = state.gold').toHaveText(formatNumber(before.gold));
  await expect.soft(game.gems, '상단 젬 = state.gems').toHaveText(formatNumber(before.gems));
}

test.describe('GD-UI-04 에러 문구', () => {
  test.fixme(
    'TC-UI-011 INSUFFICIENT_GEMS 문구',
    { annotation: { type: 'fixme', description: 'BLOCKED: C-02 (사전조건 "젬 0"을 만들 수 없음: 젬이 비용과 같으면 뽑기가 거부되어 젬이 항상 1 이상 남음. 젬 99 문구 확인은 TC-UI-022)' } },
    async ({ page, api }) => {
      const before = await makeGemsZeroInventory33(api);
      const game = new GamePage(page);
      await game.open();
      await expectErrorShown(game, api, before, game.gacha.btn1, '/api/gacha', 'INSUFFICIENT_GEMS', '젬이 부족합니다');
    },
  );

  test('TC-UI-012 INSUFFICIENT_GOLD 문구', async ({ page, api }) => {
    const before = await makeGoldZeroInventory10(api);
    const game = new GamePage(page);
    await game.open();
    await game.inventory.open();

    const id = before.inventory[0].id;
    await expectErrorShown(game, api, before, game.inventory.enhanceButton(id), '/api/enhance', 'INSUFFICIENT_GOLD', '골드가 부족합니다');
    await expect(game.gold, '상단 골드 "0"').toHaveText('0');
  });

  test('TC-UI-013 INVENTORY_FULL 문구', async ({ page, api }) => {
    const before = await makeInventory50(api);
    const game = new GamePage(page);
    await game.open();

    await expectErrorShown(game, api, before, game.gacha.btn1, '/api/gacha', 'INVENTORY_FULL', '인벤토리가 가득 찼습니다');
  });

  test('TC-UI-016 MAX_LEVEL 문구', async ({ page, api }) => {
    must(await api.give({ gold: 99_989_999 }), 'give {gold:99989999}');
    must(await api.seed(DEFAULT_SEED), `seed {seed:${DEFAULT_SEED}}`);
    const id = (must(await api.gacha(1), 'POST /api/gacha {count:1}') as any).result.items[0].id as number;
    await enhanceToLevel(api, id, 10);
    const before = await stateOf(api);

    const game = new GamePage(page);
    await game.open();
    await game.inventory.open();
    // 단계 표기 형식은 기획서·기대결과에 없어 참고 확인만 한다 (soft: 문구 확인까지 항상 실행, R-08)
    await expect.soft(game.inventory.level(id), '(참고) +10 아이템 화면 단계 표기').toHaveText('+10');

    await expectErrorShown(game, api, before, game.inventory.enhanceButton(id), '/api/enhance', 'MAX_LEVEL', '최대 강화 단계입니다');
  });

  test('TC-UI-017 GOLD_CAP 문구', async ({ page, api }) => {
    const { item } = await obtainItemOfGrade(api, 'C');
    must(await api.give({ gold: 99_999_999 }), 'give {gold:99999999}');
    const before = await stateOf(api);

    const game = new GamePage(page);
    await game.open();
    await game.inventory.open();

    await expectErrorShown(game, api, before, game.inventory.sellButton(item.id), '/api/sell', 'GOLD_CAP', '보유 골드 한도를 넘어 판매할 수 없습니다');
  });

  test('TC-UI-022 INSUFFICIENT_GEMS 문구 (젬 99)', async ({ page, api }) => {
    const before = await fillInventory(api, 33, 99);
    pre(before.gems === 99, `젬 99 기대, 실제 ${before.gems}`);
    const game = new GamePage(page);
    await game.open();

    await expectErrorShown(game, api, before, game.gacha.btn1, '/api/gacha', 'INSUFFICIENT_GEMS', '젬이 부족합니다');
    await expect(game.gems, '상단 젬 "99" 유지').toHaveText('99');
  });
});
