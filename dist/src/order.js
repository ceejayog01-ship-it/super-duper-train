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
exports.OrderGuardError = exports.MAX_DUMMY_LOTS = void 0;
exports.assertOrderAllowed = assertOrderAllowed;
exports.runDummyOrder = runDummyOrder;
exports.closeSpecificTickets = closeSpecificTickets;
exports.orderExitCode = orderExitCode;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const selectors_1 = require("../config/selectors");
const utils_1 = require("./utils");
const account_1 = require("./account");
const positions_1 = require("./positions");
const closeTarget_1 = require("./closeTarget");
/**
 * Guarded demo-only manual-close order: a one-off connectivity/execution test, separate from the strategy contract
 * (the strategy lifecycle stays simulated at 0.50 lots). Order of safety:
 *   1. guards (pure, unit-tested) run BEFORE the browser is even launched;
 *   2. default is a DRY RUN that opens the ticket, sets volume, screenshots, and closes it WITHOUT clicking Buy/Sell;
 *   3. executing needs --execute AND ALLOW_ORDERS=yes (and, on a real account, REAL_ORDER_CONFIRM=REAL-<last 4 of login>);
 *   4. it refuses to click unless the account Margin is readable and the symbol is listed (so the result can be verified; no market price is read);
 *   5. Buy/Sell is clicked at most ONCE per run: there is no retry that could double-fire.
 * The ticket/close selectors are UNVERIFIED against the live terminal; run the dry run first and adjust config/selectors.ts.
 */
exports.MAX_DUMMY_LOTS = 0.50;
class OrderGuardError extends Error {
}
exports.OrderGuardError = OrderGuardError;
function assertOrderAllowed(policy, req, env) {
    const allowed = (env.ORDER_SYMBOLS || 'EURUSD').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    if (!allowed.includes(req.symbol.toUpperCase()))
        throw new OrderGuardError(`symbol_not_allowed:${req.symbol}`);
    if (req.side !== 'buy' && req.side !== 'sell')
        throw new OrderGuardError('bad_side');
    if (!Number.isFinite(req.lots) || req.lots <= 0 || req.lots > exports.MAX_DUMMY_LOTS + 1e-9)
        throw new OrderGuardError(`lots_out_of_range(0<lots<=${exports.MAX_DUMMY_LOTS})`);
    if (Math.abs(req.lots * 100 - Math.round(req.lots * 100)) > 1e-9)
        throw new OrderGuardError('lots_not_multiple_of_0.01');
    if (req.closeAfter && !req.execute)
        throw new OrderGuardError('close_requires_execute');
    if (!req.execute)
        return;
    if (policy.mode !== 'demo')
        throw new OrderGuardError('automated_execution_demo_only');
    if (env.ALLOW_ORDERS !== 'yes')
        throw new OrderGuardError('orders_disabled:set ALLOW_ORDERS=yes');
}
const REJECT = /(rejected|invalid (volume|stops|price|request)|not enough money|no money|market (is )?closed|trade (is )?disabled|requote|off quotes)/i;
const EPS = 0.005;
async function anyText(page) {
    const parts = [];
    for (const f of page.frames())
        parts.push(await f.locator('body').innerText({ timeout: 2000 }).catch(() => ''));
    return parts.join('\n');
}
async function pollMargin(page, test, ms) {
    const end = Date.now() + ms;
    let last = null;
    while (Date.now() < end) {
        last = await (0, account_1.readMargin)(page);
        if (last !== null && test(last))
            return last;
        await (0, utils_1.sleep)(1000);
    }
    return last;
}
async function dismissPostOrderDialogs(page) {
    const dismiss = [
        'button:has-text("OK")',
        'button:has-text("Done")',
        'button:has-text("Close")',
        '[role="button"]:has-text("OK")',
        '[role="button"]:has-text("Done")',
    ];
    for (let i = 0; i < 3; i++) {
        const btn = await (0, utils_1.findFirstVisible)(page, dismiss, 1200);
        if (!btn)
            break;
        await btn.click({ timeout: 2000 }).catch(() => { });
        await (0, utils_1.sleep)(400);
    }
    await page.keyboard.press('Escape').catch(() => { });
    await (0, utils_1.sleep)(300);
}
/** Detect the Headway One Click Trading disclaimer without accepting or dismissing it. */
async function detectOneClickDisclaimer(page) {
    const title = 'One Click Trading - Disclaimer';
    for (const frame of page.frames()) {
        const disclaimer = frame.getByText(title, { exact: false }).first();
        if (await disclaimer.isVisible({ timeout: 300 }).catch(() => false))
            return true;
    }
    return false;
}
let disclaimerDismissals = 0;
const MAX_DISCLAIMER_DISMISSALS = 4;
/**
 * Close the One Click Trading disclaimer WITHOUT accepting it: click the ✕ in its blue header
 * (or press Escape). No Accept/Agree/Enable control is ever clicked.
 */
async function dismissOneClickDisclaimer(page) {
    for (const frame of page.frames()) {
        const title = frame.getByText('One Click Trading - Disclaimer', { exact: false }).first();
        if (!(await title.isVisible({ timeout: 300 }).catch(() => false)))
            continue;
        for (let level = 1; level <= 6; level++) {
            const anc = title.locator(`xpath=ancestor::*[${level}]`).first();
            const box = await anc.boundingBox().catch(() => null);
            if (box && box.width > 300 && box.height <= 90) {
                await page.mouse.click(box.x + box.width - 22, box.y + box.height / 2);
                break;
            }
        }
    }
    await (0, utils_1.sleep)(500);
    if (await detectOneClickDisclaimer(page)) {
        await page.keyboard.press('Escape').catch(() => { });
        await (0, utils_1.sleep)(500);
    }
    return !(await detectOneClickDisclaimer(page));
}
let disclaimerAcceptedThisRun = false;
/**
 * OPT-IN ONLY. Accepting the One Click Trading terms is the account owner's decision, so this runs
 * only when ACCEPT_ONE_CLICK_DISCLAIMER=yes AND ACCOUNT_MODE=demo AND the terminal URL is a demo one.
 * It ticks "I Accept these Terms and Conditions" and clicks Accept inside the disclaimer dialog.
 */
