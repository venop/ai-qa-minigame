import { test, expect } from '../../fixtures';
import type { GameApi, Grade, SuccessBody } from '../../utils/game-api';
import { expectError, expectOk, expectStateUnchanged, failStep, must, pre, stateOf } from '../../utils/checks';
import { enhanceCost, enhanceToLevel, setGoldExact } from '../../utils/preconditions';

/**
 * 강화(ENH) 영역 API 테스트.
 * 대상: tc/testcases.csv의 기능 ENH · 검증 방식 API · 자동화 1차 대상 Y (통계 TC는 5단계).
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 *
 * 강화 성공·실패는 시드로 고정한다 (시드를 고정하면 뽑기·강화 결과가 모두 결정됨, give·GET은 영향 없음).
 * TC 스텝의 "~가 나올 때까지 반복"은 TC에 정해 둔 절차라 재시도(retry)가 아니다.
 * 실제 시도 횟수와 확인한 분기는 annotation "branch"로 남긴다 (결과 판정에 영향 없음).
 */

type GachaResult = { items: { id: number; grade: Grade }[] };
type EnhanceResult = { success: boolean; level: number };

function branch(description: string) {
  test.info().annotations.push({ type: 'branch', description });
}

async function drawOne(api: GameApi): Promise<number> {
  const body = must(await api.gacha(1), 'POST /api/gacha {count:1}') as SuccessBody<GachaResult>;
  return body.result.items[0].id;
}

/** reset 직후 → give {gold:99989999}(골드 99,999,999) → seed → 1회 뽑기 → level까지 강화 */
async function itemAtLevel(api: GameApi, seed: number, level: number): Promise<number> {
  must(await api.give({ gold: 99989999 }), 'give {gold:99989999}');
  must(await api.seed(seed), `seed {seed:${seed}}`);
  const id = await drawOne(api);
  await enhanceToLevel(api, id, level);
  return id;
}

const levelOf = async (api: GameApi, id: number) => (await stateOf(api)).inventory.find((i) => i.id === id)?.level;

// ---------- GD-ENH-01 단계 ----------

test.describe('GD-ENH-01 강화 단계', () => {
  test('TC-ENH-001 강화 결과와 단계', async ({ api }) => {
    must(await api.seed(12345), 'seed {seed:12345}');
    const id = await drawOne(api);

    const body = expectOk<EnhanceResult>(await api.enhance(id));
    branch(`seed 12345: ${body.result.success ? '성공' : '실패'} 분기 (→+${body.result.level})`);
    expect(body.result.level, `result.level (success=${body.result.success})`).toBe(body.result.success ? 1 : 0);
    expect(await levelOf(api, id), 'state level = result.level').toBe(body.result.level);
  });

  test('TC-ENH-002 +9 → +10 성공', async ({ api }) => {
    const id = await itemAtLevel(api, 12345, 9);

    // +9에서 성공할 때까지 반복. 실패로 +8이 되면 다시 +9까지 (TC 절차)
    // 반복은 확인 대상(스텝) → 한도를 넘으면 Fail. 실패 뒤 +9 재준비는 사전조건 → 실패하면 Blocked
    const LIMIT = 50;
    let attempts = 0;
    let body: SuccessBody<EnhanceResult> | undefined;
    for (;;) {
      if (attempts >= LIMIT) failStep(`+9 강화 ${LIMIT}회 동안 성공 없음`);
      body = expectOk<EnhanceResult>(await api.enhance(id), `+9 강화 ${attempts + 1}회째`);
      attempts++;
      if (body.result.success) break;
      await enhanceToLevel(api, id, 9);
    }
    branch(`seed 12345: +9 강화 ${attempts}회째 성공`);

    expect(body!.result.level, 'result.level').toBe(10);
    expect(await levelOf(api, id), 'state level').toBe(10);
  });

  test('TC-ENH-003 +10 강화 거부', async ({ api }) => {
    const id = await itemAtLevel(api, 12345, 10);
    const before = await stateOf(api);

    expectError(await api.enhance(id), 'MAX_LEVEL');
    const after = await stateOf(api);
    expect(after.gold, 'gold 변화 없음').toBe(before.gold);
    expect(after.inventory.find((i) => i.id === id)?.level, 'level 10 유지').toBe(10);
    await expectStateUnchanged(api, before);
  });

  test('TC-ENH-014 +10 강화 시 골드 0이어도 MAX_LEVEL 우선', async ({ api }) => {
    must(await api.seed(12345), 'seed {seed:12345}');
    const id = await drawOne(api);
    // 모자란 만큼만 지급하며 +10까지 (enhanceToLevel 방식) → 마지막 강화 뒤 gold 0
    await enhanceToLevel(api, id, 10);
    const before = await stateOf(api);
    pre(before.gold === 0, `gold 0 기대, 실제 ${before.gold}`);
    pre(before.inventory.find((i) => i.id === id)?.level === 10, 'level 10 기대');

    // D-01: 아이템 상태(MAX_LEVEL)가 재화(INSUFFICIENT_GOLD)보다 먼저
    expectError(await api.enhance(id), 'MAX_LEVEL', '2: (INSUFFICIENT_GOLD가 아님)');
    expect(await stateOf(api), '3: 행동 전후 state 완전 일치').toEqual(before);
  });
});

