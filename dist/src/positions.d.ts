/** Trade / positions table reader for Headway MT5 web terminal. */
import { Page, Locator } from 'playwright';
export interface OpenPosition {
    ticket?: string;
    symbol: string;
    side: 'buy' | 'sell';
    lots: number;
    openPrice: number;
    sl?: number;
    tp?: number;
    profit?: number;
    openTime?: string;
    raw?: string;
}
/**
 * Parse free text from the Trade / positions area.
 * Tolerant of table cells joined with spaces or newlines.
 */
export declare function parseTradeTab(text: string, symbolFilter?: string): OpenPosition[];
/**
 * Headway often renders the positions grid without classic <tr> rows.
 * Prefer ticket-number text nodes, then walk up to a clickable row-like parent.
 */
export declare function findPositionRows(page: Page, symbol?: string): Promise<Locator[]>;
export declare function readOpenPositions(page: Page, symbol?: string): Promise<OpenPosition[]>;
/** Like readOpenPositions, but an unreadable table is an error rather than "no positions". */
export declare function readOpenPositionsStrict(page: Page, symbol: string): Promise<OpenPosition[]>;
/** True if the ticket id is still visible anywhere in the terminal. */
export declare function ticketStillOpen(page: Page, ticket: string): Promise<boolean>;
