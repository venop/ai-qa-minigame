import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * 게임 서버 API 호출 도구.
 *
 * - 응답의 HTTP 상태 코드와 body를 그대로 돌려준다.
 * - 성공/실패 판단(expect)은 하지 않는다. 판단은 테스트에서 한다.
 * - 잘못된 입력(문자열 count, 필드 누락 등)을 보낼 수 있도록 인자 타입은 느슨하게 둔다.
 */

export type Grade = 'S' | 'A' | 'B' | 'C';

export interface Item {
  id: number;
  grade: Grade;
  level: number;
}

export interface GameState {
  gold: number;
  gems: number;
  pity: number;
  inventory: Item[];
}

/** 서버 응답을 가공하지 않고 담은 결과 */
export interface ApiResult<T = any> {
  status: number;
  /** JSON이면 파싱한 값, 아니면 원문 문자열, 비어 있으면 null */
  body: T;
}

/** 성공 응답 형식 (GD-API-05): {result, state} */
export interface SuccessBody<R> {
  result: R;
  state: GameState;
}

/** 에러 응답 형식 (GD-API-04): {error} */
export interface ErrorBody {
  error: string;
}

export type GachaBody = SuccessBody<{ items: { id: number; grade: Grade }[] }> | ErrorBody;
export type EnhanceBody = SuccessBody<{ success: boolean; level: number }> | ErrorBody;
export type SellBody = SuccessBody<{ gold: number }> | ErrorBody;

async function toResult<T>(res: APIResponse): Promise<ApiResult<T>> {
  const text = await res.text();
  let body: any = null;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status(), body };
}

export class GameApi {
  constructor(private readonly request: APIRequestContext) {}

  // ---------- 공통 ----------

  /** 임의 경로 GET (형식 검증용) */
  async get<T = any>(path: string): Promise<ApiResult<T>> {
    return toResult<T>(await this.request.get(path));
  }

  /** 임의 경로·임의 body POST (필드 누락, 잘못된 형식 등 검증용). data를 생략하면 body 없이 보낸다 */
  async post<T = any>(path: string, data?: unknown): Promise<ApiResult<T>> {
    const options = data === undefined ? {} : { data };
    return toResult<T>(await this.request.post(path, options));
  }

  // ---------- 게임 API ----------

  /** GET /api/state */
  state(): Promise<ApiResult<GameState>> {
    return this.get<GameState>('/api/state');
  }

  /** POST /api/gacha {count} */
  gacha(count: unknown): Promise<ApiResult<GachaBody>> {
    return this.post<GachaBody>('/api/gacha', { count });
  }

  /** POST /api/enhance {itemId} */
  enhance(itemId: unknown): Promise<ApiResult<EnhanceBody>> {
    return this.post<EnhanceBody>('/api/enhance', { itemId });
  }

  /** POST /api/sell {itemId} */
  sell(itemId: unknown): Promise<ApiResult<SellBody>> {
    return this.post<SellBody>('/api/sell', { itemId });
  }

  // ---------- GM API ----------

  /** POST /api/gm/reset */
  reset(): Promise<ApiResult> {
    return this.post('/api/gm/reset');
  }

  /** POST /api/gm/give {gold, gems}. 생략한 필드는 보내지 않는다 */
  give(amount: { gold?: unknown; gems?: unknown }): Promise<ApiResult> {
    return this.post('/api/gm/give', amount);
  }

  /** POST /api/gm/seed {seed} */
  seed(seed: unknown): Promise<ApiResult> {
    return this.post('/api/gm/seed', { seed });
  }

  /** POST /api/gm/set-pity {count} */
  setPity(count: unknown): Promise<ApiResult> {
    return this.post('/api/gm/set-pity', { count });
  }
}
