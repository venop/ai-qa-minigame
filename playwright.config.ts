import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';
/** GM이 꺼진 서버 (TC-GM-016·017 전용). tests/api/gm-disabled.spec.ts의 GM_OFF_URL과 같은 값 */
const GM_OFF_URL = 'http://localhost:3001';

/**
 * 게임 폴더 경로. 환경 변수 GAME_DIR로 바꿀 수 있고, 상대 경로는 이 설정 파일 기준이다.
 * 기본값은 이 저장소 옆의 ../minigame-app.
 */
const GAME_DIR = path.resolve(__dirname, process.env.GAME_DIR ?? '../minigame-app');

/**
 * 대상 서버는 상태가 하나뿐이므로 테스트는 순서대로 하나씩 실행한다 (workers: 1).
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  /**
   * 테스트 시작 전에 게임 서버 두 개를 켠다.
   * 1) npm run start:gm (GM_ENABLED=true, 포트 3000): 테스트 대부분이 쓰는 서버
   * 2) npm start (GM_ENABLED=false, 포트 3001): GM 꺼짐 TC-GM-016·017 전용 (tests/api/gm-disabled.spec.ts)
   *    GM이 꺼져 있어 reset을 못 하므로, 이 서버는 그 파일만 쓰고 시작 전후 state를 비교한다 (CLAUDE.md "서버 상태와 실행").
   *    webServer env는 process.env에 덧붙여지므로, 셸에 GM_ENABLED=true가 있어도 꺼지도록 'false'를 명시한다
   *    (TC-GM-016 사전조건 "GM_ENABLED 없이(또는 false로)").
   * - 로컬: 이미 켜진 서버가 있으면 그 서버를 쓴다 (reuseExistingServer).
   *   이때 켜진 서버의 GM 설정은 확인하지 않으므로, 직접 켤 때는 3000은 npm run start:gm으로 켠다.
   *   3001은 gm-disabled.spec.ts가 사전조건에서 GET /api/config의 gmEnabled:false를 확인한다.
   * - CI(process.env.CI): 항상 새로 켠다. 포트가 이미 쓰이고 있으면 시작 단계에서 실패한다.
   * 준비 확인은 GM과 상관없이 항상 200을 주는 GET /api/config로 한다.
   */
  webServer: [
    {
      command: 'npm run start:gm',
      cwd: GAME_DIR,
      url: `${BASE_URL}/api/config`,
      env: { PORT: '3000' },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: 'npm start',
      cwd: GAME_DIR,
      url: `${GM_OFF_URL}/api/config`,
      env: { PORT: '3001', GM_ENABLED: 'false' },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  use: {
    baseURL: BASE_URL,
    testIdAttribute: 'data-test',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
