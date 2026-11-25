import { test, expect } from '../../fixtures';
import { GamePage, formatNumber } from '../../pages/game-page';
import { must, pre, stateOf } from '../../utils/checks';

/**
 * 천장 남은 횟수·상단 표시 UI 테스트 (GD-GACHA-05, GD-UI-01).
 * 대상: tc/testcases.csv의 검증 방식 UI · 자동화 1차 대상 Y 중 상단 표시 TC.
 * 사전조건은 GM API로 만들고, 화면 값은 GET /api/state 값과 함께 비교한다.
 *
 * 알려진 버그 C-01("천장까지 남은 횟수"가 80 - pity보다 1 적게 표시됨):
 * 남은 횟수 문구 확인은 expect.soft + "C-01:", 나머지 확인은 번호 없이 soft로 끝까지 실행한다.
 */

const C01 = { type: 'C-01', description: 'C-01: "천장까지 남은 횟수"가 80 - pity보다 1 적게 표시됨' };

const pityText = (n: number) => `천장까지 남은 횟수: ${n}`;

test.describe('GD-GACHA-05 천장까지 남은 횟수 표시', () => {
  test.fail('TC-GACHA-020 남은 횟수 초기 표시', { annotation: C01 }, async ({ page, api }) => {
    const game = new GamePage(page);
    await game.open();
    const state = await stateOf(api);
    pre(state.pity === 0, `pity 0 기대, 실제 ${state.pity}`);

    await expect.soft(game.pityBox, `C-01: 상단 문구 (state.pity ${state.pity})`).toHaveText(pityText(80));
  });

  test.fail('TC-GACHA-021 뽑기 후 남은 횟수 = 80 - pity', { annotation: C01 }, async ({ page, api }) => {
    must(await api.seed(12345), 'seed {seed:12345}');
    const game = new GamePage(page);
    await game.open();

    const res = await game.clickAndWaitApi(game.gacha.btn10, '/api/gacha');
    expect.soft(res.status(), '1: UI 10연 응답 HTTP 상태').toBe(200);
    const state = await stateOf(api);
    await expect.soft(game.gems, '상단 젬 = state.gems').toHaveText(formatNumber(state.gems));

    await expect.soft(game.pityRemaining, `C-01: 3: 상단 남은 횟수 = 80 - state.pity (state.pity ${state.pity})`).toHaveText(String(80 - state.pity));
  });

  test.fail('TC-GACHA-022 천장 직전 표시', { annotation: C01 }, async ({ page, api }) => {
    must(await api.setPity(79), 'set-pity {count:79}');
    const game = new GamePage(page);
    await game.open();
    const state = await stateOf(api);
    pre(state.pity === 79, `pity 79 기대, 실제 ${state.pity}`);

    await expect.soft(game.pityBox, `C-01: 상단 문구 (state.pity ${state.pity})`).toHaveText(pityText(1));
  });

  test.fail('TC-GACHA-023 S 획득 후 표시 초기화', { annotation: C01 }, async ({ page, api }) => {
    must(await api.setPity(79), 'set-pity {count:79}');
    const game = new GamePage(page);
    await game.open();

    const res = await game.clickAndWaitApi(game.gacha.btn1, '/api/gacha');
    expect.soft(res.status(), '1: UI 1회 응답 HTTP 상태').toBe(200);
    const state = await stateOf(api);

    await expect.soft(game.gacha.resultItems, '결과 아이템 1개').toHaveCount(1);
    await expect.soft(game.gacha.resultItems.first(), '결과 등급 S').toHaveAttribute('data-grade', 'S');
    expect.soft(state.pity, 'S 획득 후 state.pity 0').toBe(0);
    await expect.soft(game.pityBox, `C-01: 2: 상단 문구 (state.pity ${state.pity})`).toHaveText(pityText(80));
  });

  test.fail('TC-GACHA-032 남은 횟수 표시 경계 (pity 1·78)', { annotation: C01 }, async ({ page, api }) => {
    const game = new GamePage(page);

    must(await api.setPity(1), 'set-pity {count:1}');
    await game.open();
    const s1 = await stateOf(api);
    pre(s1.pity === 1, `pity 1 기대, 실제 ${s1.pity}`);
    await expect.soft(game.pityBox, `C-01: 1: 상단 문구 (state.pity ${s1.pity})`).toHaveText(pityText(79));

    must(await api.setPity(78), 'set-pity {count:78}');
    await game.reload();
    const s2 = await stateOf(api);
    pre(s2.pity === 78, `pity 78 기대, 실제 ${s2.pity}`);
    await expect.soft(game.pityBox, `C-01: 2: 상단 문구 (state.pity ${s2.pity})`).toHaveText(pityText(2));
  });
});

test.describe('GD-UI-01 상단 표시', () => {
  test.fail('TC-UI-001 상단 표시', { annotation: C01 }, async ({ page, api }) => {
    must(await api.setPity(30), 'set-pity {count:30}');
    const game = new GamePage(page);
    await game.open();
    const state = await stateOf(api);
    pre(state.pity === 30, `pity 30 기대, 실제 ${state.pity}`);

    await expect.soft(game.gold, '골드 숫자 = state.gold').toHaveText(formatNumber(state.gold));
    await expect.soft(game.gems, '젬 숫자 = state.gems').toHaveText(formatNumber(state.gems));
    await expect.soft(game.pityBox, `C-01: 상단 문구 (state.pity ${state.pity})`).toHaveText(pityText(50));
  });
});
