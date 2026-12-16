/** Paired BUY then SELL. Each leg counts only when its new ticket is visible in the positions table. */
import type { OpenPosition } from './positions';
export type Side = 'buy' | 'sell';
export interface PairDeps {
    /** Must throw if the positions table cannot be read. */
    readPositions(): Promise<OpenPosition[]>;
    submit(side: Side): Promise<{
        outcome: string;
    }>;
    wait(ms: number): Promise<unknown>;
}
export interface PairResult {
    buy_outcome: string;
    sell_outcome: string;
    buy_ticket: string | null;
    sell_ticket: string | null;
    both_positions_confirmed: boolean;
    reason: string;
}
export declare function runPair(deps: PairDeps, lots: number, attempts?: number): Promise<PairResult>;
