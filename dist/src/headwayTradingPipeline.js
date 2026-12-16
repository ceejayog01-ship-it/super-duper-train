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
exports.instrumentSpec = instrumentSpec;
exports.analyseAndValidateHeadway = analyseAndValidateHeadway;
/** Yahoo Finance OHLC -> OpenRouter analysis -> independent reference-price/account checks.
 * Headway is intentionally limited to authenticated account access, execution,
 * position inventory, broker confirmations and SL/TP management.
 */
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const headwayAdapters_1 = require("./headwayAdapters");
const openRouterMarket_1 = require("./openRouterMarket");
const yahooMarketData_1 = require("./yahooMarketData");
const signalRisk_1 = require("./signalRisk");
function instrumentSpec(symbol) {
    const raw = process.env.INSTRUMENT_RISK_SPECS_JSON;
    if (!raw)
        throw new Error('INSTRUMENT_RISK_SPECS_JSON_missing_contract_specs_are_not_guessed');
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        throw new Error('INSTRUMENT_RISK_SPECS_JSON_invalid_json');
    }
    const spec = parsed[symbol.toUpperCase()];
    if (!spec || spec.symbol?.toUpperCase() !== symbol.toUpperCase())
        throw new Error(`contract_spec_missing:${symbol}`);
    return spec;
}
async function analyseAndValidateHeadway(page, symbolInput, timeframe) {
    const symbol = symbolInput.trim().toUpperCase();
    const marketData = await (0, yahooMarketData_1.fetchYahooMarketData)(symbol, timeframe);
    const signal = await (0, openRouterMarket_1.analyzeYahooCandles)(marketData);
    const spec = instrumentSpec(symbol);
    const validate = async (extraAgeMs = 0) => {
        const [freshData, equity] = await Promise.all([(0, yahooMarketData_1.fetchYahooMarketData)(symbol, timeframe), (0, headwayAdapters_1.readHeadwayEquity)(page)]);
        const quote = {
            symbol, bid: freshData.latestReferencePrice, ask: freshData.latestReferencePrice,
            capturedAt: freshData.latestCandleAt,
            source: `Yahoo Finance ${freshData.ticker} candle-close reference (not broker bid/ask)`,
        };
        const policy = (0, signalRisk_1.riskPolicyFromEnv)();
        policy.maxSignalAgeMs += extraAgeMs;
        return { quote, equity, marketData: freshData, validation: (0, signalRisk_1.validateAndSizeSignal)(signal, quote, { equity, positions: [] }, spec, policy) };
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
