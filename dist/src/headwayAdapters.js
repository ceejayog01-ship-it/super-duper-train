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
exports.positiveNumber = positiveNumber;
exports.parseTimestamp = parseTimestamp;
exports.captureHeadwayChart = captureHeadwayChart;
exports.readHeadwayQuote = readHeadwayQuote;
exports.readHeadwayEquity = readHeadwayEquity;
exports.readHeadwayAccountRisk = readHeadwayAccountRisk;
exports.modifyAndVerifyPositionStops = modifyAndVerifyPositionStops;
exports.requirePositionTicket = requirePositionTicket;
/**
 * Fail-closed Headway MT5 DOM adapters.
 *
 * Headway deployments can ship different terminal DOMs. Therefore the adapter does not
 * guess selectors: the CSS selectors must be copied from the authenticated terminal and
 * supplied in environment variables. Every operation verifies its result before returning.
 */
const fs = __importStar(require("node:fs/promises"));
const path = __importStar(require("node:path"));
const positions_1 = require("./positions");
function requiredEnv(name) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`headway_adapter_missing_env:${name}`);
    return value;
}
/** Strict: "7 034.14", "$7,125.38", "1.08550". Comma decimals and negatives are rejected, not reinterpreted. */
function positiveNumber(text, label) {
    const match = text.trim().match(/^[^\d-]*?((?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:\.\d+)?)\s*(?:[A-Z]{3}|[$€£])?$/i);
    const n = match ? Number(match[1].replace(/[,\s]/g, '')) : NaN;
    if (!Number.isFinite(n) || n <= 0)
        throw new Error(`headway_invalid_${label}`);
    return n;
}
/** Epoch seconds/milliseconds, or ISO with an explicit zone. Zone-less text would be read in host local time. */
function parseTimestamp(raw, label) {
    const v = raw.trim();
    const ms = /^\d{10}$/.test(v) ? Number(v) * 1000
        : /^\d{13}$/.test(v) ? Number(v)
            : /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})$/i.test(v) ? Date.parse(v)
                : NaN;
    if (!Number.isFinite(ms))
        throw new Error(`headway_${label}_unparseable_or_no_timezone`);
    return ms;
}
function envNumber(name, fallback) {
    const raw = process.env[name]?.trim();
    const n = raw ? Number(raw) : fallback;
    if (!Number.isFinite(n) || n < 0)
        throw new Error(`headway_adapter_invalid_env:${name}`);
    return n;
}
/** Waits for exactly one visible match across all frames; two or more is ambiguous. */
async function visibleLocator(page, selector, label) {
    const deadline = Date.now() + envNumber('HW_SELECTOR_TIMEOUT_MS', 5000);
    for (;;) {
        const matches = [];
        for (const frame of page.frames()) {
            const all = frame.locator(selector);
            const count = await all.count().catch(() => 0);
            for (let i = 0; i < count; i++) {
                if (await all.nth(i).isVisible().catch(() => false))
                    matches.push(all.nth(i));
            }
        }
        if (matches.length === 1)
            return matches[0];
        if (matches.length > 1 || Date.now() >= deadline)
            throw new Error(`headway_${label}_selector_matches_${matches.length}_visible_elements`);
        await page.waitForTimeout(200);
    }
}
async function textOf(loc) {
    const live = await loc.inputValue({ timeout: 700 }).catch(() => '');
    return (live || (await loc.innerText().catch(() => ''))).trim();
}
/** Selects symbol/timeframe using explicitly configured selectors, verifies visible identity,
 * confirms a chart-reported candle close timestamp, then screenshots the configured chart node. */
