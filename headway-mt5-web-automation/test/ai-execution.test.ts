import * as assert from 'assert';
import { replaceWithSignal } from '../src/aiExecution';
import type { OpenPosition } from '../src/positions';

const pos = (ticket: string, side: 'buy' | 'sell', lots: number): OpenPosition => ({ ticket, side, lots, symbol: 'EURUSD', openPrice: 1.1 });
async function run(opts: { closes?: boolean; stops?: boolean } = {}) {
  let book = [pos('1000001', 'buy', 0.5), pos('1000002', 'sell', 0.5)];
  const sent: string[] = [];
  const result = await replaceWithSignal({
    readPositions: async () => [...book],
    close: async t => { if (opts.closes !== false) book = book.filter(p => !t.includes(p.ticket!)); },
    revalidate: async () => ({ symbol: 'EURUSD', side: 'buy', entryReference: 1.1, stopLoss: 1.09, takeProfit: 1.12, lots: 0.2, riskAmount: 1, riskPercent: 0.1, rewardRisk: 2, quoteSource: 'x' }),
    submit: async o => { sent.push(o.side); book.push(pos('1000003', o.side, o.lots)); return { outcome: 'executed_confirmed' }; },
    setStops: async () => { if (opts.stops === false) throw new Error('no'); },
    wait: async () => {},
  }, 2);
  return { result, sent, tickets: book.map(p => p.ticket) };
}
(async () => {
  let t = await run();
  assert.strictEqual(t.result.status, 'EXECUTED');
  assert.deepStrictEqual(t.tickets, ['1000003']);
  t = await run({ closes: false });
  assert.strictEqual(t.result.status, 'CHECK_ACCOUNT');
  assert.deepStrictEqual(t.sent, []);
  t = await run({ stops: false });
  assert.strictEqual(t.result.status, 'NOT_OPENED');
  assert.deepStrictEqual(t.tickets, []);
  console.log('ai-execution: all assertions passed');
})().catch(e => { console.error(e); process.exit(1); });
