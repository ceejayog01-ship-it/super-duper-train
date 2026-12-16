import { AnalysisTimeframe, ChartSignal } from './openRouterVision';
export interface ChartCapture {
    imagePath: string;
    symbol: string;
    timeframe: AnalysisTimeframe;
    capturedAt: string;
    chartCandleCloseAt: string;
}
/** Screenshot adapter contract: caller must capture the actual visible chart after selecting symbol/timeframe. */
export interface ChartCaptureProvider {
    capture(symbol: string, timeframe: AnalysisTimeframe): Promise<ChartCapture>;
}
export interface AnalysisResult {
    capture: ChartCapture;
    signal: ChartSignal;
    status: 'SIGNAL_ONLY' | 'WAIT' | 'REJECTED';
    reason: string;
}
export declare function runChartAnalysis(provider: ChartCaptureProvider, symbol: string, timeframe: AnalysisTimeframe, outDir?: string): Promise<AnalysisResult>;
