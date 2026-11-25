import { test, expect } from '../../fixtures';
import type { GameApi, Grade, SuccessBody } from '../../utils/game-api';
import { expectError, expectOk, expectStateUnchanged, must, pre, softError, softOk, stateOf, tag } from '../../utils/checks';
import {
  MAX_GOLD,
  enhanceToLevel,
  fillInventory,
  makeGemsZeroInventory33,
  makeGoldZeroInventory10,
  makeInventory50,
  obtainItemOfGrade,
} from '../../utils/preconditions';

/**
 * 재화(CUR) 영역 API 테스트.
 * 대상: tc/testcases.csv의 기능 CUR · 검증 방식 API · 자동화 1차 대상 Y.
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 */

const MAX_GEMS = 999_999;
/** 판매 가격 (GD-INV-03) */
const SELL_PRICE: Record<Grade, number> = { C: 100, B: 300, A: 1000, S: 5000 };

type GachaResult = { items: { id: number; grade: Grade }[] };
type EnhanceResult = { success: boolean; level: number };
type SellResult = { gold: number };

// ---------- GD-CUR-01 시작 재화 ----------

test.describe('GD-CUR-01 시작 재화', () => {
  test('TC-CUR-001 시작 재화', async ({ api }) => {
    const res = await api.state();
    expect(res.status).toBe(200);
    expect(res.body.gold).toBe(10000);
    expect(res.body.gems).toBe(3000);
  });
});

// ---------- GD-CUR-02 재화 부족 거부 ----------

test.describe('GD-CUR-02 재화 부족 거부', () => {
  test('TC-CUR-004 재화 부족 거부', async ({ api }) => {
    const expected = [2100, 1200, 300];
    for (let i = 0; i < 3; i++) {
      const body = expectOk<GachaResult>(await api.gacha(10), `${i + 1}회`);
      expect(body.state.gems, `${i + 1}회 후 gems`).toBe(expected[i]);
    }
    const before4 = await stateOf(api);
    expectError(await api.gacha(10), 'INSUFFICIENT_GEMS', '4회');
    expect((await stateOf(api)).gems, '4회 후 gems 유지').toBe(300);
    await expectStateUnchanged(api, before4, '4회');
  });

  test.fixme(
    'TC-CUR-005 젬 부족',
    { annotation: { type: 'fixme', description: 'BLOCKED: C-02 (사전조건 "젬 0"을 만들 수 없음: 젬이 비용과 같으면 뽑기가 거부되어 젬이 항상 1 이상 남음)' } },
    async ({ api }) => {
      const before = await makeGemsZeroInventory33(api);
      expectError(await api.gacha(1), 'INSUFFICIENT_GEMS');
      expect((await stateOf(api)).gems).toBe(0);
      await expectStateUnchanged(api, before);
    },
  );

  test('TC-CUR-006 골드 부족', async ({ api }) => {
    const s = await makeGoldZeroInventory10(api);
    expectError(await api.enhance(s.inventory[0].id), 'INSUFFICIENT_GOLD');
    expect((await stateOf(api)).gold).toBe(0);
    await expectStateUnchanged(api, s);
  });

  test.fail(
    'TC-CUR-007 젬 정확히 비용만큼',
    { annotation: { type: 'C-02', description: 'C-02 재현 TC: 젬 = 뽑기 비용(100)이면 INSUFFICIENT_GEMS로 거부됨' } },
    async ({ api }) => {
      const before = await fillInventory(api, 33, 100);
      pre(before.gems === 100, `젬 100 기대, 실제 ${before.gems}`);
      // 거부되면 gems 100이 그대로 남으므로 세 확인 모두 C-02 증상
      softOk<GachaResult>(await api.gacha(1), '', 'C-02');
      const after = await stateOf(api);
      expect.soft(after.gems, 'C-02: gems (음수 아님)').toBe(0);
      expect.soft(before.gems - after.gems, 'C-02: 차감액').toBe(100);
    },
  );

  test('TC-CUR-008 젬 비용-1', async ({ api }) => {
    const before = await fillInventory(api, 33, 99);
    pre(before.gems === 99, `젬 99 기대, 실제 ${before.gems}`);
    expectError(await api.gacha(1), 'INSUFFICIENT_GEMS');
    expect((await stateOf(api)).gems, 'gems 유지').toBe(99);
    await expectStateUnchanged(api, before);
  });

  /** reset → 골드 0·인벤 10칸 → 1회 뽑기(새 +0 아이템) → give {gold} */
  async function goldZeroThenNewItem(api: GameApi, gold: number) {
    await makeGoldZeroInventory10(api);
    const drawn = must(await api.gacha(1), 'POST /api/gacha {count:1}') as SuccessBody<GachaResult>;
    const itemId = drawn.result.items[0].id;
    must(await api.give({ gold }), `give {gold:${gold}}`);
    const s = await stateOf(api);
    pre(s.gold === gold, `골드 ${gold} 기대, 실제 ${s.gold}`);
    pre(s.inventory.find((i) => i.id === itemId)?.level === 0, `새 아이템 ${itemId}가 +0이 아님`);
    return { itemId, before: s };
  }

  test('TC-CUR-009 골드 정확히 비용만큼', async ({ api }) => {
    const { itemId, before } = await goldZeroThenNewItem(api, 1000);
    const body = expectOk<EnhanceResult>(await api.enhance(itemId));
    expect(body.state.gold, 'gold (음수 아님)').toBe(0);
    expect(before.gold - body.state.gold, '차감액').toBe(1000);
  });

  test('TC-CUR-010 골드 비용-1', async ({ api }) => {
    const { itemId, before } = await goldZeroThenNewItem(api, 999);
    expectError(await api.enhance(itemId), 'INSUFFICIENT_GOLD');
    const after = await stateOf(api);
    expect(after.gold, 'gold 유지').toBe(999);
    expect(after.inventory.find((i) => i.id === itemId)?.level, '아이템 level 유지').toBe(0);
    await expectStateUnchanged(api, before);
  });

  test('TC-CUR-035 젬 비용+1 (1회, 101)', async ({ api }) => {
    const before = await fillInventory(api, 33, 101);
    pre(before.gems === 101, `젬 101 기대, 실제 ${before.gems}`);
    const body = expectOk<GachaResult>(await api.gacha(1));
    expect(body.state.gems).toBe(1);
    expect(before.gems - body.state.gems, '차감액').toBe(100);
    expect(body.state.inventory, '인벤 칸 수').toHaveLength(34);
  });
});

