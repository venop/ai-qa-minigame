import { test, expect } from '@playwright/test';
import { GameApi, type GameState } from '../../utils/game-api';
import { pre } from '../../utils/checks';

/**
 * GM 꺼짐 서버 테스트: GD-GM-05 (TC-GM-016·017). TC-GM-018(TRUE·1·yes)은 서버가 값마다 필요해 수동으로 남긴다.
 * 대상 서버: playwright.config.ts의 두 번째 webServer (npm start, GM_ENABLED=false, 포트 3001).
 *
 * 3001 서버 예외 (CLAUDE.md "서버 상태와 실행"):
 * - GM이 꺼져 있어 /api/gm/reset을 부를 수 없다. 그래서 공통 fixture(fixtures/index.ts, 자동 reset)를 쓰지 않고
 *   @playwright/test를 직접 쓴다.
 * - reset 대신 각 TC에서 시작 전후 state를 비교한다. 3001 서버는 이 파일만 쓴다.
 * - TC-GM-016(상태 변화 없어야 함) → TC-GM-017(뽑기로 상태를 바꿈) 순서를 serial로 고정한다.
 *   serial이라 016이 실패하면 017은 실행되지 않는다(skipped). npm run test-run은 이 017을 예전 결과로 두지 않고
 *   Blocked("앞 TC(TC-GM-016) 실패로 수행 못 함")로 기록한다 (7.5단계 독립 검토 R-02).
 * - 사전조건(Blocked)은 GM 꺼짐 확인과 시작 전 state 조회(016), 젬·인벤 여유(017)뿐이다. 확인 스텝의 state 조회는 expect(Fail).
 * - 로컬에서 같은 3001 서버를 다시 쓰면(reuseExistingServer) 017이 돌 때마다 젬 100이 빠지고 인벤이 1칸 늘어난다.
 *   젬 부족·인벤 가득이면 사전조건 실패(Blocked)로 멈춘다 → 3001 서버를 다시 켠다.
 * 기대값은 testcases.csv 그대로 둔다. 다르게 나오면 기대값을 고치지 않고 reports/candidates.md에 보고한다.
 */

/** playwright.config.ts의 GM_OFF_URL과 같은 값 */
const GM_OFF_URL = 'http://localhost:3001';

test.use({ baseURL: GM_OFF_URL });

/** 사전조건 단계 GET /api/state (시작 전 state). 실패하면 사전조건 실패(Blocked) */
async function stateBefore(api: GameApi): Promise<GameState> {
  const res = await api.state();
  pre(res.status === 200, `GET /api/state: HTTP ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** 확인 스텝 GET /api/state. 실패하면 Fail (7.5단계 독립 검토 R-01: 확인 스텝은 pre가 아니라 expect) */
async function stateStep(api: GameApi, label: string): Promise<GameState> {
  const res = await api.state();
  expect(res.status, `${label} GET /api/state HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(200);
  return res.body;
}

test.describe.serial('GD-GM-05 GM 꺼짐 (포트 3001)', () => {
  test.beforeEach(async ({ request }) => {
    const res = await new GameApi(request).get('/api/config');
    pre(
      res.status === 200 && res.body?.gmEnabled === false,
      `GET /api/config: HTTP ${res.status} ${JSON.stringify(res.body)} (3001 서버가 GM 꺼짐으로 켜져 있어야 함)`,
      '사전조건 확인 (GM 꺼짐 서버)',
    );
  });

  test('TC-GM-016 GM 꺼짐 시 404', async ({ request }) => {
    const api = new GameApi(request);
    const before = await stateBefore(api);

    const calls: [string, () => Promise<{ status: number; body: unknown }>][] = [
      ['POST /api/gm/reset', () => api.reset()],
      ['POST /api/gm/give {gold:1000}', () => api.give({ gold: 1000 })],
      ['POST /api/gm/seed {seed:1}', () => api.seed(1)],
      ['POST /api/gm/set-pity {count:79}', () => api.setPity(79)],
    ];
    for (const [label, call] of calls) {
      const res = await call();
      expect.soft(res.status, `1: ${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(404);
    }

    expect(await stateStep(api, '2:'), '2: GET /api/state 재화·pity 변화 없음 (시작 전과 완전 일치)').toEqual(before);
  });

  test('TC-GM-017 GM 꺼짐 시 일반 API', async ({ request }) => {
    const api = new GameApi(request);
    // 스텝 1의 GET /api/state 200 확인이 곧 시작 전 state 조회 (확인 스텝이라 expect)
    const before = await stateStep(api, '1:');
    pre(before.gems >= 100 && before.inventory.length < 50, `젬 100 이상·인벤 50칸 미만 필요 (젬 ${before.gems}, 인벤 ${before.inventory.length}): 3001 서버 재시작 필요`);

    const res = await api.gacha(1);
    expect(res.status, `1: POST /api/gacha {count:1} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(200);

    const after = await stateStep(api, '1: 뽑기 뒤');
    expect(before.gems - after.gems, '1: 뽑기 차감액 = 100').toBe(100);
  });
});
