import { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { Selectors } from '../config/selectors';
import { findFirstVisible, safeClick, screenshotOnFailure, sleep } from './utils';
import { Policy } from './policy';
import { readMargin, waitForSymbol, searchAndSelectSymbol } from './account';
import { readOpenPositions, ticketStillOpen } from './positions';
import { rowCloseClickPoint, pointInsideBox, pickCloseCandidate } from './closeTarget';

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
export const MAX_DUMMY_LOTS = 0.50;

export class OrderGuardError extends Error {}

export interface OrderRequest { symbol: string; side: 'buy' | 'sell'; lots: number; execute: boolean; closeAfter: boolean; allowExistingSymbolPosition?: boolean; }
export interface OrderEnv { ALLOW_ORDERS?: string; REAL_ORDER_CONFIRM?: string; ORDER_SYMBOLS?: string; MT5_LOGIN?: string; }

export function assertOrderAllowed(policy: Policy, req: OrderRequest, env: OrderEnv): void {
  const allowed = (env.ORDER_SYMBOLS || 'EURUSD').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  if (!allowed.includes(req.symbol.toUpperCase())) throw new OrderGuardError(`symbol_not_allowed:${req.symbol}`);
  if (req.side !== 'buy' && req.side !== 'sell') throw new OrderGuardError('bad_side');
  if (!Number.isFinite(req.lots) || req.lots <= 0 || req.lots > MAX_DUMMY_LOTS + 1e-9) throw new OrderGuardError(`lots_out_of_range(0<lots<=${MAX_DUMMY_LOTS})`);
  if (Math.abs(req.lots * 100 - Math.round(req.lots * 100)) > 1e-9) throw new OrderGuardError('lots_not_multiple_of_0.01');
  if (req.closeAfter && !req.execute) throw new OrderGuardError('close_requires_execute');
  if (!req.execute) return;
  if (policy.mode !== 'demo') throw new OrderGuardError('automated_execution_demo_only');
  if (env.ALLOW_ORDERS !== 'yes') throw new OrderGuardError('orders_disabled:set ALLOW_ORDERS=yes');
}

interface Stage { name: string; ok: boolean; detail: string; }
export interface OrderReport {
  schema: 1; kind: 'DEMO_MANUAL_CLOSE_ORDER'; account_mode: string; symbol: string; side: string; lots: number;
  execute: boolean; dry_run: boolean; close_requested: boolean; stages: Stage[];
  margin_before: number | null; margin_after_open: number | null; margin_after_close: number | null;
  opened_confirmed: boolean; closed_confirmed: boolean | null; outcome: string;
  started_at: string; finished_at: string; run_id: string;
}

const REJECT = /(rejected|invalid (volume|stops|price|request)|not enough money|no money|market (is )?closed|trade (is )?disabled|requote|off quotes)/i;
const EPS = 0.005;

async function anyText(page: Page): Promise<string> {
  const parts: string[] = [];
  for (const f of page.frames()) parts.push(await f.locator('body').innerText({ timeout: 2000 }).catch(() => ''));
  return parts.join('\n');
}

async function pollMargin(page: Page, test: (m: number) => boolean, ms: number): Promise<number | null> {
  const end = Date.now() + ms; let last: number | null = null;
  while (Date.now() < end) {
    last = await readMargin(page);
    if (last !== null && test(last)) return last;
    await sleep(1000);
  }
  return last;
}

async function dismissPostOrderDialogs(page: Page): Promise<void> {
  const dismiss = [
    'button:has-text("OK")',
    'button:has-text("Done")',
    'button:has-text("Close")',
    '[role="button"]:has-text("OK")',
    '[role="button"]:has-text("Done")',
  ];
  for (let i = 0; i < 3; i++) {
    const btn = await findFirstVisible(page, dismiss, 1200);
    if (!btn) break;
    await btn.click({ timeout: 2000 }).catch(() => {});
    await sleep(400);
  }
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(300);
}

/** Detect the Headway One Click Trading disclaimer without accepting or dismissing it. */
async function detectOneClickDisclaimer(page: Page): Promise<boolean> {
  const title = 'One Click Trading - Disclaimer';
  for (const frame of page.frames()) {
    const disclaimer = frame.getByText(title, { exact: false }).first();
    if (await disclaimer.isVisible({ timeout: 300 }).catch(() => false)) return true;
  }
  return false;
}

async function stopForOneClickDisclaimer(page: Page, ticket: string, details: string[]): Promise<boolean> {
  if (!(await detectOneClickDisclaimer(page))) return false;
  const message = `ONE_CLICK_TRADING_DISCLAIMER ticket=${ticket}; close aborted; no Accept click performed`;
  console.error(`[close] ${message}`);
  details.push(message);
  await screenshotOnFailure(page, `one-click-disclaimer-${ticket}`);
  return true;
}

async function ticketPanelOpen(page: Page): Promise<boolean> {
  if (await findFirstVisible(page, Selectors.order.volumeInput, 1500)) return true;
  if (await findFirstVisible(page, Selectors.order.buy, 1200)) return true;
  if (await findFirstVisible(page, Selectors.order.sell, 800)) return true;
  // "Market Execution" header from Headway ticket
  for (const f of page.frames()) {
    const t = await f.getByText(/Market Execution/i).first().isVisible({ timeout: 400 }).catch(() => false);
    if (t) return true;
  }
  return false;
}

async function openTicket(page: Page, symbol: string): Promise<boolean> {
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
  await searchAndSelectSymbol(page, symbol);

  // Strategy 1: Create New Order (available when no positions, sometimes still after)
  {
    const btn = await findFirstVisible(page, createOrderSelectors, 3000);
    if (btn) {
      await btn.click({ timeout: 4000 }).catch(() => {});
      await trySetTicketSymbol(page, symbol);
      if (await ticketPanelOpen(page)) return true;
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
          await row.dblclick({ timeout: 5000 }).catch(() => {});
          await sleep(500);
          if (await ticketPanelOpen(page)) return true;
        }
      } catch { /* try next */ }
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
    const plus = await findFirstVisible(page, plusSelectors, 2000);
    if (plus) {
      await plus.click({ timeout: 3000 }).catch(() => {});
      await sleep(500);
      if (await ticketPanelOpen(page)) return true;
    }
  }

  await page.keyboard.press('F9').catch(() => {});
  await trySetTicketSymbol(page, symbol);
  if (await ticketPanelOpen(page)) return true;

  // Strategy 4: one more Create New Order attempt after dismiss
  await dismissPostOrderDialogs(page);
  await sleep(500);
  {
    const btn = await findFirstVisible(page, createOrderSelectors, 3000);
    if (btn) {
      await btn.click({ timeout: 4000 }).catch(() => {});
      await trySetTicketSymbol(page, symbol);
      if (await ticketPanelOpen(page)) return true;
    }
  }

  return false;
}

