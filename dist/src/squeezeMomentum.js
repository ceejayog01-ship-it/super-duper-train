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
exports.runSqueezeMomentum = runSqueezeMomentum;
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const node_child_process_1 = require("node:child_process");
const yahooMarketData_1 = require("./yahooMarketData");
async function runSqueezeMomentum(symbol, timeframe) {
    const data = await (0, yahooMarketData_1.fetchYahooMarketData)(symbol, timeframe);
    const base = path.resolve('artifacts/squeeze-momentum');
    await fs.mkdir(base, { recursive: true });
    const stamp = `${symbol}_${timeframe}`;
    const input = path.join(base, `${stamp}_input.json`);
    const out = path.join(base, `${stamp}_${Date.now()}.json`);
    const state = path.resolve(`artifacts/squeeze-state/${stamp}.json`);
    await fs.mkdir(path.dirname(state), { recursive: true });
    await fs.writeFile(input, JSON.stringify(data));
    const script = path.resolve('scripts/squeeze_momentum.py');
    await new Promise((resolve, reject) => {
        const child = (0, node_child_process_1.spawn)(process.env.PYTHON_BIN || 'python', [script, '--input', input, '--state', state, '--symbol', symbol, '--timeframe', timeframe, '--out', out], { env: process.env, stdio: ['ignore', 'inherit', 'inherit'] });
        child.once('error', reject);
        child.once('exit', code => code === 0 ? resolve() : reject(new Error(`squeeze_momentum_exit_${code}`)));
    });
    const result = JSON.parse(await fs.readFile(out, 'utf8'));
    return { marketData: data, result, reportPath: out, statePath: state };
}
