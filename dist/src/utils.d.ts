import { Page, Locator } from 'playwright';
export declare function findFirstVisible(page: Page, selectors: readonly string[], timeout?: number): Promise<Locator | null>;
export declare function safeClick(page: Page, selectors: readonly string[], description: string, timeout?: number): Promise<boolean>;
export declare function safeFill(page: Page, selectors: readonly string[], value: string, description: string, timeout?: number): Promise<boolean>;
export declare function screenshotOnFailure(page: Page, name: string): Promise<void>;
export declare function sleep(ms: number): Promise<unknown>;
/** Save a screenshot and structured, credential-free diagnostics for login verification. */
export declare function savePostLoginDiagnostics(page: Page, name: string, report: Record<string, unknown>): Promise<void>;
