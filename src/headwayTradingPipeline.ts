/** Yahoo Finance OHLC -> OpenRouter analysis -> independent reference-price/account checks.
 * Headway is intentionally limited to authenticated account access, execution,
 * position inventory, broker confirmations and SL/TP management.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Page } from 'playwright';
import { readHeadwayEquity } from './headwayAdapters';
import { readOpenPositionsStrict } from './positions';
import { analyzeYahooCandles } from './openRouterMarket';
import { fetchYahooMarketData } from './yahooMarketData';
import { validateAndSizeSignal, riskPolicyFromEnv, type InstrumentRiskSpec, type IndependentQuote } from './signalRisk';
import type { AnalysisTimeframe } from './strategyTypes';

export function instrumentSpec(symbol: string): InstrumentRiskSpec {
  const raw = process.env.INSTRUMENT_RISK_SPECS_JSON;
  if (!raw) throw new Error('INSTRUMENT_RISK_SPECS_JSON_missing_contract_specs_are_not_guessed');
  let parsed: Record<string, InstrumentRiskSpec>;
  try { parsed = JSON.parse(raw); } catch { throw new Error('INSTRUMENT_RISK_SPECS_JSON_invalid_json'); }
  const spec = parsed[symbol.toUpperCase()];
  if (!spec || spec.symbol?.toUpperCase() !== symbol.toUpperCase()) throw new Error(`contract_spec_missing:${symbol}`);
  return spec;
}

export async function analyseAndValidateHeadway(page: Page, symbolInput: string, timeframe: AnalysisTimeframe) {
  const symbol = symbolInput.trim().toUpperCase();
  const marketData = await fetchYahooMarketData(symbol, timeframe);
  const signal = await analyzeYahooCandles(marketData);
  const spec = instrumentSpec(symbol);
  const validate = async (extraAgeMs = 0) => {
    const [freshData, equity, positions] = await Promise.all([fetchYahooMarketData(symbol, timeframe), readHeadwayEquity(page), readOpenPositionsStrict(page, symbol)]);
    const quote: IndependentQuote = {
      symbol, bid: freshData.latestReferencePrice, ask: freshData.latestReferencePrice,
      capturedAt: freshData.latestCandleAt,
      source: `Yahoo Finance ${freshData.ticker} candle-close reference (not broker bid/ask)`,
    };
    const policy = riskPolicyFromEnv();
    policy.maxSignalAgeMs += extraAgeMs;
    return { quote, equity, marketData: freshData, validation: validateAndSizeSignal(signal, quote, { equity, positions }, spec, policy) };
  };
  const { quote, equity, validation } = await validate();
  const result = {
    createdAt: new Date().toISOString(), marketData: { provider: marketData.provider, ticker: marketData.ticker, symbol, timeframe, candleCount: marketData.candleCount, latestCandleAt: marketData.latestCandleAt, latestReferencePrice: marketData.latestReferencePrice, priceSemantics: marketData.priceSemantics },
    signal, independentQuote: quote, account: { equity }, riskValidation: validation,
    reason: validation.approved ? 'Risk gate passed using Yahoo reference pricing; actual broker fill may differ.' : 'NO TRADE: one or more independent validation checks failed.',
  };
  const outDir = path.resolve(process.env.AI_REPORT_DIR || 'artifacts/ai-analysis');
  await fs.mkdir(outDir, { recursive: true });
  const out = path.join(outDir, `${symbol}_${timeframe}_${Date.now()}_validated.json`);
  await fs.writeFile(out, JSON.stringify(result, null, 2) + '\n');
  return { ...result, reportPath: out, revalidate: async () => (await validate(120_000)).validation.order };
}
