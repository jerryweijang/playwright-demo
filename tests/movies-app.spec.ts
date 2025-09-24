import { test, expect } from '@playwright/test';

/**
 * 探索性測試：Playwright Movies Demo App
 * 步驟：
 * 1. 導航到首頁
 * 2. 等待關鍵文字 (Movies) 或 fallback text 出現
 * 3. 擷取首頁截圖
 * 4. 嘗試在搜尋欄輸入一個關鍵字 (例如: spider)
 * 5. 等待結果列表更新（若有卡片）並截圖
 * 6. 點擊第一個卡片（若存在），再截圖詳細頁
 *
 * 所有互動皆採用「最佳努力」，若元素不存在不使測試失敗，以利探索。
 */

test('Movies App exploratory flow', async ({ page }, testInfo) => {
  await page.goto('https://debs-obrien.github.io/playwright-movies-app');

  // 等待主標題或 Loading 提示
  const mainHeading = page.getByRole('heading', { name: /Movies/i });
  const loadingText = page.getByText(/Please wait a moment/i);
  try {
    await Promise.race([
      mainHeading.waitFor({ timeout: 8000 }),
      loadingText.waitFor({ timeout: 8000 }),
    ]);
  } catch {}

  // 首頁截圖
  const homeScreenshot = testInfo.outputPath('movies-home.png');
  await page.screenshot({ path: homeScreenshot, fullPage: true });

  // 嘗試搜尋
  const searchBox = page.getByRole('textbox');
  try {
    if (await searchBox.first().isVisible()) {
      await searchBox.first().fill('spider');
      await searchBox.first().press('Enter');
      // 等待可能出現的結果卡片 (image 或 link)
      await page.waitForTimeout(1500); // 簡單等待網路/渲染
    }
  } catch {}

  // 搜尋結果截圖
  const resultsScreenshot = testInfo.outputPath('movies-search-results.png');
  await page.screenshot({ path: resultsScreenshot, fullPage: true });

  // 點擊第一個卡片 (以圖片 alt 或 link 方式嘗試)
  let navigated = false;
  try {
    const firstCard = page.locator('a').filter({ has: page.locator('img') }).first();
    if (await firstCard.isVisible()) {
      await firstCard.click();
      navigated = true;
      await page.waitForLoadState('domcontentloaded');
      await page.waitForTimeout(1000);
    }
  } catch {}

  // 詳細頁截圖（若已導航）
  if (navigated) {
    const detailScreenshot = testInfo.outputPath('movies-detail.png');
    await page.screenshot({ path: detailScreenshot, fullPage: true });
  }

  // 基礎斷言：頁面標題包含 Movies 字樣（非強制）
  try {
    await expect(page).toHaveTitle(/Movies/i, { timeout: 5000 });
  } catch {
    // 忽略，因為這是探索性測試
  }
});
