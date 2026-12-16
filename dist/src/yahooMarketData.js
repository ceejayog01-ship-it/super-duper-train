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
exports.fetchYahooMarketData = fetchYahooMarketData;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const node_child_process_1 = require("node:child_process");
async function fetchYahooMarketData(symbol, timeframe) {
    const out = path.resolve('artifacts/market-data', `${symbol}_${timeframe}_${Date.now()}.json`);
    await fs.mkdir(path.dirname(out), { recursive: true });
    const script = path.resolve('scripts/yahoo_market_data.py');
    const python = process.env.PYTHON_BIN || 'python';
    await new Promise((resolve, reject) => {
        const child = (0, node_child_process_1.spawn)(python, [script, '--symbol', symbol, '--timeframe', timeframe, '--out', out], { env: process.env, stdio: ['ignore', 'inherit', 'inherit'] });
        child.once('error', reject);
        child.once('exit', code => code === 0 ? resolve() : reject(new Error(`yahoo_market_data_exit_${code}`)));
    });
    const data = JSON.parse(await fs.readFile(out, 'utf8'));
    if (data.provider !== 'Yahoo Finance' || data.symbol !== symbol || data.timeframe !== timeframe || data.candles.length < 50)
        throw new Error('yahoo_market_data_contract_invalid');
    if (!Number.isFinite(data.latestReferencePrice) || data.latestReferencePrice <= 0)
        throw new Error('yahoo_reference_price_invalid');
    return data;
}
