#!/usr/bin/env node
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
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const dotenv = __importStar(require("dotenv"));
const commander_1 = require("commander");
const openRouterVision_1 = require("./openRouterVision");
dotenv.config();
const program = new commander_1.Command();
program
    .requiredOption('--image <path>', 'chart screenshot path')
    .requiredOption('--symbol <symbol>', 'one of EURUSD, XAUUSD, GBPJPY, GBPUSD, USDCHF, XTIUSD')
    .requiredOption('--timeframe <timeframe>', 'M30, H1 or H4')
    .option('--out <path>', 'JSON output path', 'artifacts/ai-analysis/latest-signal.json')
    .parse(process.argv);
async function main() {
    const opts = program.opts();
    const symbol = String(opts.symbol).toUpperCase();
    const timeframe = String(opts.timeframe).toUpperCase();
    if (!['M30', 'H1', 'H4'].includes(timeframe))
        throw new Error('timeframe_must_be_M30_H1_or_H4');
    const imagePath = path.resolve(String(opts.image));
    await fs.access(imagePath);
    const signal = await (0, openRouterVision_1.analyzeChartImage)({ imagePath, symbol, timeframe });
    const outPath = path.resolve(String(opts.out));
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify({
        status: signal.direction === 'WAIT' ? 'WAIT' : 'SIGNAL_ONLY',
        signal,
        execution: 'DISABLED',
        note: 'This CLI analyses a supplied screenshot only. It does not read broker quotes, account equity, positions or submit orders.'
    }, null, 2) + '\n');
    console.log(JSON.stringify({ status: signal.direction === 'WAIT' ? 'WAIT' : 'SIGNAL_ONLY', symbol, timeframe, model: signal.model, output: outPath, execution: 'DISABLED' }, null, 2));
}
main().catch(error => { console.error('[ai-analysis]', error instanceof Error ? error.message : error); process.exitCode = 1; });
