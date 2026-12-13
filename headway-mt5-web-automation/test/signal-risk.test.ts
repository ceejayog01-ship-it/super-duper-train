import * as assert from 'assert';
import { validateAndSizeSignal, AiSignal, IndependentQuote, AccountRiskSnapshot, InstrumentRiskSpec, RiskPolicy } from '../src/signalRisk';

const now = Date.parse('2026-12-05T12:00:00.000Z');
const signal: AiSignal = { symbol: 'EURUSD', direction: 'BUY', entry: 1.1000, stopLoss: 1.0990, takeProfit: 1.1020, confidence: 85, generatedAt: new Date(now).toISOString() };
const quote: IndependentQuote = { symbol: 'EURUSD', bid: 1.0999, ask: 1.1000, capturedAt: new Date(now).toISOString(), source: 'independent-broker-quote' };
const account: AccountRiskSnapshot = { equity: 10_000, positions: [] };
const spec: InstrumentRiskSpec = { symbol: 'EURUSD', tickSize: 0.0001, tickValuePerLot: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01 };
const policy: RiskPolicy = { maxRiskPercent: 1, minRewardRisk: 1.5, minConfidence: 70, maxSignalAgeMs: 60_000, maxQuoteAgeMs: 10_000, maxEntryDeviationTicks: 2, maxTotalLotsPerSymbol: 1 };

const good = validateAndSizeSignal(signal, quote, account, spec, policy, now);
assert.strictEqual(good.approved, true);
assert.ok(good.order);
assert.strictEqual(good.order!.lots, 1);
assert.ok(good.order!.riskPercent <= 1 + 1e-8);

const stale = validateAndSizeSignal(signal, { ...quote, capturedAt: new Date(now - 20_000).toISOString() }, account, spec, policy, now);
assert.strictEqual(stale.approved, false);
assert.ok(stale.reasons.includes('independent_quote_stale'));

const badSl = validateAndSizeSignal({ ...signal, stopLoss: 1.1010 }, quote, account, spec, policy, now);
assert.strictEqual(badSl.approved, false);
assert.ok(badSl.reasons.includes('stop_loss_on_wrong_side_of_entry'));

const wait = validateAndSizeSignal({ ...signal, direction: 'WAIT' }, quote, account, spec, policy, now);
assert.strictEqual(wait.approved, false);
assert.ok(wait.reasons.includes('signal_is_wait_or_invalid_direction'));

const alreadyOpen: AccountRiskSnapshot = { equity: 10_000, positions: [{ symbol: 'EURUSD', side: 'buy', lots: 0.1, openPrice: 1.1, ticket: '12345678' }] };
const duplicate = validateAndSizeSignal(signal, quote, alreadyOpen, spec, policy, now);
assert.strictEqual(duplicate.approved, true, 'existing positions never block a signal');

const farEntry = validateAndSizeSignal({ ...signal, entry: 1.1050 }, quote, account, spec, policy, now);
assert.strictEqual(farEntry.approved, false);
assert.ok(farEntry.reasons.includes('suggested_entry_too_far_from_independent_live_quote'));

const tooLargeRisk = validateAndSizeSignal({ ...signal, stopLoss: 1.0900 }, quote, account, spec, policy, now);
assert.strictEqual(tooLargeRisk.approved, false);
assert.ok(tooLargeRisk.reasons.includes('reward_risk_below_minimum'));

console.log('signal-risk: all assertions passed');
