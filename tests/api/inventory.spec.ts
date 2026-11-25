import { test, expect } from '../../fixtures';
import type { GameApi, Grade, SuccessBody } from '../../utils/game-api';
import { expectError, expectOk, expectStateUnchanged, must, pre, softOk, stateOf } from '../../utils/checks';
import { MAX_GOLD, enhanceToLevel, fillInventory, makeInventory50, obtainItemOfGrade } from '../../utils/preconditions';

/**
 * 인벤토리(INV) 영역 API 테스트.
 * 대상: tc/testcases.csv의 기능 INV · 검증 방식 API · 자동화 1차 대상 Y.
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 */

/** 판매 가격 (GD-INV-03) */
const SELL_PRICE: Record<Grade, number> = { C: 100, B: 300, A: 1000, S: 5000 };
const GRADES: Grade[] = ['S', 'A', 'B', 'C'];

type GachaResult = { items: { id: number; grade: Grade }[] };
type SellResult = { gold: number };

// ---------- GD-INV-01 칸 수 ----------

test.describe('GD-INV-01 인벤토리 칸', () => {
  test('TC-INV-001 아이템 1개당 1칸', async ({ api }) => {
    expectOk<GachaResult>(await api.gacha(10));
    const s = await stateOf(api);

    expect(s.inventory, 'inventory 길이').toHaveLength(10);
    const ids = s.inventory.map((i) => i.id);
    expect(new Set(ids).size, 'id 서로 다름').toBe(10);
    for (const item of s.inventory) {
      expect(item.level, `아이템 ${item.id} level`).toBe(0);
      expect(GRADES, `아이템 ${item.id} grade`).toContain(item.grade);
    }
  });

  test('TC-INV-002 50칸 가득', async ({ api }) => {
    await makeInventory50(api);
    // 1. GET /api/state
    const s = await stateOf(api);
    expect(s.inventory, '1: inventory 길이').toHaveLength(50);
    // 2. 1회 뽑기
    expectError(await api.gacha(1), 'INVENTORY_FULL', '2:');
    expect((await stateOf(api)).gems, '2: gems 유지').toBe(500);
    await expectStateUnchanged(api, s, '2:');
  });

  test('TC-INV-003 49칸에서 1회', async ({ api }) => {
    const before = await fillInventory(api, 49, 2000);
    pre(before.gems === 500, `젬 500 기대, 실제 ${before.gems}`);
    const body = expectOk<GachaResult>(await api.gacha(1));
    expect(body.state.inventory, 'inventory 길이').toHaveLength(50);
    expect(before.gems - body.state.gems, '차감액').toBe(100);
  });
});

// ---------- GD-INV-02 남은 칸 < 뽑기 수 ----------

test.describe('GD-INV-02 남은 칸 부족 거부', () => {
  test('TC-INV-005 남은 칸 9, 10연', async ({ api }) => {
    const before = await fillInventory(api, 41, 2000);
    pre(before.gems === 1300, `젬 1,300 기대, 실제 ${before.gems}`);
    expectError(await api.gacha(10), 'INVENTORY_FULL');
    const after = await stateOf(api);
    expect(after.gems, 'gems 유지').toBe(1300);
    expect(after.inventory, '인벤 칸 수 유지').toHaveLength(41);
    await expectStateUnchanged(api, before);
  });

  test('TC-INV-006 남은 칸 10, 10연', async ({ api }) => {
    const before = await fillInventory(api, 40, 2000);
    pre(before.gems === 1400, `젬 1,400 기대, 실제 ${before.gems}`);
    const body = expectOk<GachaResult>(await api.gacha(10));
    expect(body.state.inventory, '인벤 칸 수').toHaveLength(50);
    expect(body.state.gems).toBe(500);
  });

  test('TC-INV-008 젬 부족 + 인벤 가득 동시', async ({ api }) => {
    await makeInventory50(api);
    const before = await stateOf(api);
    pre(before.gems === 500 && before.inventory.length === 50, `젬 500·인벤 50칸 기대, 실제 ${before.gems}·${before.inventory.length}칸`);

    // D-01: 인벤 상태(INVENTORY_FULL)가 재화(INSUFFICIENT_GEMS)보다 먼저 (젬 500 < 900, 남은 칸 0)
    expectError(await api.gacha(10), 'INVENTORY_FULL', '(INSUFFICIENT_GEMS가 아님)');
    expect(await stateOf(api), '행동 전후 state 완전 일치').toEqual(before);
  });
});

// ---------- GD-INV-03 판매 가격 ----------

/** 등급별 판매: 전 state → 판매 → 후 state 확인 */
async function sellAndCheck(api: GameApi, grade: Grade) {
  const { item } = await obtainItemOfGrade(api, grade);
  pre(item.level === 0, `${grade} 아이템이 +0이 아님 (+${item.level})`);
  const before = await stateOf(api);

  const body = expectOk<SellResult>(await api.sell(item.id));
  const after = await stateOf(api);
  expect(body.result.gold, 'result.gold').toBe(SELL_PRICE[grade]);
  expect(after.gold - before.gold, '골드 증가액').toBe(SELL_PRICE[grade]);
  expect(after.inventory.some((i) => i.id === item.id), `아이템 ${item.id} 사라짐`).toBe(false);
  return { before, after };
}

