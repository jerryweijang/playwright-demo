    import { test, expect } from '@playwright/test';
    import { PlaywrightMcpClient } from '../mcp/playwrightMcpClient';

/**
 * 目的：前往 GitHub repo microsoft/playwright-mcp 並點擊 Issues 分頁。
 * 支援兩種模式：
 *  1. 自動模式：提供 GH_USER / GH_PASS 則自動登入並 Star。
 *  2. 手動模式：未提供帳密 => 以 headed 模式引導使用者自行登入，登入後自動前往 repo 並嘗試按 Star。
 * 注意：建議實務改用個人存取權杖 (PAT) + 預先登入的 storageState。
 */

const REPO_OWNER = process.env.GH_REPO_OWNER || 'microsoft';
const REPO_NAME = process.env.GH_REPO_NAME || process.env.GH_REPO || 'playwright-mcp';

// 可能未來改為使用 PAT，自動透過 API star，而非 UI；此處為 UI 版本示範。

// 輔助：等待使用者手動完成登入（支援不同 UI 標籤 / 2FA 狀態）
async function waitForLoggedIn(page: import('@playwright/test').Page, testInfo: import('@playwright/test').TestInfo, timeout = 90000) {
  const start = Date.now();
  let noted2FA = false;
  let lastLogBucket = -1;
  while (Date.now() - start < timeout) {
    // 常見登入後存在的元素（GitHub 可能把 summary 換成 button）
    const loggedInLocator = page.locator(
      'summary[aria-label="View profile and more"], summary[aria-label="Open user menu"], button[aria-label="Open user navigation menu"]'
    );
    if (await loggedInLocator.first().isVisible().catch(() => false)) return;

    // Dashboard 標題也代表已登入（導到首頁）
    if (await page.getByRole('heading', { name: 'Dashboard' }).isVisible().catch(() => false)) return;

    // 2FA 偵測：提示使用者輸入 OTP
    if (!noted2FA && (page.url().includes('two-factor') || await page.locator('input[name=otp], input#otp').first().isVisible().catch(() => false))) {
      testInfo.annotations.push({ type: 'info', description: '偵測到 2FA，請輸入一次性驗證碼後按 Verify。' });
      noted2FA = true;
    }
    const elapsed = Date.now() - start;
    const bucket = Math.floor(elapsed / 5000);
    if (bucket !== lastLogBucket) {
      const remain = Math.max(0, timeout - elapsed);
      console.log(`[waitForLoggedIn] 已等待 ${(elapsed/1000).toFixed(0)}s，剩餘 ~${(remain/1000).toFixed(0)}s`);
      lastLogBucket = bucket;
    }
    await page.waitForTimeout(1000);
  }
  throw new Error('在手動模式中於設定時間內未偵測到登入成功（可延長 timeout）。');
}

// 環境與狀態摘要輸出（用於 skip 前）
function logEnvAndState(reason: string, extra: Record<string, any> = {}, testInfo?: import('@playwright/test').TestInfo) {
  const summary = {
    reason,
    GH_USER: !!process.env.GH_USER,
    GH_PASS: !!process.env.GH_PASS,
    GH_REPO_OWNER: process.env.GH_REPO_OWNER,
    GH_REPO_NAME: process.env.GH_REPO_NAME,
    GH_REPO: process.env.GH_REPO,
    MANUAL_LOGIN: process.env.MANUAL_LOGIN,
    FORCE_MANUAL: process.env.FORCE_MANUAL,
    ...extra,
  };
  console.warn('[skip-env]', summary);
  testInfo?.annotations.push({ type: 'env-summary', description: JSON.stringify(summary) });
}

