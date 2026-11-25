import { test, expect } from '../../fixtures';
import type { ApiResult, GameApi, GameState, Grade, SuccessBody } from '../../utils/game-api';
import { fillInventory } from '../../utils/preconditions';

/**
 * 뽑기(GACHA) 영역 API 테스트.
 * 대상: tc/testcases.csv의 기능 GACHA · 검증 방식 API · 자동화 1차 대상 Y (통계 TC는 5단계).
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 *
 * 시드를 고정한 TC는 기대결과의 어느 분기를 확인했는지 annotation "branch"로 남긴다 (결과 판정에 영향 없음).
 */

// ---------- 테스트 안의 작은 도구 (currency.spec.ts와 같음) ----------

/** 사전조건 단계 API 호출: 200이 아니면 "사전조건 실패"로 멈춘다 (Blocked로 반영) */
function must<T>(res: ApiResult<T>, what: string): T {
  if (res.status !== 200) {
    throw new Error(`사전조건 실패: ${what} → HTTP ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

/** 사전조건 값 확인: 다르면 "사전조건 실패"로 멈춘다 */
function pre(cond: boolean, message: string) {
  if (!cond) throw new Error(`사전조건 실패: ${message}`);
}

async function stateOf(api: GameApi): Promise<GameState> {
  return must(await api.state(), 'GET /api/state');
}

function expectOk<R>(res: ApiResult<SuccessBody<R> | { error: string }>, label = ''): SuccessBody<R> {
  expect(res.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(200);
  return res.body as SuccessBody<R>;
}

function expectError(res: ApiResult, code: string, label = '') {
  expect(res.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(400);
  expect(res.body, `${label} 에러 body`).toEqual({ error: code });
}

function branch(description: string) {
  test.info().annotations.push({ type: 'branch', description });
}

type GachaResult = { items: { id: number; grade: Grade }[] };

const grades = (b: SuccessBody<GachaResult>) => b.result.items.map((i) => i.grade);
const isAPlus = (g: Grade) => g === 'A' || g === 'S';
/** 마지막 S의 1부터 센 위치. 없으면 0 */
const lastSPos = (gs: Grade[]) => gs.lastIndexOf('S') + 1;

// ---------- GD-GACHA-01 비용 ----------

test.describe('GD-GACHA-01 뽑기 비용', () => {
  test('TC-GACHA-001 1회 뽑기 비용', async ({ api }) => {
    const before = await stateOf(api);
    const body = expectOk<GachaResult>(await api.gacha(1));
    const after = await stateOf(api);

    expect(before.gems - after.gems, '차감액').toBe(100);
    expect(after.gems).toBe(2900);
    expect(body.result.items, 'result.items 개수').toHaveLength(1);
    expect(after.inventory.length, '인벤 +1').toBe(before.inventory.length + 1);
    expect(after.gold, 'gold 변화 없음').toBe(before.gold);
  });

  test('TC-GACHA-002 10연 비용', async ({ api }) => {
    const before = await stateOf(api);
    const body = expectOk<GachaResult>(await api.gacha(10));
    const after = await stateOf(api);

    expect(before.gems - after.gems, '차감액').toBe(900);
    expect(after.gems).toBe(2100);
    expect(body.result.items, 'result.items 개수').toHaveLength(10);
    expect(after.inventory.length, '인벤 +10').toBe(before.inventory.length + 10);
  });

  test.fail(
    'TC-GACHA-003 10연 젬 정확히 900',
    { annotation: { type: 'C-02', description: 'C-02 재현 TC: 젬 = 10연 비용(900)이면 INSUFFICIENT_GEMS로 거부됨' } },
    async ({ api }) => {
      const before = await fillInventory(api, 33, 900);
      pre(before.gems === 900, `젬 900 기대, 실제 ${before.gems}`);
      const body = expectOk<GachaResult>(await api.gacha(10));
      expect(body.state.gems).toBe(0);
      expect(body.state.inventory, '인벤 칸 수').toHaveLength(43);
    },
  );

  test('TC-GACHA-004 10연 젬 899', async ({ api }) => {
    const before = await fillInventory(api, 33, 899);
    pre(before.gems === 899, `젬 899 기대, 실제 ${before.gems}`);
    expectError(await api.gacha(10), 'INSUFFICIENT_GEMS');
    const after = await stateOf(api);
    expect(after.gems, 'gems 유지').toBe(899);
    expect(after.inventory, '인벤 칸 수 유지').toHaveLength(33);
  });

  test('TC-GACHA-027 10연 젬 901', async ({ api }) => {
    const before = await fillInventory(api, 33, 901);
    pre(before.gems === 901, `젬 901 기대, 실제 ${before.gems}`);
    const body = expectOk<GachaResult>(await api.gacha(10));
    expect(body.state.gems).toBe(1);
    expect(before.gems - body.state.gems, '차감액').toBe(900);
    expect(body.state.inventory, '인벤 칸 수').toHaveLength(43);
  });
});

// ---------- GD-GACHA-03 10연 보장 ----------

test.describe('GD-GACHA-03 10연 보장', () => {
  test.fail(
    'TC-GACHA-011 천장 S가 10번째면 그대로 S',
    { annotation: { type: 'C-05', description: 'C-05 재현 TC: 1~9번째에 A 이상이 없으면 10연 보장 교체가 천장 S를 A로 바꿈 (pity는 0으로 초기화)' } },
    async ({ api }) => {
      must(await api.setPity(70), 'set-pity {count:70}');
      must(await api.seed(12346), 'seed {seed:12346}');

      const body = expectOk<GachaResult>(await api.gacha(10));
      const gs = grades(body);
      // seed 12346은 1~9번째에 A 이상이 없어 보장 교체 조건을 항상 만족하도록 고른 시드.
      // 조건이 깨지면 TC 의도(교체 조건에서 천장 S 유지)를 확인할 수 없으므로 Pass가 아니라 사전조건 실패로 멈춘다
      pre(!gs.slice(0, 9).some(isAPlus), `seed 12346의 1~9번째에 A 이상이 있음 (${gs.join('')}). 보장 교체 조건이 아님`);
      branch(`결과 ${gs.join('')}: 1~9번째 A 이상 없음 (보장 교체 조건 만족)`);

      expect(gs[9], 'result.items[9].grade (A로 바뀌지 않음)').toBe('S');
      expect((await stateOf(api)).pity, 'state.pity').toBe(0);
    },
  );

  test('TC-GACHA-033 10연 보장 교체 (천장 무관)', async ({ api }) => {
    must(await api.seed(12346), 'seed {seed:12346}');
    pre((await stateOf(api)).pity === 0, 'pity 0 기대');

    const body = expectOk<GachaResult>(await api.gacha(10));
    const gs = grades(body);
    pre(!gs.slice(0, 9).some(isAPlus), `seed 12346의 1~9번째에 A 이상이 있음 (${gs.join('')}). 보장 교체 조건이 아님`);
    branch(`결과 ${gs.join('')}: 1~9번째 A 이상 없음 (보장 교체 조건 만족)`);

    expect(['A', 'S'], `result.items[9].grade (${gs[9]})는 A 또는 S`).toContain(gs[9]);
    expect((await stateOf(api)).pity, 'state.pity').toBe(gs[9] === 'S' ? 0 : 10);
  });
});

// ---------- GD-GACHA-04 천장 ----------

test.describe('GD-GACHA-04 천장', () => {
  test('TC-GACHA-013 천장 80회째 S 확정', async ({ api }) => {
    must(await api.setPity(79), 'set-pity {count:79}');
    const body = expectOk<GachaResult>(await api.gacha(1));
    expect(body.result.items[0].grade).toBe('S');
    expect((await stateOf(api)).pity).toBe(0);
  });

  test('TC-GACHA-014 10연도 1회씩 셈', async ({ api }) => {
    must(await api.seed(12345), 'seed {seed:12345}');
    const body = expectOk<GachaResult>(await api.gacha(10));
    const gs = grades(body);
    const pos = lastSPos(gs);
    branch(`결과 ${gs.join('')}: ${pos ? `마지막 S ${pos}번째` : 'S 없음'}`);

    expect((await stateOf(api)).pity, `state.pity (결과 ${gs.join('')})`).toBe(pos ? 10 - pos : 10);
  });

  test('TC-GACHA-015 79→80 전환', async ({ api }) => {
    must(await api.setPity(78), 'set-pity {count:78}');
    must(await api.seed(12345), 'seed {seed:12345}');

    const a = expectOk<GachaResult>(await api.gacha(1), 'A');
    const b = expectOk<GachaResult>(await api.gacha(1), 'B');
    const ga = a.result.items[0].grade;
    const gb = b.result.items[0].grade;
    branch(`A=${ga}, B=${gb}: ${ga === 'S' ? 'A가 S인 분기' : 'A가 S가 아닌 분기 (79→80 전환)'}`);

    if (ga !== 'S') {
      expect(a.state.pity, 'A.state.pity').toBe(79);
      expect(gb, 'B 등급 (80회째)').toBe('S');
      expect(b.state.pity, 'B.state.pity').toBe(0);
    } else {
      expect(a.state.pity, 'A.state.pity').toBe(0);
      expect(b.state.pity, 'B.state.pity').toBe(gb === 'S' ? 0 : 1);
    }
  });

  test('TC-GACHA-017 10연 도중 천장 후 다시 셈', async ({ api }) => {
    must(await api.setPity(75), 'set-pity {count:75}');
    must(await api.seed(12345), 'seed {seed:12345}');

    const body = expectOk<GachaResult>(await api.gacha(10));
    const gs = grades(body);
    const pos = lastSPos(gs);
    branch(`결과 ${gs.join('')}: 마지막 S ${pos}번째`);

    expect(gs[4], 'result.items[4].grade (80회째)').toBe('S');
    expect((await stateOf(api)).pity, `state.pity (결과 ${gs.join('')})`).toBe(10 - pos);
  });

  test('TC-GACHA-019 실패한 뽑기는 천장을 소모하지 않음', async ({ api }) => {
    const s = await fillInventory(api, 33, 99);
    pre(s.gems === 99, `젬 99 기대, 실제 ${s.gems}`);
    must(await api.setPity(79), 'set-pity {count:79}');

    // 1. 젬 부족 → 실패, pity 유지
    expectError(await api.gacha(1), 'INSUFFICIENT_GEMS', '스텝 1');
    expect((await stateOf(api)).pity, '스텝 1 후 pity 유지').toBe(79);

    // 2. give {gems:2} → 젬 101 (C-02 회피 경로)
    must(await api.give({ gems: 2 }), 'give {gems:2}');

    // 3. 다시 뽑기 → 천장 S
    const body = expectOk<GachaResult>(await api.gacha(1), '스텝 3');
    expect(body.result.items[0].grade, '스텝 3 등급').toBe('S');
    expect(body.state.pity, '스텝 3 후 pity').toBe(0);
  });

  test('TC-GACHA-029 10연 천장 범위 밖 (pity 69)', async ({ api }) => {
    must(await api.setPity(69), 'set-pity {count:69}');
    must(await api.seed(12345), 'seed {seed:12345}');

    const body = expectOk<GachaResult>(await api.gacha(10));
    const gs = grades(body);
    const pos = lastSPos(gs);
    branch(`결과 ${gs.join('')}: ${pos ? `마지막 S ${pos}번째` : 'S 없음 (10번째는 79회째라 확정 아님)'}`);

    expect((await stateOf(api)).pity, `state.pity (결과 ${gs.join('')})`).toBe(pos ? 10 - pos : 79);
  });
});
