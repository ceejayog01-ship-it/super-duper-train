import * as assert from 'assert';
import { loadPolicy } from '../src/policy';
import { assertOrderAllowed, OrderGuardError, MAX_DUMMY_LOTS, orderExitCode } from '../src/order';

const demo = loadPolicy({});
const real = loadPolicy({ ACCOUNT_MODE: 'real' });
const base = { symbol: 'EURUSD', side: 'buy' as const, lots: 0.01, execute: false, closeAfter: false };
const fails = (fn: () => void, reason: string) => assert.throws(fn, (e: Error) => e instanceof OrderGuardError && e.message.startsWith(reason), reason);

// dry run needs no permission, on either account
assertOrderAllowed(demo, base, {});
assertOrderAllowed(real, base, {});
// executing needs the explicit flag
fails(() => assertOrderAllowed(demo, { ...base, execute: true }, {}), 'orders_disabled');
assertOrderAllowed(demo, { ...base, execute: true }, { ALLOW_ORDERS: 'yes' });
fails(() => assertOrderAllowed(demo, { ...base, execute: true }, { ALLOW_ORDERS: 'true' }), 'orders_disabled');
// Automated execution is demo-only. Real-account order attempts are blocked
// even when legacy confirmation variables are present.
const env = { ALLOW_ORDERS: 'yes', MT5_LOGIN: '9876543', REAL_ORDER_CONFIRM: 'REAL-6543' };
fails(() => assertOrderAllowed(real, { ...base, execute: true }, env), 'automated_execution_demo_only');
// limits
fails(() => assertOrderAllowed(demo, { ...base, symbol: 'XAUUSD' }, {}), 'symbol_not_allowed');
assertOrderAllowed(demo, { ...base, symbol: 'XAUUSD' }, { ORDER_SYMBOLS: 'EURUSD,XAUUSD' });
assertOrderAllowed(demo, { ...base, lots: 0.5 }, {});
fails(() => assertOrderAllowed(demo, { ...base, lots: 0.51 }, {}), 'lots_out_of_range');
fails(() => assertOrderAllowed(demo, { ...base, lots: 0 }, {}), 'lots_out_of_range');
fails(() => assertOrderAllowed(demo, { ...base, lots: NaN }, {}), 'lots_out_of_range');
fails(() => assertOrderAllowed(demo, { ...base, lots: 0.015 }, {}), 'lots_not_multiple');
assertOrderAllowed(demo, { ...base, lots: MAX_DUMMY_LOTS }, {});
fails(() => assertOrderAllowed(demo, { ...base, closeAfter: true }, {}), 'close_requires_execute');
// exit codes: unverified or half-closed outcomes are never reported as success
assert.deepStrictEqual(['dry_run_ok', 'executed_confirmed', 'executed_unconfirmed', 'executed_confirmed_close_failed', 'failed:x'].map(orderExitCode), [0, 0, 3, 3, 1]);
console.log('order-guard: all assertions passed');

// The runner must preserve existing positions, avoid timed auto-close, and retain only the ticket-specific emergency close used when stop verification fails.
import * as fs from 'fs';
const runner = fs.readFileSync(require('path').join(__dirname, '../src/headway-live-analysis.ts'), 'utf8');
assert.ok(/allowExistingSymbolPosition: true/.test(runner), 'BUY must preserve existing symbol positions and permit the order guard to handle the request');
assert.ok(!/HOLD_MS/.test(runner), 'runner must not use timed or scheduled auto-close behavior');
assert.ok(/close:\s*tickets\s*=>\s*closeSpecificTickets\(page,\s*tickets\)/.test(runner), 'runner must provide ticket-specific emergency close for stop-verification failure');
const squeezeRunner = fs.readFileSync(require('path').join(__dirname, '../src/squeeze-live-analysis.ts'), 'utf8');
assert.ok(/allowExistingSymbolPosition:true/.test(squeezeRunner), 'Squeeze Momentum must permit a new approved signal while existing positions remain open');
assert.ok(!/positions\.length===0/.test(squeezeRunner), 'Squeeze Momentum must not skip a new signal solely because a position already exists');
console.log('order-guard: new signals allowed alongside existing positions; no timed auto-close; emergency close remains ticket-specific');

// Squeeze is an independent strategy: its own execution flag controls it,
// and the removed SQUEEZE_ENABLED master switch must not be required.
const squeezeSource = fs.readFileSync(require('path').join(__dirname, '../src/squeeze-live-analysis.ts'), 'utf8');
assert.ok(!/SQUEEZE_ENABLED|isSqueezeEnabled|strategySwitches/.test(squeezeSource), 'Squeeze runner must not depend on the removed master switch');
assert.ok(/SQUEEZE_AUTO_EXECUTE\s*===\s*'true'/.test(squeezeSource), 'Squeeze runner must use its own auto-execution flag');
assert.ok(/runSqueezeMomentum\(symbol,timeframe\)/.test(squeezeSource), 'Squeeze runner must execute its deterministic analysis independently');
assert.ok(/selectorDiscoveryCanEnter\(recheck\.order\.side\)/.test(squeezeSource), 'Squeeze entries must use the shared direction guard');
assert.ok(/reserveSelectorDiscoveryEntry\(recheck\.order\.side,\s*'SqueezeMomentum'/.test(squeezeSource), 'Squeeze entries must reserve the shared direction slot');
console.log('order-guard: Squeeze independence and shared selector-discovery guard assertions passed');

// The controlled workflow must run both runners against one ledger before discovery.
const workflow = fs.readFileSync(require('path').join(__dirname, '../.github/workflows/headway-selector-discovery.yml'), 'utf8');
assert.ok(/npm run ai:yahoo-validate/.test(workflow), 'controlled workflow must invoke the OpenRouter execution path');
assert.ok(/npm run squeeze:analyze/.test(workflow), 'controlled workflow must invoke the Squeeze execution path');
assert.ok(/SELECTOR_DISCOVERY_STATE_FILE:\s*artifacts\/selector-discovery\/state\.json/.test(workflow), 'both runners must share the same execution ledger');
assert.ok(/grep -qx 'OpenRouter'/.test(workflow) && /grep -qx 'SqueezeMomentum'/.test(workflow), 'workflow must verify both paths ran before selector discovery');
assert.ok(!/Run authenticated read-only selector discovery\n\s+if:\s*always\(\)/.test(workflow), 'selector discovery must not run after a failed strategy path');
assert.ok(/selectorDiscoveryCanEnter\(side\)/.test(runner) && /reserveSelectorDiscoveryEntry\(side,\s*'OpenRouter'/.test(runner), 'OpenRouter entries must use the shared direction guard');
console.log('order-guard: controlled workflow invokes both guarded strategy paths before selector discovery');
