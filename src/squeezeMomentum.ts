import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import { fetchYahooMarketData } from './yahooMarketData';
import type { AnalysisTimeframe } from './openRouterVision';

export interface SqueezeSignal {
  symbol: string; timeframe: AnalysisTimeframe; direction: 'BUY'|'SELL'; entry: number;
  stopLoss: number; takeProfit: number; atr: number; lotSize: number; riskReward: number;
  candleTime: string; generatedAt: string; strategy: 'SqueezeMomentum'; confidence: 0; explanation: string;
}
export async function runSqueezeMomentum(symbol: string, timeframe: AnalysisTimeframe) {
  const data = await fetchYahooMarketData(symbol, timeframe);
  const base = path.resolve('artifacts/squeeze-momentum');
  await fs.mkdir(base, {recursive:true});
  const stamp = `${symbol}_${timeframe}`;
  const input = path.join(base, `${stamp}_input.json`);
  const out = path.join(base, `${stamp}_${Date.now()}.json`);
  const state = path.resolve(`artifacts/squeeze-state/${stamp}.json`);
  await fs.mkdir(path.dirname(state), {recursive:true});
  await fs.writeFile(input, JSON.stringify(data));
  const script = path.resolve('scripts/squeeze_momentum.py');
  await new Promise<void>((resolve,reject)=>{
    const child=spawn(process.env.PYTHON_BIN||'python',[script,'--input',input,'--state',state,'--symbol',symbol,'--timeframe',timeframe,'--out',out],{env:process.env,stdio:['ignore','inherit','inherit']});
    child.once('error',reject); child.once('exit',code=>code===0?resolve():reject(new Error(`squeeze_momentum_exit_${code}`)));
  });
  const result=JSON.parse(await fs.readFile(out,'utf8')) as {signal:SqueezeSignal|null;alreadyProcessed:boolean;candleTime:string};
  return {marketData:data,result,reportPath:out,statePath:state};
}
