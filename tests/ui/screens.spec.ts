import { test, expect } from '../../fixtures';
import { GamePage, formatNumber } from '../../pages/game-page';
import type { Grade, Item } from '../../utils/game-api';
import { failPrecondition, must, pre, stateOf } from '../../utils/checks';
import { DEFAULT_SEED, MAX_LEVEL, enhanceCost, enhanceToLevel, obtainItemOfGrade } from '../../utils/preconditions';

/**
 * 화면 구성·인벤토리·강화·판매 표시 UI 테스트 (GD-UI-02, GD-INV-01·03, GD-ENH-02·03, D-14).
 * 사전조건은 GM API로 만들고, 화면 값은 GET /api/state 값과 함께 비교한다.
 * 기대값은 testcases.csv 그대로 둔다.
 */

function annotate(type: string, description: string) {
  test.info().annotations.push({ type, description });
}

// ---------- GD-UI-02, D-14 화면 구성 ----------

test('TC-UI-004 화면 구성', async ({ page, api }) => {
  const game = new GamePage(page);
  await game.open();
  // 사전조건: UI 1회 뽑기 (결과 1개·인벤 1칸)
  const res = await game.clickAndWaitApi(game.gacha.btn1, '/api/gacha');
  if (res.status() !== 200) failPrecondition('UI 1회 뽑기', `HTTP ${res.status()} ${await res.text()}`);
  const state = await stateOf(api);
  pre(state.inventory.length === 1, `인벤 1칸 기대, 실제 ${state.inventory.length}칸`);
  const id = state.inventory[0].id;

  // 뽑기 패널: 1회·10연 버튼, 결과 목록(아이템 1개)
  await game.tabGacha.click();
  await expect(game.gacha.panel, '뽑기 패널').toBeVisible();
  await expect(game.gacha.btn1, '1회 버튼').toBeVisible();
  await expect(game.gacha.btn10, '10연 버튼').toBeVisible();
  await expect(game.gacha.resultList, '결과 목록').toBeVisible();
  await expect(game.gacha.resultItems, '결과 아이템 1개').toHaveCount(1);

  // 인벤토리 패널: 인벤 목록(아이템 1개), 그 아이템의 강화 버튼
  await game.inventory.open();
  await expect(game.inventory.list, '인벤 목록').toBeVisible();
  await expect(game.inventory.items, '인벤 아이템 1개').toHaveCount(1);
  await expect(game.inventory.enhanceButton(id), '아이템의 강화 버튼').toBeVisible();

  // 확률 안내 패널: 확률 표
  await game.rates.open();
  await expect(game.rates.table, '확률 표').toBeVisible();
});

// ---------- GD-INV-01 칸 수 표시 ----------

test('TC-UI-019 인벤토리 칸 수 표시 n/50', async ({ page, api }) => {
  const game = new GamePage(page);
  await game.open();

  const check = async (step: string, expected: string) => {
    const state = await stateOf(api);
    await expect(game.inventoryCount, `${step}: 칸 수 표시`).toHaveText(expected);
    await expect(game.inventoryCount, `5: ${step}의 n = state.inventory 개수`).toHaveText(`${state.inventory.length}/50`);
  };

  await check('1', '0/50');

  const r2 = await game.clickAndWaitApi(game.gacha.btn10, '/api/gacha');
  expect(r2.status(), '2: UI 10연 HTTP 상태').toBe(200);
  await check('2', '10/50');

  await game.inventory.open();
  const r3 = await game.clickAndWaitApi(game.inventory.items.first().getByTestId('btn-sell'), '/api/sell');
  expect(r3.status(), '3: UI 판매 HTTP 상태').toBe(200);
  await check('3', '9/50');

  // 4: 칸 수 표시와 무관한 젬 보충 후 API로 40칸 추가(49칸, 경계 50-1) → 1칸 추가(50칸)
  must(await api.give({ gems: 2000 }), 'give {gems:2000}');
  for (let i = 0; i < 4; i++) must(await api.gacha(10), 'POST /api/gacha {count:10}');
  await game.reload();
  await check('4', '49/50');
  must(await api.gacha(1), 'POST /api/gacha {count:1}');
  await game.reload();
  await check('4', '50/50');

  // 6: API로 49개 판매 → 1칸 (경계 0+1)
  const inv = (await stateOf(api)).inventory;
  for (const item of inv.slice(1)) must(await api.sell(item.id), `POST /api/sell {itemId:${item.id}}`);
  await game.reload();
  await check('6', '1/50');
});

// ---------- GD-ENH-02·03 강화 버튼 표시 ----------

/** GD-ENH-03 성공 확률(현재 단계 기준) */
const ENHANCE_RATE = [95, 90, 85, 75, 65, 55, 45, 35, 25, 15];

