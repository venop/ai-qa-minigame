import { test, expect } from '../../fixtures';
import type { GameApi, GameState, Grade, SuccessBody } from '../../utils/game-api';
import { expectError, expectOk, expectStateUnchanged, must, pre, stateOf } from '../../utils/checks';
import { fillInventory, makeGoldZeroInventory10 } from '../../utils/preconditions';

/**
 * API 계약(API) 영역 테스트: 응답 형식, 입력 검증(D-02), 에러 우선순위(D-01), 정의되지 않은 필드(D-03).
 * 대상: tc/testcases.csv의 기능 API · 검증 방식 API · 자동화 1차 대상 Y.
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 * 여러 입력값을 하나의 TC에서 확인할 때는 expect.soft로 모든 값을 확인한다 (하나라도 다르면 Fail).
 */

const SELL_PRICE: Record<Grade, number> = { C: 100, B: 300, A: 1000, S: 5000 };
type GachaResult = { items: { id: number; grade: Grade }[] };
type EnhanceResult = { success: boolean; level: number };
type SellResult = { gold: number };

async function drawOne(api: GameApi) {
  const body = must(await api.gacha(1), 'POST /api/gacha {count:1}') as SuccessBody<GachaResult>;
  return body.result.items[0];
}

// ---------- GD-API-01 state ----------

test('TC-API-001 state 형식', async ({ api }) => {
  must(await api.gacha(10), 'POST /api/gacha {count:10}');
  const res = await api.state();
  expect(res.status).toBe(200);
  const s = res.body as unknown as Record<string, unknown>;
  for (const k of ['gold', 'gems', 'pity']) expect(Number.isInteger(s[k]), `${k}는 정수 (${s[k]})`).toBe(true);
  expect(Array.isArray(s.inventory), 'inventory는 배열').toBe(true);
  for (const item of s.inventory as Record<string, unknown>[]) {
    expect(Object.keys(item).sort(), `아이템 키 (${JSON.stringify(item)})`).toEqual(['grade', 'id', 'level']);
    expect(['S', 'A', 'B', 'C'], `grade (${item.grade})`).toContain(item.grade);
    expect(Number.isInteger(item.level) && (item.level as number) >= 0 && (item.level as number) <= 10, `level 0~10 정수 (${item.level})`).toBe(true);
  }
});

// ---------- GD-API-02 count (D-02) ----------

