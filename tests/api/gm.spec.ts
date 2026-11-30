import { test, expect } from '../../fixtures';
import type { ApiResult, GameApi, Grade, SuccessBody } from '../../utils/game-api';
import { expectOk, expectStateUnchanged, must, pre, softError, softOk, stateOf } from '../../utils/checks';

/**
 * GM API 영역 테스트: reset·give(D-04)·seed(D-05)·set-pity(D-06).
 * 대상: tc/testcases.csv의 기능 GM · 검증 방식 API · 자동화 1차 대상 Y (GM 꺼진 서버 TC-GM-016·017은 gm-disabled.spec.ts, TC-GM-018은 수동).
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 * 여러 입력값을 하나의 TC에서 확인할 때는 expect.soft로 모든 값을 확인한다 (하나라도 다르면 Fail).
 *
 * test.fail() 테스트: 알려진 버그 증상(C-08 에러 코드, C-09 잘못된 시드 수용)만 메시지에 버그 번호를 붙이고,
 * 나머지 확인(거부 여부·상태 유지·경계 안쪽 값)은 버그 번호 없이 soft로 끝까지 실행한다.
 */

type GachaResult = { items: { id: number; grade: Grade }[] };

async function draw10(api: GameApi) {
  return (must(await api.gacha(10), 'POST /api/gacha {count:10}') as SuccessBody<GachaResult>).result.items;
}

// ---------- GD-GM-01 reset ----------

test('TC-GM-001 초기화', async ({ api }) => {
  must(await api.give({ gold: 5000, gems: 5000 }), 'give {gold:5000, gems:5000}');
  must(await api.gacha(10), 'POST /api/gacha {count:10}');
  must(await api.setPity(50), 'set-pity {count:50}');
  const changed = await stateOf(api);
  pre(changed.inventory.length === 10 && changed.pity === 50, '시작 상태와 다른 상태 기대');

  const res = await api.reset();
  expect(res.status, 'reset HTTP 상태').toBe(200);
  expect(await stateOf(api)).toEqual({ gold: 10000, gems: 3000, pity: 0, inventory: [] });
});

// ---------- GD-GM-02 give (D-04) ----------