// ---------- GD-CUR-03 최대 보유량 ----------

test.describe('GD-CUR-03 최대 보유량', () => {
  test('TC-CUR-012 최대 보유량 초과 지급', async ({ api }) => {
    const res = await api.give({ gold: 99999999, gems: 999999 });
    expect(res.status, `give 응답 (body: ${JSON.stringify(res.body)})`).toBe(200);
    const s = await stateOf(api);
    expect(s.gold).toBe(MAX_GOLD);
    expect(s.gems).toBe(MAX_GEMS);
  });

  test('TC-CUR-037 최대 보유량+1', async ({ api }) => {
    must(await api.give({ gold: 99989998, gems: 996998 }), 'give {gold:99989998, gems:996998}');
    const before = await stateOf(api);
    pre(before.gold === 99999998 && before.gems === 999998, `골드 99,999,998·젬 999,998 기대, 실제 ${before.gold}·${before.gems}`);

    const res = await api.give({ gold: 2, gems: 2 });
    expect(res.status, `give 응답 (body: ${JSON.stringify(res.body)})`).toBe(200);
    const s = await stateOf(api);
    expect(s.gold).toBe(MAX_GOLD);
    expect(s.gems).toBe(MAX_GEMS);
  });
});

// ---------- GD-CUR-04 성공은 반영, 실패는 상태 유지 ----------

