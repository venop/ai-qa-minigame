import { expect, type Locator, type Page } from '@playwright/test';

/**
 * 인벤토리 패널 (panel-inventory). 강화 버튼은 아이템마다 있다 (D-14).
 * - 목록: inventory-list, inventory-item(data-item-id, data-grade, data-level)
 * - 아이템 안: item-grade, item-level("+0"), item-id("#1"), btn-enhance, btn-sell
 * - btn-enhance 텍스트: "강화 95%🪙 1,000" (+10은 "최대"). 확률·비용에 개별 data-test가 없어 텍스트를 나눠 읽는다 (S-03)
 * - btn-sell 텍스트: "판매🪙 100"
 */
export class InventoryPanel {
  readonly panel: Locator;
  readonly list: Locator;
  readonly items: Locator;

  constructor(readonly page: Page) {
    this.panel = page.getByTestId('panel-inventory');
    this.list = page.getByTestId('inventory-list');
    this.items = page.getByTestId('inventory-item');
  }

  /** 인벤토리 탭을 열고 패널이 보일 때까지 기다린다 */
  async open() {
    await this.page.getByTestId('tab-inventory').click();
    await expect(this.panel).toBeVisible();
  }

  item(id: number): Locator {
    return this.items.and(this.page.locator(`[data-item-id="${id}"]`));
  }

  level(id: number): Locator {
    return this.item(id).getByTestId('item-level');
  }

  enhanceButton(id: number): Locator {
    return this.item(id).getByTestId('btn-enhance');
  }

  sellButton(id: number): Locator {
    return this.item(id).getByTestId('btn-sell');
  }

  /**
   * 강화 버튼에 표시된 성공 확률 숫자와 비용 문자열.
   * 형식이 다르면 null (판단은 테스트에서).
   */
  async enhanceInfo(id: number): Promise<{ text: string; rate: number | null; cost: string | null }> {
    const text = (await this.enhanceButton(id).innerText()).replace(/\s+/g, ' ').trim();
    const rate = text.match(/(\d+(?:\.\d+)?)\s*%/);
    const cost = text.match(/🪙\s*([\d,]+)/);
    return { text, rate: rate ? Number(rate[1]) : null, cost: cost ? cost[1] : null };
  }
}
