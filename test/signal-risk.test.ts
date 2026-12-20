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
assert.strictEqual(duplicate.approved, true, 'existing positions do not automatically block a signal');
assert.strictEqual(duplicate.order!.lots, 0.9, 'new order is limited to remaining symbol exposure capacity');
const exposureFull: AccountRiskSnapshot = { equity: 10_000, positions: [{ symbol: 'EURUSD', side: 'buy', lots: 1, openPrice: 1.1, ticket: '12345679' }] };
const atExposureLimit = validateAndSizeSignal(signal, quote, exposureFull, spec, policy, now);
assert.strictEqual(atExposureLimit.approved, false, 'a new signal is rejected when existing symbol exposure has exhausted the configured cap');
assert.ok(atExposureLimit.reasons.includes('existing_symbol_exposure_at_or_above_maximum'));

const farEntry = validateAndSizeSignal({ ...signal, entry: 1.1050 }, quote, account, spec, policy, now);
assert.strictEqual(farEntry.approved, false);
assert.ok(farEntry.reasons.includes('suggested_entry_too_far_from_independent_live_quote'));

const tooLargeRisk = validateAndSizeSignal({ ...signal, stopLoss: 1.0900 }, quote, account, spec, policy, now);
assert.strictEqual(tooLargeRisk.approved, false);
assert.ok(tooLargeRisk.reasons.includes('reward_risk_below_minimum'));

console.log('signal-risk: all assertions passed');

const squeezeSignal: AiSignal = { ...signal, confidence: 0, source: 'SqueezeMomentum', requestedLots: 0.08, stopLoss: 1.0990, takeProfit: 1.1020 };
const squeezeApproved = validateAndSizeSignal(squeezeSignal, quote, account, spec, policy, now);
assert.strictEqual(squeezeApproved.approved, true, 'deterministic Squeeze Momentum does not use OpenRouter confidence');
assert.strictEqual(squeezeApproved.order!.lots, 0.08, 'Squeeze Momentum uses its requested 0.08 lots when risk allows');
const squeezeRiskTooHigh = validateAndSizeSignal(squeezeSignal, quote, account, spec, { ...policy, maxRiskPercent: 0.001 }, now);
assert.strictEqual(squeezeRiskTooHigh.approved, false, '0.08 lots is rejected rather than reduced below requested minimum when risk budget is insufficient');
const squeezeBrokerMin = validateAndSizeSignal(squeezeSignal, quote, account, { ...spec, minLot: 0.1 }, policy, now);
assert.strictEqual(squeezeBrokerMin.approved, false, 'broker minimum above 0.08 prevents the trade');
