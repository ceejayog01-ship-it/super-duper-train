# Repair Notes — 2026-12-20

## CI failure addressed

The prior CI failure was caused by `test/order-guard.test.ts` reading the obsolete path `src/index.ts`. The actual Headway execution runner in this project is `src/headway-live-analysis.ts`.

The test now inspects that real runner and checks three behaviors: it enables the existing-position guard option, does not use timed `HOLD_MS` auto-close behavior, and retains the ticket-specific emergency-close callback used only if the newly opened position's stop-loss/take-profit verification fails.

The emergency-close callback was deliberately not removed: `src/aiExecution.ts` calls it only after stop verification fails, and `test/ai-execution.test.ts` verifies that protective behavior. Existing positions are not closed when a new signal is skipped.

## Validation status

The original GitHub log confirms checkout, ZIP validation, extraction, project structure verification, dependency installation, and TypeScript build passed. The test run then failed at the obsolete `src/index.ts` reference.

The repaired archive was checked for ZIP integrity and the test reference was checked against the actual source tree. A full local npm test/build run could not be completed in this environment because `npm ci` did not finish fetching dependencies before the execution timeout. Run the normal CI installation, build, unit tests, and DOM tests after installing this archive. No trading execution or live broker behavior is claimed as tested.
