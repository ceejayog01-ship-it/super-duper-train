/**
 * Independent pre-trade signal validation and risk sizing.
 * The AI is treated as an untrusted signal source: it never supplies the quote,
 * account equity, contract economics, open-position inventory or final lot size.
 */
import type { OpenPosition } from './positions';

export type SignalDirection = 'BUY' | 'SELL' | 'WAIT';
export interface AiSignal {
  symbol: string;
  direction: SignalDirection;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  confidence: number; // 0..100
  generatedAt: string; // ISO timestamp
  explanation?: string;
  source?: 'OpenRouter' | 'SqueezeMomentum';
  requestedLots?: number;
}
export interface IndependentQuote {
  symbol: string;
  bid: number;
  ask: number;
  capturedAt: string;
  source: string; // e.g. broker quote feed; must not be the AI response
}
export interface AccountRiskSnapshot {
  equity: number;
  positions: OpenPosition[];
}
export interface InstrumentRiskSpec {
  symbol: string;
  tickSize: number;
  tickValuePerLot: number; // account-currency value of one tick for 1.0 lot
  minLot: number;
  maxLot: number;
  lotStep: number;
  maxEntryDeviationTicks?: number; // per-symbol override of RISK_MAX_ENTRY_DEVIATION_TICKS
}
export interface RiskPolicy {
  maxRiskPercent: number;
  minRewardRisk: number;
  minConfidence: number;
  maxSignalAgeMs: number;
  maxQuoteAgeMs: number;
  maxEntryDeviationTicks: number;
  maxTotalLotsPerSymbol: number;
}
export interface ApprovedOrder {
  symbol: string;
  side: 'buy' | 'sell';
  entryReference: number;
  stopLoss: number;
  takeProfit: number;
  lots: number;
  riskAmount: number;
  riskPercent: number;
  rewardRisk: number;
  quoteSource: string;
}
export interface SignalValidation {
  approved: boolean;
  reasons: string[];
  order: ApprovedOrder | null;
  checks: Record<string, boolean>;
}

const finitePositive = (n: number) => Number.isFinite(n) && n > 0;
/** The terminal rounds to the symbol's tick, so send prices already on it. */
const toTick = (price: number, tick: number) => Number((Math.round(price / tick) * tick).toFixed(8));
const floorToStep = (value: number, step: number) => Number((Math.floor(value / step + 1e-8) * step).toFixed(8));