/** Symbols that are not listed yet must be added from the search results first. */
async function ensureInMarketWatch(page, inputSelector, optionSelector, symbol) {
    const count = async (selector) => (await Promise.all(page.frames().map(f => f.locator(selector).count().catch(() => 0)))).reduce((a, b) => a + b, 0);
    // The list fills in a while after login; an empty list says nothing about which symbols are on it.
    const rows = requiredEnv('HW_QUOTE_ROW_SELECTOR');
    for (const deadline = Date.now() + 30_000; !(await count(rows)) && Date.now() < deadline;)
        await page.waitForTimeout(500);
    for (const frame of page.frames()) {
        const box = frame.locator(inputSelector);
        if ((await box.count().catch(() => 0)) === 1)
            await box.fill('').catch(() => { }); // a leftover search hides the list
    }
    if (await count(optionSelector))
        return;
    const search = await visibleLocator(page, inputSelector, 'chart_symbol_input');
    await search.fill(symbol);
    const add = process.env.HW_SYMBOL_ADD_SELECTOR?.trim();
    if (!add)
        return;
    await (await visibleLocator(page, add.replace(/\{symbol\}/g, symbol), 'symbol_add_button')).click();
    await search.fill(''); // back to the watch list
}
async function captureHeadwayChart(page, symbolInput, timeframe) {
    const symbol = symbolInput.trim().toUpperCase();
    if (!/^[A-Z0-9._-]{3,20}$/.test(symbol))
        throw new Error('invalid_chart_symbol');
    const symbolInputSelector = requiredEnv('HW_CHART_SYMBOL_INPUT_SELECTOR');
    const symbolOptionSelector = requiredEnv('HW_CHART_SYMBOL_OPTION_SELECTOR'); // must contain {symbol}
    const timeframeSelector = requiredEnv(`HW_CHART_TIMEFRAME_${timeframe}_SELECTOR`);
    const identitySelector = requiredEnv('HW_CHART_IDENTITY_SELECTOR');
    const chartSelector = requiredEnv('HW_CHART_SCREENSHOT_SELECTOR');
    const candleCloseSelector = process.env.HW_CHART_CANDLE_CLOSE_SELECTOR?.trim(); // optional
    await ensureInMarketWatch(page, symbolInputSelector, symbolOptionSelector.replace(/\{symbol\}/g, symbol), symbol);
    const option = await visibleLocator(page, symbolOptionSelector.replace(/\{symbol\}/g, symbol), 'chart_symbol_option');
    await option.click();
    const tfButton = await visibleLocator(page, timeframeSelector, `timeframe_${timeframe}`);
    await tfButton.click();
    // Allow chart repaint; identity must be explicitly rendered by terminal UI.
    await page.waitForTimeout(900);
    const identity = (await textOf(await visibleLocator(page, identitySelector, 'chart_identity'))).toUpperCase();
    if (!identity.includes(symbol) || !new RegExp(`(^|\\W)${timeframe}(\\W|$)`, 'i').test(identity)) {
        throw new Error(`chart_identity_mismatch:${identity}`);
    }
    const chart = await visibleLocator(page, chartSelector, 'chart_canvas');
    // Wait for chart history to load so the model is never shown an empty chart.
    const loadDeadline = Date.now() + 30_000;
    while (/\bLoading\b/.test(await chart.innerText().catch(() => ''))) {
        if (Date.now() > loadDeadline)
            throw new Error('headway_chart_still_loading');
        await page.waitForTimeout(500);
    }
    let closeMs;
    if (candleCloseSelector) {
        const closeLoc = await visibleLocator(page, candleCloseSelector, 'candle_close_timestamp');
        const closeRaw = (await closeLoc.getAttribute('datetime')) || (await closeLoc.getAttribute('data-time')) || await textOf(closeLoc);
        closeMs = parseTimestamp(closeRaw, 'candle_close_timestamp');
    }
    else {
        // Headway shows no candle time. Use the last clock boundary; H4 depends on server time, so it is refused.
        if (timeframe === 'H4')
            throw new Error('headway_h4_needs_candle_close_selector');
        await assertMarketOpen(page);
        const span = (timeframe === 'M30' ? 30 : 60) * 60_000;
        closeMs = Math.floor(Date.now() / span) * span;
    }
    const capturedAt = new Date().toISOString();
    const candleAgeMs = Date.parse(capturedAt) - closeMs;
    const maxCandleAgeMs = envNumber('HW_CHART_MAX_CANDLE_AGE_MS', (timeframe === 'M30' ? 35 : timeframe === 'H1' ? 65 : 245) * 60_000);
    if (candleAgeMs < 0)
        throw new Error('chart_candle_not_closed');
    if (!Number.isFinite(candleAgeMs) || candleAgeMs > maxCandleAgeMs)
        throw new Error('chart_last_closed_candle_is_stale');
    const outDir = path.resolve(process.env.CHART_CAPTURE_DIR || 'artifacts/chart-captures');
    await fs.mkdir(outDir, { recursive: true });
    const imagePath = path.join(outDir, `${symbol}_${timeframe}_${Date.now()}.png`);
    await chart.screenshot({ path: imagePath, type: 'png' });
    return { imagePath, symbol, timeframe, capturedAt, chartCandleCloseAt: new Date(closeMs).toISOString() };
}
/** Reads the live broker quote from the terminal's own Market Watch DOM, never from the AI. */
async function assertMarketOpen(page) {
    for (const frame of page.frames()) {
        if (/Market closed/i.test(await frame.locator('body').innerText({ timeout: 2500 }).catch(() => '')))
            throw new Error('headway_market_closed');
    }
}
async function readHeadwayQuote(page, symbolInput) {
    const symbol = symbolInput.trim().toUpperCase();
    const rowSelector = requiredEnv('HW_QUOTE_ROW_SELECTOR'); // row must be uniquely attributable to one symbol
    const symbolCellSelector = requiredEnv('HW_QUOTE_SYMBOL_CELL_SELECTOR');
    const bidSelector = requiredEnv('HW_QUOTE_BID_CELL_SELECTOR');
    const askSelector = requiredEnv('HW_QUOTE_ASK_CELL_SELECTOR');
    const quoteTimestampSelector = process.env.HW_QUOTE_TIMESTAMP_SELECTOR?.trim();
    const rows = [];
    for (const frame of page.frames()) {
        const locs = frame.locator(rowSelector);
        const count = Math.min(await locs.count().catch(() => 0), 500);
        for (let i = 0; i < count; i++) {
            const row = locs.nth(i);
            if (!(await row.isVisible().catch(() => false)))
                continue;
            const rowSymbol = (await row.locator(symbolCellSelector).innerText().catch(() => '')).trim().toUpperCase();
            if (rowSymbol === symbol)
                rows.push(row);
        }
    }
    if (rows.length !== 1)
        throw new Error(`broker_quote_symbol_row_count_${rows.length}:${symbol}`);
    const read = async () => ({
        bid: positiveNumber(await rows[0].locator(bidSelector).innerText(), 'broker_bid'),
        ask: positiveNumber(await rows[0].locator(askSelector).innerText(), 'broker_ask'),
    });
    let { bid, ask } = await read();
    let capturedAt;
    if (quoteTimestampSelector) {
        const node = rows[0].locator(quoteTimestampSelector);
        const raw = (await node.getAttribute('datetime')) || (await node.getAttribute('data-time')) || await textOf(node);
        capturedAt = new Date(parseTimestamp(raw, 'quote_timestamp')).toISOString();
    }
    else {
        // No quote time on screen: require the price to move, which proves the feed is live.
        await assertMarketOpen(page);
        const first = `${bid}/${ask}`;
        const deadline = Date.now() + envNumber('HW_QUOTE_LIVE_WAIT_MS', 20_000);
        while (`${bid}/${ask}` === first) {
            if (Date.now() >= deadline)
                throw new Error(`broker_quote_not_updating:${symbol}`);
            await page.waitForTimeout(250);
            ({ bid, ask } = await read());
        }
        capturedAt = new Date().toISOString();
    }
    if (ask < bid)
        throw new Error('broker_quote_crossed_market');
    return { symbol, bid, ask, capturedAt, source: 'Headway MT5 Market Watch DOM' };
}
/** Reads account equity from an explicitly mapped terminal account-summary element. */
async function readHeadwayEquity(page) {
    const selector = requiredEnv('HW_ACCOUNT_EQUITY_SELECTOR');
    const loc = await visibleLocator(page, selector, 'account_equity');
    const raw = (await loc.getAttribute('data-value')) || (await loc.getAttribute('value')) || await textOf(loc);
    return positiveNumber(raw, 'account_equity');
}
async function readHeadwayAccountRisk(page, symbol) {
    const [equity, positions] = await Promise.all([readHeadwayEquity(page), (0, positions_1.readOpenPositionsStrict)(page, symbol)]);
    if (positions.some(p => !Number.isFinite(p.lots) || p.lots <= 0))
        throw new Error('headway_position_volume_unreadable');
    return { equity, positions };
}
/**
 * Opens the exact position row, edits SL/TP using configured form controls, saves, then
 * reopens the row and verifies displayed SL/TP against requested prices. No success is
 * returned merely because a button was clicked.
 */
