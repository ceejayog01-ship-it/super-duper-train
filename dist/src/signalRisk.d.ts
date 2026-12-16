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
    confidence: number;
    generatedAt: string;
    explanation?: string;
    source?: 'OpenRouter' | 'SqueezeMomentum';
    requestedLots?: number;
}
export interface IndependentQuote {
    symbol: string;
    bid: number;
    ask: number;
    capturedAt: string;
    source: string;
}
export interface AccountRiskSnapshot {
    equity: number;
    positions: OpenPosition[];
}
export interface InstrumentRiskSpec {
    symbol: string;
    tickSize: number;
    tickValuePerLot: number;
    minLot: number;
    maxLot: number;
    lotStep: number;
    maxEntryDeviationTicks?: number;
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
/** Fail-closed validator: no order object is returned unless every required check passes. */
export declare function validateAndSizeSignal(signal: AiSignal, quote: IndependentQuote, account: AccountRiskSnapshot, spec: InstrumentRiskSpec, policy: RiskPolicy, nowMs?: number): SignalValidation;
/** Parse strict, explicit risk settings. Missing values intentionally throw instead of guessing. */
export declare function riskPolicyFromEnv(env?: NodeJS.ProcessEnv): RiskPolicy;
