#!/usr/bin/env python3
"""Deterministic Squeeze Momentum strategy, independent of OpenRouter.
Input candles are already fetched from Yahoo Finance and must be closed bars.
A JSON state file prevents processing the same timeframe/candle more than once
across GitHub Actions runs (provided the workflow cache is restored/saved).
"""
import argparse, json, os, sys
import numpy as np
import pandas as pd

class SqueezeMomentumSystem:
    def __init__(self, timeframe='M30', bb_length=20, bb_mult=2.0, kc_length=20,
                 kc_mult=1.5, use_true_range=True, atr_period=14,
                 sl_atr=1.0, tp_atr=2.0, min_lot=0.08, requested_lot=0.08):
        self.timeframe=timeframe; self.bb_length=bb_length; self.bb_mult=bb_mult
        self.kc_length=kc_length; self.kc_mult=kc_mult; self.use_true_range=use_true_range
        self.atr_period=atr_period; self.sl_atr=sl_atr; self.tp_atr=tp_atr
        self.min_lot=min_lot; self.requested_lot=requested_lot

    def validate_data(self, df):
        cols=['open','high','low','close']
        if any(c not in df.columns for c in cols): raise ValueError('missing_ohlc_columns')
        if df.empty: raise ValueError('market_data_empty')
        df=df.copy()
        for c in cols: df[c]=pd.to_numeric(df[c],errors='coerce')
        if df[cols].isna().any().any() or not np.isfinite(df[cols].to_numpy(float)).all(): raise ValueError('invalid_ohlc_values')
        if (df.high < df.low).any() or ((df.high < df.open)|(df.high < df.close)|(df.low > df.open)|(df.low > df.close)).any(): raise ValueError('invalid_ohlc_structure')
        if not df.index.is_unique or not df.index.is_monotonic_increasing: raise ValueError('timestamps_must_be_unique_and_sorted')
        return df

    def calculate_true_range(self, df):
        pc=df.close.shift(1)
        return pd.concat([df.high-df.low,(df.high-pc).abs(),(df.low-pc).abs()],axis=1).max(axis=1)

    def calculate_atr(self, tr):
        atr=pd.Series(np.nan,index=tr.index,dtype=float)
        if len(tr)<self.atr_period: return atr
        vals=tr.to_numpy(float); i0=self.atr_period-1
        atr.iloc[i0]=np.mean(vals[:self.atr_period])
        for i in range(self.atr_period,len(vals)):
            atr.iloc[i]=(atr.iloc[i-1]*(self.atr_period-1)+vals[i])/self.atr_period
        return atr

    def calculate_linreg(self, source):
        n=self.kc_length; x=np.arange(n,dtype=float); sx=x.sum(); sx2=np.dot(x,x)
        den=n*sx2-sx**2
        sy=source.rolling(n).sum()
        sxy=source.rolling(n).apply(lambda v: np.dot(v,x),raw=True)
        slope=(n*sxy-x.sum()*sy)/den
        intercept=(sy-slope*sx)/n
        return intercept+slope*(n-1)

    def calculate_indicator(self, df):
        df=self.validate_data(df); h,l,c=df.high,df.low,df.close
        tr=self.calculate_true_range(df)
        basis=c.rolling(self.bb_length).mean(); dev=c.rolling(self.bb_length).std(ddof=0)*self.bb_mult
        upper_bb=basis+dev; lower_bb=basis-dev
        rng=tr if self.use_true_range else h-l
        range_ma=rng.rolling(self.kc_length).mean(); kc_basis=c.rolling(self.kc_length).mean()
        upper_kc=kc_basis+range_ma*self.kc_mult; lower_kc=kc_basis-range_ma*self.kc_mult
        squeeze_on=(lower_bb>lower_kc)&(upper_bb<upper_kc)
        squeeze_off=(lower_bb<lower_kc)&(upper_bb>upper_kc)
        hh=h.rolling(self.kc_length).max(); ll=l.rolling(self.kc_length).min()
        average=((hh+ll)/2+kc_basis)/2
        momentum=self.calculate_linreg(c-average)
        df['momentum']=momentum; df['atr']=self.calculate_atr(tr)
        df['squeeze_on']=squeeze_on; df['squeeze_off']=squeeze_off
        df['no_squeeze']=~(squeeze_on|squeeze_off)
        df['squeeze_release']=squeeze_on.shift(1).fillna(False).astype(bool)&~squeeze_on
        df['momentum_rising']=momentum>momentum.shift(1)
        df['momentum_falling']=momentum<momentum.shift(1)
        df['momentum_state']=np.select([
            (momentum>0)&df['momentum_rising'], (momentum>0)&df['momentum_falling'],
            (momentum<0)&df['momentum_falling'], (momentum<0)&df['momentum_rising']],
            ['STRONG_BULLISH','WEAKENING_BULLISH','STRONG_BEARISH','WEAKENING_BEARISH'],default='NEUTRAL')
        df['signal']='HOLD'
        buy=(momentum>0)&(momentum.shift(1)<=0)&(~squeeze_on)
        sell=(momentum<0)&(momentum.shift(1)>=0)&(~squeeze_on)
        df.loc[buy,'signal']='BUY'; df.loc[sell,'signal']='SELL'
        return df

