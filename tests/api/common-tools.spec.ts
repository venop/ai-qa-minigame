import { test, expect } from '../../fixtures';
import {
  enhanceToLevel,
  fillInventory,
  makeGemsZeroInventory33,
  makeGoldZeroInventory10,
  makeInventory50,
  obtainItemOfGrade,
  setGoldExact,
} from '../../utils/preconditions';

/**
 * 공통 도구 동작 확인용 (TC 아님, TC ID 없음).
 * 사전조건 함수가 TC에 적힌 상태를 실제로 만드는지만 본다.
 */
test.describe('공통 도구 확인', () => {
  test('fixture가 시작 전에 reset한다', async ({ api }) => {
    const res = await api.state();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ gold: 10000, gems: 3000, pity: 0, inventory: [] });
  });

  test('GameApi는 에러 응답도 상태 코드와 body를 그대로 돌려준다', async ({ api }) => {
    const res = await api.gacha(3);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'INVALID_COUNT' });
  });

  test.fixme(
    '젬 0·인벤 33칸',
    { annotation: { type: 'fixme', description: 'BLOCKED: C-02 (사전조건을 만들 수 없음)' } },
    async ({ api }) => {
      const s = await makeGemsZeroInventory33(api);
      expect(s.gems).toBe(0);
      expect(s.inventory).toHaveLength(33);
    },
  );

  test('젬 N·인벤 33칸 (give 먼저, C-02 회피 경로)', async ({ api }) => {
    for (const gems of [99, 100, 899, 900, 1000]) {
      await api.reset();
      const s = await fillInventory(api, 33, gems);
      expect(s.gems, `give ${gems} 먼저`).toBe(gems);
      expect(s.inventory).toHaveLength(33);
    }
  });

  test('골드 0·젬 2,100·인벤 10칸', async ({ api }) => {
    const s = await makeGoldZeroInventory10(api);
    expect(s.gold).toBe(0);
    expect(s.gems).toBe(2100);
    expect(s.inventory).toHaveLength(10);
  });

  test('인벤 50칸', async ({ api }) => {
    const s = await makeInventory50(api);
    expect(s.inventory).toHaveLength(50);
    expect(s.gems).toBe(500);
  });

  for (const grade of ['C', 'B', 'A', 'S'] as const) {
    test(`${grade}등급 아이템 확보`, async ({ api }) => {
      const { item } = await obtainItemOfGrade(api, grade);
      expect(item.grade).toBe(grade);
      const s = (await api.state()).body;
      expect(s.inventory.some((i) => i.id === item.id)).toBe(true);
    });
  }

  test('지정 단계까지 강화 (+10, 골드 부족분만 지급)', async ({ api }) => {
    const { item } = await obtainItemOfGrade(api, 'C');
    const r = await enhanceToLevel(api, item.id, 10);
    expect(r.item.level).toBe(10);
  });

  test('골드를 정확한 값으로 맞추기 (늘리기·줄이기)', async ({ api }) => {
    expect((await setGoldExact(api, 999)).gold).toBe(999); // 10,000 → 999 (강화로 소진 후 지급)
    expect((await setGoldExact(api, 0)).gold).toBe(0); // 999 → 0 (부족분 지급 후 강화로 소진)
    expect((await setGoldExact(api, 99_999_899)).gold).toBe(99_999_899); // 0 → 99,999,899 (지급)
  });
});
