"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseTradeTab = parseTradeTab;
exports.findPositionRows = findPositionRows;
exports.readOpenPositions = readOpenPositions;
exports.readOpenPositionsStrict = readOpenPositionsStrict;
exports.ticketStillOpen = ticketStillOpen;
const selectors_1 = require("../config/selectors");
const utils_1 = require("./utils");
const SIDE_RE = /\b(buy|sell)\b/i;
const TICKET_RE = /\b(\d{7,})\b/;
/**
 * Parse free text from the Trade / positions area.
 * Tolerant of table cells joined with spaces or newlines.
 */
function parseTradeTab(text, symbolFilter = 'EURUSD') {
    const symbol = symbolFilter.toUpperCase();
    const out = [];
    const seen = new Set();
    const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
    const candidates = lines.length > 0 ? lines : [text.replace(/\s+/g, ' ')];
    for (const line of candidates) {
        if (!line.toUpperCase().includes(symbol))
            continue;
        if (/^symbol\b/i.test(line))
            continue;
        if (/balance|equity|free margin|level:/i.test(line) && !SIDE_RE.test(line))
            continue;
        const sideMatch = line.match(SIDE_RE);
        if (!sideMatch)
            continue;
        const side = sideMatch[1].toLowerCase();
        const ticketMatch = line.match(TICKET_RE);
        const ticket = ticketMatch?.[1];
        // Columns are "... type volume price". Unknown volume stays NaN; it is never assumed.
        const after = line.match(/\b(?:buy|sell)\s+(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?/i);
        const lots = after ? Number(after[1]) : NaN;
        const openPrice = after?.[2] ? Number(after[2]) : 0;
        if (!openPrice && !ticket)
            continue;
        const key = ticket || `${side}:${lots}:${openPrice}:${line.slice(0, 40)}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        out.push({
            ticket,
            symbol,
            side,
            lots,
            openPrice: openPrice || 0,
            raw: line.slice(0, 200),
        });
    }
    if (out.length === 0) {
        const compact = text.replace(/\s+/g, ' ');
        const re = new RegExp(`${symbol}\\s+(\\d{7,})\\s+[\\s\\S]*?\\b(buy|sell)\\b\\s+(\\d+(?:\\.\\d+)?)`, 'gi');
        let m;
        while ((m = re.exec(compact)) !== null) {
            const key = m[1];
            if (seen.has(key))
                continue;
            seen.add(key);
            out.push({
                ticket: m[1],
                symbol,
                side: m[2].toLowerCase(),
                lots: m[3] ? Number(m[3]) : NaN,
                openPrice: 0,
                raw: m[0].slice(0, 200),
            });
        }
    }
    return out;
}
async function ensureTradePanel(page) {
    for (const selector of selectors_1.Selectors.trading.tradeTab) {
        try {
            const locator = page.locator(selector).first();
            if (await locator.isVisible({ timeout: 800 }).catch(() => false)) {
                await locator.click({ timeout: 2000 }).catch(() => { });
                await (0, utils_1.sleep)(500);
                return;
            }
        }
        catch { /* next */ }
    }
}
/**
 * Headway often renders the positions grid without classic <tr> rows.
 * Prefer ticket-number text nodes, then walk up to a clickable row-like parent.
 */
async function findPositionRows(page, symbol = 'EURUSD') {
    await ensureTradePanel(page);
    const positions = await readOpenPositionsTextOnly(page, symbol);
    const found = [];
    const seenTickets = new Set();
    for (const pos of positions) {
        if (!pos.ticket || seenTickets.has(pos.ticket))
            continue;
        for (const frame of page.frames()) {
            try {
                const ticketLoc = frame.getByText(pos.ticket, { exact: true }).first();
                if (!(await ticketLoc.isVisible({ timeout: 500 }).catch(() => false)))
                    continue;
                // Prefer a parent that also mentions buy/sell (the full row)
                const row = ticketLoc.locator('xpath=ancestor::*[self::tr or @role="row" or contains(@class,"row") or contains(@class,"position") or contains(@class,"deal")][1]');
                if (await row.count().catch(() => 0) > 0 && await row.first().isVisible({ timeout: 300 }).catch(() => false)) {
                    found.push(row.first());
                    seenTickets.add(pos.ticket);
                    break;
                }
                // Fallback: the ticket text node itself is clickable on Headway
                found.push(ticketLoc);
                seenTickets.add(pos.ticket);
                break;
            }
            catch { /* next frame */ }
        }
    }
    // Also collect any visible tr/[role=row] that match
    for (const frame of page.frames()) {
        const rows = frame.locator('tr, [role="row"]');
        const n = await rows.count().catch(() => 0);
        for (let i = 0; i < Math.min(n, 50); i++) {
            const row = rows.nth(i);
            const text = ((await row.innerText({ timeout: 400 }).catch(() => '')) || '').trim();
            if (!text.toUpperCase().includes(symbol.toUpperCase()))
                continue;
            if (!/\b(buy|sell)\b/i.test(text))
                continue;
            if (!/\d{7,}/.test(text))
                continue;
            if (!(await row.isVisible({ timeout: 200 }).catch(() => false)))
                continue;
            found.push(row);
        }
    }
    return found;
}
async function readOpenPositionsTextOnly(page, symbol) {
    const texts = [];
    for (const frame of page.frames()) {
        const body = await frame.locator('body').innerText({ timeout: 2500 }).catch(() => '');
        if (body)
            texts.push(body);
    }
    return parseTradeTab(texts.join('\n'), symbol);
}
async function readOpenPositions(page, symbol = 'EURUSD') {
    await ensureTradePanel(page);
    return readOpenPositionsTextOnly(page, symbol);
}
/** Like readOpenPositions, but an unreadable table is an error rather than "no positions". */
async function readOpenPositionsStrict(page, symbol) {
    const positions = await readOpenPositions(page, symbol);
    const texts = await Promise.all(page.frames().map(f => f.locator('body').innerText({ timeout: 2500 }).catch(() => '')));
    if (!/ticket[\s\S]*volume/i.test(texts.join('\n')))
        throw new Error('headway_positions_table_not_visible');
    return positions;
}
/** True if the ticket id is still visible anywhere in the terminal. */
async function ticketStillOpen(page, ticket) {
    for (const frame of page.frames()) {
        const loc = frame.getByText(ticket, { exact: true }).first();
        if (await loc.isVisible({ timeout: 400 }).catch(() => false))
            return true;
    }
    return false;
}
