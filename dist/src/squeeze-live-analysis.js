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
/** Independent deterministic Squeeze Momentum path. It does not call OpenRouter. */
const dotenv = __importStar(require("dotenv"));
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const commander_1 = require("commander");
const browser_1 = require("./browser");
const login_1 = require("./login");
const headwayAdapters_1 = require("./headwayAdapters");
const positions_1 = require("./positions");
const order_1 = require("./order");
const policy_1 = require("./policy");
const utils_1 = require("./utils");
const squeezeMomentum_1 = require("./squeezeMomentum");
const headwayTradingPipeline_1 = require("./headwayTradingPipeline");
const signalRisk_1 = require("./signalRisk");
dotenv.config();
const cli = new commander_1.Command();
cli.requiredOption('--symbol <symbol>').requiredOption('--timeframe <M30|H1|H4>').parse(process.argv);
async function saveReport(report, symbol, timeframe) {
    const dir = path.resolve(process.env.AI_REPORT_DIR || 'artifacts/squeeze-momentum');
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${symbol}_${timeframe}_${Date.now()}_report.json`);
    await fs.writeFile(file, JSON.stringify(report, null, 2) + '\n');
    return file;
}
async function main() {
    const { symbol: raw, timeframe: rawTf } = cli.opts();
    const symbol = String(raw).toUpperCase();
    const timeframe = String(rawTf).toUpperCase();
    if (!['M30', 'H1', 'H4'].includes(timeframe))
        throw new Error('timeframe_must_be_M30_H1_or_H4');
    const url = process.env.WEB_TERMINAL_URL, login = process.env.MT5_LOGIN, password = process.env.MT5_PASSWORD;
    if (!url || !login || !password)
        throw new Error('Headway demo credentials required for account validation and execution');
    const armed = process.env.SQUEEZE_AUTO_EXECUTE === 'true' && process.env.ALLOW_ORDERS === 'yes';
    if (armed && (process.env.ACCOUNT_MODE !== 'demo' || !/mt5-demo/i.test(url)))
        throw new Error('squeeze_execution_demo_only');
    const strategy = await (0, squeezeMomentum_1.runSqueezeMomentum)(symbol, timeframe);
    const signalRaw = strategy.result.signal;
    if (!signalRaw) {
        const report = { createdAt: new Date().toISOString(), strategy: 'SqueezeMomentum', provider: 'Yahoo Finance', symbol, timeframe, candleTime: strategy.result.candleTime, alreadyProcessed: strategy.result.alreadyProcessed, signal: null, status: strategy.result.alreadyProcessed ? 'DUPLICATE_CANDLE_SKIPPED' : 'NO_SIGNAL', indicator: strategy.result, reportPath: strategy.reportPath };
        const reportPath = await saveReport(report, symbol, timeframe);
        console.log(JSON.stringify({ ...report, reportPath }, null, 2));
        return;
    }
    const signal = signalRaw;
    const creds = { url, login, password };
    const { browser, context, page } = await (0, browser_1.launchBrowser)();
    try {
        if (!(await (0, login_1.performLogin)(page, creds)))
            throw new Error('headway_login_not_verified');
        const spec = (0, headwayTradingPipeline_1.instrumentSpec)(symbol);
        const policy = (0, signalRisk_1.riskPolicyFromEnv)();
        const aiSignal = { symbol, direction: signal.direction, entry: signal.entry, stopLoss: signal.stopLoss, takeProfit: signal.takeProfit, confidence: 0, generatedAt: signal.generatedAt, explanation: signal.explanation, source: 'SqueezeMomentum', requestedLots: signal.lotSize };
        const [equity, positions] = await Promise.all([(0, headwayAdapters_1.readHeadwayEquity)(page), (0, positions_1.readOpenPositionsStrict)(page, symbol)]);
        const quote = { symbol, bid: strategy.marketData.latestReferencePrice, ask: strategy.marketData.latestReferencePrice, capturedAt: strategy.marketData.latestCandleAt, source: `Yahoo Finance ${strategy.marketData.ticker} closed-candle reference; not broker bid/ask` };
        const validation = (0, signalRisk_1.validateAndSizeSignal)(aiSignal, quote, { equity, positions }, spec, policy);
        let execution = null;
        if (armed && validation.order && positions.length === 0) {
            // Re-fetch reference data and account state immediately before submission.
            const [fresh, freshEquity, freshPositions] = await Promise.all([(0, squeezeMomentum_1.runSqueezeMomentum)(symbol, timeframe), (0, headwayAdapters_1.readHeadwayEquity)(page), (0, positions_1.readOpenPositionsStrict)(page, symbol)]);
            // The current candle has already been marked processed. Revalidation therefore uses
            // the original deterministic signal with a newly retrieved Yahoo reference price.
            const freshQuote = { symbol, bid: fresh.marketData.latestReferencePrice, ask: fresh.marketData.latestReferencePrice, capturedAt: fresh.marketData.latestCandleAt, source: `Yahoo Finance ${fresh.marketData.ticker} closed-candle reference; not broker bid/ask` };
            const recheck = (0, signalRisk_1.validateAndSizeSignal)(aiSignal, freshQuote, { equity: freshEquity, positions: freshPositions }, spec, policy);
            if (recheck.order && freshPositions.length === 0) {
                const req = { symbol, side: recheck.order.side, lots: recheck.order.lots, execute: true, closeAfter: false, allowExistingSymbolPosition: false };
                (0, order_1.assertOrderAllowed)((0, policy_1.loadPolicy)(), req, process.env);
                const orderReport = await (0, order_1.runDummyOrder)(page, (0, policy_1.loadPolicy)(), req, path.join('artifacts', 'squeeze-execution', symbol));
                let opened = null;
                if (orderReport.outcome === 'executed_confirmed') {
                    for (let i = 0; i < 15 && !opened; i++) {
                        opened = (await (0, positions_1.readOpenPositionsStrict)(page, symbol)).find(p => p.ticket && p.side === recheck.order.side && Math.abs(p.lots - recheck.order.lots) < 0.001) || null;
                        if (!opened)
                            await (0, utils_1.sleep)(700);
                    }
                }
                if (opened?.ticket) {
                    try {
                        await (0, headwayAdapters_1.modifyAndVerifyPositionStops)(page, opened.ticket, recheck.order.stopLoss, recheck.order.takeProfit);
                        execution = { status: 'EXECUTED', ticket: opened.ticket, orderReport, stopsVerified: true };
                    }
                    catch (e) {
                        await (0, order_1.closeSpecificTickets)(page, [opened.ticket]).catch(() => { });
                        const stillOpen = (await (0, positions_1.readOpenPositionsStrict)(page, symbol)).some(p => p.ticket === opened.ticket);
                        execution = { status: stillOpen ? 'CHECK_ACCOUNT' : 'NOT_OPENED', ticket: opened.ticket, reason: `stop_verification_failed:${e instanceof Error ? e.message : String(e)}; emergency_close_${stillOpen ? 'not_confirmed' : 'confirmed'}`, orderReport };
                    }
                }
                else
                    execution = { status: 'CHECK_ACCOUNT', reason: 'broker_order_not_confirmed_or_position_ticket_not_found', orderReport };
            }
            else
                execution = { status: 'NOT_OPENED', reason: 'fresh_risk_revalidation_failed', reasons: recheck.reasons };
        }
        else if (armed && positions.length > 0)
            execution = { status: 'NOT_OPENED', reason: 'existing_symbol_position_prevents_squeeze_entry' };
        const report = { createdAt: new Date().toISOString(), strategy: 'SqueezeMomentum', analysisProvider: 'Deterministic local strategy', marketDataProvider: 'Yahoo Finance', executionBroker: 'Headway', signal, account: { equity }, existingPositions: positions.length, riskValidation: validation, execution, executionArmed: armed, reportPath: strategy.reportPath };
        const reportPath = await saveReport(report, symbol, timeframe);
        console.log(JSON.stringify({ ...report, reportPath }, null, 2));
    }
    finally {
        await (0, browser_1.closeBrowser)(browser, context);
    }
}
main().catch(e => { console.error('[squeeze-live-analysis]', e instanceof Error ? e.message : e); process.exitCode = 1; });