test.describe('GD-API-02 뽑기 횟수 입력', () => {
  test('TC-API-004 허용 횟수 1·10', async ({ api }) => {
    expect(expectOk<GachaResult>(await api.gacha(1), '1:').result.items, '1: items').toHaveLength(1);
    expect(expectOk<GachaResult>(await api.gacha(10), '2:').result.items, '2: items').toHaveLength(10);
  });

  test('TC-API-005 허용 외 정수', async ({ api }) => {
    const before = await stateOf(api);
    for (const count of [0, 2, 9, 11, -1, 100]) {
      const res = await api.gacha(count);
      expect.soft(res.status, `count ${count} HTTP 상태`).toBe(400);
      expect.soft(res.body, `count ${count} body`).toEqual({ error: 'INVALID_COUNT' });
      await expectStateUnchanged(api, before, `count ${count}`);
    }
    expect((await stateOf(api)).gems, 'gems 유지').toBe(3000);
  });

  test('TC-API-006 숫자 아닌 값', async ({ api }) => {
    const cases: [string, () => ReturnType<GameApi['post']>][] = [
      ['"1"(문자열)', () => api.gacha('1')],
      ['"10"(문자열)', () => api.gacha('10')],
      ['1.5', () => api.gacha(1.5)],
      ['null', () => api.gacha(null)],
      ['true', () => api.gacha(true)],
      ['필드 없음', () => api.post('/api/gacha', {})],
      ['body 없음', () => api.post('/api/gacha')],
    ];
    const before = await stateOf(api);
    for (const [label, send] of cases) {
      const res = await send();
      expect.soft(res.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(400);
      expect.soft(res.body, `${label} body`).toEqual({ error: 'INVALID_COUNT' });
      await expectStateUnchanged(api, before, label);
    }
    expect((await stateOf(api)).gems, 'gems 유지').toBe(3000);
  });
});

// ---------- GD-API-03 itemId ----------

test.describe('GD-API-03 itemId', () => {
  test('TC-API-007 있는 itemId', async ({ api }) => {
    const drawn = must(await api.gacha(10), 'POST /api/gacha {count:10}') as SuccessBody<GachaResult>;
    const [a, b] = drawn.result.items;
    expectOk(await api.enhance(a.id), `1: 강화 (id ${a.id})`);
    expectOk(await api.sell(b.id), `2: 판매 (id ${b.id})`);
  });

  test('TC-API-008 없는 itemId 강화', async ({ api }) => {
    const before = await stateOf(api);
    expectError(await api.enhance(9999), 'ITEM_NOT_FOUND');
    await expectStateUnchanged(api, before);
  });

  test('TC-API-009 없는 itemId 판매', async ({ api }) => {
    const before = await stateOf(api);
    expectError(await api.sell(9999), 'ITEM_NOT_FOUND');
    await expectStateUnchanged(api, before);
  });
});

// ---------- GD-API-04·05 응답 형식 ----------

test.describe('GD-API-04·05 응답 형식', () => {
  test('TC-API-012 에러 응답 형식', async ({ request, api }) => {
    const before = await stateOf(api);
    const res = await request.post('/api/gacha', { data: { count: 5 } });
    expect(res.status()).toBe(400);
    expect(res.headers()['content-type'] ?? '', 'Content-Type').toContain('application/json');
    const body = await res.json();
    expect(Object.keys(body), 'body 키는 error 하나').toEqual(['error']);
    expect(body).toEqual({ error: 'INVALID_COUNT' });
    await expectStateUnchanged(api, before);
  });

  test('TC-API-014 뽑기 성공 응답 형식', async ({ api }) => {
    const res = await api.gacha(10);
    const body = expectOk<GachaResult>(res);
    const state = await stateOf(api);

    expect(Object.keys(body).sort(), '키 result·state').toEqual(['result', 'state']);
    expect(body.result.items).toHaveLength(10);
    for (const it of body.result.items) expect(Object.keys(it).sort(), `item 키 (${JSON.stringify(it)})`).toEqual(['grade', 'id']);
    expect(body.state, '응답 state = GET /api/state').toEqual(state);
    const invIds = state.inventory.map((i) => i.id);
    for (const it of body.result.items) expect(invIds, `id ${it.id}가 inventory에 있음`).toContain(it.id);
    // D-11: 획득 순서(id 오름차순), 마지막 10개 = 뽑은 순서
    expect(invIds, 'inventory id 오름차순').toEqual([...invIds].sort((x, y) => x - y));
    expect(invIds.slice(-10), '마지막 10개 id = result.items 순서').toEqual(body.result.items.map((i) => i.id));
  });

  test('TC-API-015 강화 성공 응답 형식', async ({ api }) => {
    const { id } = await drawOne(api);
    const body = expectOk<EnhanceResult>(await api.enhance(id));
    const state = await stateOf(api);
    expect(typeof body.result.success, 'result.success는 boolean').toBe('boolean');
    expect(body.result.level, 'result.level = state 아이템 level').toBe(state.inventory.find((i) => i.id === id)?.level);
    expect(body.state, '응답 state = GET /api/state').toEqual(state);
  });

  test('TC-API-016 판매 성공 응답 형식', async ({ api }) => {
    const { id, grade } = await drawOne(api);
    const body = expectOk<SellResult>(await api.sell(id));
    const state = await stateOf(api);
    expect(body.result.gold, `result.gold = ${grade} 판매가`).toBe(SELL_PRICE[grade]);
    expect(body.state, '응답 state = GET /api/state').toEqual(state);
  });
});

// ---------- D-01 에러 우선순위 · D-03 정의되지 않은 필드 ----------

test.describe('D-01 에러 우선순위 · D-03 정의되지 않은 필드', () => {
  test('TC-API-019 입력 형식 에러가 상태·재화 에러보다 먼저', async ({ api }) => {
    // 1. 인벤 50칸(INVENTORY_FULL)·젬 99(INSUFFICIENT_GEMS) 상태에서 count 5 → INVALID_COUNT
    const s1 = await fillInventory(api, 50, 1599);
    pre(s1.gems === 99, `젬 99 기대, 실제 ${s1.gems}`);
    const before1 = await stateOf(api);
    expectError(await api.gacha(5), 'INVALID_COUNT', '1: (INVENTORY_FULL·INSUFFICIENT_GEMS가 아님)');
    expect(await stateOf(api), '1: 행동 전후 state 완전 일치').toEqual(before1);

    // 2. 골드 0(INSUFFICIENT_GOLD) 상태에서 없는 itemId → ITEM_NOT_FOUND
    must(await api.reset(), 'POST /api/gm/reset');
    await makeGoldZeroInventory10(api);
    const before2: GameState = await stateOf(api);
    expectError(await api.enhance(9999), 'ITEM_NOT_FOUND', '2: (INSUFFICIENT_GOLD가 아님)');
    expect(await stateOf(api), '2: 행동 전후 state 완전 일치').toEqual(before2);
  });

  test('TC-API-020 정의되지 않은 필드 무시', async ({ api }) => {
    // 1. gacha
    const g = expectOk<GachaResult>(await api.post('/api/gacha', { count: 1, foo: 1 }), '1:');
    expect.soft(g.result.items, '1: items').toHaveLength(1);
    expect.soft(3000 - g.state.gems, '1: 차감').toBe(100);
    // 2. enhance
    const e = expectOk<EnhanceResult>(await api.post('/api/enhance', { itemId: g.result.items[0].id, extra: true }), '2:');
    expect.soft(g.state.gold - e.state.gold, '2: 차감').toBe(1000);
    // 3. sell
    const n = await drawOne(api);
    const s = expectOk<SellResult>(await api.post('/api/sell', { itemId: n.id, x: 'y' }), '3:');
    expect.soft(s.result.gold, `3: result.gold (${n.grade})`).toBe(SELL_PRICE[n.grade]);
    // 4. give
    const b4 = await stateOf(api);
    expectOk(await api.post('/api/gm/give', { gold: 1, gems: 1, extra: 'x' }), '4:');
    const a4 = await stateOf(api);
    expect.soft([a4.gold - b4.gold, a4.gems - b4.gems], '4: gold·gems 각 +1').toEqual([1, 1]);
    // 5. set-pity
    expectOk(await api.post('/api/gm/set-pity', { count: 10, foo: 1 }), '5:');
    expect.soft((await stateOf(api)).pity, '5: pity').toBe(10);
    // 6. seed
    must(await api.reset(), 'POST /api/gm/reset');
    expectOk(await api.post('/api/gm/seed', { seed: 12345, foo: 1 }), '6: seed (foo 포함)');
    const x = (must(await api.gacha(10), 'POST /api/gacha {count:10}') as SuccessBody<GachaResult>).result.items;
    must(await api.reset(), 'POST /api/gm/reset');
    must(await api.seed(12345), 'seed {seed:12345}');
    const y = (must(await api.gacha(10), 'POST /api/gacha {count:10}') as SuccessBody<GachaResult>).result.items;
    expect.soft(x, '6: 두 10연의 id·grade 순서 일치').toEqual(y);
  });
});