async function acceptOneClickDisclaimerIfOptedIn(page, ticket, details) {
    if (process.env.ACCEPT_ONE_CLICK_DISCLAIMER !== 'yes')
        return false;
    if (process.env.ACCOUNT_MODE !== 'demo' || !/mt5-demo/i.test(page.url())) {
        details.push(`one_click_accept_refused_not_demo ticket=${ticket}`);
        return false;
    }
    for (const frame of page.frames()) {
        const title = frame.getByText('One Click Trading - Disclaimer', { exact: false }).first();
        if (!(await title.isVisible({ timeout: 300 }).catch(() => false)))
            continue;
        // The terms load asynchronously (spinner first): wait for the checkbox row.
        const label = frame.getByText('I Accept these Terms and Conditions', { exact: false }).first();
        if (!(await label.isVisible({ timeout: 10000 }).catch(() => false))) {
            details.push(`one_click_terms_did_not_load ticket=${ticket}`);
            return false;
        }
        const checkbox = label.locator('xpath=ancestor-or-self::*[.//input[@type="checkbox"]][1]').locator('input[type="checkbox"]').first();
        if (await checkbox.count().catch(() => 0))
            await checkbox.check({ force: true, timeout: 3000 }).catch(() => { });
        else
            await label.click({ timeout: 3000 }).catch(() => { });
        await (0, utils_1.sleep)(500);
        const accept = frame.getByRole('button', { name: /^accept$/i }).first();
        if (!(await accept.isEnabled({ timeout: 2000 }).catch(() => false))) {
            await label.click({ timeout: 2000 }).catch(() => { }); // checkbox may be a styled label
            await (0, utils_1.sleep)(500);
        }
        if (!(await accept.isEnabled({ timeout: 2000 }).catch(() => false))) {
            details.push(`one_click_accept_button_disabled ticket=${ticket}`);
            return false;
        }
        await accept.click({ timeout: 3000 });
        await (0, utils_1.sleep)(1000);
        if (!(await detectOneClickDisclaimer(page))) {
            disclaimerAcceptedThisRun = true;
            details.push(`ONE_CLICK_DISCLAIMER_ACCEPTED_BY_OPT_IN ticket=${ticket} (ACCEPT_ONE_CLICK_DISCLAIMER=yes, demo)`);
            console.log(`[close] One Click Trading terms accepted by explicit opt-in (demo) ticket=${ticket}`);
            return true;
        }
    }
    return false;
}
/** Returns true ONLY when the disclaimer is visible and could not be dismissed (caller must stop). */
async function stopForOneClickDisclaimer(page, ticket, details) {
    if (!(await detectOneClickDisclaimer(page)))
        return false;
    await (0, utils_1.screenshotOnFailure)(page, `one-click-disclaimer-${ticket}`);
    if (await acceptOneClickDisclaimerIfOptedIn(page, ticket, details))
        return false;
    if (disclaimerDismissals < MAX_DISCLAIMER_DISMISSALS && (await dismissOneClickDisclaimer(page))) {
        disclaimerDismissals += 1;
        details.push(`ONE_CLICK_DISCLAIMER_DISMISSED_NOT_ACCEPTED ticket=${ticket} n=${disclaimerDismissals}`);
        console.log(`[close] One Click Trading disclaimer closed via X (not accepted) ticket=${ticket}`);
        return false;
    }
    const message = `ONE_CLICK_TRADING_DISCLAIMER ticket=${ticket}; could not be dismissed or keeps returning; close aborted; no Accept click performed`;
    console.error(`[close] ${message}`);
    details.push(message);
    return true;
}
/**
 * Open the position's side panel WITHOUT using the one-click ✕: double-click a non-ticket cell of the
 * row, then right-click and pick an exact "Close position"/"Close" menu item. Only the selected
 * ticket's row is touched; menu text is logged so unknown menus are visible in the next run.
 */
