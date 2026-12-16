import type { ChartSignal } from './openRouterVision';
import type { YahooMarketData } from './yahooMarketData';
export declare function analyzeYahooCandles(data: YahooMarketData): Promise<ChartSignal>;
