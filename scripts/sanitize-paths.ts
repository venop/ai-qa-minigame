/**
 * 결과 파일(Playwright JSON 리포트)에 들어간 내 PC의 경로·사용자 이름을 지운다.
 *
 *   node scripts/sanitize-paths.ts <file.json> [...]   # 파일을 제자리에서 정리
 *
 * 모든 문자열 값에서 아래 순서로 바꾼다 (역슬래시·슬래시 표기, 대소문자 무관):
 *   1. 프로젝트 폴더 절대 경로 → "."
 *   2. 사용자 홈 폴더 → "~"
 *   3. 그래도 남은 사용자 이름 → "<user>"
 * update-test-run.ts가 reports/runs/에 보관할 때 이 함수를 거친다.
 */
import { homedir, userInfo } from 'node:os';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 경로 하나를 역슬래시·슬래시 어느 쪽 표기든 찾는 정규식 (구분자는 1개 이상 연속 허용) */
function pathPattern(p: string): RegExp {
  const parts = resolve(p).split(/[\\/]+/).filter(Boolean).map(escapeRe);
  return new RegExp(parts.join('[\\\\/]+'), 'gi');
}

export function makeSanitizer(projectRoot = process.cwd()) {
  const rules: [RegExp, string][] = [
    [pathPattern(projectRoot), '.'],
    [pathPattern(homedir()), '~'],
  ];
  const user = userInfo().username;
  if (user) rules.push([new RegExp(escapeRe(user), 'gi'), '<user>']);
  const clean = (s: string) => rules.reduce((acc, [re, to]) => acc.replace(re, to), s);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return clean(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [clean(k), walk(x)]));
    return v;
  };
  return { clean, walk };
}

/** JSON 텍스트를 정리해 돌려준다 */
export function sanitizeJsonText(text: string, projectRoot = process.cwd()): string {
  return JSON.stringify(makeSanitizer(projectRoot).walk(JSON.parse(text)), null, 2) + '\n';
}

// CLI
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  for (const file of process.argv.slice(2)) {
    writeFileSync(file, sanitizeJsonText(readFileSync(file, 'utf8')), 'utf8');
    console.log(`정리: ${file}`);
  }
}