// ---------- GD-ENH-02 비용 ----------

test.describe('GD-ENH-02 강화 비용', () => {
  test('TC-ENH-004 +0 강화 비용', async ({ api }) => {
    must(await api.seed(12390), 'seed {seed:12390}');
    const id = await drawOne(api);
    const before = await stateOf(api);

    const body = expectOk<EnhanceResult>(await api.enhance(id));
    // seed 12390은 +0 첫 강화가 실패하는 시드 (실패 분기 비용 확인용). 성공이 나오면 TC 의도를 확인할 수 없으므로 멈춘다
    pre(!body.result.success, 'seed 12390의 +0 첫 강화가 성공함 (실패 분기 아님)');
    branch('seed 12390: +0 실패 분기');
    const after = await stateOf(api);
    expect(before.gold - after.gold, '차감액 (실패 분기)').toBe(1000);
  });

  test('TC-ENH-005 단계별 비용 +0~+9', async ({ api }) => {
    must(await api.give({ gold: 99989999 }), 'give {gold:99989999}');
    must(await api.seed(12345), 'seed {seed:12345}');
    const id = await drawOne(api);

    let { gold } = await stateOf(api);
    let level = 0;
    let n = 0;
    const ok = new Set<number>();
    const ng = new Set<number>();
    while (level < 10) {
      // 반복은 확인 대상(스텝) → 한도를 넘으면 Fail
      if (n >= 400) failStep(`400회 강화해도 +10 도달 못함 (현재 +${level})`);
      const body = expectOk<EnhanceResult>(await api.enhance(id), `${n + 1}회째 (+${level})`);
      n++;
      (body.result.success ? ok : ng).add(level);
      expect(gold - body.state.gold, `${n}회째 +${level} ${body.result.success ? '성공' : '실패'} 차감액`).toBe(enhanceCost(level));
      gold = body.state.gold;
      level = body.result.level;
    }
    branch(`seed 12345: ${n}회. 성공 비용 확인 +${[...ok].sort().join(',+')} / 실패 비용 확인 +${[...ng].sort().join(',+')}`);
  });

  test('TC-ENH-006 실패해도 비용 차감', async ({ api }) => {
    const id = await itemAtLevel(api, 12354, 9);
    const before = await stateOf(api);

    const body = expectOk<EnhanceResult>(await api.enhance(id));
    // seed 12354는 +9 첫 시도가 실패하는 시드. 성공(+10)하면 시드가 고정이라 "사전조건부터 다시"도 같은 결과 → 멈춘다
    pre(!body.result.success, 'seed 12354의 +9 첫 시도가 성공함 (실패 분기 아님)');
    branch(`seed 12354: +9 첫 시도 실패 (→+${body.result.level})`);
    expect(before.gold - body.state.gold, '실패 응답 차감액').toBe(10000);
  });

  /** seed 12345 → 1회 ×2 (X, Y) → X +9 (모자란 만큼만 지급) → Y로 골드 0까지 소진 → give {gold} */
  async function xAtNineWithGold(api: GameApi, gold: number) {
    must(await api.seed(12345), 'seed {seed:12345}');
    const x = await drawOne(api);
    const y = await drawOne(api);
    await enhanceToLevel(api, x, 9);
    await setGoldExact(api, 0, y);
    must(await api.give({ gold }), `give {gold:${gold}}`);
    const s = await stateOf(api);
    pre(s.gold === gold, `골드 ${gold} 기대, 실제 ${s.gold}`);
    pre(s.inventory.find((i) => i.id === x)?.level === 9, 'X +9 기대');
    return { x, before: s };
  }

  test('TC-ENH-016 +9 골드 비용-1 (9,999)', async ({ api }) => {
    const { x, before } = await xAtNineWithGold(api, 9999);
    expectError(await api.enhance(x), 'INSUFFICIENT_GOLD');
    const after = await stateOf(api);
    expect(after.gold, 'gold 유지').toBe(9999);
    expect(after.inventory.find((i) => i.id === x)?.level, 'X level 9 유지').toBe(9);
    await expectStateUnchanged(api, before);
  });

  test('TC-ENH-017 +9 골드 정확히 비용 (10,000)', async ({ api }) => {
    const { x, before } = await xAtNineWithGold(api, 10000);
    const body = expectOk<EnhanceResult>(await api.enhance(x));
    branch(`seed 12345: ${body.result.success ? '성공' : '실패'} 분기 (→+${body.result.level})`);
    expect(body.state.gold, 'gold (음수 아님)').toBe(0);
    expect(before.gold - body.state.gold, '차감액').toBe(10000);
    expect(body.result.level, `result.level (success=${body.result.success})`).toBe(body.result.success ? 10 : 8);
  });
});