test.describe('GD-INV-03 판매 가격', () => {
  test('TC-INV-009 C 판매 100', async ({ api }) => {
    const { before, after } = await sellAndCheck(api, 'C');
    expect(after.inventory.length, '인벤 -1').toBe(before.inventory.length - 1);
  });

  test('TC-INV-010 B 판매 300', async ({ api }) => {
    await sellAndCheck(api, 'B');
  });

  test('TC-INV-011 A 판매 1,000', async ({ api }) => {
    await sellAndCheck(api, 'A');
  });

  test('TC-INV-012 S 판매 5,000', async ({ api }) => {
    await sellAndCheck(api, 'S');
  });

  test('TC-INV-013 판매한 아이템 재판매', async ({ api }) => {
    const { item } = await obtainItemOfGrade(api, 'C');
    must(await api.sell(item.id), `POST /api/sell {itemId:${item.id}} (사전조건 판매)`);
    const before = await stateOf(api);

    expectError(await api.sell(item.id), 'ITEM_NOT_FOUND');
    expect((await stateOf(api)).gold, 'gold 변화 없음').toBe(before.gold);
    await expectStateUnchanged(api, before);
  });
});

// ---------- GD-INV-04 강화 단계와 판매가 ----------

test.describe('GD-INV-04 강화 단계는 판매가에 영향 없음', () => {
  test.fail(
    'TC-INV-015 강화한 아이템 판매가',
    { annotation: { type: 'C-04', description: 'C-04 재현 TC: 강화 단계가 판매가에 반영됨 (기본가 × (1 + 0.1 × 단계), C +3이면 130)' } },
    async ({ api }) => {
      const { item } = await obtainItemOfGrade(api, 'C');
      const { item: enhanced } = await enhanceToLevel(api, item.id, 3);
      pre(enhanced.level >= 3, `level 3 이상 기대, 실제 +${enhanced.level}`);
      const before = await stateOf(api);

      const body = softOk<SellResult>(await api.sell(item.id));
      const after = await stateOf(api);
      expect.soft(body?.result.gold, `C-04: result.gold (+${enhanced.level})`).toBe(100);
      expect.soft(after.gold - before.gold, 'C-04: 골드 증가액 (단계 무관)').toBe(100);
    },
  );

  test.fail(
    'TC-INV-016 +10 아이템 판매가',
    { annotation: { type: 'C-04', description: 'C-04 재현 TC: 강화 단계가 판매가에 반영됨 (+10이면 기본가의 2배)' } },
    async ({ api }) => {
      must(await api.give({ gold: 99989999 }), 'give {gold:99989999}');
      pre((await stateOf(api)).gold === MAX_GOLD, `골드 ${MAX_GOLD} 기대`);
      must(await api.seed(12345), 'seed {seed:12345}');
      const drawn = must(await api.gacha(1), 'POST /api/gacha {count:1}') as SuccessBody<GachaResult>;
      const { id, grade } = drawn.result.items[0];
      await enhanceToLevel(api, id, 10);
      const before = await stateOf(api);
      pre(before.inventory.find((i) => i.id === id)?.level === 10, `아이템 ${id} +10 기대`);

      const body = softOk<SellResult>(await api.sell(id));
      const after = await stateOf(api);
      expect.soft(body?.result.gold, `C-04: result.gold (${grade} +10, 기본가)`).toBe(SELL_PRICE[grade]);
      // 증가액 = result.gold는 C-04 상태에서도 성립해야 함 → 버그 번호 없음
      expect.soft(after.gold - before.gold, '골드 증가액 = result.gold').toBe(body?.result.gold);
    },
  );
});

// ---------- GD-INV-05 판매 후 골드 최대치 ----------

/** C 아이템 확보 후 골드를 정확히 gold로 맞춘다 (reset 직후 골드 10,000 + give) */
async function cItemWithGold(api: GameApi, gold: number) {
  const { item } = await obtainItemOfGrade(api, 'C');
  const give = gold - 10000;
  must(await api.give({ gold: give }), `give {gold:${give}}`);
  const s = await stateOf(api);
  pre(s.gold === gold, `골드 ${gold} 기대, 실제 ${s.gold}`);
  return item;
}

test.describe('GD-INV-05 판매 후 골드 최대치', () => {
  test('TC-INV-023 판매 후 최대치-1', async ({ api }) => {
    const item = await cItemWithGold(api, 99_999_898);
    const body = expectOk<SellResult>(await api.sell(item.id));
    expect(body.result.gold).toBe(100);
    expect(body.state.gold).toBe(99_999_998);
    expect(body.state.inventory.some((i) => i.id === item.id), '아이템 사라짐').toBe(false);
  });

  test.fail(
    'TC-INV-017 판매 후 정확히 최대치',
    { annotation: { type: 'C-06', description: 'C-06 재현 TC: 판매 후 골드가 정확히 최대치가 되면 GOLD_CAP으로 거부됨' } },
    async ({ api }) => {
      const item = await cItemWithGold(api, 99_999_899);
      // GOLD_CAP으로 거부되면 세 확인 모두 C-06 증상
      const body = softOk<SellResult>(await api.sell(item.id), '', 'C-06');
      expect.soft(body?.result.gold, 'C-06: result.gold').toBe(100);
      expect.soft((await stateOf(api)).gold, 'C-06: state.gold').toBe(MAX_GOLD);
    },
  );

  test('TC-INV-018 판매 후 최대치+1', async ({ api }) => {
    const item = await cItemWithGold(api, 99_999_900);
    const before = await stateOf(api);
    expectError(await api.sell(item.id), 'GOLD_CAP');
    await expectStateUnchanged(api, before);
    const after = await stateOf(api);
    expect(after.gold, 'gold 유지').toBe(99_999_900);
    expect(after.inventory.some((i) => i.id === item.id), '아이템 인벤에 남음').toBe(true);
  });
});
