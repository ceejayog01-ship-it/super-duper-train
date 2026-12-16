import { Page } from 'playwright';
import { Policy } from './policy';
/**
 * Guarded demo-only manual-close order: a one-off connectivity/execution test, separate from the strategy contract
 * (the strategy lifecycle stays simulated at 0.50 lots). Order of safety:
 *   1. guards (pure, unit-tested) run BEFORE the browser is even launched;
 *   2. default is a DRY RUN that opens the ticket, sets volume, screenshots, and closes it WITHOUT clicking Buy/Sell;
 *   3. executing needs --execute AND ALLOW_ORDERS=yes (and, on a real account, REAL_ORDER_CONFIRM=REAL-<last 4 of login>);
 *   4. it refuses to click unless the account Margin is readable and the symbol is listed (so the result can be verified; no market price is read);
 *   5. Buy/Sell is clicked at most ONCE per run: there is no retry that could double-fire.
 * The ticket/close selectors are UNVERIFIED against the live terminal; run the dry run first and adjust config/selectors.ts.
 */
export declare const MAX_DUMMY_LOTS = 0.5;
export declare class OrderGuardError extends Error {
}
export interface OrderRequest {
    symbol: string;
    side: 'buy' | 'sell';
    lots: number;
    execute: boolean;
    closeAfter: boolean;
    allowExistingSymbolPosition?: boolean;
}
export interface OrderEnv {
    ALLOW_ORDERS?: string;
    REAL_ORDER_CONFIRM?: string;
    ORDER_SYMBOLS?: string;
    MT5_LOGIN?: string;
}
export declare function assertOrderAllowed(policy: Policy, req: OrderRequest, env: OrderEnv): void;
interface Stage {
    name: string;
    ok: boolean;
    detail: string;
}
export interface OrderReport {
    schema: 1;
    kind: 'DEMO_MANUAL_CLOSE_ORDER';
    account_mode: string;
    symbol: string;
    side: string;
    lots: number;
    execute: boolean;
    dry_run: boolean;
    close_requested: boolean;
    stages: Stage[];
    margin_before: number | null;
    margin_after_open: number | null;
    margin_after_close: number | null;
    opened_confirmed: boolean;
    closed_confirmed: boolean | null;
    outcome: string;
    started_at: string;
    finished_at: string;
    run_id: string;
}
export declare function runDummyOrder(page: Page, policy: Policy, req: OrderRequest, outDir?: string): Promise<OrderReport>;
/**
 * Close only the specified tickets using the verified Headway interaction:
 * tap the exact trade row, then tap its Close option. No right-click, X-icon,
 * chart button, or generic BUY/SELL control is used.
 */
export declare function closeSpecificTickets(page: Page, tickets: string[], timeoutMs?: number): Promise<{
    attempted: number;
    closed: number;
    details: string[];
}>;
export declare function orderExitCode(outcome: string): number;
export {};
