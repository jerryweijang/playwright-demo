import { Page, APIRequestContext, TestInfo } from '@playwright/test';

/**
 * MCP 模式抽象：本檔案暫以直接呼叫 Playwright API 模擬。
 * 未來可以改為：透過 MCP Server 發送 JSON-RPC 指令 -> Server 持有真正的 Page。
 */
export interface McpActionResult<T=unknown> { ok: boolean; data?: T; message?: string; }

export class PlaywrightMcpClient {
  constructor(private page: Page, private request: APIRequestContext, private testInfo: TestInfo) {}

  async navigate(url: string): Promise<McpActionResult<{ title: string; url: string }>> {
    try {
      await this.page.goto(url);
      const title = await this.safeTitle();
      return { ok: true, data: { title, url: this.page.url() } };
    } catch (e: any) {
      return { ok: false, message: 'navigate fail: ' + e?.message };
    }
  }

  async waitForVisible(selector: string, timeout = 5000): Promise<McpActionResult> {
    try {
      await this.page.locator(selector).first().waitFor({ state: 'visible', timeout });
      return { ok: true };
    } catch (e: any) {
      return { ok: false, message: `waitForVisible timeout selector=${selector}` };
    }
  }

  async click(selector: string, options: { timeout?: number } = {}): Promise<McpActionResult> {
    try {
      await this.page.locator(selector).first().click({ timeout: options.timeout ?? 5000 });
      return { ok: true };
    } catch (e: any) {
      return { ok: false, message: `click failed selector=${selector} msg=${e?.message}` };
    }
  }

  async clickRole(role: string, name: RegExp, options: { timeout?: number } = {}): Promise<McpActionResult> {
    try {
      await this.page.getByRole(role as any, { name }).first().click({ timeout: options.timeout ?? 5000 });
      return { ok: true };
    } catch (e: any) {
      return { ok: false, message: `clickRole failed role=${role} name=${name} msg=${e?.message}` };
    }
  }

  async screenshot(name: string, fullPage = true): Promise<McpActionResult<{ path: string }>> {
    try {
      const path = this.testInfo.outputPath(name);
      await this.page.screenshot({ path, fullPage });
      return { ok: true, data: { path } };
    } catch (e: any) {
      return { ok: false, message: 'screenshot failed ' + e?.message };
    }
  }

  async listNavLinks(): Promise<string[]> {
    try {
      return await this.page.locator('nav a, .UnderlineNav-item').allInnerTexts();
    } catch {
      return [];
    }
  }

  private async safeTitle(): Promise<string> {
    try { return await this.page.title(); } catch { return ''; }
  }
}