test.describe('GD-GM-02 give', () => {
  test('TC-GM-003 재화 지급', async ({ api }) => {
    expectOk(await api.give({ gold: 500, gems: 200 }));
    const s = await stateOf(api);
    expect([s.gold, s.gems]).toEqual([10500, 3200]);
  });

  test('TC-GM-004 최대치 초과 지급', async ({ api }) => {
    must(await api.give({ gold: 99989000 }), 'give {gold:99989000}');
    pre((await stateOf(api)).gold === 99_999_000, '골드 99,999,000 기대');
    const res = await api.give({ gold: 5000, gems: 2000000 });
    expect(res.status, `HTTP 상태 (에러 없음) body: ${JSON.stringify(res.body)}`).toBe(200);
    const s = await stateOf(api);
    expect([s.gold, s.gems]).toEqual([99_999_999, 999_999]);
  });

  test.fail(
    'TC-GM-006 음수·잘못된 값 지급',
    { annotation: { type: 'C-08', description: 'C-08 재현 TC: 에러 코드가 INVALID_VALUE가 아님 (give → INVALID_PARAM)' } },
    async ({ api }) => {
      const before = await stateOf(api);
      const bad: Record<string, unknown>[] = [{ gold: -100 }, { gems: -1 }, { gold: 'abc' }, { gems: null }];
      for (const body of bad) {
        const label = `1: give ${JSON.stringify(body)}`;
        // 거부(400)는 기대대로, 에러 코드만 C-08
        softError(await api.give(body), 'INVALID_VALUE', label, { code: 'C-08' });
        const s = await stateOf(api);
        expect.soft([s.gold, s.gems], `${label} 후 재화 유지`).toEqual([10000, 3000]);
        await expectStateUnchanged(api, before, label);
      }
      const res = await api.give({});
      expect.soft(res.status, `2: give {} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(200);
      const s = await stateOf(api);
      expect.soft([s.gold, s.gems], '2: give {} 후 (생략 필드는 0)').toEqual([10000, 3000]);
    },
  );

  test.fail(
    'TC-GM-019 give 경계 (-1·0·1)',
    { annotation: { type: 'C-08', description: 'C-08 재현 TC: 에러 코드가 INVALID_VALUE가 아님 (give {gold:-1} → INVALID_PARAM)' } },
    async ({ api }) => {
      const before = await stateOf(api);
      softError(await api.give({ gold: -1 }), 'INVALID_VALUE', '1: give {gold:-1}', { code: 'C-08' });
      expect.soft((await stateOf(api)).gold, '1: gold 유지').toBe(10000);
      await expectStateUnchanged(api, before, '1:');

      softOk(await api.give({ gold: 0, gems: 0 }), '2: give {gold:0, gems:0}');
      let s = await stateOf(api);
      expect.soft([s.gold, s.gems], '2:').toEqual([10000, 3000]);

      softOk(await api.give({ gold: 1, gems: 1 }), '3: give {gold:1, gems:1}');
      s = await stateOf(api);
      expect.soft([s.gold, s.gems], '3:').toEqual([10001, 3001]);
    },
  );

  test('TC-GM-022 give 생략 필드는 0', async ({ api }) => {
    expectOk(await api.give({ gold: 500 }), '1: give {gold:500}');
    let s = await stateOf(api);
    expect.soft([s.gold, s.gems], '1:').toEqual([10500, 3000]);

    expectOk(await api.give({ gems: 200 }), '2: give {gems:200}');
    s = await stateOf(api);
    expect.soft([s.gold, s.gems], '2:').toEqual([10500, 3200]);

    expectOk(await api.give({}), '3: give {}');
    s = await stateOf(api);
    expect.soft([s.gold, s.gems], '3: (변화 없음)').toEqual([10500, 3200]);
  });
});

// ---------- GD-GM-03 seed (D-05) ----------

test.describe('GD-GM-03 seed', () => {
  test('TC-GM-007 같은 시드 같은 결과', async ({ api }) => {
    must(await api.seed(12345), 'seed {seed:12345}');
    const first = [await draw10(api), await draw10(api), await draw10(api)];
    must(await api.reset(), 'POST /api/gm/reset');
    must(await api.seed(12345), 'seed {seed:12345}');
    const second = [await draw10(api), await draw10(api), await draw10(api)];

    for (let i = 0; i < 3; i++) expect.soft(second[i], `X${i + 1}: id·grade 순서 일치`).toEqual(first[i]);
    expect(second[0][0].id, '첫 아이템 id (reset 후 1부터)').toBe(1);
  });

  test.fail(
    'TC-GM-010 잘못된 시드 값',
    { annotation: { type: 'C-08, C-09', description: 'C-08 에러 코드 INVALID_SEED / C-09 "abc"·-1·1.5를 받아들이고 기존 시드를 바꿈' } },
    async ({ api }) => {
      must(await api.seed(12345), 'seed {seed:12345}');
      const before = await stateOf(api);
      // 1. 잘못된 값. "abc"·-1·1.5는 받아들여지는 것 자체가 C-09, null·{}는 거부는 맞고 에러 코드만 C-08
      const bad: [string, () => Promise<ApiResult>, { status?: string; code?: string }][] = [
        ['"abc"', () => api.seed('abc'), { status: 'C-09' }],
        ['null', () => api.seed(null), { code: 'C-08' }],
        ['-1', () => api.seed(-1), { status: 'C-09' }],
        ['1.5', () => api.seed(1.5), { status: 'C-09' }],
        ['{}', () => api.post('/api/gm/seed', {}), { code: 'C-08' }],
      ];
      for (const [label, send, bugs] of bad) {
        softError(await send(), 'INVALID_VALUE', `1: seed ${label}`, bugs);
        await expectStateUnchanged(api, before, `1: seed ${label}`);
      }
      // 2. 잘못된 시드가 기존 시드 12345를 바꾸지 않음
      const x = await draw10(api);
      must(await api.reset(), 'POST /api/gm/reset');
      must(await api.seed(12345), 'seed {seed:12345}');
      const y = await draw10(api);
      expect.soft(x, 'C-09: 2: 두 10연의 id·grade 순서 일치').toEqual(y);
    },
  );

  test.fail(
    'TC-GM-020 seed 경계 (-1·0·1)',
    { annotation: { type: 'C-09', description: 'C-09 재현 TC: seed -1을 받아들임 (200)' } },
    async ({ api }) => {
      const before = await stateOf(api);
      softError(await api.seed(-1), 'INVALID_VALUE', '1: seed -1', { status: 'C-09' });
      await expectStateUnchanged(api, before, '1:');

      must(await api.reset(), 'POST /api/gm/reset');
      softOk(await api.seed(0), '2: seed 0');
      const x = await draw10(api);
      must(await api.reset(), 'POST /api/gm/reset');
      softOk(await api.seed(0), '2: seed 0 (두 번째)');
      const y = await draw10(api);
      expect.soft(y, '2: 두 10연의 id·grade 순서 일치 (0도 유효한 시드)').toEqual(x);

      must(await api.reset(), 'POST /api/gm/reset');
      softOk(await api.seed(1), '3: seed 1');
    },
  );
});

// ---------- GD-GM-04 set-pity (D-06) ----------

test.describe('GD-GM-04 set-pity', () => {
  test('TC-GM-011 천장 카운터 설정 0·79', async ({ api }) => {
    expectOk(await api.setPity(79), '1: set-pity 79');
    expect.soft((await stateOf(api)).pity, '1: pity').toBe(79);
    expectOk(await api.setPity(0), '2: set-pity 0');
    expect.soft((await stateOf(api)).pity, '2: pity').toBe(0);
  });

  test('TC-GM-021 set-pity 경계 안쪽 (1·78)', async ({ api }) => {
    expectOk(await api.setPity(1), '1: set-pity 1');
    expect.soft((await stateOf(api)).pity, '1: pity').toBe(1);
    expectOk(await api.setPity(78), '2: set-pity 78');
    expect.soft((await stateOf(api)).pity, '2: pity').toBe(78);
  });

  /** reset → set-pity {count:10} */
  async function pityTen(api: GameApi) {
    must(await api.setPity(10), 'set-pity {count:10}');
    const s = await stateOf(api);
    pre(s.pity === 10, 'pity 10 기대');
    return s;
  }

  /** set-pity 잘못된 값: 거부(400)는 기대대로, 에러 코드만 C-08. pity 10 유지와 state 전체 유지는 버그 번호 없이 확인 */
  async function rejectPity(api: GameApi, before: Awaited<ReturnType<typeof pityTen>>, label: string, send: () => Promise<ApiResult>) {
    softError(await send(), 'INVALID_VALUE', label, { code: 'C-08' });
    expect.soft((await stateOf(api)).pity, `${label} 후 pity 유지`).toBe(10);
    await expectStateUnchanged(api, before, label);
  }

  test.fail(
    'TC-GM-012 범위 초과 80',
    { annotation: { type: 'C-08', description: 'C-08 재현 TC: 에러 코드가 INVALID_VALUE가 아님 (set-pity → INVALID_PITY)' } },
    async ({ api }) => {
      const before = await pityTen(api);
      await rejectPity(api, before, 'set-pity 80', () => api.setPity(80));
    },
  );

  test.fail(
    'TC-GM-013 범위 미만 -1',
    { annotation: { type: 'C-08', description: 'C-08 재현 TC: 에러 코드가 INVALID_VALUE가 아님 (set-pity → INVALID_PITY)' } },
    async ({ api }) => {
      const before = await pityTen(api);
      await rejectPity(api, before, 'set-pity -1', () => api.setPity(-1));
    },
  );

  test.fail(
    'TC-GM-014 정수 아닌 값',
    { annotation: { type: 'C-08', description: 'C-08 재현 TC: 에러 코드가 INVALID_VALUE가 아님 (set-pity → INVALID_PITY)' } },
    async ({ api }) => {
      const before = await pityTen(api);
      await rejectPity(api, before, 'set-pity 1.5', () => api.setPity(1.5));
      await rejectPity(api, before, 'set-pity "10"', () => api.setPity('10'));
      await rejectPity(api, before, 'set-pity {}', () => api.post('/api/gm/set-pity', {}));
    },
  );
});

// ---------- GD-GM-05 GM 켜짐 ----------

test('TC-GM-015 GM 켜짐', async ({ api }) => {
  const calls: [string, () => Promise<ApiResult>][] = [
    ['reset', () => api.reset()],
    ['give {gold:100, gems:100}', () => api.give({ gold: 100, gems: 100 })],
    ['seed {seed:12345}', () => api.seed(12345)],
    ['set-pity {count:10}', () => api.setPity(10)],
  ];
  for (const [label, call] of calls) {
    const res = await call();
    expect.soft(res.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(200);
  }
});
