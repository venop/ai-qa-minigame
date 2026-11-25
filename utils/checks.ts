import { test, expect } from '@playwright/test';
import type { ApiResult, GameApi, GameState, SuccessBody } from './game-api';

/**
 * 테스트 공통 확인 도구.
 *
 * 사전조건 실패와 기대결과 실패를 구분한다 (docs/test-result-definitions.md).
 * - 사전조건 실패: failPrecondition / must / pre. annotation "precondition-failed"를 남기고 멈춘다
 *   → update-test-run.ts가 test.fail() 여부와 상관없이 Blocked로 기록한다.
 * - 기대결과 확인: expectOk / expectError (Playwright expect).
 */

export const PRECONDITION_FAILED = 'precondition-failed';

/**
 * 사전조건을 만들 수 없을 때 부른다.
 * annotation "precondition-failed"(설명: `<단계>: <이유>`)를 남기고 Error를 던진다.
 * @param where 어느 단계에서 (예: "fillInventory", "POST /api/gacha {count:1}")
 * @param why   왜 실패했는지
 */
export function failPrecondition(where: string, why: string): never {
  const description = `${where}: ${why}`;
  try {
    test.info().annotations.push({ type: PRECONDITION_FAILED, description });
  } catch {
    // 테스트 밖(전역 setup 등)에서 부르면 annotation 없이 던진다
  }
  throw new Error(`사전조건 실패: ${description}`);
}

/** 사전조건 단계 API 호출: 200이 아니면 사전조건 실패로 멈춘다 */
export function must<T>(res: ApiResult<T>, what: string): T {
  if (res.status !== 200) failPrecondition(what, `HTTP ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** 사전조건 값 확인: 조건이 거짓이면 사전조건 실패로 멈춘다 */
export function pre(cond: boolean, message: string, where = '사전조건 확인'): asserts cond {
  if (!cond) failPrecondition(where, message);
}

/** 사전조건 단계 GET /api/state */
export async function stateOf(api: GameApi): Promise<GameState> {
  return must(await api.state(), 'GET /api/state');
}

/** 기대결과: HTTP 200 확인 후 body를 성공 형식으로 돌려준다 */
export function expectOk<R>(res: ApiResult<SuccessBody<R> | { error: string }>, label = ''): SuccessBody<R> {
  expect(res.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(200);
  return res.body as SuccessBody<R>;
}

/** 기대결과: HTTP 400 {error: code} 확인 */
export function expectError(res: ApiResult, code: string, label = '') {
  expect(res.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`).toBe(400);
  expect(res.body, `${label} 에러 body`).toEqual({ error: code });
}
