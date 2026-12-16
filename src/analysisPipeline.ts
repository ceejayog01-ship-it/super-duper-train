import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { analyzeChartImage, AnalysisTimeframe, ChartSignal } from './openRouterVision';

export interface ChartCapture { imagePath: string; symbol: string; timeframe: AnalysisTimeframe; capturedAt: string; chartCandleCloseAt: string; }
/** Screenshot adapter contract: caller must capture the actual visible chart after selecting symbol/timeframe. */
export interface ChartCaptureProvider { capture(symbol: string, timeframe: AnalysisTimeframe): Promise<ChartCapture>; }
export interface AnalysisResult { capture: ChartCapture; signal: ChartSignal; status: 'SIGNAL_ONLY' | 'WAIT' | 'REJECTED'; reason: string; }

export async function runChartAnalysis(provider: ChartCaptureProvider, symbol: string, timeframe: AnalysisTimeframe, outDir = 'artifacts/ai-analysis'): Promise<AnalysisResult> {
  const capture = await provider.capture(symbol, timeframe);
  if (capture.symbol.toUpperCase() !== symbol.toUpperCase() || capture.timeframe !== timeframe) throw new Error('capture_symbol_or_timeframe_mismatch');
  const captured = Date.parse(capture.capturedAt), candleClose = Date.parse(capture.chartCandleCloseAt);
  if (!Number.isFinite(captured) || !Number.isFinite(candleClose) || captured < candleClose) throw new Error('chart_candle_not_confirmed_closed');
  const signal = await analyzeChartImage({ imagePath: capture.imagePath, symbol, timeframe });
  const result: AnalysisResult = { capture, signal, status: signal.direction === 'WAIT' ? 'WAIT' : 'SIGNAL_ONLY', reason: 'AI analysis is advisory; independent broker quote, account equity, contract specification and risk gate are mandatory before any order.' };
  await fs.mkdir(outDir, { recursive: true });
  const filename = `${symbol}_${timeframe}_${Date.now()}.json`;
  await fs.writeFile(path.join(outDir, filename), JSON.stringify(result, null, 2));
  return result;
}
