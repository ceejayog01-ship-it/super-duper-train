# Yahoo Finance + OpenRouter + Squeeze Momentum + Headway Demo Trader

This repository contains one integrated GitHub Actions trading workflow. It runs two independent strategies against Yahoo Finance market data and uses the Headway demo terminal for account access, order execution, broker confirmation, and position management.

## Architecture

- **Yahoo Finance (`yfinance`)**: sole external source of OHLC candles and reference prices. Only completed candles are used.
- **OpenRouter strategy**: independently analyses Yahoo Finance OHLC data and generates BUY / SELL / WAIT decisions.
- **Squeeze Momentum strategy**: independently calculates its indicators from the same Yahoo Finance candle feed. It does not consume or depend on OpenRouter output.
- **Headway**: demo account login, equity and position access, order submission, broker confirmation, and per-position SL/TP management. It is not used for candle or quote collection, chart navigation, or chart screenshots in the active trading path.
- **GitHub Actions**: runs both strategies for every symbol in `AI_SYMBOLS`, then uploads reports and diagnostics.

## Trading cycle

1. Install dependencies and run the TypeScript build and automated tests.
2. Fetch and validate Yahoo Finance closed M30 candles.
3. Run OpenRouter analysis independently for each configured instrument.
4. Apply account, contract, quote-age, entry-deviation, exposure, reward/risk, and other risk gates before any OpenRouter order.
5. Run Squeeze Momentum independently for each configured instrument.
6. Apply its own risk checks and duplicate-candle protection before any Squeeze order.
7. Verify broker-side order/position confirmation and SL/TP readback.
8. Upload reports and diagnostics.

The strategies share market data and execution infrastructure, not their signal decisions. Existing positions must continue to be managed on each scheduled run, whether or not a new signal is generated.

## Squeeze Momentum parameters

- Bollinger Bands: 20 periods, multiplier 2.0.
- Keltner Channels: 20 periods, multiplier 1.5, True Range enabled.
- ATR: Wilder ATR(14), calculated from the selected trading timeframe.
- Stop loss: 1 ATR from each position's own entry.
- Take profit: 2 ATR from each position's own entry.
- Minimum/requested lot size: 0.08; never silently reduce below 0.08.
- No entry when ATR is unavailable or non-positive.
- Process only completed candles and prevent duplicate entries from the same candle.
- A new signal must not alter the original SL/TP of an existing position.

## GitHub configuration

### Required repository secrets

- `MT5_LOGIN`
- `MT5_PASSWORD`
- `OPENROUTER_API_KEY`

### Optional/recommended repository variables

- `AI_SYMBOLS`: comma-separated list; default `EURUSD,GBPUSD,GBPJPY,USDCHF,XAUUSD`.
- `OPENROUTER_MODEL`: model override; default `openrouter/free`.
- `YAHOO_TICKER_MAP_JSON`: reviewed Yahoo ticker overrides.
- `HW_ENV`: newline-separated `KEY=value` settings for verified Headway selectors and `INSTRUMENT_RISK_SPECS_JSON`.

The active workflow hard-pins `ACCOUNT_MODE=demo` and the Headway demo terminal URL. Both strategy execution switches and the common order gate are enabled; the application risk checks and broker confirmation requirements remain mandatory. Do not change the demo-account restriction to live trading through repository variables.

## Data and execution constraints

Yahoo Finance prices are reference prices, not executable Headway bid/ask quotes. Broker fills may differ. The system must reject missing/stale data, missing contract specifications, invalid account state, failed position reads, unconfirmed orders, and unverified stops rather than inventing values or reporting success. Confirm exact broker contract economics and Headway selectors in `HW_ENV` before unattended operation.

Yahoo intraday history is limited; the fetcher requests recent history and excludes the currently forming candle. Instruments without an exact reviewed Yahoo ticker mapping or broker contract specification must fail closed rather than being silently substituted.

## Run locally

```bash
npm ci
python -m pip install -r requirements-yahoo.txt
npm run build
npm test
npm run ai:yahoo-validate -- --symbol EURUSD --timeframe M30
npm run squeeze:analyze -- --symbol EURUSD --timeframe M30
```

The only active GitHub Actions workflow is `.github/workflows/headway-ai-schedule.yml`. It can be started manually with **Actions → Yahoo Finance Dual-Strategy Headway Demo Trader → Run workflow**, or it runs on the configured weekday M30 schedule.

## One-BUY / one-SELL selector discovery run

Run **Actions → Headway One-BUY One-SELL Selector Discovery → Run workflow** for the controlled selector test. This workflow uses a shared ledger at `artifacts/selector-discovery/state.json` across OpenRouter and Squeeze Momentum. The first broker-confirmed BUY reserves and consumes the BUY slot; the first broker-confirmed SELL consumes the SELL slot. Further entries in a consumed or uncertain direction are blocked. Once both tickets are confirmed, all new entries are blocked and the authenticated read-only selector discovery runs. The workflow shares the same concurrency group as the scheduled demo trader to prevent overlap. Existing strategy signals, volume/risk validation, ATR-derived Squeeze stops, stop verification, and duplicate-candle handling are retained.
