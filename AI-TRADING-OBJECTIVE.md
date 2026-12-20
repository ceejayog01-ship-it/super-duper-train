# Trading system objective and operating contract

## Objective

Deploy one GitHub-hosted demo-trading system with two independent strategies:

1. **OpenRouter strategy** — analyses Yahoo Finance OHLC candles and independently produces BUY / SELL / WAIT signals.
2. **Squeeze Momentum strategy** — deterministically calculates its own indicators from Yahoo Finance OHLC candles and independently produces BUY / SELL / no-signal results.

Both strategies scan the configured instrument list independently. They share the Yahoo Finance data adapter, risk-validation infrastructure, Headway demo execution adapter, and reporting infrastructure. Neither strategy is allowed to use the other strategy's signal as an input.

## Platform responsibilities

- Yahoo Finance (`yfinance`) is the sole external market-candle and reference-price provider.
- OpenRouter provides AI analysis only; it does not supply prices or execute trades.
- Squeeze Momentum runs locally and deterministically; it does not call OpenRouter.
- Headway is used for demo login, account equity, open-position inventory, order submission, broker confirmation, position closing, and per-ticket SL/TP modification/readback.
- Headway chart selection, chart screenshots, Headway candles, and Headway Market Watch quotes are excluded from the active trading path.
- GitHub Actions installs dependencies, builds/tests the project, runs both strategies for every configured symbol, and uploads run artifacts.

## Execution rules

- The scheduled workflow enables both strategies' demo execution switches. The application must still enforce the demo endpoint, credentials, risk approval, exact contract specifications, account/position read success, duplicate prevention, broker confirmation, and SL/TP readback.
- Never report a trade as executed merely because a button was clicked. Require broker confirmation and a matching position ticket.
- Never replace or close an existing position merely because a new signal appears. A new entry for a symbol with an existing position is skipped unless a separately approved position-management rule explicitly calls for an action.
- Never move an existing position's original SL/TP because a later signal appears.
- If account equity, position inventory, contract economics, or broker confirmation cannot be read reliably, fail closed for that instrument.
- Yahoo reference prices are not executable Headway bid/ask quotes; broker fills can differ.

## Squeeze Momentum rules

- Bollinger Bands: length 20, multiplier 2.0.
- Keltner Channels: length 20, multiplier 1.5, True Range enabled.
- ATR: Wilder ATR(14) on the selected trading timeframe.
- Stop loss: 1 ATR; take profit: 2 ATR, calculated independently at each position's entry.
- Requested/minimum lot size: 0.08. Never reduce a trade below 0.08 lots; if broker constraints or risk limits cannot support it, do not trade.
- Never enter when ATR is missing, non-finite, or non-positive.
- Use completed candles only and prevent duplicate entries from the same candle across scheduled runs.

## Required GitHub configuration

Secrets: `MT5_LOGIN`, `MT5_PASSWORD`, `OPENROUTER_API_KEY`.

Variables: optional `AI_SYMBOLS`, `OPENROUTER_MODEL`, `YAHOO_TICKER_MAP_JSON`, and `HW_ENV`. `HW_ENV` contains newline-separated verified Headway account-equity, position, and SL/TP selectors plus `INSTRUMENT_RISK_SPECS_JSON` with exact broker contract economics. No missing contract specification may be guessed.

## Active workflow

Only `.github/workflows/headway-ai-schedule.yml` is active. It can be manually dispatched or run on its weekday M30 schedule. The old ZIP extractors, bootstrap installers, fixed paired-order runner, screenshot-analysis CLI, chart capture and Market Watch quote collection are not part of this project update.

## Validation

Run `npm ci`, `python -m pip install -r requirements-yahoo.txt`, `npm run build`, and `npm test` before deployment. Then verify Yahoo retrieval, Headway demo login, equity and position reads, order confirmation, and per-ticket SL/TP readback in the demo account. A passing build or unit test does not by itself prove live browser/broker integration.