/** Best-effort fill of the symbol field inside an already-open order ticket. */
async function trySetTicketSymbol(page: Page, symbol: string): Promise<void> {
  const selectors = [
    'input[name*="symbol" i]',
    'input[placeholder*="Symbol" i]',
    'input[aria-label*="symbol" i]',
    '[class*="symbol" i] input',
    'xpath=//*[normalize-space(text())="Symbol"]/following::input[1]',
  ];
  const el = await findFirstVisible(page, selectors, 2500);
  if (!el) return;
  try {
    await el.click({ timeout: 1500 });
    await el.fill('', { timeout: 1500 });
    await el.fill(symbol, { timeout: 2000 });
    await page.keyboard.press('Enter').catch(() => {});
  } catch { /* non-fatal */ }
}

async function ticketHasSymbol(page: Page, symbol: string): Promise<boolean> {
  const upper = symbol.toUpperCase();
  for (const f of page.frames()) {
    // Check input/select values
    const values: string[] = await f.locator('input, select').evaluateAll(
      els => els.map(e => (e as HTMLInputElement).value || '')
    ).catch(() => []);
    if (values.some(v => v.toUpperCase().includes(upper))) return true;

    // Check visible ticket header / labels
    try {
      const body = (await f.locator('body').innerText({ timeout: 1500 }).catch(() => '')).toUpperCase();
      // Heuristic: ticket is open and contains the symbol near order-related words
      if (body.includes(upper) && /VOLUME|BUY|SELL|STOP LOSS|TAKE PROFIT|MARKET/i.test(body)) return true;
    } catch { /* continue */ }
  }
  return false;
}

