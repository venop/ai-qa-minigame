import { test as base, expect } from '@playwright/test';
import { GameApi } from '../utils/game-api';
import { failPrecondition } from '../utils/checks';

/**
 * 공통 fixture.
 *
 * - resetServer (auto): 모든 테스트 시작 전에 POST /api/gm/reset을 부른다.
 *   서버 상태는 하나뿐이므로 테스트가 직접 부르지 않아도 항상 실행된다.
 *   reset이 실패하면 사전조건을 만들 수 없으므로 테스트 본문에 들어가기 전에 멈춘다.
 * - api: GameApi 인스턴스 (baseURL은 playwright.config.ts의 값을 쓴다)
 */
type Fixtures = {
  resetServer: void;
  api: GameApi;
};

export const test = base.extend<Fixtures>({
  resetServer: [
    async ({ request }, use) => {
      const res = await new GameApi(request).reset();
      if (res.status !== 200) {
        failPrecondition('fixture resetServer (POST /api/gm/reset)', `HTTP ${res.status} ${JSON.stringify(res.body)} (GM_ENABLED=true로 서버가 켜져 있는지 확인)`);
      }
      await use();
    },
    { auto: true },
  ],

  api: async ({ request }, use) => {
    await use(new GameApi(request));
  },
});

export { expect };