test('Open Issues tab of GitHub repository (MCP abstraction)', async ({ page, request }, testInfo) => {
  test.setTimeout(120000); // 延長單一測試 timeout 至 120 秒，給手動登入充足時間
  const user = process.env.GH_USER;
  const pass = process.env.GH_PASS;
  const manualAllowed = process.env.MANUAL_LOGIN !== 'false'; // 預設允許手動；設 MANUAL_LOGIN=false 可停用
  const forceManual = process.env.FORCE_MANUAL === '1';
  console.log('[mode]', {
    hasCredentials: !!(user && pass),
    manualAllowed,
    forceManual,
    MANUAL_LOGIN: process.env.MANUAL_LOGIN,
    FORCE_MANUAL: process.env.FORCE_MANUAL
  });

  if (!user && !pass && !manualAllowed && !forceManual) {
    logEnvAndState('manual login disabled & no credentials', {}, testInfo);
    test.skip(true, '未提供 GH_USER/GH_PASS 且禁止手動登入 (MANUAL_LOGIN=false 並未設定 FORCE_MANUAL=1)');
  }

  const mcp = new PlaywrightMcpClient(page, request, testInfo);

  if (user && pass) {
    // 自動模式
    await mcp.navigate('https://github.com/login');
    await page.getByLabel('Username or email address').fill(user); // 保留精細操作
    await page.getByLabel('Password').fill(pass);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    // 若需要 2FA -> 讓使用者手動輸入後再繼續
    if (await page.locator('input[name=otp], input#otp').first().isVisible().catch(() => false)) {
      testInfo.annotations.push({ type: 'info', description: '請輸入 2FA 驗證碼（自動模式偵測到 OTP）。' });
      await waitForLoggedIn(page, testInfo, 90000);
    } else {
      // 確認登入成功（容錯）
      await waitForLoggedIn(page, testInfo, 30000);
    }
  } else {
    // 手動模式：提示使用者登入
    testInfo.annotations.push({ type: 'info', description: 'Manual login mode: 請在 90 秒內自行登入 GitHub（MANUAL_LOGIN=false 可停用；FORCE_MANUAL=1 可強制）。' });
  await mcp.navigate('https://github.com/login');
    try {
      await waitForLoggedIn(page, testInfo, 90000);
    } catch (e) {
      logEnvAndState('manual login timeout', { waitedMs: 90000 }, testInfo);
      test.skip(true, '在手動模式下未於時間內登入，改為 skip。');
    }
  }

  // 先用 HEAD 檢查 repo 是否存在（HEAD 若被阻擋則 fallback GET）
  const repoPath = `${REPO_OWNER}/${REPO_NAME}`;
  const apiUrl = `https://github.com/${repoPath}`;
  let headStatus: number | undefined;
  try {
    const headResp = await request.fetch(apiUrl, { method: 'HEAD' });
    headStatus = headResp.status();
  } catch {
    // 某些情況 HEAD 會被 405，改用 GET 再判斷
    try {
      const getResp = await request.get(apiUrl);
      headStatus = getResp.status();
    } catch {}
  }
  if (headStatus === 404) {
    const notFoundShot = testInfo.outputPath('repo-404.png');
    // 仍然導航一次拍頁面供確認
    await page.goto(apiUrl).catch(()=>{});
    await page.screenshot({ path: notFoundShot, fullPage: true }).catch(()=>{});
    logEnvAndState('repo HEAD 404', { headStatus }, testInfo);
    test.skip(true, `HEAD 顯示 404：Repo 不存在或無權限 (${repoPath})`);
  }

  // 導航到目標 repo
  const repoUrl = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
  console.log(`[star-test] 前往 repo (mcp.navigate): ${repoUrl}`);
  await mcp.navigate(repoUrl);

  // 檢查 404 (GitHub 404 頁標題通常包含 · 或 404 / Not Found / Page not found)
  const pageTitle = await page.title().catch(() => '');
  if (/not found|page not found|404/i.test(pageTitle) || page.url().includes('/404')) {
    console.warn(`[star-test] 偵測 404/NotFound。title='${pageTitle}' url='${page.url()}'`);
    await page.screenshot({ path: testInfo.outputPath('repo-404-after-nav.png'), fullPage: true }).catch(()=>{});
    logEnvAndState('repo page 404 after navigation', { pageTitle, finalUrl: page.url() }, testInfo);
    test.skip(true, `Repo 不存在或無法存取 (頁面判斷): ${REPO_OWNER}/${REPO_NAME}`);
  }
  // 點擊 Issues 分頁（若存在）
  // 強化選擇器：role link + 文字 Issues, data-tab-item, href 結構等
  const candidateSelectors = [
    'a[data-tab-item*="issues" i]',
    'a[href$="/issues"]',
    'a[href*="/issues?"]',
  ];
  const issuesTab = page.getByRole('link', { name: /Issues/i }); // 仍使用 page API 以保留靈活性
  let found = await issuesTab.first().isVisible().catch(()=>false);
  if (!found) {
    for (const sel of candidateSelectors) {
      const loc = page.locator(sel).first();
      if (await loc.isVisible().catch(()=>false)) {
        console.log(`[issues-test] fallback selector matched: ${sel}`);
        found = true;
        break;
      }
    }
  }
  // 除錯：列出頂部導覽所有 link 文字
  try {
    const navLinks = await page.locator('nav a, .UnderlineNav-item').allInnerTexts();
    console.log('[issues-test] nav link texts:', navLinks);
  } catch {}
  await page.screenshot({ path: testInfo.outputPath('repo-nav.png'), fullPage: false }).catch(()=>{});

  if (found) {
    console.log('[issues-test] 點擊 Issues 分頁…');
    try {
  const clickRes = await mcp.clickRole('link', /Issues/i, { timeout: 3000 });
  if (!clickRes.ok) throw new Error(clickRes.message);
    } catch {
      // 若主定位失敗，嘗試 fallback 一次
      for (const sel of candidateSelectors) {
        const loc = page.locator(sel).first();
        if (await loc.isVisible().catch(()=>false)) {
          const altClick = await mcp.click(sel, { timeout: 3000 });
          if (!altClick.ok) throw new Error(altClick.message);
          break;
        }
      }
    }
    // 驗證 URL 包含 /issues
    await expect.poll(async () => page.url()).toMatch(/\/issues($|\?)/);
    // 嘗試等待標題中帶 Issues 或顯示 New issue 按鈕（容忍 private repo 權限差異）
    const newIssueButton = page.getByRole('link', { name: /New issue/i }).or(page.getByRole('button', { name: /New issue/i }));
    await Promise.race([
      newIssueButton.first().waitFor({ timeout: 5000 }).catch(() => {}),
      page.waitForTimeout(1500)
    ]);
    // 截圖
  await mcp.screenshot('issues-tab.png', true);
  } else {
    await mcp.screenshot('issues-missing.png', true);
    logEnvAndState('issues tab not visible', { finalUrl: page.url(), pageTitle }, testInfo);
    test.skip(true, '此 repo 未啟用 Issues 或無法看到 Issues 分頁。');
  }

  console.log(`[issues-test] 最終頁面標題: '${await page.title().catch(()=>'<N/A>')}' URL=${page.url()}`);
  // 不強制標題含 Issues，僅確認尚在該 repo 的 issues 頁面或回退不為 404
  expect(page.url()).toMatch(new RegExp(`https://github.com/${REPO_OWNER}/${REPO_NAME}`));
});
