import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

type Perf = {
  ttfb: number | null;
  domContentLoaded: number | null;
  load: number | null;
  FCP: number | null;
  LCP: number | null;
};

type PageResult = {
  url: string;
  title: string;
  content: string;
  perf: Perf;
};

// 小工具：整理文字（壓縮空白、截斷）
function tidy(text: string, max = 1200): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max) + '…' : t;
}

// 僅跑 Chromium 以縮短時間（若 config 已限定，可忽略此檢查）
test.describe('ECS About Introduction perf crawl', () => {
  test('crawl left menu pages and export JSON', async ({ page, browserName }) => {
    // 僅在 chromium 執行；其他瀏覽器直接跳過
    test.skip(browserName !== 'chromium', '只在 Chromium 執行此測試');

    const base = 'https://www.ecs.com.tw/en/about';
    const paths = [
      'introduction',
      'milestone',
      'core-value',
      'business-channel',
      'product-category',
      'certificate',
    ];

    const results: PageResult[] = [];

    for (const p of paths) {
      // 在導航前註冊 LCP 觀測（buffered:true 可補抓早期事件）
      await page.addInitScript(() => {
        // @ts-ignore
        (window as any).__lcp = null;
        try {
          // @ts-ignore
          const po = new PerformanceObserver((entryList) => {
            const entries = entryList.getEntries();
            const last = entries[entries.length - 1] as any;
            // @ts-ignore
            (window as any).__lcp = last;
          });
          // @ts-ignore
          po.observe({ type: 'largest-contentful-paint', buffered: true });
        } catch {}
      });

      await page.goto(`${base}/${p}`, { waitUntil: 'domcontentloaded' });

      // 嘗試關閉 Cookie 橫幅
      try {
        const ok = page.getByRole('button', { name: 'OK' });
        if (await ok.isVisible({ timeout: 1000 }).catch(() => false)) {
          await ok.click({ timeout: 1000 }).catch(() => {});
        }
      } catch {}

      // 等待主要內容與較空閒的網路狀態
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

      // 擷取內容與效能
      const data = await page.evaluate(() => {
        const title = document.title?.trim() || (document.querySelector('h1')?.textContent || '').trim();

        // 以 article 區塊為主，撈取標題與段落、條列
        const articles = Array.from(document.querySelectorAll('article'));
        const pieces: string[] = [];
        if (articles.length) {
          for (const a of articles) {
            const h = (a.querySelector('h1,h2,h3,h4,h5')?.textContent || '').trim();
            const paras = Array.from(a.querySelectorAll('p, li'))
              .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
              .filter(Boolean)
              .slice(0, 20);
            const seg = [h, ...paras].filter(Boolean).join('\n');
            if (seg) pieces.push(seg);
          }
        }
        let content = pieces.join('\n');
        if (!content) {
          // 後備：靠 h1 區塊附近的文案
          const h1 = document.querySelector('h1');
          const scope = h1?.closest('section, main, div') || document.body;
          const paras = Array.from(scope.querySelectorAll('p, li')).slice(0, 30);
          content = paras
            .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join('\n');
        }

        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0] as PerformanceEntry | undefined;
        // @ts-ignore
        const lcpEntry = (window as any).__lcp as any | null;

        const perf = {
          ttfb: nav ? Math.round(nav.responseStart) : null,
          domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
          load: nav ? Math.round(nav.loadEventEnd) : null,
          FCP: fcpEntry ? Math.round((fcpEntry as any).startTime || 0) : null,
          LCP: lcpEntry
            ? Math.round((lcpEntry.renderTime || lcpEntry.loadTime || lcpEntry.startTime || 0))
            : null,
        };

        return {
          url: location.href,
          title,
          content,
          perf,
        };
      });

      results.push({
        url: data.url,
        title: data.title,
        content: tidy(data.content, 1200),
        perf: data.perf,
      });
    }

    // 確保輸出資料夾存在並寫出 JSON
    const outDir = path.resolve(process.cwd(), 'test-results');
    const outFile = path.join(outDir, 'ecs-introduction.json');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    const payload = {
      timestamp: new Date().toISOString(),
      count: results.length,
      results,
    };
    fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), 'utf-8');

    // 基本驗證
    expect(results.length).toBeGreaterThanOrEqual(6);
  });
});