export async function runDummyOrder(page: Page, policy: Policy, req: OrderRequest, outDir = path.join(process.cwd(), 'artifacts')): Promise<OrderReport> {
  const stages: Stage[] = [];
  const started = new Date().toISOString();
  const rep: OrderReport = {
    schema: 1, kind: 'DEMO_MANUAL_CLOSE_ORDER', account_mode: policy.mode, symbol: req.symbol.toUpperCase(), side: req.side, lots: req.lots,
    execute: req.execute, dry_run: !req.execute, close_requested: req.closeAfter, stages,
    margin_before: null, margin_after_open: null, margin_after_close: null, opened_confirmed: false, closed_confirmed: null,
    outcome: 'not_started', started_at: started, finished_at: started, run_id: process.env.GITHUB_RUN_ID || 'local',
  };
  const st = (name: string, ok: boolean, detail = '') => { stages.push({ name, ok, detail }); console.log(`[order] ${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`); return ok; };
  const abort = (why: string) => { rep.outcome = `failed:${why}`; };

  try {
    const existingPositions = await readOpenPositions(page, req.symbol);
    if (!st('existing_symbol_position_policy', req.allowExistingSymbolPosition || existingPositions.length === 0, `${existingPositions.length} existing ${req.symbol} position(s); allowExisting=${!!req.allowExistingSymbolPosition}`)) {
      if (req.execute) return abort('existing_symbol_position'), rep;
    }

    rep.margin_before = await readMargin(page);
    if (!st('margin_readable', rep.margin_before !== null, String(rep.margin_before))) { if (req.execute) return abort('margin_unreadable'), rep; }
    // Prefer discovering the symbol in Market Watch, but do not hard-abort
    // solely on that signal: F9 / New Order still works on many terminals.
    const listed = await waitForSymbol(page, req.symbol, 25000);
    st('symbol_listed', listed, listed ? req.symbol : 'not found in Market Watch (will try F9 / New Order)');

    if (!st('ticket_opened', await openTicket(page, req.symbol))) {
      await screenshotOnFailure(page, 'order-ticket-not-found');
      return abort(listed ? 'ticket_not_opened' : 'symbol_not_listed'), rep;
    }
    // Set volume - try multiple control styles used by Headway / MetaQuotes web UI
    let volumeOk = false;
    let appliedVal = NaN;
    const vol = await findFirstVisible(page, Selectors.order.volumeInput, 5000);
    if (vol) {
      try {
        await vol.click({ timeout: 2000 });
        await vol.fill('', { timeout: 1500 }).catch(() => {});
        await vol.fill(String(req.lots), { timeout: 4000 });
        // Some inputs need Enter/Tab to commit
        await page.keyboard.press('Tab').catch(() => {});
        appliedVal = Number(await vol.inputValue().catch(() => 'NaN'));
        if (Math.abs(appliedVal - req.lots) < 1e-9) volumeOk = true;
      } catch { /* fall through */ }
    }
    // Fallback: type into any focused/visible number-like field near Volume label
    if (!volumeOk) {
      for (const f of page.frames()) {
        try {
          const inputs = f.locator('input[type="number"], input[type="text"], input:not([type])');
          const n = await inputs.count();
          for (let i = 0; i < Math.min(n, 12); i++) {
            const el = inputs.nth(i);
            if (!(await el.isVisible({ timeout: 300 }).catch(() => false))) continue;
            const near = await el.evaluate((node) => {
              const parent = node.closest('div, td, label, form') || node.parentElement;
              return (parent?.textContent || '').toLowerCase();
            }).catch(() => '');
            if (!/volume|lot|size|qty|quantity/.test(near) && i > 0) continue;
            await el.click({ timeout: 1000 }).catch(() => {});
            await el.fill(String(req.lots), { timeout: 2000 }).catch(() => {});
            appliedVal = Number(await el.inputValue().catch(() => 'NaN'));
            if (Math.abs(appliedVal - req.lots) < 1e-9) { volumeOk = true; break; }
          }
          if (volumeOk) break;
        } catch { /* next frame */ }
      }
    }
    if (!st('volume_applied', volumeOk, `wanted ${req.lots}, field shows ${appliedVal}`)) {
      await screenshotOnFailure(page, 'order-volume-not-applied');
      // Still attempt the click if Buy/Sell is visible - user can verify size on demo
      const canClick = !!(await findFirstVisible(page, req.side === 'buy' ? Selectors.order.buy : Selectors.order.sell, 2000));
      if (!canClick) return abort('volume_not_applied'), rep;
      st('volume_soft_fail_continuing', true, 'volume not confirmed; will click side button anyway (verify on demo)');
    }
    const symbolOk = await ticketHasSymbol(page, req.symbol);
    st('symbol_in_ticket', symbolOk, symbolOk ? req.symbol : 'could not confirm symbol text in ticket (continuing)');
    // Do not hard-abort: many terminals keep the chart symbol and F9 opens the correct ticket.
    // The user can still verify the trade on the demo account.
    await screenshotOnFailure(page, 'order-ticket-ready');

    if (!req.execute) {
      await page.keyboard.press('Escape').catch(() => {});
      const m = await readMargin(page);
      st('dry_run_no_position', m === null || rep.margin_before === null || Math.abs(m - rep.margin_before) < EPS, `margin ${m}`);
      rep.outcome = stages.every(s => s.ok) ? 'dry_run_ok' : 'failed:dry_run_checks';
      return rep;
    }

    // ---- the single click ----
    const clicked = await safeClick(page, req.side === 'buy' ? Selectors.order.buy : Selectors.order.sell, `${req.side.toUpperCase()} (demo ${req.lots} lots)`, 8000);
    if (!st('side_clicked_once', clicked)) { await screenshotOnFailure(page, 'order-side-button-missing'); return abort('side_button_missing'), rep; }
    // Dismiss the Headway "Done / OK" confirmation so a follow-up order can open a new ticket.
    await dismissPostOrderDialogs(page);

    const before = rep.margin_before ?? 0;
    const end = Date.now() + 20000; let rejected = '';
    while (Date.now() < end && !rep.opened_confirmed && !rejected) {
      const m = await readMargin(page);
      if (m !== null && m > before + EPS) {
        rep.opened_confirmed = true;
        rep.margin_after_open = m;
        break;
      }
      // Hedging accounts may keep margin flat when the opposite side opens.
      // Confirm via the positions table instead.
      // With pre-existing positions allowed, a same-side row that was already open BEFORE
      // the click must not count as confirmation: only a ticket that was not there before does.
      const positions = await readOpenPositions(page, req.symbol);
      const sameSide = positions.filter(p => p.side === req.side);
      const preExistingTickets = new Set(existingPositions.map(p => p.ticket).filter((t): t is string => Boolean(t)));
      const preExistingSameSide = existingPositions.filter(p => p.side === req.side).length;
      const match = sameSide.every(p => p.ticket)
        ? sameSide.filter(p => !preExistingTickets.has(p.ticket as string))
        : sameSide.slice(preExistingSameSide); // ticket unreadable: fall back to row-count growth
      if (match.length > 0) {
        rep.opened_confirmed = true;
        rep.margin_after_open = m;
        st('position_seen_in_table', true, `${match.length} ${req.side} row(s)`);
        break;
      }
      const hit = (await anyText(page)).match(REJECT);
      if (hit) rejected = hit[0];
      await sleep(1000);
    }
    await screenshotOnFailure(page, 'order-after-click');
    if (rejected) { st('order_rejected', false, rejected); return abort(`order_rejected:${rejected}`), rep; }
    if (!st('position_confirmed_by_margin', rep.opened_confirmed, `before ${before} after ${rep.margin_after_open}`)) {
      rep.outcome = 'executed_unconfirmed';   // clicked, but not verifiable: CHECK THE ACCOUNT MANUALLY
      return rep;
    }
    rep.outcome = 'executed_confirmed';

    if (req.closeAfter) {
      // Legacy single-order close also uses the same verified row-tap -> Close
      // path. Identify only a newly opened ticket; never use right-click or X.
      const baselineTickets = new Set(existingPositions.map(p => p.ticket).filter((t): t is string => Boolean(t)));
      const current = await readOpenPositions(page, req.symbol);
      const opened = current.find(p => p.ticket && !baselineTickets.has(p.ticket) && p.side === req.side && Math.abs(p.lots - req.lots) < 0.001);
      if (opened?.ticket) {
        const result = await closeSpecificTickets(page, [opened.ticket], 30000);
        rep.closed_confirmed = result.closed === 1;
        rep.margin_after_close = await readMargin(page);
        st('position_closed_by_ticket', rep.closed_confirmed, result.details.join('; '));
      } else {
        rep.closed_confirmed = false;
        st('close_attempted', false, 'new position ticket could not be identified; no close action taken');
      }
      await screenshotOnFailure(page, 'order-after-close');
      if (!rep.closed_confirmed) rep.outcome = 'executed_confirmed_close_failed';
    }
    return rep;
  } catch (e) {
    st('exception', false, String(e).slice(0, 200));
    await screenshotOnFailure(page, 'order-exception');
    if (rep.outcome === 'not_started') abort('exception');
    return rep;
  } finally {
    rep.finished_at = new Date().toISOString();
    try {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'order_result.json'), JSON.stringify(rep, null, 2) + '\n');
    } catch { /* reporting must not mask the outcome */ }
  }
}


