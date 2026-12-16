import type { AnalysisTimeframe } from './openRouterVision';
export declare const ANALYSIS_SYMBOLS: readonly ["EURUSD", "XAUUSD", "GBPJPY", "GBPUSD", "USDCHF", "XTIUSD"];
export declare const ANALYSIS_TIMEFRAMES: AnalysisTimeframe[];
export declare function timeframeMs(tf: AnalysisTimeframe): number;
/** True only after a full candle interval plus configurable close-settlement delay. */
export declare function isCandleClosed(now: Date, tf: AnalysisTimeframe, settlementMs?: number): boolean;
export declare function latestClosedCandleOpen(now: Date, tf: AnalysisTimeframe, settlementMs?: number): Date;
export declare function shouldRunTimeframe(now: Date, tf: AnalysisTimeframe, settlementMs?: number): boolean;
