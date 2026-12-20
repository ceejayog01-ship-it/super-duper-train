# Architecture update — 2026-12-14

## Changed
- Active market candles now come from Yahoo Finance via `yfinance`.
- OpenRouter receives OHLC candle data and derived price context rather than a Headway chart screenshot.
- Risk validation uses the latest closed Yahoo candle close as a clearly labelled reference price and continues to require Headway account equity and explicit contract economics.
- Headway remains the demo broker interface for login/account access, positions, order execution, broker confirmation and SL/TP management.
- GitHub Actions now installs Python/yfinance and downloads market data before analysis.
- The chart-dump workflow was removed; chart selection/capture and Market Watch quote collection are not invoked by the active pipeline.
- Default scheduled symbols: EURUSD, GBPUSD, GBPJPY, USDCHF and XAUUSD.

## Preserved
- Existing Headway login and account-mode checks.
- Existing order guards, demo-only execution gate, position handling, close workflow and SL/TP verification.
- Existing risk validator and mandatory broker contract specifications.
- Existing OpenRouter integration, GitHub Actions automation, Telegram-related code/configuration where present, and demo execution tests.

## Safety / known limitations
- Yahoo reference prices are not broker bid/ask quotes and fills can differ.
- M30 Yahoo history is limited; fetcher requests 60 days and excludes the current unfinished candle.
- XTIUSD has no default ticker mapping because mapping it to a different crude-oil futures contract would misrepresent the instrument. Add only an exact reviewed mapping and matching broker contract specification.
- Automated execution remains opt-in and demo-only. Contract economics and Headway execution/position selectors must be verified before enabling it.
- TypeScript build and Node tests could not be run in this editing environment because npm dependencies were not available from the offline cache and package installation timed out. Python source syntax validation passed.

## 2026-12-14 — Independent Squeeze Momentum strategy

- Added a deterministic Squeeze Momentum implementation in `scripts/squeeze_momentum.py`, separate from the OpenRouter candle-analysis path.
- Both strategies consume Yahoo Finance closed OHLC candles. Squeeze Momentum does not call OpenRouter and does not consume its signal or confidence.
- Squeeze settings: BB 20 / 2.0, KC 20 / 1.5, Wilder ATR 14, SL 1x ATR, TP 2x ATR, requested volume 0.08 lots.
- ATR is calculated from the selected Yahoo timeframe. Missing/non-positive ATR blocks entries. Broker contract minimum/step and central risk sizing must also approve the requested 0.08 lots; the system never reduces the requested volume below 0.08.
- Added persistent per-symbol/timeframe candle de-duplication state and a separate `squeeze:analyze` command/workflow stage.
- Squeeze execution is independently opt-in with `SQUEEZE_AUTO_EXECUTE=true` and the existing demo-only `ALLOW_ORDERS=yes` / demo account guards. Existing same-symbol positions block a Squeeze entry; this strategy does not close them.
- OpenRouter analysis and its existing workflow path remain separate and unchanged.
- The workflow restores/saves Squeeze candle state through GitHub Actions cache.


## 2026-12-15 — Independent strategy execution switches enabled

- Scheduled workflow defaults `AI_AUTO_EXECUTE=true` and `SQUEEZE_AUTO_EXECUTE=true`; `SQUEEZE_ENABLED=true`.
- Common `ALLOW_ORDERS=yes` gate is open, while each strategy retains its own execution switch.
- Execution remains hard-restricted to `ACCOUNT_MODE=demo` and the Headway MT5 demo URL.
- OpenRouter and Squeeze Momentum independently iterate the same `AI_SYMBOLS` list on M30.
- Broker selectors, exact instrument risk specifications, account validation, per-strategy risk checks and broker-confirmed execution remain mandatory.