/** Fail-closed validator: no order object is returned unless every required check passes. */
export function validateAndSizeSignal(
  signal: AiSignal,
  quote: IndependentQuote,
  account: AccountRiskSnapshot,
  spec: InstrumentRiskSpec,
  policy: RiskPolicy,
  nowMs = Date.now(),
): SignalValidation {
  const reasons: string[] = [];
  const checks: Record<string, boolean> = {};
  const check = (name: string, ok: boolean, reason: string) => {
    checks[name] = ok;
    if (!ok) reasons.push(reason);
  };
  const symbol = signal.symbol?.trim().toUpperCase();
  const direction = signal.direction;
  const quoteAge = nowMs - Date.parse(quote.capturedAt);
  const signalAge = nowMs - Date.parse(signal.generatedAt);

  check('direction_actionable', direction === 'BUY' || direction === 'SELL', 'signal_is_wait_or_invalid_direction');
  check('symbol_consistent', !!symbol && symbol === quote.symbol.toUpperCase() && symbol === spec.symbol.toUpperCase(), 'symbol_mismatch_between_signal_quote_and_contract');
  check('signal_prices_valid', finitePositive(signal.entry) && finitePositive(signal.stopLoss) && finitePositive(signal.takeProfit), 'signal_contains_invalid_entry_sl_or_tp');
  check('signal_timestamp_valid', Number.isFinite(Date.parse(signal.generatedAt)) && signalAge >= -30_000 && signalAge <= policy.maxSignalAgeMs, 'signal_stale_or_timestamp_invalid');
  check('confidence_threshold', signal.source === 'SqueezeMomentum' || (Number.isFinite(signal.confidence) && signal.confidence >= policy.minConfidence && signal.confidence <= 100), 'confidence_below_threshold_or_invalid');
  if (signal.requestedLots !== undefined) check('requested_lots_valid', finitePositive(signal.requestedLots) && signal.requestedLots >= spec.minLot && Math.abs(signal.requestedLots / spec.lotStep - Math.round(signal.requestedLots / spec.lotStep)) < 1e-6, 'requested_lots_below_broker_minimum_or_invalid_step');
  check('quote_valid', finitePositive(quote.bid) && finitePositive(quote.ask) && quote.ask >= quote.bid && !!quote.source.trim(), 'independent_quote_invalid_or_missing_source');
  check('quote_fresh', Number.isFinite(quoteAge) && quoteAge >= -5_000 && quoteAge <= policy.maxQuoteAgeMs, 'independent_quote_stale');
  check('account_equity_valid', finitePositive(account.equity), 'account_equity_unavailable_or_invalid');
  check('contract_spec_valid', finitePositive(spec.tickSize) && finitePositive(spec.tickValuePerLot) && finitePositive(spec.minLot) && finitePositive(spec.maxLot) && finitePositive(spec.lotStep), 'trusted_contract_spec_missing_or_invalid');

  if (direction !== 'BUY' && direction !== 'SELL') return { approved: false, reasons, order: null, checks };
  const buy = direction === 'BUY';
  const executableReference = buy ? quote.ask : quote.bid;
  const deviationTicks = Math.abs(signal.entry - executableReference) / spec.tickSize;
  check('entry_near_live_quote', Number.isFinite(deviationTicks) && deviationTicks <= (spec.maxEntryDeviationTicks ?? policy.maxEntryDeviationTicks) + 1e-6, 'suggested_entry_too_far_from_independent_live_quote');

  // Measure from the price that would actually fill, not the AI's suggested entry.
  const stopDistance = buy ? executableReference - signal.stopLoss : signal.stopLoss - executableReference;
  const rewardDistance = buy ? signal.takeProfit - executableReference : executableReference - signal.takeProfit;
  check('stop_loss_direction', stopDistance > 0, 'stop_loss_on_wrong_side_of_entry');
  check('take_profit_direction', rewardDistance > 0, 'take_profit_on_wrong_side_of_entry');
  const rewardRisk = stopDistance > 0 ? rewardDistance / stopDistance : 0;
  check('reward_risk_minimum', Number.isFinite(rewardRisk) && rewardRisk >= policy.minRewardRisk - 1e-6, 'reward_risk_below_minimum');

  const riskBudget = account.equity * policy.maxRiskPercent / 100;
  const riskPerLot = (stopDistance / spec.tickSize) * spec.tickValuePerLot;
  const rawLots = riskPerLot > 0 ? riskBudget / riskPerLot : 0;
  const lotsByRisk = floorToStep(rawLots, spec.lotStep);
  const existingSymbolLots = account.positions
    .filter(position => position.symbol.trim().toUpperCase() === symbol)
    .reduce((total, position) => total + position.lots, 0);
  const remainingSymbolCapacity = Math.max(0, policy.maxTotalLotsPerSymbol - existingSymbolLots);
  const lotsByExposure = floorToStep(remainingSymbolCapacity, spec.lotStep);
  check('symbol_exposure_capacity', lotsByExposure >= spec.minLot, 'existing_symbol_exposure_at_or_above_maximum');
  const requestedCap = signal.requestedLots === undefined ? Number.POSITIVE_INFINITY : floorToStep(signal.requestedLots, spec.lotStep);
  const lots = Math.min(lotsByRisk, lotsByExposure, floorToStep(spec.maxLot, spec.lotStep), requestedCap);
  check('risk_size_within_limits', finitePositive(lots) && lots >= spec.minLot && (signal.requestedLots === undefined || lots + 1e-8 >= signal.requestedLots), 'risk_sized_volume_below_minimum_or_requested_lots_or_zero');

  if (Object.values(checks).some(ok => !ok)) return { approved: false, reasons, order: null, checks };
  const riskAmount = riskPerLot * lots;
  const riskPercent = riskAmount / account.equity * 100;
  if (riskPercent > policy.maxRiskPercent + 1e-8) {
    reasons.push('calculated_risk_exceeds_policy_after_rounding');
    checks.risk_size_within_limits = false;
    return { approved: false, reasons, order: null, checks };
  }
  return {
    approved: true,
    reasons: [],
    checks,
    order: {
      symbol, side: buy ? 'buy' : 'sell', entryReference: executableReference,
      stopLoss: toTick(signal.stopLoss, spec.tickSize), takeProfit: toTick(signal.takeProfit, spec.tickSize), lots,
      riskAmount, riskPercent, rewardRisk, quoteSource: quote.source,
    },
  };
}

/** Parse strict, explicit risk settings. Missing values intentionally throw instead of guessing. */
export function riskPolicyFromEnv(env: NodeJS.ProcessEnv = process.env): RiskPolicy {
  const required = (key: string): number => {
    const value = Number(env[key]);
    if (!env[key] || !Number.isFinite(value) || value <= 0) throw new Error(`missing_or_invalid_${key}`);
    return value;
  };
  return {
    maxRiskPercent: required('RISK_MAX_PERCENT'),
    minRewardRisk: required('RISK_MIN_REWARD_RISK'),
    minConfidence: required('AI_MIN_CONFIDENCE'),
    maxSignalAgeMs: required('AI_MAX_SIGNAL_AGE_MS'),
    maxQuoteAgeMs: required('QUOTE_MAX_AGE_MS'),
    maxEntryDeviationTicks: required('RISK_MAX_ENTRY_DEVIATION_TICKS'),
    maxTotalLotsPerSymbol: required('RISK_MAX_TOTAL_LOTS_PER_SYMBOL'),
  };
}
