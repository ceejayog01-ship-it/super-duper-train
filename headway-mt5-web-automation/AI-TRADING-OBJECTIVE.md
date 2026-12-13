# AI Trading Objective — merged into Headway MT5 repository

## What this merge adds
- OpenRouter vision client (`src/openRouterVision.ts`) using the direct Chat Completions endpoint and the screenshot as an image data URL.
- Strict BUY / SELL / WAIT response shape with actual model name recorded.
- Screenshot analysis pipeline contract (`src/analysisPipeline.ts`).
- M30/H1/H4 timeframe helpers and six-symbol universe (`src/analysisSchedule.ts`).
- Independent fail-closed validation and risk-based lot sizing (`src/signalRisk.ts`).
- Signal-risk tests and an `ai:analyze` CLI command.
- AI and risk environment template entries in `.env.example`.

## How to run screenshot analysis
1. Set `OPENROUTER_API_KEY` in your local environment or GitHub Actions secret.
2. Install dependencies with `npm ci`.
3. Supply a chart screenshot that clearly shows the instrument, timeframe, price scale and candles:
   `npm run ai:analyze -- --image ./chart.png --symbol EURUSD --timeframe M30`
4. The JSON report is written to `artifacts/ai-analysis/latest-signal.json`.

This command is SIGNAL-ONLY. It never submits an order.

## Important source-repository findings / integration gaps
The supplied Headway repository currently contains a login flow, symbol search/selection helpers, trade-tab position parsing, account Margin parsing and a legacy fixed EURUSD paired-order runner. It does NOT contain a verified chart screenshot capture function, verified chart timeframe selector, trusted independent live bid/ask quote reader, account-equity reader, complete broker contract specifications for all six symbols, or verified per-ticket SL/TP write-and-readback.

Accordingly, this merge does not invent chart selectors or pretend the supplied screenshot is a live Headway capture. `ChartCaptureProvider` remains an adapter contract. Connect it to a tested Headway screenshot method and verify the displayed symbol/timeframe and broker candle-close state before scheduling unattended analysis.

The risk validator accepts independently sourced quote, equity, positions and contract economics. Those adapters are not yet implemented in this repository. `readMargin()` in `src/account.ts` is not an equity reader and must not be substituted for equity. The existing position reader parses the UI text and needs validation against all supported symbols before it can be the complete exposure inventory.

## Execution safety
- `ALLOW_ORDERS=no` and `AI_AUTO_EXECUTE=false` in the merged `.env.example`.
- No AI signal is connected to `runDummyOrder()` or any order submission function.
- The current `src/index.ts` still has the legacy `paired-order` mode which can submit fixed demo EURUSD BUY/SELL orders when manually enabled with its existing guards. That legacy mode is separate from AI analysis; do not dispatch its workflow when intending to run AI analysis.
- Do not enable AI execution until independent quotes, equity, symbol contract specifications, position inventory, idempotent order submission and per-ticket SL/TP read-back have all been implemented and tested.

## Scheduling and persistence
GitHub-hosted runners are ephemeral and scheduled workflows can start late. The timeframe helper is not a complete broker-aware scheduler. Before unattended scheduling, persist deduplication/run state and reports as workflow artifacts or durable external storage, prevent overlapping runs, and use the broker chart's candle-close state/timezone rather than assuming host UTC boundaries.

## Tests
`npm test` now includes `test/signal-risk.test.ts`. Run `npm run build` and `npm test` in the repository environment. A successful compile/test result must be observed before deployment.
