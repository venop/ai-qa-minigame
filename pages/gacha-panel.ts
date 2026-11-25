import type { Locator, Page } from '@playwright/test';

/**
 * 뽑기 패널 (panel-gacha). 결과 목록도 이 패널 안에 있다 (D-14).
 * - 버튼: btn-gacha-1, btn-gacha-10
 * - 결과: gacha-result(목록), gacha-result-item(data-grade, data-item-id), gacha-result-empty
 *   결과 아이템 텍스트는 "C#1"처럼 붙어 있으므로 등급은 data-grade로 읽는다.
 */
export class GachaPanel {
  readonly panel: Locator;
  readonly btn1: Locator;
  readonly btn10: Locator;
  readonly resultList: Locator;
  readonly resultItems: Locator;

  constructor(readonly page: Page) {
    this.panel = page.getByTestId('panel-gacha');
    this.btn1 = page.getByTestId('btn-gacha-1');
    this.btn10 = page.getByTestId('btn-gacha-10');
    this.resultList = page.getByTestId('gacha-result');
    this.resultItems = page.getByTestId('gacha-result-item');
  }

  /** 결과 목록의 등급을 화면 순서대로 */
  async resultGrades(): Promise<string[]> {
    return this.resultItems.evaluateAll((els) => els.map((e) => e.getAttribute('data-grade') ?? ''));
  }
}