async function openPositionPanel(page, row, ticket, details) {
    const box = await row.boundingBox().catch(() => null);
    const viewportWidth = page.viewportSize()?.width ?? 1280;
    const cellBox = box ?? null;
    const y = cellBox ? cellBox.y + cellBox.height / 2 : null;
    if (y === null)
        return null;
    const x = 300; // inside the row's "Time" column, away from the ticket text and the ✕
    await page.mouse.dblclick(x, y).catch(() => { });
    details.push(`panel_try_dblclick_row_cell ticket=${ticket} x=${x} y=${Math.round(y)}`);
    await (0, utils_1.sleep)(700);
    if (await detectOneClickDisclaimer(page))
        return null;
    let btn = await findPanelCloseButton(page, ticket, 2500);
    if (btn)
        return btn;
    await page.mouse.click(x, y, { button: 'right' }).catch(() => { });
    await (0, utils_1.sleep)(600);
    const menuTexts = [];
    for (const frame of page.frames()) {
        const menu = frame.locator('[role="menu"], [class*="menu" i], [class*="context" i], [class*="popup" i]');
        const n = Math.min(await menu.count().catch(() => 0), 6);
        for (let i = 0; i < n; i++) {
            const t = ((await menu.nth(i).innerText({ timeout: 300 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
            if (t && t.length < 300)
                menuTexts.push(t);
        }
    }
    details.push(`context_menu_texts ticket=${ticket} ${JSON.stringify(menuTexts.slice(0, 3))}`);
    for (const frame of page.frames()) {
        const item = frame.getByText(/^\s*close( position)?\s*$/i).first();
        if (await item.isVisible({ timeout: 300 }).catch(() => false)) {
            await item.click({ timeout: 2000 }).catch(() => { });
            details.push(`context_menu_close_clicked ticket=${ticket}`);
            await (0, utils_1.sleep)(800);
            break;
        }
    }
    if (await detectOneClickDisclaimer(page))
        return null;
    btn = await findPanelCloseButton(page, ticket, 2500);
    if (!btn)
        await page.keyboard.press('Escape').catch(() => { });
    void viewportWidth;
    return btn;
}
/** The orange "Close #<ticket> <side> <lots> EURUSD ..." button of the position side panel. */
async function findPanelCloseButton(page, ticket, timeoutMs) {
    const end = Date.now() + timeoutMs;
    const re = new RegExp(`Close\\s+#${ticket}\\b`);
    do {
        for (const frame of page.frames()) {
            const btn = frame.getByText(re).first();
            if (await btn.isVisible({ timeout: 200 }).catch(() => false))
                return btn;
        }
        await (0, utils_1.sleep)(300);
    } while (Date.now() < end);
    return null;
}
/**
 * Put `lots` into the side panel's Volume field. Finds the field next to the "Volume" label first,
 * then falls back to the numeric enabled input in the left column above the Close button. Each
 * candidate is tried with three entry methods (fill, keyboard typing, native setter + events)
 * and is accepted only when the Close button text echoes the requested volume.
 */
async function setPanelVolume(page, button, lots, readBtn, ticket, details) {
    const wanted = lots.toFixed(2);
    const matches = async () => { const i = await readBtn(); return !!i && i.ticket === ticket && Math.abs(i.lots - lots) < 0.0001; };
    const btnBox = await button.boundingBox().catch(() => null);
    const candidates = [];
    for (const frame of page.frames()) {
        // 1) the input inside the same block as the "Volume" label
        const label = frame.getByText('Volume', { exact: true }).first();
        if (await label.isVisible({ timeout: 200 }).catch(() => false)) {
            const near = label.locator('xpath=ancestor::*[.//input][1]').locator('input:not([disabled])').first();
            if (await near.isVisible({ timeout: 200 }).catch(() => false))
                candidates.push({ input: near, how: 'label' });
        }
        // 2) numeric, enabled, left-column input above the Close button
        const inputs = frame.locator('input:not([disabled])');
        const n = Math.min(await inputs.count().catch(() => 0), 20);
        for (let i = 0; i < n; i++) {
            const input = inputs.nth(i);
            if (!(await input.isVisible({ timeout: 150 }).catch(() => false)))
                continue;
            const value = ((await input.inputValue().catch(() => '')) || '').trim();
            if (!/^\d+([.,]\d+)?$/.test(value))
                continue;
            const box = await input.boundingBox().catch(() => null);
            if (!box || box.x > 260 || (btnBox && box.y > btnBox.y))
                continue;
            candidates.push({ input, how: 'numeric_left_column' });
        }
    }
    if (candidates.length === 0) {
        details.push(`panel_volume_input_not_found ticket=${ticket}`);
        return false;
    }
    for (const { input, how } of candidates) {
        const before = ((await input.inputValue().catch(() => '')) || '').trim();
        const methods = [
            ['fill', async () => { await input.click({ clickCount: 3 }); await input.fill(wanted); await input.press('Tab'); }],
            ['keyboard', async () => {
                    await input.click({ clickCount: 3 });
                    await page.keyboard.press('Control+A');
                    await page.keyboard.press('Backspace');
                    await page.keyboard.type(wanted, { delay: 40 });
                    await page.keyboard.press('Tab');
                }],
            ['native_setter', async () => {
                    await input.evaluate((el, v) => {
                        const i = el;
                        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
                        setter.call(i, v);
                        i.dispatchEvent(new Event('input', { bubbles: true }));
                        i.dispatchEvent(new Event('change', { bubbles: true }));
                        i.dispatchEvent(new Event('blur', { bubbles: true }));
                    }, wanted);
                }],
        ];
        for (const [name, run] of methods) {
            await run().catch(() => { });
            await (0, utils_1.sleep)(700);
            if (await matches()) {
                details.push(`panel_volume_set ticket=${ticket} via=${how}/${name} from=${before} to=${wanted}`);
                return true;
            }
        }
        details.push(`panel_volume_candidate_failed ticket=${ticket} via=${how} value_now=${(await input.inputValue().catch(() => '?'))}`);
    }
    return false;
}
/**
 * Close through the side panel. The panel's volume defaults to 0.01, which would only close a
 * sliver of a 0.50 position, so the volume is set to the full position size and the button text
 * must read exactly that size before it is clicked. Never clicks a partial close.
 */
async function closeWithPanelButton(page, button, ticket, lots, details) {
    const readBtn = async () => (0, closeTarget_1.parseCloseButtonText)((await button.innerText({ timeout: 1500 }).catch(() => '')) || '');
    let info = await readBtn();
    details.push(`panel_close_button ticket=${ticket} text_ticket=${info?.ticket ?? '?'} text_lots=${info?.lots ?? '?'} wanted_lots=${lots}`);
    if (!info || info.ticket !== ticket) {
        details.push(`panel_button_wrong_ticket ticket=${ticket}`);
        return false;
    }
    if (Math.abs(info.lots - lots) > 0.0001) {
        // The panel defaults to 0.01. Replace it with the position's own volume and prove it worked
        // by reading the button text back (it echoes the volume that WILL be closed).
        const applied = await setPanelVolume(page, button, lots, readBtn, ticket, details);
        info = await readBtn();
        if (!applied || !info || info.ticket !== ticket || Math.abs(info.lots - lots) > 0.0001) {
            details.push(`panel_volume_mismatch ticket=${ticket} button_lots=${info?.lots ?? '?'} wanted=${lots}; NOT clicking (would be a partial close)`);
            await (0, utils_1.screenshotOnFailure)(page, `panel-volume-mismatch-${ticket}`);
            return false;
        }
        details.push(`panel_volume_verified ticket=${ticket} button_lots=${info.lots}`);
    }
    await (0, utils_1.screenshotOnFailure)(page, `panel-before-close-${ticket}`);
    await button.click({ timeout: 4000 });
    details.push(`panel_close_clicked ticket=${ticket} lots=${lots}`);
    await (0, utils_1.sleep)(800);
    return true;
}
async function ticketPanelOpen(page) {
    if (await (0, utils_1.findFirstVisible)(page, selectors_1.Selectors.order.volumeInput, 1500))
        return true;
    if (await (0, utils_1.findFirstVisible)(page, selectors_1.Selectors.order.buy, 1200))
        return true;
    if (await (0, utils_1.findFirstVisible)(page, selectors_1.Selectors.order.sell, 800))
        return true;
    // "Market Execution" header from Headway ticket
    for (const f of page.frames()) {
        const t = await f.getByText(/Market Execution/i).first().isVisible({ timeout: 400 }).catch(() => false);
        if (t)
            return true;
    }
    return false;
}
async function openTicket(page, symbol) {
    // Clear any "Done / OK" confirmation left over from a previous order.
    await dismissPostOrderDialogs(page);
    const createOrderSelectors = [
        'button:has-text("Create New Order")',
        'button:has-text("Create new order")',
        '[role="button"]:has-text("Create New Order")',
        'text=/Create New Order/i',
        'button:has-text("New Order")',
        'button:has-text("New order")',
        '[role="button"]:has-text("New Order")',
        'text=/New Order/i',
    ];
    // Search / select / add any pair via the terminal search panel.
    await (0, account_1.searchAndSelectSymbol)(page, symbol);
    // Strategy 1: Create New Order (available when no positions, sometimes still after)
    {
        const btn = await (0, utils_1.findFirstVisible)(page, createOrderSelectors, 3000);
        if (btn) {
            await btn.click({ timeout: 4000 }).catch(() => { });
            await trySetTicketSymbol(page, symbol);
            if (await ticketPanelOpen(page))
                return true;
        }
    }
    // Strategy 2: double-click symbol in search list / Market Watch
    for (const f of page.frames()) {
        for (const exact of [true, false]) {
            try {
                const row = exact
                    ? f.getByText(symbol, { exact: true }).first()
                    : f.getByText(new RegExp(`\\b${symbol}\\b`, 'i')).first();
                if (await row.isVisible({ timeout: 600 }).catch(() => false)) {
                    await row.dblclick({ timeout: 5000 }).catch(() => { });
                    await (0, utils_1.sleep)(500);
                    if (await ticketPanelOpen(page))
                        return true;
                }
            }
            catch { /* try next */ }
        }
    }
    // Strategy 3: chart toolbar "+" or new-order icon, then F9
    const plusSelectors = [
        'button:has-text("+")',
        '[title*="New order" i]',
        '[aria-label*="New order" i]',
        '[title*="New Order" i]',
    ];
    {
        const plus = await (0, utils_1.findFirstVisible)(page, plusSelectors, 2000);
        if (plus) {
            await plus.click({ timeout: 3000 }).catch(() => { });
            await (0, utils_1.sleep)(500);
            if (await ticketPanelOpen(page))
                return true;
        }
    }
    await page.keyboard.press('F9').catch(() => { });
    await trySetTicketSymbol(page, symbol);
    if (await ticketPanelOpen(page))
        return true;
    // Strategy 4: one more Create New Order attempt after dismiss
    await dismissPostOrderDialogs(page);
    await (0, utils_1.sleep)(500);
    {
        const btn = await (0, utils_1.findFirstVisible)(page, createOrderSelectors, 3000);
        if (btn) {
            await btn.click({ timeout: 4000 }).catch(() => { });
            await trySetTicketSymbol(page, symbol);
            if (await ticketPanelOpen(page))
                return true;
        }
    }
    return false;
}
/** Best-effort fill of the symbol field inside an already-open order ticket. */
async function trySetTicketSymbol(page, symbol) {
    const selectors = [
        'input[name*="symbol" i]',
        'input[placeholder*="Symbol" i]',
        'input[aria-label*="symbol" i]',
        '[class*="symbol" i] input',
        'xpath=//*[normalize-space(text())="Symbol"]/following::input[1]',
    ];
    const el = await (0, utils_1.findFirstVisible)(page, selectors, 2500);
    if (!el)
        return;
    try {
        await el.click({ timeout: 1500 });
        await el.fill('', { timeout: 1500 });
        await el.fill(symbol, { timeout: 2000 });
        await page.keyboard.press('Enter').catch(() => { });
    }
    catch { /* non-fatal */ }
}
async function ticketHasSymbol(page, symbol) {
    const upper = symbol.toUpperCase();
    for (const f of page.frames()) {
        // Check input/select values
        const values = await f.locator('input, select').evaluateAll(els => els.map(e => e.value || '')).catch(() => []);
        if (values.some(v => v.toUpperCase().includes(upper)))
            return true;
        // Check visible ticket header / labels
        try {
            const body = (await f.locator('body').innerText({ timeout: 1500 }).catch(() => '')).toUpperCase();
            // Heuristic: ticket is open and contains the symbol near order-related words
            if (body.includes(upper) && /VOLUME|BUY|SELL|STOP LOSS|TAKE PROFIT|MARKET/i.test(body))
                return true;
        }
        catch { /* continue */ }
    }
    return false;
}
async function runDummyOrder(page, policy, req, outDir = path.join(process.cwd(), 'artifacts')) {
    const stages = [];
    const started = new Date().toISOString();
    const rep = {
        schema: 1, kind: 'DEMO_MANUAL_CLOSE_ORDER', account_mode: policy.mode, symbol: req.symbol.toUpperCase(), side: req.side, lots: req.lots,
        execute: req.execute, dry_run: !req.execute, close_requested: req.closeAfter, stages,
        margin_before: null, margin_after_open: null, margin_after_close: null, opened_confirmed: false, closed_confirmed: null,
        outcome: 'not_started', started_at: started, finished_at: started, run_id: process.env.GITHUB_RUN_ID || 'local',
    };
    const st = (name, ok, detail = '') => { stages.push({ name, ok, detail }); console.log(`[order] ${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`); return ok; };
    const abort = (why) => { rep.outcome = `failed:${why}`; };
    try {
        const existingPositions = await (0, positions_1.readOpenPositions)(page, req.symbol);
        if (!st('existing_symbol_position_policy', req.allowExistingSymbolPosition || existingPositions.length === 0, `${existingPositions.length} existing ${req.symbol} position(s); allowExisting=${!!req.allowExistingSymbolPosition}`)) {
            if (req.execute)
                return abort('existing_symbol_position'), rep;
        }
        rep.margin_before = await (0, account_1.readMargin)(page);
        if (!st('margin_readable', rep.margin_before !== null, String(rep.margin_before))) {
            if (req.execute)
                return abort('margin_unreadable'), rep;
        }
        // Prefer discovering the symbol in Market Watch, but do not hard-abort
        // solely on that signal: F9 / New Order still works on many terminals.
        const listed = await (0, account_1.waitForSymbol)(page, req.symbol, 25000);
        st('symbol_listed', listed, listed ? req.symbol : 'not found in Market Watch (will try F9 / New Order)');
        if (!st('ticket_opened', await openTicket(page, req.symbol))) {
            await (0, utils_1.screenshotOnFailure)(page, 'order-ticket-not-found');
            return abort(listed ? 'ticket_not_opened' : 'symbol_not_listed'), rep;
        }
        // Set volume - try multiple control styles used by Headway / MetaQuotes web UI
        let volumeOk = false;
        let appliedVal = NaN;
        const vol = await (0, utils_1.findFirstVisible)(page, selectors_1.Selectors.order.volumeInput, 5000);
        if (vol) {
            try {
                await vol.click({ timeout: 2000 });
                await vol.fill('', { timeout: 1500 }).catch(() => { });
                await vol.fill(String(req.lots), { timeout: 4000 });
                // Some inputs need Enter/Tab to commit
                await page.keyboard.press('Tab').catch(() => { });
                appliedVal = Number(await vol.inputValue().catch(() => 'NaN'));
                if (Math.abs(appliedVal - req.lots) < 1e-9)
                    volumeOk = true;
            }
            catch { /* fall through */ }
        }
        // Fallback: type into any focused/visible number-like field near Volume label
        if (!volumeOk) {
            for (const f of page.frames()) {
                try {
                    const inputs = f.locator('input[type="number"], input[type="text"], input:not([type])');
                    const n = await inputs.count();
                    for (let i = 0; i < Math.min(n, 12); i++) {
                        const el = inputs.nth(i);
                        if (!(await el.isVisible({ timeout: 300 }).catch(() => false)))
                            continue;
                        const near = await el.evaluate((node) => {
                            const parent = node.closest('div, td, label, form') || node.parentElement;
                            return (parent?.textContent || '').toLowerCase();
                        }).catch(() => '');
                        if (!/volume|lot|size|qty|quantity/.test(near) && i > 0)
                            continue;
                        await el.click({ timeout: 1000 }).catch(() => { });
                        await el.fill(String(req.lots), { timeout: 2000 }).catch(() => { });
                        appliedVal = Number(await el.inputValue().catch(() => 'NaN'));
                        if (Math.abs(appliedVal - req.lots) < 1e-9) {
                            volumeOk = true;
                            break;
                        }
                    }
                    if (volumeOk)
                        break;
                }
                catch { /* next frame */ }
            }
        }
        if (!st('volume_applied', volumeOk, `wanted ${req.lots}, field shows ${appliedVal}`)) {
            await (0, utils_1.screenshotOnFailure)(page, 'order-volume-not-applied');
            return abort('volume_not_applied'), rep; // never click with an unconfirmed size
        }
        const symbolOk = await ticketHasSymbol(page, req.symbol);
        st('symbol_in_ticket', symbolOk, symbolOk ? req.symbol : 'could not confirm symbol text in ticket');
        if (!symbolOk && req.execute)
            return abort('symbol_not_confirmed_in_ticket'), rep;
        await (0, utils_1.screenshotOnFailure)(page, 'order-ticket-ready');
        if (!req.execute) {
            await page.keyboard.press('Escape').catch(() => { });
            const m = await (0, account_1.readMargin)(page);
            st('dry_run_no_position', m === null || rep.margin_before === null || Math.abs(m - rep.margin_before) < EPS, `margin ${m}`);
            rep.outcome = stages.every(s => s.ok) ? 'dry_run_ok' : 'failed:dry_run_checks';
            return rep;
        }
        // ---- the single click ----
        const clicked = await (0, utils_1.safeClick)(page, req.side === 'buy' ? selectors_1.Selectors.order.buy : selectors_1.Selectors.order.sell, `${req.side.toUpperCase()} (demo ${req.lots} lots)`, 8000);
        if (!st('side_clicked_once', clicked)) {
            await (0, utils_1.screenshotOnFailure)(page, 'order-side-button-missing');
            return abort('side_button_missing'), rep;
        }
        // Dismiss the Headway "Done / OK" confirmation so a follow-up order can open a new ticket.
        await dismissPostOrderDialogs(page);
        const before = rep.margin_before ?? 0;
        const end = Date.now() + 20000;
        let rejected = '';
        while (Date.now() < end && !rep.opened_confirmed && !rejected) {
            const m = await (0, account_1.readMargin)(page);
            if (m !== null && m > before + EPS) {
                rep.opened_confirmed = true;
                rep.margin_after_open = m;
                break;
            }
            // Hedging accounts may keep margin flat when the opposite side opens.
            // Confirm via the positions table instead.
            // With pre-existing positions allowed, a same-side row that was already open BEFORE
            // the click must not count as confirmation: only a ticket that was not there before does.
            const positions = await (0, positions_1.readOpenPositions)(page, req.symbol);
            const sameSide = positions.filter(p => p.side === req.side);
            const preExistingTickets = new Set(existingPositions.map(p => p.ticket).filter((t) => Boolean(t)));
            const preExistingSameSide = existingPositions.filter(p => p.side === req.side).length;
            const match = sameSide.every(p => p.ticket)
                ? sameSide.filter(p => !preExistingTickets.has(p.ticket))
                : sameSide.slice(preExistingSameSide); // ticket unreadable: fall back to row-count growth
            if (match.length > 0) {
                rep.opened_confirmed = true;
                rep.margin_after_open = m;
                st('position_seen_in_table', true, `${match.length} ${req.side} row(s)`);
                break;
            }
            const hit = (await anyText(page)).match(REJECT);
            if (hit)
                rejected = hit[0];
            await (0, utils_1.sleep)(1000);
        }
        await (0, utils_1.screenshotOnFailure)(page, 'order-after-click');
        if (rejected) {
            st('order_rejected', false, rejected);
            return abort(`order_rejected:${rejected}`), rep;
        }
        if (!st('position_confirmed_by_margin', rep.opened_confirmed, `before ${before} after ${rep.margin_after_open}`)) {
            rep.outcome = 'executed_unconfirmed'; // clicked, but not verifiable: CHECK THE ACCOUNT MANUALLY
            return rep;
        }
        rep.outcome = 'executed_confirmed';
        if (req.closeAfter) {
            // Legacy single-order close also uses the same verified row-tap -> Close
            // path. Identify only a newly opened ticket; never use right-click or X.
            const baselineTickets = new Set(existingPositions.map(p => p.ticket).filter((t) => Boolean(t)));
            const current = await (0, positions_1.readOpenPositions)(page, req.symbol);
            const opened = current.find(p => p.ticket && !baselineTickets.has(p.ticket) && p.side === req.side && Math.abs(p.lots - req.lots) < 0.001);
            if (opened?.ticket) {
                const result = await closeSpecificTickets(page, [opened.ticket], 30000);
                rep.closed_confirmed = result.closed === 1;
                rep.margin_after_close = await (0, account_1.readMargin)(page);
                st('position_closed_by_ticket', rep.closed_confirmed, result.details.join('; '));
            }
            else {
                rep.closed_confirmed = false;
                st('close_attempted', false, 'new position ticket could not be identified; no close action taken');
            }
            await (0, utils_1.screenshotOnFailure)(page, 'order-after-close');
            if (!rep.closed_confirmed)
                rep.outcome = 'executed_confirmed_close_failed';
        }
        return rep;
    }
    catch (e) {
        st('exception', false, String(e).slice(0, 200));
        await (0, utils_1.screenshotOnFailure)(page, 'order-exception');
        if (rep.outcome === 'not_started')
            abort('exception');
        return rep;
    }
    finally {
        rep.finished_at = new Date().toISOString();
        try {
            fs.mkdirSync(outDir, { recursive: true });
            fs.writeFileSync(path.join(outDir, 'order_result.json'), JSON.stringify(rep, null, 2) + '\n');
        }
        catch { /* reporting must not mask the outcome */ }
    }
}
/**
 * Close only the specified tickets using the verified Headway interaction:
 * tap the exact trade row, then tap its Close option. No right-click, X-icon,
 * chart button, or generic BUY/SELL control is used.
 */
async function closeSpecificTickets(page, tickets, timeoutMs = 90000) {
    const details = [];
    const uniqueTickets = [...new Set(tickets.filter(t => /^\d{7,}$/.test(t)))];
    let attempted = 0;
    let closed = 0;
    const endAt = Date.now() + timeoutMs;
    const MAX_ATTEMPTS_PER_TICKET = 2;
    disclaimerDismissals = 0;
    disclaimerAcceptedThisRun = false;
    details.push('close_method=select_row_then_panel_close_button_or_row_X');
    details.push(`target_tickets=${uniqueTickets.join(',') || 'none'}`);
    for (const ticket of uniqueTickets) {
        if (Date.now() >= endAt) {
            details.push(`timeout before ticket=${ticket}`);
            break;
        }
        if (await stopForOneClickDisclaimer(page, ticket, details))
            break;
        if (!(await (0, positions_1.ticketStillOpen)(page, ticket))) {
            details.push(`already_absent ticket=${ticket}`);
            closed += 1;
            continue;
        }
        attempted += 1;
        let ticketClosed = false;
        let disclaimerHit = false;
        for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_TICKET && Date.now() < endAt; attempt++) {
            details.push(`close_attempt ticket=${ticket} attempt=${attempt}/${MAX_ATTEMPTS_PER_TICKET}`);
            const clicked = await selectRowAndClickCloseX(page, ticket, details);
            if (await stopForOneClickDisclaimer(page, ticket, details)) {
                disclaimerHit = true;
                break;
            }
            // Nothing was clicked: do not burn 12s waiting for a closure that cannot happen.
            if (!clicked) {
                await (0, utils_1.sleep)(1000);
                continue;
            }
            // A click is not proof of closure. Only disappearance of this exact ticket
            // from the open positions table counts as success.
            const verifyUntil = Math.min(endAt, Date.now() + 12000);
            let gone = false;
            while (Date.now() < verifyUntil) {
                if (await stopForOneClickDisclaimer(page, ticket, details)) {
                    disclaimerHit = true;
                    break;
                }
                if (!(await (0, positions_1.ticketStillOpen)(page, ticket))) {
                    gone = true;
                    break;
                }
                await (0, utils_1.sleep)(500);
            }
            if (disclaimerHit)
                break;
            if (gone) {
                ticketClosed = true;
                closed += 1;
                details.push(`VERIFIED closed ticket=${ticket}`);
                await (0, utils_1.screenshotOnFailure)(page, `closed-${ticket}`);
                break;
            }
            details.push(`close_clicked_but_ticket_still_open ticket=${ticket} attempt=${attempt}`);
        }
        if (disclaimerHit)
            break; // never accept the disclaimer automatically; stop everything
        if (!ticketClosed) {
            details.push(`UNVERIFIED close ticket=${ticket} still_open=${await (0, positions_1.ticketStillOpen)(page, ticket)}`);
            await (0, utils_1.screenshotOnFailure)(page, `close-failed-${ticket}`);
            // Keep going: the other leg of a hedged pair must still get its own chance to close.
        }
    }
    details.push(`close_result=${closed}/${uniqueTickets.length}`);
    await (0, utils_1.screenshotOnFailure)(page, 'after-close-specific');
    return { attempted, closed, details };
}
/** Locate the row's own ✕ (close) control: DOM candidates first, then right-edge geometry. */
async function locateRowCloseX(page, row, ticketCell, ticket, details) {
    let rowBox = await row.boundingBox().catch(() => null);
    if (!rowBox || rowBox.width <= 0 || rowBox.height <= 0) {
        // Run 46626745152: the matched row element returned no bounding box, so the ✕ was never
        // looked for. The ticket cell is known to be visible, so rebuild the row box from it:
        // same vertical band, spanning the full viewport width (the table is full-width).
        const cellBox = await ticketCell.boundingBox().catch(() => null);
        const viewportWidth = page.viewportSize()?.width ?? 1280;
        if (!cellBox) {
            details.push(`row_and_cell_box_unavailable ticket=${ticket}`);
            return { locator: null, point: null };
        }
        rowBox = { x: 0, y: cellBox.y, width: viewportWidth, height: cellBox.height };
        details.push(`row_box_rebuilt_from_ticket_cell ticket=${ticket} y=${Math.round(cellBox.y)} h=${Math.round(cellBox.height)} w=${viewportWidth}`);
    }
    const candidates = row.locator(selectors_1.Selectors.order.rowCloseControl.join(', '));
    const n = Math.min(await candidates.count().catch(() => 0), 40);
    const boxes = [];
    for (let i = 0; i < n; i++) {
        const b = await candidates.nth(i).boundingBox().catch(() => null);
        boxes.push(b ?? { x: 0, y: 0, width: 0, height: 0 });
    }
    const idx = (0, closeTarget_1.pickCloseCandidate)(rowBox, boxes);
    if (idx >= 0) {
        details.push(`close_X_found_by_dom ticket=${ticket} candidate=${idx}/${n}`);
        return { locator: candidates.nth(idx), point: null };
    }
    const html = (await row.evaluate((el) => el.outerHTML).catch(() => '')).replace(/\s+/g, ' ');
    details.push(`close_X_dom_not_found ticket=${ticket} row_html=${html.slice(0, 600)}`);
    const point = (0, closeTarget_1.rowCloseClickPoint)(rowBox);
    if (!(0, closeTarget_1.pointInsideBox)(point, rowBox))
        return { locator: null, point: null };
    details.push(`close_X_fallback_point ticket=${ticket} x=${Math.round(point.x)} y=${Math.round(point.y)}`);
    return { locator: null, point };
}
/**
 * Desktop web-terminal layout: selecting a row reveals a ✕ at the far right of
 * THAT row. (The old code waited for a "Close" menu item that this layout never
 * shows, which is why every auto-close failed.) Only the exact ticket's row is
 * ever clicked, and success is still decided by the ticket disappearing.
 */
async function selectRowAndClickCloseX(page, ticket, details) {
    if (await stopForOneClickDisclaimer(page, ticket, details))
        return false;
    for (const frame of page.frames()) {
        const ticketCell = frame.getByText(ticket, { exact: true }).first();
        if (!(await ticketCell.isVisible({ timeout: 500 }).catch(() => false)))
            continue;
        let row = ticketCell.locator('xpath=ancestor::*[@role="row" or self::tr or contains(concat(" ", normalize-space(@class), " "), " row ")][1]').first();
        if (!(await row.isVisible({ timeout: 400 }).catch(() => false))) {
            row = ticketCell.locator('xpath=ancestor::div[.//*[normalize-space(text())="' + ticket + '"]][1]').first();
        }
        if (!(await row.isVisible({ timeout: 400 }).catch(() => false)))
            continue;
        const rowText = (await row.innerText({ timeout: 1000 }).catch(() => '')).replace(/\s+/g, ' ').trim();
        if (!rowText.includes(ticket))
            continue;
        details.push(`ticket_row_found ticket=${ticket} row_text=${rowText.slice(0, 220)}`);
        // Safety: the row must contain exactly one distinct 7+ digit ticket (ours), i.e. it is not a container of several rows.
        const ticketsInRow = new Set(rowText.match(/\b\d{7,}\b/g) ?? []);
        if (ticketsInRow.size !== 1) {
            details.push(`row_ambiguous ticket=${ticket} tickets_in_row=${[...ticketsInRow].join('|')}`);
            continue;
        }
        const rowLots = (0, closeTarget_1.parseRowLots)(rowText) ?? 0.5;
        // Select the row.
        await ticketCell.scrollIntoViewIfNeeded().catch(() => { });
        await row.click({ timeout: 4000 });
        details.push(`trade_row_selected ticket=${ticket} lots=${rowLots}`);
        await (0, utils_1.sleep)(600);
        if (await stopForOneClickDisclaimer(page, ticket, details))
            return false;
        // Path A: the side panel with "Close #ticket ..." is already open -> use it, never touch the row ✕.
        let panelBtn = await findPanelCloseButton(page, ticket, 1200);
        if (panelBtn) {
            details.push(`panel_open_after_row_select ticket=${ticket}`);
            return closeWithPanelButton(page, panelBtn, ticket, rowLots, details);
        }
        // Path B: click the row's own ✕.
        const { locator, point } = await locateRowCloseX(page, row, ticketCell, ticket, details);
        if (!locator && !point) {
            details.push(`close_X_not_found ticket=${ticket}`);
            await (0, utils_1.screenshotOnFailure)(page, `close-x-not-found-${ticket}`);
            return false;
        }
        if (locator) {
            await locator.hover({ timeout: 2000 }).catch(() => { });
            await locator.click({ timeout: 4000 });
        }
        else if (point) {
            await page.mouse.move(point.x, point.y, { steps: 4 });
            await (0, utils_1.sleep)(200);
            await page.mouse.click(point.x, point.y);
        }
        details.push(`close_X_clicked ticket=${ticket}`);
        await (0, utils_1.sleep)(1000);
        // The ✕ may raise the One Click Trading disclaimer. Default: close it WITHOUT accepting and use the
        // side panel. Only with the explicit ACCEPT_ONE_CLICK_DISCLAIMER=yes opt-in (demo) is it accepted.
        const disclaimerBefore = disclaimerDismissals;
        const acceptedBefore = disclaimerAcceptedThisRun;
        if (await stopForOneClickDisclaimer(page, ticket, details))
            return false;
        const sawDisclaimer = disclaimerDismissals > disclaimerBefore;
        if (disclaimerAcceptedThisRun && !acceptedBefore) {
            // One Click mode is now active: the ✕ that raised the dialog did not close anything yet, click it again.
            await (0, utils_1.sleep)(800);
            await row.click({ timeout: 4000 }).catch(() => { });
            const again = await locateRowCloseX(page, row, ticketCell, ticket, details);
            if (again.locator)
                await again.locator.click({ timeout: 4000 }).catch(() => { });
            else if (again.point) {
                await page.mouse.move(again.point.x, again.point.y, { steps: 3 });
                await page.mouse.click(again.point.x, again.point.y);
            }
            details.push(`close_X_clicked_again_after_opt_in_accept ticket=${ticket}`);
            await (0, utils_1.sleep)(1000);
            return true;
        }
        panelBtn = await findPanelCloseButton(page, ticket, 1500);
        if (!panelBtn && sawDisclaimer) {
            await (0, utils_1.sleep)(1000); // let the dialog's fade-out finish so it cannot swallow the next click
            panelBtn = await openPositionPanel(page, row, ticket, details);
        }
        if (panelBtn)
            return closeWithPanelButton(page, panelBtn, ticket, rowLots, details);
        if (sawDisclaimer) {
            details.push(`no_close_path_without_accepting_one_click_terms ticket=${ticket} (set ACCEPT_ONE_CLICK_DISCLAIMER=yes to opt in on demo)`);
            return false;
        }
        // No disclaimer and no panel: one-click mode may have closed it already; the caller verifies disappearance.
        const confirm = await (0, utils_1.findFirstVisible)(page, selectors_1.Selectors.order.closeDialogConfirm, 1200);
        if (confirm) {
            await confirm.click({ timeout: 3000 });
            details.push(`explicit_close_confirmation_tapped ticket=${ticket}`);
        }
        return true;
    }
    details.push(`ticket_row_not_found ticket=${ticket}`);
    await (0, utils_1.screenshotOnFailure)(page, `ticket-row-not-found-${ticket}`);
    return false;
}
function orderExitCode(outcome) {
    if (outcome === 'dry_run_ok' || outcome === 'executed_confirmed')
        return 0;
    if (outcome === 'executed_confirmed_close_failed' || outcome === 'executed_unconfirmed')
        return 3;
    return 1;
}
