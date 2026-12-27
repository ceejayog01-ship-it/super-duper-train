#!/usr/bin/env node
/** Independent deterministic Squeeze Momentum path. It does not call OpenRouter. */
import * as dotenv from 'dotenv';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Command } from 'commander';
import type { Page } from 'playwright';
import { launchBrowser, closeBrowser } from './browser';
import { performLogin, type LoginCredentials } from './login';
import { readHeadwayEquity, modifyAndVerifyPositionStops } from './headwayAdapters';
import { readOpenPositionsStrict } from './positions';
import { runDummyOrder, assertOrderAllowed, closeSpecificTickets } from './order';
import { loadPolicy } from './policy';
import { sleep } from './utils';
import { runSqueezeMomentum, type SqueezeSignal } from './squeezeMomentum';
import { instrumentSpec } from './headwayTradingPipeline';
import { validateAndSizeSignal, riskPolicyFromEnv, type AiSignal, type IndependentQuote } from './signalRisk';
import type { AnalysisTimeframe } from './strategyTypes';
import { selectorDiscoveryEnabled, selectorDiscoveryCanEnter, reserveSelectorDiscoveryEntry, confirmSelectorDiscoveryEntry, releaseSelectorDiscoveryEntry } from './selectorDiscoveryGuard';

dotenv.config();
const cli=new Command(); cli.requiredOption('--symbol <symbol>').requiredOption('--timeframe <M30|H1|H4>').parse(process.argv);

