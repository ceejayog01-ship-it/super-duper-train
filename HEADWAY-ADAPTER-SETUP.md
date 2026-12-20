# Headway execution adapter setup

Headway is not a market-data provider in the active architecture. Do not configure chart, symbol-search, timeframe, screenshot, candle-close or Market Watch quote selectors.

Headway remains responsible for demo login, account equity, open-position inventory, market-order submission, broker-side close operations, broker confirmation, and SL/TP editing/readback.

Supply the following through GitHub Actions variable `HW_ENV`; the application deliberately provides no guessed selector or contract defaults (one `KEY=value` per line):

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

Verify every selector against the Headway demo terminal; the scheduled workflow enables demo execution, but every trade remains gated by these verified selectors and the application risk checks. The bot must verify broker state, not merely a click, before reporting execution success.
