import { expect, type Locator, type Page } from '@playwright/test';

/**
 * 확률 안내 패널 (panel-rates).
 * - rates-table, rate-S/A/B/C, rate-pity-note, enhance-rates-table, sell-price-table
 */
export class RatesPanel {
  readonly panel: Locator;
  readonly table: Locator;

  constructor(readonly page: Page) {
    this.panel = page.getByTestId('panel-rates');
    this.table = page.getByTestId('rates-table');
  }

  async open() {
    await this.page.getByTestId('tab-rates').click();
    await expect(this.panel).toBeVisible();
  }

  rate(grade: 'S' | 'A' | 'B' | 'C'): Locator {
    return this.page.getByTestId(`rate-${grade}`);
  }
}