def main():
    p=argparse.ArgumentParser(); p.add_argument('--input',required=True); p.add_argument('--state',required=True)
    p.add_argument('--symbol',required=True); p.add_argument('--timeframe',default='M30',choices=['M30','H1','H4'])
    p.add_argument('--out',required=True); a=p.parse_args()
    payload=json.load(open(a.input)); candles=payload.get('candles',[])
    if payload.get('symbol','').upper()!=a.symbol.upper() or payload.get('timeframe')!=a.timeframe: raise ValueError('yahoo_input_contract_mismatch')
    if len(candles)<60: raise ValueError(f'insufficient_candles_for_squeeze:{len(candles)}')
    frame=pd.DataFrame(candles); frame['time']=pd.to_datetime(frame['time'],utc=True); frame=frame.set_index('time').sort_index()
    if frame.index.has_duplicates: raise ValueError('duplicate_candle_timestamps')
    # Yahoo adapter excludes the forming bar; this runner only evaluates its latest closed bar.
    system=SqueezeMomentumSystem(timeframe=a.timeframe)
    result=system.calculate_indicator(frame); ts=result.index[-1].isoformat()
    state={'processed':[]}
    if os.path.exists(a.state):
        try: state=json.load(open(a.state))
        except Exception: raise ValueError('squeeze_state_file_corrupt_fail_closed')
    key=f"{a.symbol.upper()}|{a.timeframe}|{ts}"
    already=key in state.get('processed',[])
    row=result.iloc[-1]; direction=str(row['signal'])
    signal=None
    if not already and direction in ('BUY','SELL'):
        atr=float(row['atr']) if pd.notna(row['atr']) else float('nan')
        entry=float(row['close'])
        if not np.isfinite(atr) or atr<=0: direction='HOLD_ATR_UNAVAILABLE'
        else:
            sl=entry-atr if direction=='BUY' else entry+atr
            tp=entry+2*atr if direction=='BUY' else entry-2*atr
            signal={'symbol':a.symbol.upper(),'timeframe':a.timeframe,'direction':direction,'entry':entry,
                    'stopLoss':sl,'takeProfit':tp,'atr':atr,'lotSize':0.08,'riskReward':2.0,
                    'candleTime':ts,'generatedAt':pd.Timestamp.now(tz='UTC').isoformat(),
                    'strategy':'SqueezeMomentum','confidence':0,
                    'explanation':'Deterministic momentum zero-cross outside squeeze; SL=1x timeframe ATR; TP=2x timeframe ATR.'}
    # Mark every latest candle processed, including HOLD/ATR unavailable, to avoid reprocessing it.
    processed=state.get('processed',[]); processed.append(key)
    state={'schema':1,'processed':processed[-5000:]}
    os.makedirs(os.path.dirname(a.state) or '.',exist_ok=True); json.dump(state,open(a.state,'w'),indent=2)
    out={'symbol':a.symbol.upper(),'timeframe':a.timeframe,'candleTime':ts,'alreadyProcessed':already,
         'indicator':{'momentum':None if pd.isna(row['momentum']) else float(row['momentum']),
                      'atr':None if pd.isna(row['atr']) else float(row['atr']),
                      'squeezeOn':bool(row['squeeze_on'])},'signal':None if already else signal}
    os.makedirs(os.path.dirname(a.out) or '.',exist_ok=True); json.dump(out,open(a.out,'w'),indent=2)
    print(json.dumps({'status':'OK','symbol':a.symbol,'timeframe':a.timeframe,'signal':direction if signal else 'HOLD','alreadyProcessed':already,'candleTime':ts}))
if __name__=='__main__':
    try: main()
    except Exception as e: print(f'[squeeze-momentum] {e}',file=sys.stderr); sys.exit(1)