// ---------- GD-ENH-04 실패 시 단계 변화 ----------

/**
 * level에서 실패가 나올 때까지 강화. 성공하면 TC 절차대로 새 아이템을 level까지 다시 준비(renew=true) 하거나 계속(renew=false).
 * 시드로 첫 시도가 실패하도록 골라 두었으므로 보통 1회에 끝난다.
 * 반복은 확인 대상(스텝)이라 한도를 넘으면 Fail. 새 아이템을 level까지 다시 준비하는 부분은 사전조건이라 실패하면 Blocked.
 */
async function enhanceUntilFail(api: GameApi, seed: number, level: number, renew: boolean) {
  let id = await itemAtLevel(api, seed, level);
  for (let attempt = 1; attempt <= 30; attempt++) {
    const body = expectOk<EnhanceResult>(await api.enhance(id), `+${level} 강화 ${attempt}회째`);
    if (!body.result.success) {
      branch(`seed ${seed}: +${level} 강화 ${attempt}회째 실패 (→+${body.result.level})`);
      return { id, body };
    }
    if (renew) {
      id = await drawOne(api);
      await enhanceToLevel(api, id, level);
    } else {
      await enhanceToLevel(api, id, level);
    }
  }
  return failStep(`+${level}에서 30회 동안 실패가 나오지 않음`);
}

test.describe('GD-ENH-04 실패 시 단계 변화', () => {
  test('TC-ENH-010 +0 실패 시 유지', async ({ api }) => {
    must(await api.give({ gold: 99989999 }), 'give {gold:99989999}');
    must(await api.seed(12345), 'seed {seed:12345}');

    // +0 아이템 강화, 성공하면 새 아이템을 뽑아 실패가 나올 때까지 반복 (TC 절차)
    let fail: { id: number; body: SuccessBody<EnhanceResult> } | undefined;
    let items = 0;
    while (!fail) {
      // 반복은 확인 대상(스텝) → 한도(젬 3,000으로 뽑을 수 있는 29개)를 넘으면 Fail
      if (items >= 29) failStep('1회 뽑기 29개 동안 +0 실패가 나오지 않음');
      const id = await drawOne(api);
      items++;
      const body = expectOk<EnhanceResult>(await api.enhance(id), `${items}번째 아이템 +0 강화`);
      if (!body.result.success) fail = { id, body };
    }
    branch(`seed 12345: ${items}번째 아이템에서 +0 실패`);
    expect(fail.body.result.level, 'result.level').toBe(0);
    expect(await levelOf(api, fail.id), 'state level').toBe(0);
  });

  test('TC-ENH-011 +6 실패 시 유지', async ({ api }) => {
    const { id, body } = await enhanceUntilFail(api, 12345, 6, true);
    expect(body.result.level, 'result.level').toBe(6);
    expect(await levelOf(api, id), 'state level').toBe(6);
  });

  test.fail(
    'TC-ENH-012 +7 실패 시 하락',
    { annotation: { type: 'C-07', description: 'C-07 재현 TC: +7에서 강화에 실패해도 단계가 떨어지지 않음 (+7 유지, 기대 +6)' } },
    async ({ api }) => {
      const { id, body } = await enhanceUntilFail(api, 12345, 7, false);
      expect.soft(body.result.level, 'C-07: result.level').toBe(6);
      expect.soft(await levelOf(api, id), 'C-07: state level').toBe(6);
    },
  );

  test('TC-ENH-019 +8 실패 시 하락', async ({ api }) => {
    const { id, body } = await enhanceUntilFail(api, 12345, 8, true);
    expect(body.result.level, 'result.level').toBe(7);
    expect(await levelOf(api, id), 'state level').toBe(7);
  });
});
