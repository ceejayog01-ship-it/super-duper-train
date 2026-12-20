import * as assert from 'assert';
import { executeApprovedSignal } from '../src/aiExecution';
import type { OpenPosition } from '../src/positions';

const pos = (ticket: string, side: 'buy' | 'sell', lots: number): OpenPosition => ({ ticket, side, lots, symbol: 'EURUSD', openPrice: 1.1 });
async function run(opts: { existing?: boolean; stops?: boolean; outcome?: string; concurrent?: boolean } = {}) {
  let book = opts.existing ? [pos('1000001', 'buy', 0.1)] : [];
  const sent: string[] = [];
  const closed: string[][] = [];
  let reads = 0;
  const result = await executeApprovedSignal({
    readPositions: async () => {
      reads++;
      if (opts.concurrent && reads === 2) book.push(pos('1000002', 'sell', 0.1));
      return [...book];
    },
    close: async tickets => { closed.push([...tickets]); book = book.filter(p => !tickets.includes(p.ticket!)); },
    revalidate: async () => ({ symbol: 'EURUSD', side: 'buy', entryReference: 1.1, stopLoss: 1.09, takeProfit: 1.12, lots: 0.2, riskAmount: 1, riskPercent: 0.1, rewardRisk: 2, quoteSource: 'x' }),
    submit: async o => { sent.push(o.side); if (opts.outcome === 'executed_confirmed' || !opts.outcome) book.push(pos('1000003', o.side, o.lots)); return { outcome: opts.outcome || 'executed_confirmed' }; },
    setStops: async () => { if (opts.stops === false) throw new Error('no'); },
    wait: async () => {},
  }, 2);
  return { result, sent, closed, tickets: book.map(p => p.ticket) };
}
(async () => {
  let t = await run();
  assert.strictEqual(t.result.status, 'EXECUTED');
  assert.deepStrictEqual(t.tickets, ['1000003']);

  t = await run({ existing: true });
  assert.strictEqual(t.result.status, 'EXECUTED', 'a new approved signal must execute despite an existing position');
  assert.deepStrictEqual(t.tickets, ['1000001', '1000003'], 'existing position must remain open alongside the new position');
  assert.deepStrictEqual(t.closed, [], 'existing positions must not be closed');
  assert.deepStrictEqual(t.sent, ['buy']);

  t = await run({ existing: true, stops: false });
  assert.strictEqual(t.result.status, 'CHECK_ACCOUNT');
  assert.deepStrictEqual(t.tickets, ['1000001'], 'only the newly opened position may be emergency-closed');
  assert.deepStrictEqual(t.closed, [['1000003']]);

  t = await run({ concurrent: true });
  assert.strictEqual(t.result.status, 'NOT_OPENED', 'a position appearing after the baseline must prevent a duplicate submission');
  assert.deepStrictEqual(t.sent, []);

  t = await run({ outcome: 'executed_unconfirmed' });
  assert.strictEqual(t.result.status, 'CHECK_ACCOUNT');
  console.log('ai-execution: all assertions passed');
})().catch(e => { console.error(e); process.exit(1); });
