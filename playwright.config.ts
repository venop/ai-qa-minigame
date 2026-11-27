import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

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
   * 테스트 시작 전에 게임 서버(npm run start:gm, GM_ENABLED=true, 포트 3000)를 켠다.
   * - 로컬: 이미 켜진 서버가 있으면 그 서버를 쓴다 (reuseExistingServer).
   *   이때 켜진 서버가 GM 꺼진 서버여도 그대로 쓰므로, 직접 켤 때는 npm run start:gm으로 켠다.
   * - CI(process.env.CI): 항상 새로 켠다. 포트 3000이 이미 쓰이고 있으면 시작 단계에서 실패한다.
   * 준비 확인은 GM과 상관없이 항상 200을 주는 GET /api/config로 한다.
   */
  webServer: {
    command: 'npm run start:gm',
    cwd: GAME_DIR,
    url: `${BASE_URL}/api/config`,
    env: { PORT: '3000' },
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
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