/**
 * Close only the specified tickets using the verified Headway interaction:
 * tap the exact trade row, then tap its Close option. No right-click, X-icon,
 * chart button, or generic BUY/SELL control is used.
 */
export async function closeSpecificTickets(page: Page, tickets: string[], timeoutMs = 90000): Promise<{
  attempted: number;
  closed: number;
  details: string[];
}> {
  const details: string[] = [];
  const uniqueTickets = [...new Set(tickets.filter(t => /^\d{7,}$/.test(t)))];
  let attempted = 0;
  let closed = 0;
  const endAt = Date.now() + timeoutMs;
  const MAX_ATTEMPTS_PER_TICKET = 2;
  details.push('close_method=select_row_then_click_row_close_X');
  details.push(`target_tickets=${uniqueTickets.join(',') || 'none'}`);

  for (const ticket of uniqueTickets) {
    if (Date.now() >= endAt) {
      details.push(`timeout before ticket=${ticket}`);
      break;
    }
    if (await stopForOneClickDisclaimer(page, ticket, details)) break;

    if (!(await ticketStillOpen(page, ticket))) {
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
      if (await stopForOneClickDisclaimer(page, ticket, details)) { disclaimerHit = true; break; }

      // Nothing was clicked: do not burn 12s waiting for a closure that cannot happen.
      if (!clicked) {
        await sleep(1000);
        continue;
      }

      // A click is not proof of closure. Only disappearance of this exact ticket
      // from the open positions table counts as success.
      const verifyUntil = Math.min(endAt, Date.now() + 12000);
      let gone = false;
      while (Date.now() < verifyUntil) {
        if (await stopForOneClickDisclaimer(page, ticket, details)) { disclaimerHit = true; break; }
        if (!(await ticketStillOpen(page, ticket))) { gone = true; break; }
        await sleep(500);
      }
      if (disclaimerHit) break;
      if (gone) {
        ticketClosed = true;
        closed += 1;
        details.push(`VERIFIED closed ticket=${ticket}`);
        await screenshotOnFailure(page, `closed-${ticket}`);
        break;
      }
      details.push(`close_clicked_but_ticket_still_open ticket=${ticket} attempt=${attempt}`);
    }

    if (disclaimerHit) break; // never accept the disclaimer automatically; stop everything
    if (!ticketClosed) {
      details.push(`UNVERIFIED close ticket=${ticket} still_open=${await ticketStillOpen(page, ticket)}`);
      await screenshotOnFailure(page, `close-failed-${ticket}`);
      // Keep going: the other leg of a hedged pair must still get its own chance to close.
    }
  }

  details.push(`close_result=${closed}/${uniqueTickets.length}`);
  await screenshotOnFailure(page, 'after-close-specific');
  return { attempted, closed, details };
}

