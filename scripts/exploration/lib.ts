/**
 * 6단계 탐색 재현 스크립트 공통 도구.
 * - 서버 상태는 하나뿐이므로 모든 스크립트는 요청을 순서대로 보낸다 (일부러 겹치게 보내는 곳은 각 스크립트에 표시).
 * - 원본 요청·응답은 reports/exploration/raw/<이름>-<시각>.json 에 저장한다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE = 'http://localhost:3000';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RAW_DIR = join(ROOT, 'reports', 'exploration', 'raw');

export type Call = { at: string; method: string; path: string; body?: unknown; status: number; json: any; ms: number };

/** API 호출 1건. 원본을 log에 남긴다. */
export async function api(log: Call[], method: 'GET' | 'POST', path: string, body?: unknown): Promise<Call> {
  const t0 = Date.now();
  const res = await fetch(BASE + path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = text; }
  const call: Call = { at: new Date(t0).toISOString(), method, path, body, status: res.status, json, ms: Date.now() - t0 };
  log.push(call);
  return call;
}

export const post = (log: Call[], path: string, body: unknown = {}) => api(log, 'POST', path, body);
export const state = async (log: Call[]) => (await api(log, 'GET', '/api/state')).json;

/** 시각 문자열 (파일 이름용, 로컬 시각) */
export function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 원본 저장. 저장한 경로(저장소 기준 상대 경로)를 돌려준다. */
export function saveRaw(name: string, data: unknown): string {
  mkdirSync(RAW_DIR, { recursive: true });
  const file = join(RAW_DIR, `${name}-${stamp()}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file.slice(ROOT.length + 1).replaceAll('\\', '/');
}

/** 등급 문자열의 글자별 개수 (원본 문자열 기준 집계) */
export function countGrades(s: string): Record<'S' | 'A' | 'B' | 'C', number> {
  const c = { S: 0, A: 0, B: 0, C: 0 };
  for (const ch of s) if (ch in c) c[ch as 'S']++;
  return c;
}
