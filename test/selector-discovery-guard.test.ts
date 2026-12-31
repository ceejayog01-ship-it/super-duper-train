import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { initializeSelectorDiscoveryState, selectorDiscoveryCanEnter, reserveSelectorDiscoveryEntry, confirmSelectorDiscoveryEntry, releaseSelectorDiscoveryEntry } from '../src/selectorDiscoveryGuard';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'headway-selector-guard-'));
process.env.SELECTOR_DISCOVERY_MODE = 'true';
process.env.SELECTOR_DISCOVERY_STATE_FILE = path.join(dir, 'state.json');
try {
  initializeSelectorDiscoveryState('test-run', ['existing-ticket']);
  assert.equal(selectorDiscoveryCanEnter('buy').allowed, true);
  assert.equal(reserveSelectorDiscoveryEntry('buy', 'OpenRouter', 'EURUSD'), true);
  assert.equal(selectorDiscoveryCanEnter('buy').allowed, false);
  releaseSelectorDiscoveryEntry('buy');
  assert.equal(selectorDiscoveryCanEnter('buy').allowed, true);
  reserveSelectorDiscoveryEntry('buy', 'OpenRouter', 'EURUSD');
  confirmSelectorDiscoveryEntry('buy', 'new-buy-ticket');
  assert.equal(selectorDiscoveryCanEnter('buy').allowed, false);
  assert.equal(selectorDiscoveryCanEnter('sell').allowed, true);
  reserveSelectorDiscoveryEntry('sell', 'SqueezeMomentum', 'GBPUSD');
  confirmSelectorDiscoveryEntry('sell', 'new-sell-ticket');
  assert.equal(selectorDiscoveryCanEnter('sell').allowed, false);
  const state = JSON.parse(fs.readFileSync(process.env.SELECTOR_DISCOVERY_STATE_FILE!, 'utf8'));
  assert.equal(state.complete, true);
  assert.equal(state.buy.ticket, 'new-buy-ticket');
  assert.equal(state.sell.ticket, 'new-sell-ticket');
  console.log('selector-discovery-guard: PASS');
} finally {
  delete process.env.SELECTOR_DISCOVERY_MODE;
  delete process.env.SELECTOR_DISCOVERY_STATE_FILE;
  fs.rmSync(dir, { recursive: true, force: true });
}
