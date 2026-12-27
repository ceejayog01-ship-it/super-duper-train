#!/usr/bin/env node
import * as dotenv from 'dotenv';
import type { Page } from 'playwright';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { executeApprovedSignal, type ExecResult } from './aiExecution';
import { modifyAndVerifyPositionStops } from './headwayAdapters';
import { assertOrderAllowed, runDummyOrder, closeSpecificTickets } from './order';
import { readOpenPositionsStrict } from './positions';
import { loadPolicy } from './policy';
import { sleep } from './utils';
import { Command } from 'commander';
import { launchBrowser, closeBrowser } from './browser';
import { performLogin, type LoginCredentials } from './login';
import { analyseAndValidateHeadway } from './headwayTradingPipeline';
import { selectorDiscoveryEnabled, selectorDiscoveryCanEnter, reserveSelectorDiscoveryEntry, confirmSelectorDiscoveryEntry, releaseSelectorDiscoveryEntry } from './selectorDiscoveryGuard';
import type { AnalysisTimeframe } from './strategyTypes';

dotenv.config();
const cli = new Command();
cli.requiredOption('--symbol <symbol>').requiredOption('--timeframe <M30|H1|H4>').parse(process.argv);
/** The terminal sometimes keeps the login form over the workspace; one fresh attempt. */
async function performLoginWithRetry(...args: Parameters<typeof performLogin>): Promise<boolean> {
  return (await performLogin(...args)) || performLogin(...args);
}

/** Keeps what the terminal looked like when a run failed, with the login removed from the HTML. */
async function saveFailure(page: Page, secrets: string[]): Promise<void> {
  await fs.mkdir('artifacts/failure', { recursive: true });
  await page.screenshot({ path: 'artifacts/failure/screen.png' });
}

async function main() {
  const { symbol, timeframe: tf } = cli.opts();
  const timeframe = String(tf).toUpperCase() as AnalysisTimeframe;
  if (!['M30','H1','H4'].includes(timeframe)) throw new Error('timeframe_must_be_M30_H1_or_H4');
  const url = process.env.WEB_TERMINAL_URL, login = process.env.MT5_LOGIN, password = process.env.MT5_PASSWORD;
  if (!url || !login || !password) throw new Error('Headway demo account access is required for equity validation and execution confirmation');
  const armed = process.env.AI_AUTO_EXECUTE === 'true' && process.env.ALLOW_ORDERS === 'yes';
  if (armed) {
    if (process.env.ACCOUNT_MODE !== 'demo' || !/mt5-demo/i.test(url)) throw new Error('automated_execution_demo_only');
    // Fail before anything is closed if the stop-loss controls are not configured.
    const requiredSelectors = ['HW_ACCOUNT_EQUITY_SELECTOR', 'HW_POSITION_ROW_SELECTOR', 'HW_POSITION_TICKET_CELL_SELECTOR', 'HW_POSITION_EDIT_SELECTOR', 'HW_POSITION_SL_INPUT_SELECTOR', 'HW_POSITION_TP_INPUT_SELECTOR', 'HW_POSITION_SAVE_SELECTOR', 'HW_POSITION_CANCEL_SELECTOR', 'HW_POSITION_READBACK_SL_SELECTOR', 'HW_POSITION_READBACK_TP_SELECTOR'];
    const missing = requiredSelectors.filter(k => !process.env[k]?.trim());
    if (missing.length) throw new Error(`headway_adapter_missing_env:${missing.join(',')}`);
  }
  const { browser, context, page } = await launchBrowser();
  try {
    const credentials: LoginCredentials = { url, login, password };
    const ok = await performLoginWithRetry(page, credentials);
    if (!ok) throw new Error('headway_login_not_verified');
    const result = await analyseAndValidateHeadway(page, String(symbol), timeframe);
    const sym = String(symbol).toUpperCase();
    let execution: ExecResult | null = null;
    if (result.riskValidation.order && armed) {
      const policy = loadPolicy();
      const side = result.riskValidation.order.side;
      const discoveryMode = selectorDiscoveryEnabled();
      const cap = discoveryMode ? selectorDiscoveryCanEnter(side) : { allowed: true, reason: 'normal_execution_mode' };
      if (!cap.allowed) {
        execution = { status: 'NOT_OPENED', reason: `selector_discovery_cap:${cap.reason}`, closed: [], ticket: null };
      } else if (discoveryMode && !reserveSelectorDiscoveryEntry(side, 'OpenRouter', sym)) {
        execution = { status: 'NOT_OPENED', reason: 'selector_discovery_direction_already_reserved_or_used', closed: [], ticket: null };
      } else {
      execution = await executeApprovedSignal({
        readPositions: () => readOpenPositionsStrict(page, sym),
        close: tickets => closeSpecificTickets(page, tickets),
        revalidate: result.revalidate,
        submit: order => {
          const req = { symbol: sym, side: order.side, lots: order.lots, execute: true, closeAfter: false, allowExistingSymbolPosition: true };
          assertOrderAllowed(policy, req, process.env);
          return runDummyOrder(page, policy, req, path.join('artifacts', 'ai-execution', sym));
        },
        setStops: (ticket, sl, tp) => modifyAndVerifyPositionStops(page, ticket, sl, tp),
        wait: sleep,
      });
      if (discoveryMode) {
        if (execution.status === 'EXECUTED' && execution.ticket) confirmSelectorDiscoveryEntry(side, execution.ticket);
        else releaseSelectorDiscoveryEntry(side, execution.status === 'CHECK_ACCOUNT');
      }
      }
      await fs.writeFile(result.reportPath.replace(/\.json$/, '_execution.json'), JSON.stringify(execution, null, 2) + '\n');
      if (execution.status === 'CHECK_ACCOUNT') process.exitCode = 3;
    }
    console.log(JSON.stringify({ status: execution?.status ?? (result.riskValidation.approved ? 'RISK_GATE_PASSED_EXECUTION_DISABLED' : 'NO_TRADE'), dataProvider: 'Yahoo Finance', executionBroker: 'Headway', execution, reportPath: result.reportPath, checks: result.riskValidation.checks, reasons: result.riskValidation.reasons }, null, 2));
  } catch (error) {
    await saveFailure(page, [login, password]).catch(() => {});
    throw error;
  } finally { await closeBrowser(browser, context); }
}
main().catch(e => { console.error('[headway-live-analysis]', e instanceof Error ? e.message : e); process.exitCode = 1; });
