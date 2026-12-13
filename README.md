# Headway MT5 demo AI trader

`.github/workflows/headway-ai-schedule.yml` runs at :01 and :31 (UTC), Monday to Friday, on the **demo** terminal.

1. Screenshot the M30 chart and ask the model for BUY, SELL or WAIT.
2. Check the signal against the broker quote, equity, contract specs and risk limits. Existing positions never block this.
3. If it passes and execution is on: close that symbol's open positions, re-check the price, open the one AI trade, then set and read back SL/TP.
4. WAIT or a failed check leaves open positions unchanged. A failed close means no new trade. Unverified SL/TP closes the new trade.

## Setup

- Secrets: `MT5_LOGIN`, `MT5_PASSWORD`, `OPENROUTER_API_KEY`.
- Variable `HW_ENV`: the `HW_*` selectors and `INSTRUMENT_RISK_SPECS_JSON`, one `KEY=value` per line. See [the adapter setup](headway-mt5-web-automation/HEADWAY-ADAPTER-SETUP.md).
- Variable `AI_AUTO_EXECUTE`: `true` to place orders. Default is analysis only.
- Variable `AI_SYMBOLS`: comma-separated, default `EURUSD`.

The fixed BUY/SELL test remains available locally as `npm run paired-order`; it has no workflow.
