#!/usr/bin/env python3
"""Fetch Yahoo Finance OHLC candles for the trading engine.

Yahoo data is reference market data, not broker bid/ask or executable pricing.
M30 is limited to recent history; H4 is resampled from hourly bars.
"""
import argparse, json, os, sys
from datetime import datetime, timezone

DEFAULT_MAP = {
    "EURUSD": "EURUSD=X", "GBPJPY": "GBPJPY=X", "GBPUSD": "GBPUSD=X",
    "USDCHF": "USDCHF=X",
    # Yahoo's XAUUSD=X returned 404 in the supplied Actions logs. GC=F is
    # COMEX gold futures, not spot XAUUSD; it is analysis-only by default.
    "XAUUSD": "GC=F",
}

def mapping():
    raw = os.getenv("YAHOO_TICKER_MAP_JSON", "")
    result = dict(DEFAULT_MAP)
    if raw:
        try:
            overrides = json.loads(raw)
            if not isinstance(overrides, dict):
                raise ValueError("ticker map must be a JSON object")
            result.update({str(k).upper(): str(v) for k, v in overrides.items()})
        except Exception as exc:
            raise RuntimeError("YAHOO_TICKER_MAP_JSON_invalid") from exc
    return result


def execution_compatibility(symbol, ticker):
    """Yahoo GC=F is a futures proxy, not spot XAUUSD; block execution by default."""
    is_proxy = symbol.upper() == "XAUUSD" and ticker == "GC=F"
    explicitly_compatible = os.getenv("YAHOO_XAUUSD_EXECUTION_COMPATIBLE", "false").strip().lower() == "true"
    compatible = not is_proxy and (symbol.upper() != "XAUUSD" or explicitly_compatible)
    if is_proxy:
        reason = "Yahoo GC=F is COMEX gold futures, not Headway spot XAUUSD; analysis only and execution blocked"
    elif symbol.upper() == "XAUUSD" and not explicitly_compatible:
        reason = "XAUUSD Yahoo source has not been explicitly approved as spot-compatible"
    else:
        reason = None
    return is_proxy, compatible, reason

def main():
    # Import heavy market-data dependencies only for actual downloads so the
    # mapping/execution-policy unit tests can run without network access.
    import pandas as pd
    import yfinance as yf

    p = argparse.ArgumentParser()
    p.add_argument("--symbol", required=True)
    p.add_argument("--timeframe", choices=["M30", "H1", "H4"], required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    symbol, tf = a.symbol.upper(), a.timeframe
    ticker = mapping().get(symbol)
    if not ticker: raise RuntimeError(f"yahoo_ticker_not_configured:{symbol}; refusing to substitute another instrument")
    interval = "30m" if tf == "M30" else "60m"
    period = "60d" if tf == "M30" else "730d"
    frame = yf.download(ticker, period=period, interval=interval, auto_adjust=False, progress=False, threads=False)
    if frame is None or frame.empty: raise RuntimeError(f"yahoo_no_data:{symbol}:{ticker}:{interval}")
    if isinstance(frame.columns, pd.MultiIndex): frame.columns = frame.columns.get_level_values(0)
    frame = frame.rename(columns={c: str(c).lower().replace(" ", "_") for c in frame.columns})
    required = ["open", "high", "low", "close"]
    if any(c not in frame.columns for c in required): raise RuntimeError("yahoo_ohlc_columns_missing")
    frame = frame[required].dropna().sort_index()
    if tf == "H4":
        frame = frame.resample("4h", label="left", closed="left").agg({"open":"first","high":"max","low":"min","close":"last"}).dropna()
    now = datetime.now(timezone.utc)
    # Exclude the currently forming bar. Yahoo timestamps are UTC-aware.
    interval_minutes = {"M30":30,"H1":60,"H4":240}[tf]
    frame = frame[frame.index + pd.Timedelta(minutes=interval_minutes) <= pd.Timestamp(now)]
    if len(frame) < 50: raise RuntimeError(f"insufficient_closed_candles:{len(frame)}")
    candles = []
    for idx, row in frame.tail(300).iterrows():
        ts = idx.to_pydatetime()
        if ts.tzinfo is None: ts = ts.replace(tzinfo=timezone.utc)
        candles.append({"time":ts.astimezone(timezone.utc).isoformat(), **{k:float(row[k]) for k in required}})
    latest = candles[-1]
    is_proxy, execution_compatible, block_reason = execution_compatibility(symbol, ticker)
    semantics = "Yahoo COMEX gold futures (GC=F) close; futures proxy, not spot XAUUSD or broker bid/ask" if is_proxy else "Yahoo close reference; not broker bid/ask"
    payload = {
        "provider":"Yahoo Finance", "ticker":ticker, "symbol":symbol, "timeframe":tf,
        "retrievedAt":now.isoformat(), "latestCandleAt":latest["time"],
        "latestReferencePrice":latest["close"], "priceSemantics":semantics,
        "isProxy":is_proxy, "executionCompatible":execution_compatible,
        "executionBlockReason":block_reason,
        "candleCount":len(candles), "candles":candles,
    }
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    with open(a.out,"w") as f: json.dump(payload,f,indent=2)
    print(json.dumps({"status":"OK","symbol":symbol,"ticker":ticker,"timeframe":tf,"candles":len(candles),"latestReferencePrice":latest["close"],"latestCandleAt":latest["time"],"isProxy":is_proxy,"executionCompatible":execution_compatible,"executionBlockReason":block_reason}))

if __name__ == "__main__":
    try: main()
    except Exception as e:
        print(f"[yahoo-market-data] {e}", file=sys.stderr); sys.exit(1)
