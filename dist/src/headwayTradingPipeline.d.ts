import type { Page } from 'playwright';
import { type InstrumentRiskSpec, type IndependentQuote } from './signalRisk';
import type { AnalysisTimeframe } from './openRouterVision';
export declare function instrumentSpec(symbol: string): InstrumentRiskSpec;
export declare function analyseAndValidateHeadway(page: Page, symbolInput: string, timeframe: AnalysisTimeframe): Promise<{
    reportPath: string;
    revalidate: () => Promise<import("./signalRisk").ApprovedOrder | null>;
    createdAt: string;
    marketData: {
        provider: "Yahoo Finance";
        ticker: string;
        symbol: string;
        timeframe: AnalysisTimeframe;
        candleCount: number;
        latestCandleAt: string;
        latestReferencePrice: number;
        priceSemantics: string;
    };
    signal: import("./openRouterVision").ChartSignal;
    independentQuote: IndependentQuote;
    account: {
        equity: number;
    };
    riskValidation: import("./signalRisk").SignalValidation;
    reason: string;
}>;
