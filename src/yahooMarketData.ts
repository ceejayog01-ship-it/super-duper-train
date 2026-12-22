import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import type { AnalysisTimeframe } from './strategyTypes';

export interface YahooCandle { time: string; open: number; high: number; low: number; close: number; }
export interface YahooMarketData {
  provider: 'Yahoo Finance'; ticker: string; symbol: string; timeframe: AnalysisTimeframe;
  retrievedAt: string; latestCandleAt: string; latestReferencePrice: number;
  priceSemantics: string; candleCount: number; candles: YahooCandle[];
  isProxy: boolean; executionCompatible: boolean; executionBlockReason?: string;
}

export async function fetchYahooMarketData(symbol: string, timeframe: AnalysisTimeframe): Promise<YahooMarketData> {
  const out = path.resolve('artifacts/market-data', `${symbol}_${timeframe}_${Date.now()}.json`);
  await fs.mkdir(path.dirname(out), { recursive: true });
  const script = path.resolve('scripts/yahoo_market_data.py');
  const python = process.env.PYTHON_BIN || 'python';
  await new Promise<void>((resolve, reject) => {
    const child = spawn(python, [script, '--symbol', symbol, '--timeframe', timeframe, '--out', out], { env: process.env, stdio: ['ignore','inherit','inherit'] });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`yahoo_market_data_exit_${code}`)));
  });
  const data = JSON.parse(await fs.readFile(out, 'utf8')) as YahooMarketData;
  if (data.provider !== 'Yahoo Finance' || data.symbol !== symbol || data.timeframe !== timeframe || data.candles.length < 50) throw new Error('yahoo_market_data_contract_invalid');
  if (!Number.isFinite(data.latestReferencePrice) || data.latestReferencePrice <= 0) throw new Error('yahoo_reference_price_invalid');
  if (typeof data.isProxy !== 'boolean' || typeof data.executionCompatible !== 'boolean') throw new Error('yahoo_market_data_execution_policy_missing');
  if (symbol.toUpperCase() === 'XAUUSD' && data.ticker === 'GC=F' && data.executionCompatible !== false) throw new Error('yahoo_gold_futures_proxy_must_not_be_execution_compatible');
  return data;
}
