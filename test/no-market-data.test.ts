import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

// Headway must not collect candles or supply prices. Enforce it structurally.
const src = path.join(__dirname, '..', 'src');
const files = fs.readdirSync(src).filter(f => f.endsWith('.ts'));
for (const gone of ['quotes.ts', 'ticks.ts', 'history.ts', 'nativeRates.ts', 'chartparse.ts', 'chartprobe.ts', 'probe.ts']) {
  assert.ok(!files.includes(gone), `${gone} must not exist`);
}
const banned = /parseQuotes|readQuotes|waitForQuote|collectSamples|aggregateTicks|fetchNativeM30|\bquote\.(bid|ask)\b/;
// The signal-only validation modules read broker quotes on purpose; the order runner must not depend on them.
const validation = ['signalRisk.ts', 'headwayAdapters.ts', 'headwayTradingPipeline.ts', 'headway-live-analysis.ts', 'aiExecution.ts'];
for (const f of ['index.ts', 'order.ts', 'pairedOrder.ts']) assert.ok(!/signalRisk|headwayAdapters|headwayTradingPipeline|openRouter/.test(fs.readFileSync(path.join(src, f), 'utf8')), `${f} must not use AI or quote modules`);
for (const f of files.filter(f => !validation.includes(f))) assert.ok(!banned.test(fs.readFileSync(path.join(src, f), 'utf8')), `${f} reads market data`);
console.log('no-market-data: all assertions passed');
