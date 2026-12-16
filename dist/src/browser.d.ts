import { Browser, BrowserContext, Page } from 'playwright';
export interface BrowserOptions {
    headless?: boolean;
    slowMo?: number;
    userDataDir?: string;
    proxyServer?: string;
    timeout?: number;
}
export declare function launchBrowser(opts?: BrowserOptions): Promise<{
    browser: Browser;
    context: BrowserContext;
    page: Page;
}>;
export declare function closeBrowser(browser: Browser, context: BrowserContext): Promise<void>;
