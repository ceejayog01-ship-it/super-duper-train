
## Live Headway screenshot and risk validation adapters

See [HEADWAY-ADAPTER-SETUP.md](HEADWAY-ADAPTER-SETUP.md). The new `ai:headway-validate` command captures a verified chart node from the logged-in terminal, sends it to OpenRouter, reads the broker's own quote and account equity, checks open positions and verified contract specifications, then writes a fail-closed risk report. It does not place orders. All Headway DOM selectors must be mapped from the actual terminal and supplied in `.env`; no unverified selector is silently assumed.
