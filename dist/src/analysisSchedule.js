"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ANALYSIS_TIMEFRAMES = exports.ANALYSIS_SYMBOLS = void 0;
exports.timeframeMs = timeframeMs;
exports.isCandleClosed = isCandleClosed;
exports.latestClosedCandleOpen = latestClosedCandleOpen;
exports.shouldRunTimeframe = shouldRunTimeframe;
exports.ANALYSIS_SYMBOLS = ['EURUSD', 'XAUUSD', 'GBPJPY', 'GBPUSD', 'USDCHF', 'XTIUSD'];
exports.ANALYSIS_TIMEFRAMES = ['M30', 'H1', 'H4'];
function timeframeMs(tf) { return tf === 'M30' ? 30 * 60_000 : tf === 'H1' ? 60 * 60_000 : 4 * 60 * 60_000; }
/** True only after a full candle interval plus configurable close-settlement delay. */
function isCandleClosed(now, tf, settlementMs = 15_000) {
    const interval = timeframeMs(tf);
    const remainder = now.getTime() % interval;
    return remainder >= 0 && remainder < settlementMs;
}
function latestClosedCandleOpen(now, tf, settlementMs = 15_000) {
    const interval = timeframeMs(tf);
    const boundary = Math.floor((now.getTime() - settlementMs) / interval) * interval;
    return new Date(boundary - interval);
}
function shouldRunTimeframe(now, tf, settlementMs = 15_000) {
    return isCandleClosed(now, tf, settlementMs);
}