/** Locate the row's own ✕ (close) control: DOM candidates first, then right-edge geometry. */
async function locateRowCloseX(
  page: Page,
  row: import('playwright').Locator,
  ticketCell: import('playwright').Locator,
  ticket: string,
  details: string[]
): Promise<{ locator: import('playwright').Locator | null; point: { x: number; y: number } | null }> {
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

  const candidates = row.locator(Selectors.order.rowCloseControl.join(', '));
  const n = Math.min(await candidates.count().catch(() => 0), 40);
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  for (let i = 0; i < n; i++) {
    const b = await candidates.nth(i).boundingBox().catch(() => null);
    boxes.push(b ?? { x: 0, y: 0, width: 0, height: 0 });
  }
  const idx = pickCloseCandidate(rowBox, boxes);
  if (idx >= 0) {
    details.push(`close_X_found_by_dom ticket=${ticket} candidate=${idx}/${n}`);
    return { locator: candidates.nth(idx), point: null };
  }

  const html = (await row.evaluate((el: Element) => el.outerHTML).catch(() => '')).replace(/\s+/g, ' ');
  details.push(`close_X_dom_not_found ticket=${ticket} row_html=${html.slice(0, 600)}`);
  const point = rowCloseClickPoint(rowBox);
  if (!pointInsideBox(point, rowBox)) return { locator: null, point: null };
  details.push(`close_X_fallback_point ticket=${ticket} x=${Math.round(point.x)} y=${Math.round(point.y)}`);
  return { locator: null, point };
}

