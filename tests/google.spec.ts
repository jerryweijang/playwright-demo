import { test } from '@playwright/test';

// 目的：導航到 Google 首頁並拍攝全頁截圖
// 截圖將輸出到 Playwright 的測試輸出資料夾 (test-results) 之下，檔名為 google-home.png

test('Google homepage screenshot', async ({ page }, testInfo) => {
  // 使用英文介面以簡化選擇器（避免地區化差異）
  await page.goto('https://www.google.com/?hl=en');

  // 最佳努力處理 Cookie/隱私權同意彈窗（不同地區字詞可能不同）
  const consent = page.getByRole('button', { name: /Accept all|I agree|Agree|同意|接受全部/i });
  try {
    await consent.first().click({ timeout: 2000 });
  } catch {
    // 忽略沒有同意按鈕的情況
  }

  // 等待主要搜尋輸入可見，作為頁面已載入的訊號（若不存在也不會阻擋測試）
  try {
    await page.getByRole('combobox', { name: /Search|搜尋/i }).first().waitFor({ state: 'visible', timeout: 3000 });
  } catch {}

  // 產生輸出檔路徑並截圖
  const screenshotPath = testInfo.outputPath('google-home.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
});
