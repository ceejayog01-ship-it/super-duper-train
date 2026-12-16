import type { AnalysisTimeframe } from './openRouterVision';
export interface SqueezeSignal {
    symbol: string;
    timeframe: AnalysisTimeframe;
    direction: 'BUY' | 'SELL';
    entry: number;
    stopLoss: number;
    takeProfit: number;
    atr: number;
    lotSize: number;
    riskReward: number;
    candleTime: string;
    generatedAt: string;
    strategy: 'SqueezeMomentum';
    confidence: 0;
    explanation: string;
}
export declare function runSqueezeMomentum(symbol: string, timeframe: AnalysisTimeframe): Promise<{
    marketData: import("./yahooMarketData").YahooMarketData;
    result: {
        signal: SqueezeSignal | null;
        alreadyProcessed: boolean;
        candleTime: string;
    };
    reportPath: string;
    statePath: string;
}>;