test.describe('GD-CUR-04 실패 행동은 상태를 바꾸지 않음', () => {
  test('TC-CUR-014 성공 행동은 반영', async ({ api }) => {
    must(await api.seed(12345), 'seed {seed:12345}');
    const before = await stateOf(api);
    const body = expectOk<GachaResult>(await api.gacha(1));
    const after = await stateOf(api);
    const grade = body.result.items[0].grade;

    expect(before.gems - after.gems, '차감액').toBe(100);
    expect(after.inventory.length, 'inventory 개수').toBe(before.inventory.length + 1);
    expect(after.pity, `pity (결과 ${grade})`).toBe(grade === 'S' ? 0 : before.pity + 1);
  });

  test('TC-CUR-015 젬 부족 시 상태 유지', async ({ api }) => {
    await fillInventory(api, 33, 899);
    must(await api.setPity(50), 'set-pity {count:50}');
    const before = await stateOf(api);
    pre(before.gems === 899 && before.pity === 50, `젬 899·pity 50 기대, 실제 ${before.gems}·${before.pity}`);

    expectError(await api.gacha(10), 'INSUFFICIENT_GEMS');
    const after = await stateOf(api);
    expect(after, '행동 전후 state 완전 일치').toEqual(before);
    expect(after.gems).toBe(899);
    expect(after.pity).toBe(50);
    expect(after.inventory).toHaveLength(33);
  });

  test('TC-CUR-016 인벤 가득 시 천장 유지(1회)', async ({ api }) => {
    await makeInventory50(api);
    must(await api.setPity(79), 'set-pity {count:79}');
    const before = await stateOf(api);
    pre(before.pity === 79, `pity 79 기대, 실제 ${before.pity}`);

    expectError(await api.gacha(1), 'INVENTORY_FULL');
    const after = await stateOf(api);
    expect(after, '행동 전후 state 완전 일치').toEqual(before);
    expect(after.pity).toBe(79);
    expect(after.gems).toBe(500);
  });

  test('TC-CUR-017 인벤 부족 시 천장 유지(10연)', async ({ api }) => {
    await fillInventory(api, 41, 2000);
    must(await api.setPity(75), 'set-pity {count:75}');
    const before = await stateOf(api);
    pre(before.gems === 1300 && before.pity === 75, `젬 1,300·pity 75 기대, 실제 ${before.gems}·${before.pity}`);

    expectError(await api.gacha(10), 'INVENTORY_FULL');
    const after = await stateOf(api);
    expect(after, '행동 전후 state 완전 일치').toEqual(before);
    expect(after.pity).toBe(75);
    expect(after.gems).toBe(1300);
    expect(after.inventory).toHaveLength(41);
  });

  test('TC-CUR-018 골드 부족 시 상태 유지', async ({ api }) => {
    await makeGoldZeroInventory10(api);
    const before = await stateOf(api);
    const target = before.inventory[0];

    expectError(await api.enhance(target.id), 'INSUFFICIENT_GOLD');
    const after = await stateOf(api);
    expect(after, '행동 전후 state 완전 일치').toEqual(before);
    expect(after.inventory.find((i) => i.id === target.id)?.level, '대상 아이템 level 유지').toBe(target.level);
  });

  test('TC-CUR-019 최대 단계 강화 시 상태 유지', async ({ api }) => {
    must(await api.give({ gold: 99989999 }), 'give {gold:99989999}');
    must(await api.seed(12345), 'seed {seed:12345}');
    const drawn = must(await api.gacha(1), 'POST /api/gacha {count:1}') as SuccessBody<GachaResult>;
    const itemId = drawn.result.items[0].id;
    await enhanceToLevel(api, itemId, 10);
    const before = await stateOf(api);

    expectError(await api.enhance(itemId), 'MAX_LEVEL');
    const after = await stateOf(api);
    expect(after, '행동 전후 state 완전 일치').toEqual(before);
    expect(after.gold, '골드 차감 없음').toBe(before.gold);
    expect(after.inventory.find((i) => i.id === itemId)?.level).toBe(10);
  });

  test('TC-CUR-020 골드 한도 판매 시 상태 유지', async ({ api }) => {
    const { item } = await obtainItemOfGrade(api, 'C');
    must(await api.give({ gold: 99999999 }), 'give {gold:99999999}');
    const before = await stateOf(api);
    pre(before.gold === MAX_GOLD, `골드 ${MAX_GOLD} 기대, 실제 ${before.gold}`);

    expectError(await api.sell(item.id), 'GOLD_CAP');
    const after = await stateOf(api);
    expect(after, '행동 전후 state 완전 일치').toEqual(before);
    expect(after.inventory.some((i) => i.id === item.id), '아이템 인벤에 남음').toBe(true);
  });
});

// ---------- GD-CUR-05 순차·동시 처리 ----------

