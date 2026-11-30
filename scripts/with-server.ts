/**
 * 게임 서버(GM_ENABLED=true, 포트 3000)를 지정한 조건으로 켜고, 명령 하나를 실행한 뒤 서버를 끈다.
 * 재현 스크립트·통계 스크립트처럼 webServer(Playwright)를 쓰지 않는 실행용.
 *
 *   node scripts/with-server.ts [--delay=<ms>] -- <명령> [인자...]
 *     --delay   GACHA_DELAY_MS 값. 생략하면 넘기지 않음(서버 기본 300ms). 셸에 GACHA_DELAY_MS가 있어도 무시한다.
 *   예) node scripts/with-server.ts --delay=0 -- node scripts/bugs/repro.ts 03 --n=3 --server="GACHA_DELAY_MS=0"
 *
 * - 포트 3000이 이미 쓰이고 있으면 시작하지 않는다 (서버 상태는 하나뿐, 다른 실행과 겹치지 않게).
 * - 서버가 준비되면(GET /api/config) GM 상태와 1회 뽑기 응답 시간을 출력한다 (지연 조건 확인용).
 * - 명령이 끝나면(성공·실패 상관없이) 서버를 끄고 포트가 비었는지 확인한다. 종료 코드는 명령의 종료 코드.
 * 게임 폴더는 GAME_DIR(기본 ../minigame-app).
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const BASE = 'http://localhost:3000';
const argv = process.argv.slice(2);
const sep = argv.indexOf('--');
if (sep < 0 || sep === argv.length - 1) {
  console.error('사용: node scripts/with-server.ts [--delay=<ms>] -- <명령> [인자...]');
  process.exit(2);
}
const opts = argv.slice(0, sep);
const [cmd, ...cmdArgs] = argv.slice(sep + 1);
const delay = opts.find((a) => a.startsWith('--delay='))?.slice(8);
const gameDir = resolve(import.meta.dirname, '..', process.env.GAME_DIR ?? '../minigame-app');

async function up(): Promise<boolean> {
  try {
    return (await fetch(`${BASE}/api/config`)).ok;
  } catch {
    return false;
  }
}

/** 조건이 참이 될 때까지 짧게 확인 (최대 timeout). 고정 대기 아님 */
async function until(cond: () => Promise<boolean>, timeout: number): Promise<boolean> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return cond();
}

if (await up()) {
  console.error('[with-server] 포트 3000에 이미 서버가 있음. 시작하지 않음');
  process.exit(3);
}

const env: NodeJS.ProcessEnv = { ...process.env, PORT: '3000', GM_ENABLED: 'true' };
delete env.GACHA_DELAY_MS;
if (delay !== undefined) env.GACHA_DELAY_MS = delay;
const label = delay === undefined ? 'GACHA_DELAY_MS 없음(기본 300)' : `GACHA_DELAY_MS=${delay}`;

const server = spawn(process.execPath, ['server.js'], { cwd: gameDir, env, stdio: ['ignore', 'pipe', 'inherit'] });
server.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
let code = 1;
try {
  if (!(await until(up, 30_000))) throw new Error('서버가 30초 안에 준비되지 않음');
  const config = await (await fetch(`${BASE}/api/config`)).json();
  await fetch(`${BASE}/api/gm/reset`, { method: 'POST' });
  const t0 = performance.now();
  await fetch(`${BASE}/api/gacha`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"count":1}' });
  const ms = performance.now() - t0;
  await fetch(`${BASE}/api/gm/reset`, { method: 'POST' });
  console.log(`[with-server] 서버 조건: ${label}, config ${JSON.stringify(config)}, 1회 뽑기 응답 ${ms.toFixed(0)}ms`);

  const child = spawn(cmd, cmdArgs, { stdio: 'inherit' });
  code = await new Promise<number>((res) => child.on('exit', (c) => res(c ?? 1)));
} catch (e) {
  console.error('[with-server]', (e as Error).message);
} finally {
  server.kill();
  const down = await until(async () => !(await up()), 10_000);
  console.log(`[with-server] 서버 종료 ${down ? '확인 (포트 3000 비어 있음)' : '실패: 포트 3000이 아직 응답함'}`);
  if (!down) code = code || 4;
}
process.exit(code);
