/** Replace the symbol's open positions with one verified AI trade. */
import type { OpenPosition } from './positions';
import type { ApprovedOrder } from './signalRisk';
export interface ExecDeps {
    readPositions(): Promise<OpenPosition[]>;
    close(tickets: string[]): Promise<unknown>;
    /** Fresh quote and risk check after closing; null means the signal no longer passes. */
    revalidate(): Promise<ApprovedOrder | null>;
    submit(order: ApprovedOrder): Promise<{
        outcome: string;
    }>;
    setStops(ticket: string, sl: number, tp: number): Promise<unknown>;
    wait(ms: number): Promise<unknown>;
}
export interface ExecResult {
    status: 'EXECUTED' | 'NOT_OPENED' | 'CHECK_ACCOUNT';
    reason: string;
    closed: string[];
    ticket: string | null;
}
export declare function replaceWithSignal(deps: ExecDeps, attempts?: number): Promise<ExecResult>;
