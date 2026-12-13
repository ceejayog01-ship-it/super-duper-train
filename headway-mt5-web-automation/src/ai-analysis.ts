#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as dotenv from 'dotenv';
import { Command } from 'commander';
import { analyzeChartImage, AnalysisTimeframe } from './openRouterVision';

dotenv.config();

const program = new Command();
program
  .requiredOption('--image <path>', 'chart screenshot path')
  .requiredOption('--symbol <symbol>', 'one of EURUSD, XAUUSD, GBPJPY, GBPUSD, USDCHF, XTIUSD')
  .requiredOption('--timeframe <timeframe>', 'M30, H1 or H4')
  .option('--out <path>', 'JSON output path', 'artifacts/ai-analysis/latest-signal.json')
  .parse(process.argv);

async function main() {
  const opts = program.opts();
  const symbol = String(opts.symbol).toUpperCase();
  const timeframe = String(opts.timeframe).toUpperCase() as AnalysisTimeframe;
  if (!['M30', 'H1', 'H4'].includes(timeframe)) throw new Error('timeframe_must_be_M30_H1_or_H4');
  const imagePath = path.resolve(String(opts.image));
  await fs.access(imagePath);
  const signal = await analyzeChartImage({ imagePath, symbol, timeframe });
  const outPath = path.resolve(String(opts.out));
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify({
    status: signal.direction === 'WAIT' ? 'WAIT' : 'SIGNAL_ONLY',
    signal,
    execution: 'DISABLED',
    note: 'This CLI analyses a supplied screenshot only. It does not read broker quotes, account equity, positions or submit orders.'
  }, null, 2) + '\n');
  console.log(JSON.stringify({ status: signal.direction === 'WAIT' ? 'WAIT' : 'SIGNAL_ONLY', symbol, timeframe, model: signal.model, output: outPath, execution: 'DISABLED' }, null, 2));
}
main().catch(error => { console.error('[ai-analysis]', error instanceof Error ? error.message : error); process.exitCode = 1; });
