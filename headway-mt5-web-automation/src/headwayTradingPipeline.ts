/** Screenshot -> OpenRouter -> independent broker/account checks -> fail-closed risk decision.
 * This module does not submit orders; see aiExecution.ts.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Page } from 'playwright';
import { captureHeadwayChart, readHeadwayQuote, readHeadwayEquity } from './headwayAdapters';
import { analyzeChartImage, type AnalysisTimeframe } from './openRouterVision';
import { validateAndSizeSignal, riskPolicyFromEnv, type InstrumentRiskSpec } from './signalRisk';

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
  const capture = await captureHeadwayChart(page, symbol, timeframe);
  const signal = await analyzeChartImage({ imagePath: capture.imagePath, symbol, timeframe });
  const spec = instrumentSpec(symbol);
  // Open positions are deliberately not an input: they never block a signal.
  const validate = async (extraAgeMs = 0) => {
    const [quote, equity] = await Promise.all([readHeadwayQuote(page, symbol), readHeadwayEquity(page)]);
    const policy = riskPolicyFromEnv();
    policy.maxSignalAgeMs += extraAgeMs;
    return { quote, equity, validation: validateAndSizeSignal(signal, quote, { equity, positions: [] }, spec, policy) };
  };
  const { quote, equity, validation } = await validate();

  const result = {
    createdAt: new Date().toISOString(), capture, signal, independentQuote: quote,
    account: { equity },
    riskValidation: validation,
    reason: validation.approved ? 'Risk gate passed.' : 'NO TRADE: one or more independent validation checks failed.',
  };
  const outDir = path.resolve(process.env.AI_REPORT_DIR || 'artifacts/ai-analysis');
  await fs.mkdir(outDir, { recursive: true });
  const out = path.join(outDir, `${symbol}_${timeframe}_${Date.now()}_validated.json`);
  await fs.writeFile(out, JSON.stringify(result, null, 2) + '\n');
  // The extra age covers the time spent closing previous positions.
  return { ...result, reportPath: out, revalidate: async () => (await validate(120_000)).validation.order };
}
