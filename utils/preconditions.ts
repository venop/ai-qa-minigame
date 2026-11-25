import { test } from '@playwright/test';
import type { ApiResult, GameApi, GameState, Grade, Item } from './game-api';

/**
 * TC 사전조건에 반복해서 나오는 상태를 만드는 함수들.
 *
 * - 테스트 대상 동작의 판단은 하지 않는다. 사전조건을 만들지 못하면 Error를 던져 테스트를 멈춘다
 *   (기대값 실패가 아니라 "사전조건 실패"로 구분되도록).
 * - 시드 변경·골드 재지급처럼 상황에 따라 다르게 진행한 부분은 test.info().annotations에 남긴다.
 */

export const MAX_GOLD = 99_999_999;
export const MAX_INVENTORY = 50;
export const MAX_LEVEL = 10;
export const DEFAULT_SEED = 12345;

/** 강화 비용: 1,000 × (현재 단계 + 1) (GD-ENH-02) */
export const enhanceCost = (level: number) => 1000 * (level + 1);

function annotate(type: string, description: string) {
  try {
    test.info().annotations.push({ type, description });
  } catch {
    // 테스트 밖(전역 setup 등)에서 부르면 기록하지 않는다
  }
}

/** 응답이 200이 아니면 사전조건 실패로 멈춘다 */
function ok<T>(res: ApiResult<T>, what: string): T {
  if (res.status !== 200) {
    throw new Error(`사전조건 실패: ${what} → HTTP ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

async function getState(api: GameApi): Promise<GameState> {
  return ok(await api.state(), 'GET /api/state');
}

/**
 * 인벤토리를 count칸 채운다. 10연(count/10회) → 1회(count%10회) 순서로 뽑는다.
 * extraGems를 먼저 지급한다 (TC 사전조건의 give {gems:2000}).
 *
 * @param count     채울 인벤 칸 수
 * @param extraGems 뽑기 전에 **추가로 지급할** 젬 (최종 젬이 아님).
 *                  최종 젬 = 3,000 + extraGems − 900 × ⌊count/10⌋ − 100 × (count % 10)
 *                  예) fillInventory(api, 33, 100) → 최종 젬 100 (3,000 + 100 − 2,700 − 300)
 * 시작 상태는 reset 직후(인벤 0칸)여야 한다.
 *
 * 예) fillInventory(api, 50, 2000) → 인벤 50칸, 젬 500
 *     fillInventory(api, 49, 2000) → 인벤 49칸, 젬 500
 *     fillInventory(api, 33, 0)    → 인벤 33칸, 젬 0
 */
export async function fillInventory(api: GameApi, count: number, extraGems = 0): Promise<GameState> {
  const before = await getState(api);
  if (before.inventory.length !== 0) {
    throw new Error(`사전조건 실패: fillInventory는 빈 인벤토리에서 시작해야 함 (현재 ${before.inventory.length}칸)`);
  }
  if (extraGems > 0) ok(await api.give({ gems: extraGems }), `give {gems:${extraGems}}`);
  for (let i = 0; i < Math.floor(count / 10); i++) ok(await api.gacha(10), 'POST /api/gacha {count:10}');
  for (let i = 0; i < count % 10; i++) ok(await api.gacha(1), 'POST /api/gacha {count:1}');

  const after = await getState(api);
  if (after.inventory.length !== count) {
    throw new Error(`사전조건 실패: 인벤 ${count}칸 기대, 실제 ${after.inventory.length}칸`);
  }
  return after;
}

/**
 * reset → 10연 ×1 → 인벤 아이템 10개에 각각 강화 1회 : 골드 0, 젬 2,100, 인벤 10칸
 * (모두 +0이라 1회 비용 1,000 × 10 = 10,000. 강화 성공·실패와 관계없이 골드는 0. 아이템 단계는 +0 또는 +1)
 * 시작 상태는 reset 직후여야 한다.
 */
export async function makeGoldZeroInventory10(api: GameApi): Promise<GameState> {
  const before = await getState(api);
  if (before.gold !== 10000 || before.gems !== 3000 || before.inventory.length !== 0) {
    throw new Error(`사전조건 실패: makeGoldZeroInventory10은 reset 직후에서 시작해야 함 (${JSON.stringify(before)})`);
  }
  const drawn = ok(await api.gacha(10), 'POST /api/gacha {count:10}') as any;
  for (const { id } of drawn.result.items as { id: number }[]) {
    ok(await api.enhance(id), `POST /api/enhance {itemId:${id}}`);
  }
  const after = await getState(api);
  if (after.gold !== 0 || after.gems !== 2100 || after.inventory.length !== 10) {
    throw new Error(`사전조건 실패: 골드 0·젬 2,100·인벤 10칸 기대, 실제 골드 ${after.gold}·젬 ${after.gems}·인벤 ${after.inventory.length}칸`);
  }
  return after;
}

/**
 * reset → 10연 ×3 → 1회 ×3 : 젬 0, 인벤 33칸
 * 주의: C-02(젬이 비용과 같으면 뽑기 거부) 때문에 현재 서버에서는 마지막 1회가 실패해 만들 수 없다.
 * 젬 0이 아닌 값(예: 99, 899)이 필요하면 fillInventory(api, 33, 젬값)으로 give를 먼저 해서 만든다.
 */
export async function makeGemsZeroInventory33(api: GameApi): Promise<GameState> {
  const state = await fillInventory(api, 33, 0);
  if (state.gems !== 0) throw new Error(`사전조건 실패: 젬 0 기대, 실제 ${state.gems}`);
  return state;
}

/** reset → give {gems:2000} → 10연 ×5 : 인벤 50칸, 젬 500 */
export async function makeInventory50(api: GameApi): Promise<GameState> {
  const state = await fillInventory(api, MAX_INVENTORY, 2000);
  if (state.gems !== 500) throw new Error(`사전조건 실패: 젬 500 기대, 실제 ${state.gems}`);
  return state;
}

export interface ObtainedItem {
  item: Item;
  /** 사용한 시드 (S를 천장으로 얻었으면 null) */
  seed: number | null;
  /** 그때 뽑은 결과 전체 (같은 10연에서 다른 등급도 쓰려는 경우) */
  drawn: { id: number; grade: Grade }[];
}

/**
 * 지정 등급 아이템 1개를 확보한다.
 *
 * - C/B/A: seed → 10연 → 해당 등급 첫 아이템. 없으면 reset 후 다음 시드로 다시 시도하고
 *   annotations에 바뀐 시드를 남긴다. 다시 시도할 때 reset하므로 사전조건의 맨 앞(reset 직후)에서 부른다.
 * - S: set-pity {count:79} → 1회 뽑기 (천장). 끝나면 pity는 0.
 */
export async function obtainItemOfGrade(
  api: GameApi,
  grade: Grade,
  seeds: number[] = [DEFAULT_SEED, ...Array.from({ length: 19 }, (_, i) => DEFAULT_SEED + i + 1)],
): Promise<ObtainedItem> {
  if (grade === 'S') {
    ok(await api.setPity(79), 'set-pity {count:79}');
    const body = ok(await api.gacha(1), 'POST /api/gacha {count:1}') as any;
    const drawn = body.result.items;
    if (drawn[0]?.grade !== 'S') throw new Error(`사전조건 실패: 천장 뽑기에서 S 기대, 실제 ${JSON.stringify(drawn)}`);
    const item = body.state.inventory.find((i: Item) => i.id === drawn[0].id);
    return { item, seed: null, drawn };
  }

  for (let n = 0; n < seeds.length; n++) {
    const seed = seeds[n];
    if (n > 0) ok(await api.reset(), 'POST /api/gm/reset (시드 변경 재시도)');
    ok(await api.seed(seed), `seed {seed:${seed}}`);
    const body = ok(await api.gacha(10), 'POST /api/gacha {count:10}') as any;
    const drawn = body.result.items as { id: number; grade: Grade }[];
    const hit = drawn.find((d) => d.grade === grade);
    if (hit) {
      if (n > 0) {
        // TC 사전조건에 정해 둔 절차라 실패 후 재시도("retry")가 아니다. 결과 판정에 쓰지 않는다
        annotate('seed-change', `${grade}등급 확보: 시드 ${seeds.slice(0, n).join(', ')}에서 없어 시드 ${seed}로 변경 (reset 후 재시도)`);
      }
      const item = body.state.inventory.find((i: Item) => i.id === hit.id);
      return { item, seed, drawn };
    }
  }
  throw new Error(`사전조건 실패: 시드 ${seeds.join(', ')}의 10연에서 ${grade}등급이 나오지 않음`);
}

export interface EnhanceSummary {
  item: Item;
  attempts: number;
  /** 골드 부족으로 give를 부른 횟수와 총액 */
  topUps: number;
  toppedUpGold: number;
}

/**
 * 아이템을 targetLevel까지 강화한다.
 * 강화 전 gold < 비용이면 give {gold: 비용 - gold}로 모자란 만큼만 지급한다 (TC-ENH-014 방식).
 * +7 이상 실패 시 하락하므로 시도 횟수는 랜덤이다. maxAttempts를 넘으면 멈춘다.
 * 시도·재지급 내역은 annotations에 남긴다.
 */
export async function enhanceToLevel(
  api: GameApi,
  itemId: number,
  targetLevel: number,
  maxAttempts = 1000,
): Promise<EnhanceSummary> {
  if (!Number.isInteger(targetLevel) || targetLevel < 0 || targetLevel > MAX_LEVEL) {
    throw new Error(`사전조건 실패: targetLevel은 0~${MAX_LEVEL} 정수여야 함 (${targetLevel})`);
  }
  let attempts = 0;
  let topUps = 0;
  let toppedUpGold = 0;

  for (;;) {
    const state = await getState(api);
    const item = state.inventory.find((i) => i.id === itemId);
    if (!item) throw new Error(`사전조건 실패: 아이템 ${itemId}가 인벤토리에 없음`);
    if (item.level === targetLevel) {
      annotate('precondition', `아이템 ${itemId} +${targetLevel} 강화: 시도 ${attempts}회, 골드 재지급 ${topUps}회(총 ${toppedUpGold})`);
      return { item, attempts, topUps, toppedUpGold };
    }
    if (item.level > targetLevel) {
      throw new Error(`사전조건 실패: 아이템 ${itemId}가 이미 +${item.level} (목표 +${targetLevel})`);
    }
    if (attempts >= maxAttempts) {
      throw new Error(`사전조건 실패: ${maxAttempts}회 강화해도 +${targetLevel} 도달 못함 (현재 +${item.level})`);
    }
    const cost = enhanceCost(item.level);
    if (state.gold < cost) {
      const need = cost - state.gold;
      ok(await api.give({ gold: need }), `give {gold:${need}}`);
      topUps++;
      toppedUpGold += need;
    }
    ok(await api.enhance(itemId), `POST /api/enhance {itemId:${itemId}}`);
    attempts++;
  }
}

/**
 * 골드를 정확히 target으로 맞춘다.
 * - 현재 ≤ target: give {gold: target - 현재}
 * - 현재 > target: 강화로 골드를 0까지 쓴 뒤 give {gold: target}.
 *   비용보다 골드가 적으면 모자란 만큼 give 후 강화해서 0을 만든다.
 *   강화에는 drainItemId(없으면 +10 미만 인벤 아이템, 그것도 없으면 1회 뽑기로 새 아이템)를 쓴다.
 *   → 아이템 단계·젬·인벤·pity가 바뀔 수 있으므로 annotations에 남긴다.
 *   현재 골드가 크면 강화 호출이 많아진다 (+10 기준 1회 1만 골드).
 */
export async function setGoldExact(
  api: GameApi,
  target: number,
  drainItemId?: number,
  maxEnhances = 200,
): Promise<GameState> {
  if (!Number.isInteger(target) || target < 0 || target > MAX_GOLD) {
    throw new Error(`사전조건 실패: target은 0~${MAX_GOLD} 정수여야 함 (${target})`);
  }
  let state = await getState(api);

  if (state.gold > target) {
    let enhances = 0;
    let drawnNew = false;
    while (state.gold > 0) {
      if (enhances >= maxEnhances) {
        throw new Error(`사전조건 실패: 강화 ${maxEnhances}회로도 골드를 소진하지 못함 (현재 ${state.gold}). 큰 골드에서 줄이지 말고 reset 후 지급으로 만들 것`);
      }
      let item = state.inventory.find((i) => i.id === drainItemId && i.level < MAX_LEVEL)
        ?? [...state.inventory].filter((i) => i.level < MAX_LEVEL).sort((a, b) => a.level - b.level)[0];
      if (!item) {
        const body = ok(await api.gacha(1), 'POST /api/gacha {count:1} (골드 소진용 아이템)') as any;
        drawnNew = true;
        state = body.state;
        item = state.inventory.find((i) => i.id === body.result.items[0].id)!;
      }
      drainItemId = item.id;
      const cost = enhanceCost(item.level);
      if (state.gold < cost) ok(await api.give({ gold: cost - state.gold }), `give {gold:${cost - state.gold}}`);
      state = (ok(await api.enhance(item.id), `POST /api/enhance {itemId:${item.id}}`) as any).state;
      enhances++;
    }
    annotate(
      'precondition',
      `골드 ${target} 맞추기: 강화 ${enhances}회로 골드 0까지 소진${drawnNew ? ' (소진용 아이템 1회 뽑기 포함)' : ''}`,
    );
  }

  if (target > state.gold) state = (ok(await api.give({ gold: target - state.gold }), `give {gold:${target - state.gold}}`) as any).state;
  if (state.gold !== target) throw new Error(`사전조건 실패: 골드 ${target} 기대, 실제 ${state.gold}`);
  return state;
}
