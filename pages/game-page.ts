import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { GachaPanel } from './gacha-panel';
import { InventoryPanel } from './inventory-panel';
import { RatesPanel } from './rates-panel';

/**
 * 게임 화면 전체 (상단 표시, 탭, 에러 토스트).
 *
 * 로케이터 근거: 4단계 UI 계획 때 Planner가 실제 화면 DOM에서 읽은 data-test 값,
 * 그리고 GET / 응답 HTML의 data-test 값 (2026-11-25 확인).
 * - 상단: gold, gems, pity-box(문장 전체), pity-remaining(숫자만). 초기 HTML 값은 "-"
 * - 탭: tab-gacha, tab-inventory(안에 inventory-count "n/50"), tab-rates
 * - 에러: error-toast (role=alert, data-code=에러 코드). 약 3초 뒤 자동으로 숨겨짐(D-09 허용),
 *   숨겨져도 data-code는 남으므로 반드시 보이는지와 함께 확인한다.
 */

/** 화면 숫자 표기 (D-08: 천 단위 쉼표) */
export const formatNumber = (n: number) => n.toLocaleString('en-US');

/** "10,000" → 10000 */
export const parseNumber = (text: string) => Number(text.replace(/,/g, '').trim());

export class GamePage {
  readonly gold: Locator;
  readonly gems: Locator;
  readonly pityBox: Locator;
  readonly pityRemaining: Locator;
  readonly tabGacha: Locator;
  readonly tabInventory: Locator;
  readonly tabRates: Locator;
  readonly inventoryCount: Locator;
  readonly errorToast: Locator;

  readonly gacha: GachaPanel;
  readonly inventory: InventoryPanel;
  readonly rates: RatesPanel;

  constructor(readonly page: Page) {
    this.gold = page.getByTestId('gold');
    this.gems = page.getByTestId('gems');
    this.pityBox = page.getByTestId('pity-box');
    this.pityRemaining = page.getByTestId('pity-remaining');
    this.tabGacha = page.getByTestId('tab-gacha');
    this.tabInventory = page.getByTestId('tab-inventory');
    this.tabRates = page.getByTestId('tab-rates');
    this.inventoryCount = page.getByTestId('inventory-count');
    this.errorToast = page.getByTestId('error-toast');

    this.gacha = new GachaPanel(page);
    this.inventory = new InventoryPanel(page);
    this.rates = new RatesPanel(page);
  }

  /**
   * 접속(또는 새로고침)하고 첫 GET /api/state 결과가 화면에 그려질 때까지 기다린다.
   * 초기 HTML의 상단 값이 "-"이므로, "-"가 아닌 값이 들어오면 그려진 것으로 본다.
   * 표시 값이 맞는지는 여기서 판단하지 않는다 (판단은 테스트에서).
   */
  async open() {
    await this.waitForRender(() => this.page.goto('/'));
  }

  async reload() {
    await this.waitForRender(() => this.page.reload());
  }

  private async waitForRender(navigate: () => Promise<unknown>) {
    const stateLoaded = this.page.waitForResponse(
      (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/state',
    );
    await navigate();
    await stateLoaded;
    for (const l of [this.gold, this.gems, this.pityRemaining]) await expect(l).not.toHaveText('-');
  }

  /**
   * 화면 조작 후 그 조작이 보낸 게임 API 응답을 기다린다.
   * 응답을 돌려주므로 테스트에서 상태 코드·body를 확인할 수 있다.
   */
  async clickAndWaitApi(target: Locator, path: '/api/gacha' | '/api/enhance' | '/api/sell'): Promise<Response> {
    const res = this.page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === path,
    );
    await target.click();
    return res;
  }

  /** 상단 골드 숫자 */
  async goldValue() {
    return parseNumber(await this.gold.innerText());
  }

  /** 상단 젬 숫자 */
  async gemsValue() {
    return parseNumber(await this.gems.innerText());
  }
}
