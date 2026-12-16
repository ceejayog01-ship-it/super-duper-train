import type { AnalysisTimeframe } from './openRouterVision';
export interface YahooCandle {
    time: string;
    open: number;
    high: number;
    low: number;
    close: number;
}
export interface YahooMarketData {
    provider: 'Yahoo Finance';
    ticker: string;
    symbol: string;
    timeframe: AnalysisTimeframe;
    retrievedAt: string;
    latestCandleAt: string;
    latestReferencePrice: number;
    priceSemantics: string;
    candleCount: number;
    candles: YahooCandle[];
}
export declare function fetchYahooMarketData(symbol: string, timeframe: AnalysisTimeframe): Promise<YahooMarketData>;
