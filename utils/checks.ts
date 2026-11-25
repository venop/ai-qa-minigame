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

// ---------- soft 확인 (알려진 버그가 다른 확인을 가리지 않게) ----------
//
// test.fail()로 표시한 테스트 규칙 (docs/test-result-definitions.md "알려진 버그 테스트"):
// - 알려진 버그의 증상을 확인하는 assertion은 expect.soft + 메시지 맨 앞에 버그 번호 ("C-08: ...")
// - 그 밖의 확인도 soft로 끝까지 실행한다. 버그 번호가 없는 실패가 하나라도 있으면
//   update-test-run.ts가 비고에 "추가 실패: 원인 조사 필요"를 적는다.

/** 메시지 앞에 버그 번호를 붙인다 (bug가 없으면 그대로) */
export const tag = (bug: string | undefined, message: string) => (bug ? `${bug}: ${message}` : message);

/** soft: HTTP 200 확인. 200이면 성공 body, 아니면 undefined (뒤 확인에서 body를 쓰지 않도록) */
export function softOk<R>(res: ApiResult<SuccessBody<R> | { error: string }>, label = '', bug?: string): SuccessBody<R> | undefined {
  expect.soft(res.status, tag(bug, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`)).toBe(200);
  return res.status === 200 ? (res.body as SuccessBody<R>) : undefined;
}

/**
 * soft: HTTP 400 {error: code} 확인.
 * bugs.status: 상태 코드가 다를 때 알려진 버그 번호, bugs.code: 에러 코드가 다를 때 알려진 버그 번호
 */
export function softError(res: ApiResult, code: string, label = '', bugs: { status?: string; code?: string } = {}) {
  expect.soft(res.status, tag(bugs.status, `${label} HTTP 상태 (body: ${JSON.stringify(res.body)})`)).toBe(400);
  expect.soft(res.body, tag(bugs.code ?? bugs.status, `${label} 에러 body`)).toEqual({ error: code });
}

/** soft: 실패 응답 뒤 GET /api/state 전체가 요청 전과 같은지 (GD-CUR-04) */
export async function expectStateUnchanged(api: GameApi, before: GameState, label = '', bug?: string) {
  expect.soft(await stateOf(api), tag(bug, `${label} 행동 전후 state 완전 일치 (GD-CUR-04)`)).toEqual(before);
}

/**
 * 확인 대상인 스텝("~가 나올 때까지 반복")이 한도 안에 끝나지 않았을 때 부른다.
 * 사전조건 실패가 아니라 기대결과 실패(Fail)로 기록된다 (docs/test-result-definitions.md "반복 한도").
 */
export function failStep(message: string): never {
  throw new Error(`스텝 반복 한도 초과: ${message}`);
}