async function modifyAndVerifyPositionStops(page, ticket, sl, tp) {
    if (!/^\d{5,}$/.test(ticket) || !Number.isFinite(sl) || sl <= 0 || !Number.isFinite(tp) || tp <= 0)
        throw new Error('invalid_sltp_request');
    const rowSelector = requiredEnv('HW_POSITION_ROW_SELECTOR');
    const ticketCellSelector = requiredEnv('HW_POSITION_TICKET_CELL_SELECTOR');
    const editSelector = requiredEnv('HW_POSITION_EDIT_SELECTOR');
    const slInputSelector = requiredEnv('HW_POSITION_SL_INPUT_SELECTOR');
    const tpInputSelector = requiredEnv('HW_POSITION_TP_INPUT_SELECTOR');
    const saveSelector = requiredEnv('HW_POSITION_SAVE_SELECTOR');
    const readSlSelector = requiredEnv('HW_POSITION_READBACK_SL_SELECTOR');
    const readTpSelector = requiredEnv('HW_POSITION_READBACK_TP_SELECTOR');
    const findRow = async () => {
        const found = [];
        for (const frame of page.frames()) {
            const rows = frame.locator(rowSelector);
            const n = Math.min(await rows.count().catch(() => 0), 500);
            for (let i = 0; i < n; i++) {
                const row = rows.nth(i);
                if (!(await row.isVisible().catch(() => false)))
                    continue;
                if ((await row.locator(ticketCellSelector).innerText().catch(() => '')).trim() === ticket)
                    found.push(row);
            }
        }
        if (found.length !== 1)
            throw new Error(`position_ticket_row_count_${found.length}:${ticket}`);
        return found[0];
    };
    const cancelSelector = requiredEnv('HW_POSITION_CANCEL_SELECTOR'); // checked before anything is edited
    const tolerance = envNumber('HW_SLTP_READBACK_TOLERANCE', 0.0000001);
    const settleMs = envNumber('HW_SLTP_SETTLE_MS', 1200);
    const cancel = async () => (await visibleLocator(page, cancelSelector, 'sltp_cancel_button')).click();
    const openEditor = async () => (await findRow()).locator(editSelector).dblclick(); // MT5 web opens the editor on double-click
    await openEditor();
    try {
        const slInput = await visibleLocator(page, slInputSelector, 'sltp_sl_input');
        const tpInput = await visibleLocator(page, tpInputSelector, 'sltp_tp_input');
        await slInput.fill(String(sl));
        await tpInput.fill(String(tp));
        if (Number((await slInput.inputValue()).replace(',', '.')) !== sl || Number((await tpInput.inputValue()).replace(',', '.')) !== tp)
            throw new Error('sltp_input_value_mismatch');
        await (await visibleLocator(page, saveSelector, 'sltp_save_button')).click();
    }
    catch (error) {
        await cancel().catch(() => { });
        throw error;
    }
    await page.waitForTimeout(settleMs);
    await cancel().catch(() => { }); // the panel may already have closed itself
    // Re-open modification panel so values are read from broker-rendered fields, not local inputs.
    await openEditor();
    try {
        const readSl = Number((await (await visibleLocator(page, readSlSelector, 'sltp_sl_readback')).inputValue().catch(async () => textOf(await visibleLocator(page, readSlSelector, 'sltp_sl_readback')))).replace(',', '.'));
        const readTp = Number((await (await visibleLocator(page, readTpSelector, 'sltp_tp_readback')).inputValue().catch(async () => textOf(await visibleLocator(page, readTpSelector, 'sltp_tp_readback')))).replace(',', '.'));
        if (!(Math.abs(readSl - sl) <= tolerance && Math.abs(readTp - tp) <= tolerance))
            throw new Error(`sltp_readback_mismatch:${ticket}:sl=${readSl}:tp=${readTp}`);
        return { ticket, stopLoss: readSl, takeProfit: readTp, verified: true };
    }
    finally {
        await cancel();
    }
}
/** Helper to check the currently parsed ticket inventory after a broker action. */
async function requirePositionTicket(page, ticket, symbol) {
    const matches = (await (0, positions_1.readOpenPositions)(page, symbol)).filter(p => p.ticket === ticket);
    if (matches.length !== 1)
        throw new Error(`position_ticket_not_uniquely_readable:${ticket}`);
    return matches[0];
}
