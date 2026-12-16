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
/**
 * Headway MT5 demo runner: login, then one EURUSD BUY 0.50 and one SELL 0.50, each confirmed by ticket.
 * Positions are left open. Existing positions do not block the run.
 */
const dotenv = __importStar(require("dotenv"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const commander_1 = require("commander");
const browser_1 = require("./browser");
const login_1 = require("./login");
const policy_1 = require("./policy");
const authResult_1 = require("./authResult");
const order_1 = require("./order");
const positions_1 = require("./positions");
const pairedOrder_1 = require("./pairedOrder");
const utils_1 = require("./utils");
dotenv.config();
const program = new commander_1.Command();
program
    .option('--mode <mode>', 'login | paired-order', 'paired-order')
    .parse(process.argv);
const options = program.opts();
const artifacts = () => {
    const dir = path.join(process.cwd(), 'artifacts');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
};
async function main() {
    let policy;
    try {
        policy = (0, policy_1.loadPolicy)();
    }
    catch (error) {
        console.error(`[policy] ${error.message}`);
        process.exitCode = 2;
        return;
    }
    if (!['login', 'paired-order'].includes(options.mode)) {
        console.error('Unsupported mode. Use login or paired-order.');
        process.exitCode = 2;
        return;
    }
    const login = process.env.MT5_LOGIN;
    const password = process.env.MT5_PASSWORD;
    const url = process.env.WEB_TERMINAL_URL || '';
    if (!login || !password || !url) {
        console.error('Missing MT5_LOGIN, MT5_PASSWORD, or WEB_TERMINAL_URL.');
        (0, authResult_1.writeAuthResult)('failed', 'missing_credentials_or_url', policy.mode, null, null, url);
        process.exitCode = 1;
        return;
    }
    const buyReq = {
        symbol: 'EURUSD', side: 'buy', lots: 0.50,
        execute: true, closeAfter: false, allowExistingSymbolPosition: true,
    };
    const sellReq = {
        symbol: 'EURUSD', side: 'sell', lots: 0.50,
        execute: true, closeAfter: false, allowExistingSymbolPosition: true,
    };
    if (options.mode === 'paired-order') {
        try {
            if (process.env.ACCOUNT_MODE !== 'demo')
                throw new order_1.OrderGuardError('demo_account_required');
            if (!/mt5-demo/i.test(url))
                throw new order_1.OrderGuardError('demo_terminal_url_required');
            if (process.env.ALLOW_ORDERS !== 'yes')
                throw new order_1.OrderGuardError('orders_not_enabled');
            (0, order_1.assertOrderAllowed)(policy, buyReq, process.env);
            (0, order_1.assertOrderAllowed)(policy, sellReq, process.env);
        }
        catch (error) {
            if (error instanceof order_1.OrderGuardError) {
                console.error(`[paired-order] GUARD: ${error.message}. No browser launched and no order sent.`);
                process.exitCode = 2;
                return;
            }
            throw error;
        }
    }
    console.log('=== Headway MT5 DEMO Login and Paired-Order Runner ===');
    console.log(`Mode: ${options.mode}`);
    if (options.mode === 'paired-order') {
        console.log('Fixed orders: EURUSD BUY 0.50, then EURUSD SELL 0.50');
        console.log('Positions are left open for manual closing.');
    }
    const { browser, context, page } = await (0, browser_1.launchBrowser)();
    try {
        const loggedIn = await (0, login_1.performLogin)(page, { login, password, url });
        const loginReport = (0, login_1.getLastLoginReport)();
        if (!loggedIn) {
            (0, authResult_1.writeAuthResult)('failed', loginReport?.reason ?? 'login_failed', policy.mode, null, null, url);
            console.error('Demo login not confirmed. Aborting before order entry.');
            process.exitCode = 1;
            return;
        }
        (0, authResult_1.writeAuthResult)('verified', 'ok', policy.mode, null, loginReport?.terminalHost ?? null, url);
        if (options.mode === 'login') {
            console.log('Demo login completed. No order was sent.');
            return;
        }
        const pairDir = path.join(artifacts(), 'paired-order');
        fs.mkdirSync(pairDir, { recursive: true });
        console.log('[paired-order] Sending BUY first, then SELL. These are sequential, not atomic simultaneous orders.');
        const pair = await (0, pairedOrder_1.runPair)({
            readPositions: () => (0, positions_1.readOpenPositionsStrict)(page, 'EURUSD'),
            submit: async (side) => {
                if (side === 'sell')
                    await (0, utils_1.sleep)(1500); // let the BUY dialog clear
                return (0, order_1.runDummyOrder)(page, policy, side === 'buy' ? buyReq : sellReq, path.join(pairDir, side));
            },
            wait: utils_1.sleep,
        }, buyReq.lots);
        const summary = {
            schema: 2,
            kind: 'DEMO_PAIRED_OPEN',
            account_mode: policy.mode,
            symbol: 'EURUSD',
            lots_per_leg: buyReq.lots,
            automatic_close: false,
            ...pair,
            manual_account_check_required: !pair.both_positions_confirmed,
            finished_at: new Date().toISOString(),
        };
        fs.writeFileSync(path.join(pairDir, 'paired_order_summary.json'), JSON.stringify(summary, null, 2) + '\n');
        console.log('[paired-order] Summary:', JSON.stringify(summary));
        process.exitCode = summary.manual_account_check_required ? 3 : 0;
    }
    catch (error) {
        console.error('Unexpected automation error:', error);
        await (0, utils_1.screenshotOnFailure)(page, 'unexpected-error');
        process.exitCode = 1;
    }
    finally {
        await (0, browser_1.closeBrowser)(browser, context);
    }
}
main().catch((error) => {
    console.error(error instanceof policy_1.PolicyError ? error.message : error);
    process.exit(1);
});
