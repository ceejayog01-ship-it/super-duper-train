/**
 * Fail-closed Headway MT5 DOM adapters.
 *
 * Headway deployments can ship different terminal DOMs. Therefore the adapter does not
 * guess selectors: the CSS selectors must be copied from the authenticated terminal and
 * supplied in environment variables. Every operation verifies its result before returning.
 */
import type { Page, Locator } from 'playwright';
import { readOpenPositions, readOpenPositionsStrict, type OpenPosition } from './positions';
import type { AccountRiskSnapshot } from './signalRisk';

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`headway_adapter_missing_env:${name}`);
  return value;
}
/** Strict: "7 034.14", "$7,125.38", "1.08550". Comma decimals and negatives are rejected, not reinterpreted. */
export function positiveNumber(text: string, label: string): number {
  const match = text.trim().match(/^[^\d-]*?((?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:\.\d+)?)\s*(?:[A-Z]{3}|[$€£])?$/i);
  const n = match ? Number(match[1].replace(/[,\s]/g, '')) : NaN;
  if (!Number.isFinite(n) || n <= 0) throw new Error(`headway_invalid_${label}`);
  return n;
}
/** Epoch seconds/milliseconds, or ISO with an explicit zone. Zone-less text would be read in host local time. */
export function parseTimestamp(raw: string, label: string): number {
  const v = raw.trim();
  const ms = /^\d{10}$/.test(v) ? Number(v) * 1000
    : /^\d{13}$/.test(v) ? Number(v)
    : /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})$/i.test(v) ? Date.parse(v)
    : NaN;
  if (!Number.isFinite(ms)) throw new Error(`headway_${label}_unparseable_or_no_timezone`);
  return ms;
}
function envNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  const n = raw ? Number(raw) : fallback;
  if (!Number.isFinite(n) || n < 0) throw new Error(`headway_adapter_invalid_env:${name}`);
  return n;
}
/** Waits for exactly one visible match across all frames; two or more is ambiguous. */
async function visibleLocator(page: Page, selector: string, label: string): Promise<Locator> {
  const deadline = Date.now() + envNumber('HW_SELECTOR_TIMEOUT_MS', 5000);
  for (;;) {
    const matches: Locator[] = [];
    for (const frame of page.frames()) {
      const all = frame.locator(selector);
      const count = await all.count().catch(() => 0);
      for (let i = 0; i < count; i++) {
        if (await all.nth(i).isVisible().catch(() => false)) matches.push(all.nth(i));
      }
    }
    if (matches.length === 1) return matches[0];
    if (matches.length > 1 || Date.now() >= deadline) throw new Error(`headway_${label}_selector_matches_${matches.length}_visible_elements`);
    await page.waitForTimeout(200);
  }
}
async function textOf(loc: Locator): Promise<string> {
  const live = await loc.inputValue({ timeout: 700 }).catch(() => '');
  return (live || (await loc.innerText().catch(() => ''))).trim();
}

/** Reads account equity from an explicitly mapped terminal account-summary element. */
export async function readHeadwayEquity(page: Page): Promise<number> {
  const selector = requiredEnv('HW_ACCOUNT_EQUITY_SELECTOR');
  const loc = await visibleLocator(page, selector, 'account_equity');
  const raw = (await loc.getAttribute('data-value')) || (await loc.getAttribute('value')) || await textOf(loc);
  return positiveNumber(raw, 'account_equity');
}

export async function readHeadwayAccountRisk(page: Page, symbol: string): Promise<AccountRiskSnapshot> {
  const [equity, positions] = await Promise.all([readHeadwayEquity(page), readOpenPositionsStrict(page, symbol)]);
  if (positions.some(p => !Number.isFinite(p.lots) || p.lots <= 0)) throw new Error('headway_position_volume_unreadable');
  return { equity, positions };
}

/**
 * Opens the exact position row, edits SL/TP using configured form controls, saves, then
 * reopens the row and verifies displayed SL/TP against requested prices. No success is
 * returned merely because a button was clicked.
 */
export async function modifyAndVerifyPositionStops(page: Page, ticket: string, sl: number, tp: number): Promise<{ ticket: string; stopLoss: number; takeProfit: number; verified: true }> {
  if (!/^\d{5,}$/.test(ticket) || !Number.isFinite(sl) || sl <= 0 || !Number.isFinite(tp) || tp <= 0) throw new Error('invalid_sltp_request');
  const rowSelector = requiredEnv('HW_POSITION_ROW_SELECTOR');
  const ticketCellSelector = requiredEnv('HW_POSITION_TICKET_CELL_SELECTOR');
  const editSelector = requiredEnv('HW_POSITION_EDIT_SELECTOR');
  const slInputSelector = requiredEnv('HW_POSITION_SL_INPUT_SELECTOR');
  const tpInputSelector = requiredEnv('HW_POSITION_TP_INPUT_SELECTOR');
  const saveSelector = requiredEnv('HW_POSITION_SAVE_SELECTOR');
  const readSlSelector = requiredEnv('HW_POSITION_READBACK_SL_SELECTOR');
  const readTpSelector = requiredEnv('HW_POSITION_READBACK_TP_SELECTOR');

  const findRow = async (): Promise<Locator> => {
    const found: Locator[] = [];
    for (const frame of page.frames()) {
      const rows = frame.locator(rowSelector); const n = Math.min(await rows.count().catch(() => 0), 500);
      for (let i = 0; i < n; i++) {
        const row = rows.nth(i);
        if (!(await row.isVisible().catch(() => false))) continue;
        if ((await row.locator(ticketCellSelector).innerText().catch(() => '')).trim() === ticket) found.push(row);
      }
    }
    if (found.length !== 1) throw new Error(`position_ticket_row_count_${found.length}:${ticket}`);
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
    await slInput.fill(String(sl)); await tpInput.fill(String(tp));
    if (Number((await slInput.inputValue()).replace(',', '.')) !== sl || Number((await tpInput.inputValue()).replace(',', '.')) !== tp) throw new Error('sltp_input_value_mismatch');
    await (await visibleLocator(page, saveSelector, 'sltp_save_button')).click();
  } catch (error) {
    await cancel().catch(() => {});
    throw error;
  }
  await page.waitForTimeout(settleMs);
  await cancel().catch(() => {}); // the panel may already have closed itself
  // Re-open modification panel so values are read from broker-rendered fields, not local inputs.
  await openEditor();
  try {
    const readSl = Number((await (await visibleLocator(page, readSlSelector, 'sltp_sl_readback')).inputValue().catch(async () => textOf(await visibleLocator(page, readSlSelector, 'sltp_sl_readback')))).replace(',', '.'));
    const readTp = Number((await (await visibleLocator(page, readTpSelector, 'sltp_tp_readback')).inputValue().catch(async () => textOf(await visibleLocator(page, readTpSelector, 'sltp_tp_readback')))).replace(',', '.'));
    if (!(Math.abs(readSl - sl) <= tolerance && Math.abs(readTp - tp) <= tolerance)) throw new Error(`sltp_readback_mismatch:${ticket}:sl=${readSl}:tp=${readTp}`);
    return { ticket, stopLoss: readSl, takeProfit: readTp, verified: true };
  } finally {
    await cancel();
  }
}

/** Helper to check the currently parsed ticket inventory after a broker action. */
export async function requirePositionTicket(page: Page, ticket: string, symbol: string): Promise<OpenPosition> {
  const matches = (await readOpenPositions(page, symbol)).filter(p => p.ticket === ticket);
  if (matches.length !== 1) throw new Error(`position_ticket_not_uniquely_readable:${ticket}`);
  return matches[0];
}
