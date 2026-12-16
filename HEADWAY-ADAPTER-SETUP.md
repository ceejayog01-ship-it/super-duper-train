# Headway execution adapter setup

Headway is not a market-data provider in the active architecture. Do not configure chart, symbol-search, timeframe, screenshot, candle-close or Market Watch quote selectors.

Headway remains responsible for demo login, account equity, open-position inventory, market-order submission, broker-side close operations, broker confirmation, and SL/TP editing/readback.

Supply the following through GitHub Actions variable `HW_ENV` (one `KEY=value` per line):

- `HW_ACCOUNT_EQUITY_SELECTOR`: exact element displaying Equity (not Balance or Free Margin).
- `HW_POSITION_ROW_SELECTOR`
- `HW_POSITION_TICKET_CELL_SELECTOR`
- `HW_POSITION_EDIT_SELECTOR`
- `HW_POSITION_SL_INPUT_SELECTOR`
- `HW_POSITION_TP_INPUT_SELECTOR`
- `HW_POSITION_SAVE_SELECTOR`
- `HW_POSITION_CANCEL_SELECTOR`
- `HW_POSITION_READBACK_SL_SELECTOR`
- `HW_POSITION_READBACK_TP_SELECTOR`
- `INSTRUMENT_RISK_SPECS_JSON`: exact per-instrument tick size, tick value per lot, minimum/maximum lot and lot step.

Verify every selector against the Headway demo terminal before enabling `AI_AUTO_EXECUTE=true`. The bot must verify broker state, not merely a click, before reporting execution success.