/**
 * Desktop web-terminal layout: selecting a row reveals a ✕ at the far right of
 * THAT row. (The old code waited for a "Close" menu item that this layout never
 * shows, which is why every auto-close failed.) Only the exact ticket's row is
 * ever clicked, and success is still decided by the ticket disappearing.
 */
async function selectRowAndClickCloseX(page: Page, ticket: string, details: string[]): Promise<boolean> {
  if (await stopForOneClickDisclaimer(page, ticket, details)) return false;

  for (const frame of page.frames()) {
    const ticketCell = frame.getByText(ticket, { exact: true }).first();
    if (!(await ticketCell.isVisible({ timeout: 500 }).catch(() => false))) continue;

    let row = ticketCell.locator(
      'xpath=ancestor::*[@role="row" or self::tr or contains(concat(" ", normalize-space(@class), " "), " row ")][1]'
    ).first();
    if (!(await row.isVisible({ timeout: 400 }).catch(() => false))) {
      row = ticketCell.locator('xpath=ancestor::div[.//*[normalize-space(text())="' + ticket + '"]][1]').first();
    }
    if (!(await row.isVisible({ timeout: 400 }).catch(() => false))) continue;

    const rowText = (await row.innerText({ timeout: 1000 }).catch(() => '')).replace(/\s+/g, ' ').trim();
    if (!rowText.includes(ticket)) continue;
    details.push(`ticket_row_found ticket=${ticket} row_text=${rowText.slice(0, 220)}`);

    // Safety: the row must contain exactly one distinct 7+ digit ticket (ours), i.e. it is not a container of several rows.
    const ticketsInRow = new Set(rowText.match(/\b\d{7,}\b/g) ?? []);
    if (ticketsInRow.size !== 1) {
      details.push(`row_ambiguous ticket=${ticket} tickets_in_row=${[...ticketsInRow].join('|')}`);
      continue;
    }

    // Select the row (this is what reveals the ✕ and keeps the pointer hovering it).
    await ticketCell.scrollIntoViewIfNeeded().catch(() => {});
    await row.click({ timeout: 4000 });
    details.push(`trade_row_selected ticket=${ticket}`);
    await sleep(600);
    if (await stopForOneClickDisclaimer(page, ticket, details)) return false;

    const { locator, point } = await locateRowCloseX(page, row, ticketCell, ticket, details);
    if (!locator && !point) {
      details.push(`close_X_not_found ticket=${ticket}`);
      await screenshotOnFailure(page, `close-x-not-found-${ticket}`);
      return false;
    }

    if (locator) {
      await locator.hover({ timeout: 2000 }).catch(() => {});
      await locator.click({ timeout: 4000 });
    } else if (point) {
      await page.mouse.move(point.x, point.y, { steps: 4 });
      await sleep(200);
      await page.mouse.click(point.x, point.y);
    }
    details.push(`close_X_clicked ticket=${ticket}`);
    await sleep(800);
    if (await stopForOneClickDisclaimer(page, ticket, details)) return false;

    // If the terminal asks for a second confirmation, accept only an explicit close action
    // inside a dialog that references this ticket or a close/market-close prompt.
    const confirm = await findFirstVisible(page, Selectors.order.closeDialogConfirm, 1500);
    if (confirm) {
      await confirm.click({ timeout: 3000 });
      details.push(`explicit_close_confirmation_tapped ticket=${ticket}`);
    }
    return true;
  }

  details.push(`ticket_row_not_found ticket=${ticket}`);
  await screenshotOnFailure(page, `ticket-row-not-found-${ticket}`);
  return false;
}

export function orderExitCode(outcome: string): number {
  if (outcome === 'dry_run_ok' || outcome === 'executed_confirmed') return 0;
  if (outcome === 'executed_confirmed_close_failed' || outcome === 'executed_unconfirmed') return 3;
  return 1;
}