test.describe('GD-CUR-05 요청 순차 처리', () => {
  test('TC-CUR-023 순차 처리', async ({ api }) => {
    const a = expectOk<GachaResult>(await api.gacha(1), 'A');
    const b = expectOk<GachaResult>(await api.gacha(1), 'B');
    expect(a.state.gems, 'A.state.gems').toBe(2900);
    expect(b.state.gems, 'B.state.gems').toBe(2800);
    expect(b.state.inventory.map((i) => i.id), 'B 인벤에 A의 아이템 포함').toContain(a.result.items[0].id);
  });

  test.fail(
    'TC-CUR-024 동시 10연 2건, 젬 1건분',
    { annotation: { type: 'C-03', description: 'C-03 재현 TC: 동시 뽑기가 같은 상태를 읽어 젬 1건분으로 10연 2건이 모두 성공함' } },
    async ({ api }) => {
      const s = await fillInventory(api, 33, 1000);
      pre(s.gems === 1000, `젬 1,000 기대, 실제 ${s.gems}`);

      const results = await Promise.all([api.gacha(10), api.gacha(10)]);
      const ok = results.filter((r) => r.status === 200);
      const ng = results.filter((r) => r.status !== 200);
      // 동시 요청 처리 결과는 모두 C-03(동시 요청이 순서대로 처리되지 않음) 증상
      expect.soft(ok, `C-03: 200 응답 수 (${JSON.stringify(results.map((r) => r.status))})`).toHaveLength(1);
      expect.soft(ng, 'C-03: 실패 응답 수').toHaveLength(1);
      if (ng[0]) softError(ng[0], 'INSUFFICIENT_GEMS', '실패 응답', { status: 'C-03' });

      const after = await stateOf(api);
      expect.soft(after.gems, 'C-03: 최종 gems (차감 900 한 번)').toBe(100);
      expect.soft(after.inventory, 'C-03: 최종 인벤 칸 수').toHaveLength(43);
    },
  );

  test.fail(
    'TC-CUR-025 동시 1회 뽑기 10건',
    { annotation: { type: 'C-03', description: 'C-03 재현 TC: 동시 뽑기 10건이 모두 젬 2900을 응답하고 최종 차감 100·인벤 1칸만 남음' } },
    async ({ api }) => {
      const results = await Promise.all(Array.from({ length: 10 }, () => api.gacha(1)));
      // 10건 모두 200은 C-03 상태에서도 기대대로라 버그 번호 없음
      const bodies = results.map((r, i) => softOk<GachaResult>(r, `${i + 1}번째`));

      const gems = bodies.map((b) => b?.state.gems).sort((x, y) => (y ?? 0) - (x ?? 0));
      expect.soft(gems, 'C-03: 응답 gems가 2900~2000의 서로 다른 값').toEqual([2900, 2800, 2700, 2600, 2500, 2400, 2300, 2200, 2100, 2000]);

      const after = await stateOf(api);
      expect.soft(after.gems, 'C-03: 최종 gems').toBe(2000);
      expect.soft(after.inventory, 'C-03: 최종 인벤 칸 수').toHaveLength(10);
      const ids = after.inventory.map((i) => i.id);
      expect.soft(new Set(ids).size, 'id 중복 없음').toBe(ids.length);
    },
  );

  test('TC-CUR-026 같은 아이템 동시 판매', async ({ api }) => {
    const { item } = await obtainItemOfGrade(api, 'C');
    const before = await stateOf(api);

    const results = await Promise.all([api.sell(item.id), api.sell(item.id)]);
    const ok = results.filter((r) => r.status === 200);
    const ng = results.filter((r) => r.status !== 200);
    expect(ok, `200 응답 수 (${JSON.stringify(results.map((r) => r.status))})`).toHaveLength(1);
    expect((ok[0].body as SuccessBody<SellResult>).result.gold, 'result.gold').toBe(100);
    expect(ng).toHaveLength(1);
    expectError(ng[0], 'ITEM_NOT_FOUND');

    const after = await stateOf(api);
    expect(after.gold, '최종 gold (한 번만 지급)').toBe(before.gold + 100);
    expect(after.inventory.some((i) => i.id === item.id), '아이템 없음').toBe(false);
  });

  test.fail(
    'TC-CUR-028 천장 직전 동시 뽑기',
    { annotation: { type: 'C-03', description: 'C-03 재현 TC: 동시 뽑기 2건이 모두 pity 78 기준으로 처리되어 80회째 천장 S가 나오지 않음' } },
    async ({ api }) => {
      must(await api.setPity(78), 'set-pity {count:78}');

      const results = await Promise.all([api.gacha(1), api.gacha(1)]);
      const bodies = results.map((r, i) => softOk<GachaResult>(r, `${i + 1}번째`));
      const grades = bodies.map((b) => b?.result.items[0].grade);
      expect.soft(grades, 'C-03: 두 결과 중 S가 1개 이상').toContain('S');

      const after = await stateOf(api);
      expect.soft([0, 1], `C-03: 최종 pity (${after.pity})`).toContain(after.pity);
      expect.soft(after.gems, 'C-03: 최종 gems').toBe(2800);
    },
  );

  test.fail(
    'TC-CUR-032 같은 아이템 판매·강화 동시 요청',
    { annotation: { type: 'C-04', description: 'C-04 강화가 먼저 처리되면 강화된 아이템이 기본가보다 비싸게 팔림 (GD-INV-04 위반, 동시성과 무관)' } },
    async ({ api }) => {
      const ROUNDS = 20;
      // 1~10회차: 판매 → 강화 순서로 보냄, 11~20회차: 강화 → 판매 순서로 보냄 (Promise.all 배열 순서)
      type SendOrder = 'sell→enhance' | 'enhance→sell';
      const orderOf = (round: number): SendOrder => (round <= ROUNDS / 2 ? 'sell→enhance' : 'enhance→sell');
      // 보낸 순서별로 실제 처리 순서 집계 (강화 200 = 강화 먼저 처리, 강화 ITEM_NOT_FOUND = 판매 먼저 처리)
      const processed: Record<SendOrder, { enhanceFirst: number; sellFirst: number }> = {
        'sell→enhance': { enhanceFirst: 0, sellFirst: 0 },
        'enhance→sell': { enhanceFirst: 0, sellFirst: 0 },
      };

      try {
        for (let round = 1; round <= ROUNDS; round++) {
          const order = orderOf(round);
          const r = `${round}회차(${order} 전송)`;
          // 1회차는 fixture가 reset함. 2회차부터는 TC 절차(사전조건부터 반복)대로 reset
          if (round > 1) must(await api.reset(), 'POST /api/gm/reset');
          const drawn = must(await api.gacha(1), 'POST /api/gacha {count:1}') as SuccessBody<GachaResult>;
          const { id: itemId, grade } = drawn.result.items[0];
          const P = SELL_PRICE[grade];
          const g0 = (await stateOf(api)).gold;
          pre(g0 === 10000, `${r} 시작 골드 10,000 기대, 실제 ${g0}`);

          // 1. 판매·강화 동시
          const [sell, enhance] =
            order === 'sell→enhance'
              ? await Promise.all([api.sell(itemId), api.enhance(itemId)])
              : await Promise.all([api.enhance(itemId), api.sell(itemId)]).then(([e, s]) => [s, e] as const);
          const enhanceFirst = enhance.status === 200;
          // C-04는 강화가 먼저 처리된 회차(강화된 아이템 판매)에서만 판매가 증상으로 본다.
          // 판매가 먼저 처리된 회차의 판매가 불일치는 C-04가 아니므로 버그 번호를 붙이지 않는다 (추가 실패로 드러나게)
          const c04 = enhanceFirst ? 'C-04' : undefined;
          const sellBody = softOk<SellResult>(sell, `${r} 판매`);
          expect.soft(sellBody?.result.gold, tag(c04, `${r} 판매 result.gold (등급 ${grade})`)).toBe(P);
          if (enhanceFirst) {
            processed[order].enhanceFirst++;
          } else {
            softError(enhance, 'ITEM_NOT_FOUND', `${r} 강화`);
            processed[order].sellFirst++;
          }

          // 2. 최종 상태
          const after = await stateOf(api);
          const expectedGold = g0 - (enhanceFirst ? 1000 : 0) + P;
          expect.soft(after.gold, tag(c04, `${r} 최종 gold`)).toBe(expectedGold);
          expect.soft(after.inventory.some((i) => i.id === itemId), `${r} 아이템 ${itemId} 없음`).toBe(false);
          expect.soft(after.inventory, `${r} 인벤 0칸`).toHaveLength(0);

          // 3. 다시 강화 → 아이템이 다시 생기지 않음
          softError(await api.enhance(itemId), 'ITEM_NOT_FOUND', `${r} 판매 후 강화`);
        }
      } finally {
        // 결과 판정에 쓰지 않는 기록용 annotation (update-test-run.ts는 이 type을 보지 않는다)
        for (const order of Object.keys(processed) as SendOrder[]) {
          const { enhanceFirst, sellFirst } = processed[order];
          test.info().annotations.push({
            type: 'order-count',
            description: `${order} 전송 ${ROUNDS / 2}회: 강화 먼저 처리(둘 다 200) ${enhanceFirst}회, 판매 먼저 처리(강화 ITEM_NOT_FOUND) ${sellFirst}회`,
          });
        }
      }
    },
  );
});
