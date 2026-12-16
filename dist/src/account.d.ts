import { Page } from 'playwright';
/**
 * Account-side helpers only. This module deliberately reads NO market prices:
 * Yahoo Finance is the sole market-price provider; Headway is used for login, account access,
 * order execution and broker confirmations.
 */
/** Account "Margin: $x" value (not "Free Margin"). Hard evidence that a position opened/closed. */
export declare function parseMargin(text: string): number | null;
export declare function readMargin(page: Page): Promise<number | null>;
/**
 * Type a symbol into the search box and wait for the filtered list to update.
 * Works for any pair (EURUSD, GBPUSD, XAUUSD, ...) - not hard-coded.
 */
export declare function typeSymbolSearch(page: Page, symbol: string): Promise<boolean>;
/**
 * Full pipeline for any pair:
 *   1. Ensure Quotes / search panel is available
 *   2. Type the symbol into Search
 *   3. Click the matching result (select / accept it)
 *   4. If still not listed, try an explicit Add action, then re-select
 *
 * Returns true when the symbol is visible / selected and ready for order entry.
 * Does not read prices.
 */
export declare function searchAndSelectSymbol(page: Page, symbol: string): Promise<boolean>;
/**
 * True if the symbol name appears anywhere useful in the terminal UI.
 * Uses exact match first, then case-insensitive substring, then body text.
 * Does not read prices.
 */
export declare function symbolListed(page: Page, symbol: string): Promise<boolean>;
/**
 * Wait until the symbol is discoverable and selected.
 * Opens Quotes, runs search -> select -> add for any pair.
 */
export declare function waitForSymbol(page: Page, symbol: string, timeoutMs?: number): Promise<boolean>;
