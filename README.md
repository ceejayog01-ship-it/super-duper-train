# Yahoo Finance market-data / Headway demo-execution trader

The active workflow runs on GitHub Actions at :01 and :31 UTC, Monday to Friday.

## Active architecture

1. Download closed M30 OHLC candles for each configured instrument from Yahoo Finance using `yfinance`.
2. Calculate basic OHLC-derived context and send the candle series to OpenRouter for BUY / SELL / WAIT analysis.
3. Read Headway demo-account equity and validate the AI signal against the Yahoo candle-close reference price, explicit contract specifications and risk limits.
4. When explicitly enabled, use Headway only for broker-side position inventory, market-order submission, broker confirmation, closing and SL/TP management/readback.
5. Upload market data, analysis, risk and execution reports as GitHub Actions artifacts.

Headway chart selection, chart screenshots, Headway candles and Headway Market Watch quotes are not part of the active analysis path. The chart-dump workflow has been removed.

## Important data limitations

- Yahoo Finance prices are reference prices, not Headway executable bid/ask quotes. The risk validator represents the latest Yahoo close as a reference midpoint (bid=ask) solely for its existing price-deviation interface; this is explicitly labelled in every report. Actual broker fills can differ.
- Yahoo M30 intraday history is limited to recent history (the fetcher requests 60 days). It excludes the currently forming candle and requires at least 50 closed candles.
- `XTIUSD` is not silently mapped to a different instrument such as a crude-oil futures contract. It fails closed until an exact, reviewed Yahoo mapping is supplied through `YAHOO_TICKER_MAP_JSON` and its broker contract specification is independently verified.
- Do not enable automatic execution until Headway demo equity, positions, order submission, SL/TP modification and broker confirmation selectors have been verified. Exact broker tick economics must be supplied in `INSTRUMENT_RISK_SPECS_JSON`; no values are guessed.

## Setup

GitHub secrets:
- `MT5_LOGIN`
- `MT5_PASSWORD`
- `OPENROUTER_API_KEY`

GitHub Actions variables:
- `AI_AUTO_EXECUTE`: defaults to `true` in the scheduled workflow; OpenRouter trades are enabled on the Headway demo account, subject to all risk and broker-verification gates.
- `AI_SYMBOLS`: comma-separated instruments; default `EURUSD,GBPUSD,GBPJPY,USDCHF,XAUUSD`.
- `OPENROUTER_MODEL`: optional model override.
- `YAHOO_TICKER_MAP_JSON`: optional JSON object for reviewed ticker overrides, e.g. `{"EURUSD":"EURUSD=X"}`.
- `HW_ENV`: one `KEY=value` per line for Headway account-equity, position and SL/TP selectors plus `INSTRUMENT_RISK_SPECS_JSON`.

The workflow installs `requirements-yahoo.txt` and the Node dependencies. Locally, install Python requirements with `python -m pip install -r requirements-yahoo.txt`, then run `npm ci`, `npm run build` and `npm test`.

The fixed BUY/SELL connectivity test remains available locally as `npm run paired-order`; it is separate from the strategy workflow and unchanged.

## Independent Squeeze Momentum strategy

The scheduled workflow runs a second, deterministic strategy path independently of OpenRouter. It reads the same Yahoo Finance closed OHLC candles but does not call OpenRouter or combine its output with an AI signal.

- Entry: momentum crosses above/below zero while the candle is not in `squeeze_on`.
- Bollinger Bands: length 20, multiplier 2.0.
- Keltner Channels: length 20, multiplier 1.5, True Range enabled.
- ATR: Wilder ATR(14) calculated from the selected timeframe's candles.
- Stops: 1x ATR; target: 2x ATR, calculated independently for each position at entry.
- Requested size: 0.08 lots. If the broker's minimum/step, account risk budget, contract specification, or risk policy cannot approve 0.08 lots, no trade is sent; it is never silently reduced below 0.08.
- Missing/non-positive ATR blocks an entry. The strategy processes only the latest closed candle and stores a per-symbol/timeframe candle key to prevent duplicate entries across workflow runs.
- Existing same-symbol positions block a Squeeze entry. This path does not close positions to make room.

Workflow controls: `SQUEEZE_ENABLED` and `SQUEEZE_AUTO_EXECUTE` default to `true`; `AI_AUTO_EXECUTE` also defaults to `true`. Both strategies are therefore enabled independently for demo execution. The workflow shares the same configured symbol list (`AI_SYMBOLS`) and runs both strategies for every listed symbol on M30. `ALLOW_ORDERS=yes` only opens the common order gate; each strategy still requires its own execution switch, `ACCOUNT_MODE=demo`, the demo terminal URL, valid credentials, verified Headway selectors, contract specifications, risk approval, position checks and broker confirmation. This package does not enable live-account execution.

Run manually with `npm run squeeze:analyze -- --symbol EURUSD --timeframe M30`. The command requires the Yahoo Python dependencies and Headway demo credentials for account/risk validation when a signal is produced.
