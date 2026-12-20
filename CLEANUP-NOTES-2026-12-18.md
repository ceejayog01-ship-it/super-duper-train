# Consolidated cleanup — 2026-12-18

This update keeps the intended Yahoo Finance + independent OpenRouter + independent Squeeze Momentum + Headway demo execution objective. It does not disable automatic demo order submission.

## Removed
- Legacy `extract-and-install.yml` and `bootstrap-install.yml` workflows.
- Nested `headway-mt5-web-automation/` application directory; application is now at repository root.
- Fixed EURUSD paired-order runner and its test.
- Screenshot-based OpenRouter CLI/pipeline and old chart-vision module.
- Headway chart symbol selection, chart screenshot capture, and Market Watch quote-reading adapter paths.
- Python bytecode/cache files from the source archive.

## Corrected
- The only active workflow is `.github/workflows/headway-ai-schedule.yml`.
- All workflow cache, dependency, execution and artifact paths now resolve from repository root.
- OpenRouter and Squeeze Momentum each process every configured symbol independently; a failure for one symbol does not stop later symbols or suppress the other strategy step.
- Existing same-symbol positions are not closed just because a new OpenRouter signal appears.
- OpenRouter risk revalidation now reads the actual Headway position inventory rather than validating against an empty list.
- Headway chart and Market Watch quote selectors were removed from the active adapter path.
- Guessed Headway selectors and estimated contract specifications are no longer silently injected. Exact verified values must be supplied through `HW_ENV`; missing values fail closed for that symbol.
- Both demo execution switches remain enabled in the scheduled workflow, subject to demo-only policy, risk checks, broker confirmation and stop readback.

## Validation performed
- Parsed both package JSON files and checked package/lockfile names match.
- Checked all relative TypeScript imports resolve to source files.
- Parsed the GitHub Actions YAML.
- Checked that exactly one workflow remains and that it uses repository-root paths.
- Python syntax compilation passed for both Yahoo and Squeeze scripts.

## Validation not completed in this environment
- `npm ci` timed out on both attempts, so TypeScript build and Node test suite could not be executed here.
- No live Headway login/order/position/SLTP browser integration test was performed.

The project should be deployed to a demo account first and the GitHub Actions build/tests must pass before relying on unattended execution. This cleanup does not claim that remote broker selectors or contract specifications have been verified.