async function saveReport(report: unknown, symbol: string, timeframe: string) {
  const dir=path.resolve(process.env.AI_REPORT_DIR||'artifacts/squeeze-momentum'); await fs.mkdir(dir,{recursive:true});
  const file=path.join(dir,`${symbol}_${timeframe}_${Date.now()}_report.json`); await fs.writeFile(file,JSON.stringify(report,null,2)+'\n'); return file;
}
async function main() {
  const {symbol:raw,timeframe:rawTf}=cli.opts(); const symbol=String(raw).toUpperCase(); const timeframe=String(rawTf).toUpperCase() as AnalysisTimeframe;
  if(!['M30','H1','H4'].includes(timeframe)) throw new Error('timeframe_must_be_M30_H1_or_H4');
  const url=process.env.WEB_TERMINAL_URL, login=process.env.MT5_LOGIN, password=process.env.MT5_PASSWORD;
  if(!url||!login||!password) throw new Error('Headway demo credentials required for account validation and execution');
  const armed=process.env.SQUEEZE_AUTO_EXECUTE==='true' && process.env.ALLOW_ORDERS==='yes';
  if(armed && (process.env.ACCOUNT_MODE!=='demo'||!/mt5-demo/i.test(url))) throw new Error('squeeze_execution_demo_only');
  const strategy=await runSqueezeMomentum(symbol,timeframe); const signalRaw=strategy.result.signal;
  if(!signalRaw) {
    const report={createdAt:new Date().toISOString(),strategy:'SqueezeMomentum',provider:'Yahoo Finance',symbol,timeframe,candleTime:strategy.result.candleTime,alreadyProcessed:strategy.result.alreadyProcessed,signal:null,status:strategy.result.alreadyProcessed?'DUPLICATE_CANDLE_SKIPPED':'NO_SIGNAL',indicator:strategy.result,reportPath:strategy.reportPath};
    const reportPath=await saveReport(report,symbol,timeframe); console.log(JSON.stringify({...report,reportPath},null,2)); return;
  }
  const signal:SqueezeSignal=signalRaw;
  const creds:LoginCredentials={url,login,password}; const {browser,context,page}=await launchBrowser();
  try {
    if(!(await performLogin(page,creds))) throw new Error('headway_login_not_verified');
    const spec=instrumentSpec(symbol); const policy=riskPolicyFromEnv();
    const aiSignal:AiSignal={symbol,direction:signal.direction,entry:signal.entry,stopLoss:signal.stopLoss,takeProfit:signal.takeProfit,confidence:0,generatedAt:signal.generatedAt,explanation:signal.explanation,source:'SqueezeMomentum',requestedLots:signal.lotSize};
    const [equity,positions]=await Promise.all([readHeadwayEquity(page),readOpenPositionsStrict(page,symbol)]);
    const quote:IndependentQuote={symbol,bid:strategy.marketData.latestReferencePrice,ask:strategy.marketData.latestReferencePrice,capturedAt:strategy.marketData.latestCandleAt,source:`Yahoo Finance ${strategy.marketData.ticker} closed-candle reference; not broker bid/ask`};
    const validation=validateAndSizeSignal(aiSignal,quote,{equity,positions},spec,policy);
    let execution:Record<string,unknown>|null=null;
    if(armed && validation.order) {
      // Re-fetch reference data and account state immediately before submission.
      const [fresh, freshEquity, freshPositions]=await Promise.all([runSqueezeMomentum(symbol,timeframe),readHeadwayEquity(page),readOpenPositionsStrict(page,symbol)]);
      // The current candle has already been marked processed. Revalidation therefore uses
      // the original deterministic signal with a newly retrieved Yahoo reference price.
      const freshQuote:IndependentQuote={symbol,bid:fresh.marketData.latestReferencePrice,ask:fresh.marketData.latestReferencePrice,capturedAt:fresh.marketData.latestCandleAt,source:`Yahoo Finance ${fresh.marketData.ticker} closed-candle reference; not broker bid/ask`};
      const recheck=validateAndSizeSignal(aiSignal,freshQuote,{equity:freshEquity,positions:freshPositions},spec,policy);
      if(recheck.order) {
        const discoveryMode = selectorDiscoveryEnabled();
        const cap = discoveryMode ? selectorDiscoveryCanEnter(recheck.order.side) : { allowed: true, reason: 'normal_execution_mode' };
        if (!cap.allowed) {
          execution = { status: 'NOT_OPENED', reason: `selector_discovery_cap:${cap.reason}` };
        } else if (discoveryMode && !reserveSelectorDiscoveryEntry(recheck.order.side, 'SqueezeMomentum', symbol)) {
          execution = { status: 'NOT_OPENED', reason: 'selector_discovery_direction_already_reserved_or_used' };
        } else {
        // Existing positions are allowed and preserved. Only a newly created ticket
        // may be assigned stops or emergency-closed for this signal.
        const baselineTickets=new Set(freshPositions.map(p=>p.ticket).filter((t):t is string=>!!t));
        if(freshPositions.some(p=>!p.ticket)) throw new Error('existing_position_ticket_unreadable_cannot_safely_distinguish_new_entry');
        const req={symbol,side:recheck.order.side,lots:recheck.order.lots,execute:true,closeAfter:false,allowExistingSymbolPosition:true};
        assertOrderAllowed(loadPolicy(),req,process.env);
        const orderReport=await runDummyOrder(page,loadPolicy(),req,path.join('artifacts','squeeze-execution',symbol));
        let opened:any=null;
        if(orderReport.outcome==='executed_confirmed') {
          for(let i=0;i<15&&!opened;i++){ opened=(await readOpenPositionsStrict(page,symbol)).find(p=>p.ticket&&!baselineTickets.has(p.ticket)&&p.side===recheck.order!.side&&Math.abs(p.lots-recheck.order!.lots)<0.001)||null; if(!opened) await sleep(700); }
        }
        if(opened?.ticket) {
          try {
            await modifyAndVerifyPositionStops(page,opened.ticket,recheck.order.stopLoss,recheck.order.takeProfit);
            if (discoveryMode) confirmSelectorDiscoveryEntry(recheck.order.side, opened.ticket);
            execution={status:'EXECUTED',ticket:opened.ticket,orderReport,stopsVerified:true};
          }
          catch(e) {
            if (discoveryMode) releaseSelectorDiscoveryEntry(recheck.order.side, true);
            await closeSpecificTickets(page,[opened.ticket]).catch(()=>{});
            const stillOpen=(await readOpenPositionsStrict(page,symbol)).some(p=>p.ticket===opened.ticket);
            execution={status:stillOpen?'CHECK_ACCOUNT':'NOT_OPENED',ticket:opened.ticket,reason:`stop_verification_failed:${e instanceof Error?e.message:String(e)}; emergency_close_${stillOpen?'not_confirmed':'confirmed'}`,orderReport};
          }
        } else {
          if (discoveryMode) releaseSelectorDiscoveryEntry(recheck.order.side, orderReport.outcome==='executed_confirmed');
          execution={status:'CHECK_ACCOUNT',reason:'broker_order_not_confirmed_or_position_ticket_not_found',orderReport};
        }
        }
      } else execution={status:'NOT_OPENED',reason:'fresh_risk_revalidation_failed',reasons:recheck.reasons};
    }
    const report={createdAt:new Date().toISOString(),strategy:'SqueezeMomentum',analysisProvider:'Deterministic local strategy',marketDataProvider:'Yahoo Finance',executionBroker:'Headway',signal,account:{equity},existingPositions:positions.length,riskValidation:validation,execution,executionArmed:armed,reportPath:strategy.reportPath};
    const reportPath=await saveReport(report,symbol,timeframe); console.log(JSON.stringify({...report,reportPath},null,2));
  } finally { await closeBrowser(browser,context); }
}
main().catch(e=>{console.error('[squeeze-live-analysis]',e instanceof Error?e.message:e);process.exitCode=1;});
