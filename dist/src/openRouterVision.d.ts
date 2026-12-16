export type AnalysisTimeframe = 'M30' | 'H1' | 'H4';
export type SignalDirection = 'BUY' | 'SELL' | 'WAIT';
export interface ChartSignal {
    symbol: string;
    timeframe: AnalysisTimeframe;
    direction: SignalDirection;
    entry: number;
    stopLoss: number;
    takeProfit: number;
    rewardRisk: number;
    trend: string;
    entryConfirmation: string;
    confidence: number;
    explanation: string;
    generatedAt: string;
    provider: 'OpenRouter';
    model: string;
}
export declare function analyzeChartImage(input: {
    imagePath: string;
    symbol: string;
    timeframe: AnalysisTimeframe;
    apiKey?: string;
    model?: string;
}): Promise<ChartSignal>;
