export type AnalysisTimeframe = 'M30' | 'H1' | 'H4';

export interface ChartSignal {
  symbol: string;
  timeframe: AnalysisTimeframe;
  direction: 'BUY' | 'SELL' | 'WAIT';
  entry: number;
  stopLoss: number;
  takeProfit: number;
  rewardRisk: number;
  trend: string;
  entryConfirmation: string;
  confidence: number;
  explanation: string;
  generatedAt: string;
  provider: string;
  model?: string;
}