test('TC-UI-020 강화 버튼 성공 확률·비용 표시', async ({ page, api }) => {
  // 사전조건: 골드 99,999,999, 시드 12345 고정 (매번 같은 강화 경로), +0 아이템
  must(await api.give({ gold: 99_989_999 }), 'give {gold:99989999}');
  must(await api.seed(DEFAULT_SEED), `seed {seed:${DEFAULT_SEED}}`);
  let itemId = (must(await api.gacha(1), 'POST /api/gacha {count:1}') as any).result.items[0].id as number;

  const game = new GamePage(page);
  await game.open();
  await game.inventory.open();

  // 강화는 단계를 만드는 사전조건이므로 한도를 넘으면 Blocked (failPrecondition)
  const MAX_ENHANCES = 1000;
  const seen = new Set<number>();
  let enhances = 0;
  let newItems = 0;
  let level = 0;

  for (;;) {
    if (!seen.has(level)) {
      seen.add(level);
      const info = await game.inventory.enhanceInfo(itemId);
      await expect.soft(game.inventory.level(itemId), `+${level}: 화면 단계 = state 단계`).toHaveText(`+${level}`);
      expect.soft(info.rate, `+${level}: 성공 확률 숫자 (버튼 "${info.text}")`).toBe(ENHANCE_RATE[level]);
      expect.soft(info.cost, `+${level}: 비용 (버튼 "${info.text}")`).toBe(formatNumber(enhanceCost(level)));
    }
    if (seen.size === MAX_LEVEL) break;

    if (enhances >= MAX_ENHANCES) {
      failPrecondition('강화 반복', `${MAX_ENHANCES}회 강화해도 +0~+9를 모두 보지 못함 (본 단계: ${[...seen].sort((a, b) => a - b).join(', ')})`);
    }
    const body = must(await api.enhance(itemId), `POST /api/enhance {itemId:${itemId}}`) as any;
    enhances++;
    level = body.result.level as number;

    if (level === MAX_LEVEL) {
      // +10이 되면 새 아이템으로 남은 단계 확인
      itemId = (must(await api.gacha(1), 'POST /api/gacha {count:1}') as any).result.items[0].id;
      newItems++;
      level = 0;
    }
    if (!seen.has(level)) {
      await game.reload();
      await game.inventory.open();
      const item = (await stateOf(api)).inventory.find((i) => i.id === itemId);
      pre(item?.level === level, `아이템 ${itemId} state 단계 ${item?.level} (기대 ${level})`);
    }
  }
  annotate('precondition', `seed ${DEFAULT_SEED}: 강화 ${enhances}회, 새 아이템 ${newItems}개로 +0~+9 확인`);
});

// ---------- GD-INV-03·04 판매 버튼 표시 ----------

const SELL_PRICE: Record<Grade, string> = { C: '100', B: '300', A: '1,000', S: '5,000' };
const sellText = (price: string) => new RegExp(`🪙\\s*${price}\\s*$`);

test('TC-UI-021 판매 버튼 금액 표시', async ({ page, api }) => {
  // 사전조건: 같은 10연에서 C·B·A 확보 (없으면 reset 후 시드 변경, annotation seed-change)
  const seeds = Array.from({ length: 20 }, (_, i) => DEFAULT_SEED + i);
  let picked: Partial<Record<Grade, Item>> = {};
  for (let n = 0; n < seeds.length; n++) {
    if (n > 0) must(await api.reset(), 'POST /api/gm/reset (시드 변경 재시도)');
    must(await api.seed(seeds[n]), `seed {seed:${seeds[n]}}`);
    const body = must(await api.gacha(10), 'POST /api/gacha {count:10}') as any;
    const inv = body.state.inventory as Item[];
    picked = { C: inv.find((i) => i.grade === 'C'), B: inv.find((i) => i.grade === 'B'), A: inv.find((i) => i.grade === 'A') };
    if (picked.C && picked.B && picked.A) {
      if (n > 0) annotate('seed-change', `C·B·A 확보: 시드 ${seeds.slice(0, n).join(', ')}에서 없어 시드 ${seeds[n]}로 변경 (reset 후 재시도)`);
      break;
    }
    if (n === seeds.length - 1) failPrecondition('C·B·A 확보', `시드 ${seeds.join(', ')}의 10연에서 C·B·A가 함께 나오지 않음`);
  }
  picked.S = (await obtainItemOfGrade(api, 'S')).item;

  const game = new GamePage(page);
  await game.open();
  await game.inventory.open();

  // 1: C·B·A·S 판매 버튼 금액. 화면 등급은 화면을 읽는 시점의 GET /api/state와 비교한다 (R-07)
  const s1 = await stateOf(api);
  for (const g of ['C', 'B', 'A', 'S'] as Grade[]) {
    const id = picked[g]!.id;
    const item = s1.inventory.find((i) => i.id === id);
    pre(item?.grade === g, `아이템 #${id}: state 등급 ${item?.grade} (기대 ${g})`);
    await expect.soft(game.inventory.item(id), `1: ${g} 아이템 #${id} 화면 등급 = state.inventory 등급`).toHaveAttribute('data-grade', item.grade);
    await expect.soft(game.inventory.sellButton(id), `1: ${g} 판매 버튼 금액 "${SELL_PRICE[g]}"`).toHaveText(sellText(SELL_PRICE[g]));
  }

  // 2: C 아이템을 API로 강화해 level ≥ 1 → 새로고침 → 금액
  const cId = picked.C!.id;
  await enhanceToLevel(api, cId, 1);
  await game.reload();
  await game.inventory.open();
  const c = (await stateOf(api)).inventory.find((i) => i.id === cId);
  pre(c !== undefined && c.level >= 1, `C 아이템 #${cId}: state 단계 ${c?.level} (기대 1 이상)`);
  await expect.soft(game.inventory.level(cId), `2: C 아이템 #${cId} 화면 단계 = state 단계`).toHaveText(`+${c.level}`);
  await expect.soft(game.inventory.sellButton(cId), `2: 강화 후 C 판매 버튼 금액 "100" (GD-INV-04)`).toHaveText(sellText('100'));
});
