# Headway browser adapters

This update adds four browser-backed adapters and a combined signal-validation command:

- `captureHeadwayChart`: selects a symbol and timeframe, verifies the visible chart identity, checks a chart-reported candle-close timestamp, and screenshots the chart node.
- `readHeadwayQuote`: reads bid/ask from the broker's own Market Watch DOM, scoped to one exact symbol row.
- `readHeadwayEquity` / `readHeadwayAccountRisk`: reads the terminal's Equity field and current open positions.
- `modifyAndVerifyPositionStops`: edits an identified position's SL/TP and reopens the edit panel to read the broker-rendered values back.
- `analyseAndValidateHeadway`: screenshot -> OpenRouter -> broker quote + account + positions + contract specs -> existing fail-closed risk validator.

## Important: selector mapping is required

Headway's live terminal DOM is not available in this source archive, so no CSS selector can honestly be called verified against the user's account. All selectors are therefore mandatory environment variables rather than guessed fallbacks. The adapters stop if a selector is missing, ambiguous, or fails read-back. Do not set selectors based on an assumed layout.

Use Playwright inspector/devtools on a logged-in **demo** terminal and map each variable in `.env.example` to the exact DOM element. Keep row selectors scoped to a single row and the cell selectors scoped inside that row. `HW_CHART_SYMBOL_OPTION_SELECTOR` may include `{symbol}` as a placeholder. The chart identity element must visibly contain both symbol and timeframe. The candle-close element must expose an ISO-compatible `datetime`, `data-time`, or text value. Confirm whether that timestamp is in UTC; if the terminal displays local-time text, convert it in a dedicated parser before use rather than relying on `Date.parse`.

For quote rows, use the broker's live Market Watch bid and ask columns plus the broker quote-update timestamp (`HW_QUOTE_TIMESTAMP_SELECTOR`), not the screenshot time. If the quote timestamp cannot be parsed or is stale under `QUOTE_MAX_AGE_MS`, validation rejects the signal. Do not use a third-party feed, chart OCR, or AI output. For equity, target the explicit Equity value, not Balance, Margin, or Free Margin.

## Contract specifications are mandatory

Populate `INSTRUMENT_RISK_SPECS_JSON` with verified broker specifications for every tradable symbol. The schema is a JSON object keyed by symbol, each value containing `symbol`, `tickSize`, `tickValuePerLot`, `minLot`, `maxLot`, and `lotStep`. `tickValuePerLot` must be in the account currency for 1.0 lot. Never copy generic forex assumptions to metals, indices, or oil.

## Run

```bash
npm ci
npx playwright install chromium
npm run build
npm run ai:headway-validate -- --symbol EURUSD --timeframe M30
```

This command only produces a report unless `AI_AUTO_EXECUTE=true` and `ALLOW_ORDERS=yes`, in which case it replaces the symbol's positions with the verified trade (demo only). A risk-gate pass is not permission to trade. `ALLOW_ORDERS=no` and `AI_AUTO_EXECUTE=false` remain the defaults.

## SL/TP adapter

`modifyAndVerifyPositionStops(page, ticket, sl, tp)` is an explicit operation and is invoked automatically after an AI order when execution is on. It requires exact position-row, edit-form, save, cancel, and read-back selectors. It returns success only when the broker-rendered SL and TP match the requested values within the configured tolerance. Test this on a demo position first. It must not be used until the selectors are mapped and its read-back behavior is observed in the actual terminal.

## Strictness and tests

Timestamps must be epoch seconds/milliseconds or ISO text **with a timezone**. Numbers must use a dot for decimals. Each selector must match exactly one visible element (`HW_SELECTOR_TIMEOUT_MS`, default 5000). The positions table (ticket and volume headers) must be visible. `npm run test:dom` runs the adapters against a mock page (needs Chromium); it does not verify Headway's real DOM.
