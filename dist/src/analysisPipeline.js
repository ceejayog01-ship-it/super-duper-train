"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.runChartAnalysis = runChartAnalysis;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const openRouterVision_1 = require("./openRouterVision");
async function runChartAnalysis(provider, symbol, timeframe, outDir = 'artifacts/ai-analysis') {
    const capture = await provider.capture(symbol, timeframe);
    if (capture.symbol.toUpperCase() !== symbol.toUpperCase() || capture.timeframe !== timeframe)
        throw new Error('capture_symbol_or_timeframe_mismatch');
    const captured = Date.parse(capture.capturedAt), candleClose = Date.parse(capture.chartCandleCloseAt);
    if (!Number.isFinite(captured) || !Number.isFinite(candleClose) || captured < candleClose)
        throw new Error('chart_candle_not_confirmed_closed');
    const signal = await (0, openRouterVision_1.analyzeChartImage)({ imagePath: capture.imagePath, symbol, timeframe });
    const result = { capture, signal, status: signal.direction === 'WAIT' ? 'WAIT' : 'SIGNAL_ONLY', reason: 'AI analysis is advisory; independent broker quote, account equity, contract specification and risk gate are mandatory before any order.' };
    await fs.mkdir(outDir, { recursive: true });
    const filename = `${symbol}_${timeframe}_${Date.now()}.json`;
    await fs.writeFile(path.join(outDir, filename), JSON.stringify(result, null, 2));
    return result;
}
