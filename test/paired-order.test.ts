import * as assert from 'assert';
import { runPair, Side } from '../src/pairedOrder';
import type { OpenPosition } from '../src/positions';

const pos = (ticket: string, side: Side): OpenPosition => ({ ticket, side, lots: 0.5, symbol: 'EURUSD', openPrice: 1.1 });
async function run(fills: Side[], initial: OpenPosition[] = []) {
  const book = [...initial], sent: Side[] = [];
  const result = await runPair({
    readPositions: async () => [...book],
    submit: async side => { sent.push(side); if (fills.includes(side)) book.push(pos(side === 'buy' ? '1000001' : '1000002', side)); return { outcome: 'executed_confirmed' }; },
    wait: async () => {},
  }, 0.5, 2);
  return { result, sent, book };
}
(async () => {
  let t = await run(['buy', 'sell']);
  assert.ok(t.result.both_positions_confirmed);
  assert.strictEqual(t.book.length, 2, 'positions stay open');
  t = await run([]);                       // margin said yes but no ticket appeared
  assert.deepStrictEqual(t.sent, ['buy']);
  assert.strictEqual(t.result.reason, 'buy_unconfirmed_sell_not_sent');
  t = await run(['buy']);
  assert.strictEqual(t.result.reason, 'sell_unconfirmed');
  assert.ok(!t.result.both_positions_confirmed);
  t = await run(['buy', 'sell'], [pos('9999999', 'sell')]);
  assert.deepStrictEqual(t.sent, ['buy', 'sell'], 'existing positions do not block');
  assert.strictEqual(t.result.sell_ticket, '1000002');
  console.log('paired-order: all assertions passed');
})().catch(e => { console.error(e); process.exit(1); });
