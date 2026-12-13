import * as assert from 'assert';
import { parseTradeTab } from '../src/positions';
import { positiveNumber, parseTimestamp } from '../src/headwayAdapters';
import { validateAndSizeSignal } from '../src/signalRisk';

const [big] = parseTradeTab('EURUSD 1549019250 12.01 23:15:34 sell 1.50 1.08547 1.08563', 'EURUSD');
assert.strictEqual(big.lots, 1.5, 'volumes of 1 lot or more must not become 0.5');
assert.strictEqual(big.openPrice, 1.08547);
assert.strictEqual(parseTradeTab('XAUUSD 1549019251 buy 0.10 2650.12', 'XAUUSD')[0].openPrice, 2650.12);

assert.strictEqual(positiveNumber('7 034.14', 'x'), 7034.14);
assert.strictEqual(positiveNumber('$7,125.38', 'x'), 7125.38);
for (const bad of ['1,08550', '-5.00', '', '0.00']) assert.throws(() => positiveNumber(bad, 'x'), bad);
assert.throws(() => parseTimestamp('2026-12-05 12:00:00', 'x'), 'zone-less time is ambiguous');
assert.strictEqual(parseTimestamp('1796472000', 'x'), 1796472000000);

const now = Date.parse('2026-12-05T12:00:00Z'), at = new Date(now).toISOString();
const result = validateAndSizeSignal(
  { symbol: 'EURUSD', direction: 'BUY', entry: 1.1, stopLoss: 1.099, takeProfit: 1.103, confidence: 90, generatedAt: at },
  { symbol: 'EURUSD', bid: 1.1001, ask: 1.1002, capturedAt: at, source: 'broker' },
  { equity: 10000, positions: [] },
  { symbol: 'EURUSD', tickSize: 0.0001, tickValuePerLot: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01 },
  { maxRiskPercent: 1, minRewardRisk: 1.5, minConfidence: 70, maxSignalAgeMs: 60000, maxQuoteAgeMs: 10000, maxEntryDeviationTicks: 2, maxTotalLotsPerSymbol: 5 }, now);
assert.ok(result.approved, result.reasons.join());
// stop is 12 ticks from the fill price (not 10 from the AI entry): 100 / 120 = 0.83 lots
assert.strictEqual(result.order!.lots, 0.83);
console.log('regressions: all assertions passed');

// Runs must not depend on .env.example carrying the selectors.
import { applyHeadwayDefaults } from '../src/headwayDefaults';
const bare: NodeJS.ProcessEnv = { HW_CHART_SCREENSHOT_SELECTOR: '', HW_CHART_IDENTITY_SELECTOR: '.mine' };
applyHeadwayDefaults(bare);
assert.ok(bare.HW_CHART_SYMBOL_INPUT_SELECTOR && bare.HW_CHART_SCREENSHOT_SELECTOR && bare.HW_POSITION_CANCEL_SELECTOR);
assert.strictEqual(bare.HW_CHART_IDENTITY_SELECTOR, '.mine');

import { instrumentSpec } from '../src/headwayTradingPipeline';
applyHeadwayDefaults();
for (const s of ['EURUSD', 'GBPUSD', 'GBPJPY', 'USDCHF', 'XAUUSD']) assert.strictEqual(instrumentSpec(s).symbol, s);
assert.strictEqual(instrumentSpec('XTIUSD').tickValuePerLot, 0, 'zero is rejected by contract_spec_valid');
