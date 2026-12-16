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
const headwayDefaults_1 = require("./headwayDefaults");
const dotenv = __importStar(require("dotenv"));
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const aiExecution_1 = require("./aiExecution");
const headwayAdapters_1 = require("./headwayAdapters");
const order_1 = require("./order");
const positions_1 = require("./positions");
const policy_1 = require("./policy");
const utils_1 = require("./utils");
const commander_1 = require("commander");
const browser_1 = require("./browser");
const login_1 = require("./login");
const headwayTradingPipeline_1 = require("./headwayTradingPipeline");
dotenv.config();
(0, headwayDefaults_1.applyHeadwayDefaults)();
const cli = new commander_1.Command();
cli.requiredOption('--symbol <symbol>').requiredOption('--timeframe <M30|H1|H4>').parse(process.argv);
/** The terminal sometimes keeps the login form over the workspace; one fresh attempt. */
async function performLoginWithRetry(...args) {
    return (await (0, login_1.performLogin)(...args)) || (0, login_1.performLogin)(...args);
}
/** Keeps what the terminal looked like when a run failed, with the login removed from the HTML. */
async function saveFailure(page, secrets) {
    await fs.mkdir('artifacts/failure', { recursive: true });
    await page.screenshot({ path: 'artifacts/failure/screen.png' });
}
async function main() {
    const { symbol, timeframe: tf } = cli.opts();
    const timeframe = String(tf).toUpperCase();
    if (!['M30', 'H1', 'H4'].includes(timeframe))
        throw new Error('timeframe_must_be_M30_H1_or_H4');
    const url = process.env.WEB_TERMINAL_URL, login = process.env.MT5_LOGIN, password = process.env.MT5_PASSWORD;
    if (!url || !login || !password)
        throw new Error('Headway demo account access is required for equity validation and execution confirmation');
    const armed = process.env.AI_AUTO_EXECUTE === 'true' && process.env.ALLOW_ORDERS === 'yes';
    if (armed) {
        if (process.env.ACCOUNT_MODE !== 'demo' || !/mt5-demo/i.test(url))
            throw new Error('automated_execution_demo_only');
        // Fail before anything is closed if the stop-loss controls are not configured.
        const missing = ['ROW', 'TICKET_CELL', 'EDIT', 'SL_INPUT', 'TP_INPUT', 'SAVE', 'CANCEL', 'READBACK_SL', 'READBACK_TP'].map(k => `HW_POSITION_${k}_SELECTOR`).filter(k => !process.env[k]?.trim());
        if (missing.length)
            throw new Error(`headway_adapter_missing_env:${missing.join(',')}`);
    }
    const { browser, context, page } = await (0, browser_1.launchBrowser)();
    try {
        const credentials = { url, login, password };
        const ok = await performLoginWithRetry(page, credentials);
        if (!ok)
            throw new Error('headway_login_not_verified');
        const result = await (0, headwayTradingPipeline_1.analyseAndValidateHeadway)(page, String(symbol), timeframe);
        const sym = String(symbol).toUpperCase();
        let execution = null;
        if (result.riskValidation.order && armed) {
            const policy = (0, policy_1.loadPolicy)();
            execution = await (0, aiExecution_1.replaceWithSignal)({
                readPositions: () => (0, positions_1.readOpenPositionsStrict)(page, sym),
                close: tickets => (0, order_1.closeSpecificTickets)(page, tickets),
                revalidate: result.revalidate,
                submit: order => {
                    const req = { symbol: sym, side: order.side, lots: order.lots, execute: true, closeAfter: false, allowExistingSymbolPosition: true };
                    (0, order_1.assertOrderAllowed)(policy, req, process.env);
                    return (0, order_1.runDummyOrder)(page, policy, req, path.join('artifacts', 'ai-execution', sym));
                },
                setStops: (ticket, sl, tp) => (0, headwayAdapters_1.modifyAndVerifyPositionStops)(page, ticket, sl, tp),
                wait: utils_1.sleep,
            });
            await fs.writeFile(result.reportPath.replace(/\.json$/, '_execution.json'), JSON.stringify(execution, null, 2) + '\n');
            if (execution.status === 'CHECK_ACCOUNT')
                process.exitCode = 3;
        }
        console.log(JSON.stringify({ status: execution?.status ?? (result.riskValidation.approved ? 'RISK_GATE_PASSED_EXECUTION_DISABLED' : 'NO_TRADE'), dataProvider: 'Yahoo Finance', executionBroker: 'Headway', execution, reportPath: result.reportPath, checks: result.riskValidation.checks, reasons: result.riskValidation.reasons }, null, 2));
    }
    catch (error) {
        await saveFailure(page, [login, password]).catch(() => { });
        throw error;
    }
    finally {
        await (0, browser_1.closeBrowser)(browser, context);
    }
}
main().catch(e => { console.error('[headway-live-analysis]', e instanceof Error ? e.message : e); process.exitCode = 1; });
