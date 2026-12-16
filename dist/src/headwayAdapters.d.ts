import type { Page } from 'playwright';
import { type OpenPosition } from './positions';
import type { AnalysisTimeframe } from './openRouterVision';
import type { IndependentQuote, AccountRiskSnapshot } from './signalRisk';
/** Strict: "7 034.14", "$7,125.38", "1.08550". Comma decimals and negatives are rejected, not reinterpreted. */
export declare function positiveNumber(text: string, label: string): number;
/** Epoch seconds/milliseconds, or ISO with an explicit zone. Zone-less text would be read in host local time. */
export declare function parseTimestamp(raw: string, label: string): number;
export interface VerifiedChartCapture {
    imagePath: string;
    symbol: string;
    timeframe: AnalysisTimeframe;
    capturedAt: string;
    chartCandleCloseAt: string;
}
export declare function captureHeadwayChart(page: Page, symbolInput: string, timeframe: AnalysisTimeframe): Promise<VerifiedChartCapture>;
export declare function readHeadwayQuote(page: Page, symbolInput: string): Promise<IndependentQuote>;
/** Reads account equity from an explicitly mapped terminal account-summary element. */
export declare function readHeadwayEquity(page: Page): Promise<number>;
export declare function readHeadwayAccountRisk(page: Page, symbol: string): Promise<AccountRiskSnapshot>;
/**
 * Opens the exact position row, edits SL/TP using configured form controls, saves, then
 * reopens the row and verifies displayed SL/TP against requested prices. No success is
 * returned merely because a button was clicked.
 */
export declare function modifyAndVerifyPositionStops(page: Page, ticket: string, sl: number, tp: number): Promise<{
    ticket: string;
    stopLoss: number;
    takeProfit: number;
    verified: true;
}>;
/** Helper to check the currently parsed ticket inventory after a broker action. */
export declare function requirePositionTicket(page: Page, ticket: string, symbol: string): Promise<OpenPosition>;
