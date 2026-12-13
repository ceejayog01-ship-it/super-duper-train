import type { AnalysisTimeframe } from './openRouterVision';
export const ANALYSIS_SYMBOLS = ['EURUSD','XAUUSD','GBPJPY','GBPUSD','USDCHF','XTIUSD'] as const;
export const ANALYSIS_TIMEFRAMES: AnalysisTimeframe[] = ['M30','H1','H4'];
export function timeframeMs(tf: AnalysisTimeframe): number { return tf === 'M30' ? 30*60_000 : tf === 'H1' ? 60*60_000 : 4*60*60_000; }
/** True only after a full candle interval plus configurable close-settlement delay. */
export function isCandleClosed(now: Date, tf: AnalysisTimeframe, settlementMs = 15_000): boolean {
  const interval = timeframeMs(tf); const remainder = now.getTime() % interval; return remainder >= 0 && remainder < settlementMs;
}
export function latestClosedCandleOpen(now: Date, tf: AnalysisTimeframe, settlementMs = 15_000): Date {
  const interval = timeframeMs(tf); const boundary = Math.floor((now.getTime()-settlementMs)/interval)*interval;
  return new Date(boundary-interval);
}
export function shouldRunTimeframe(now: Date, tf: AnalysisTimeframe, settlementMs = 15_000): boolean {
  return isCandleClosed(now, tf, settlementMs);
}
