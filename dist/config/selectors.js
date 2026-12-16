"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Selectors = void 0;
/**
 * Playwright selector fallbacks for the Headway MT5 web terminal.
 * The original file in the supplied repository archive was 4,806 NUL bytes
 * (not valid TypeScript), so these selector arrays reconstruct the contract
 * used by login.ts, order.ts, account.ts and positions.ts.
 *
 * Headway may change its web-terminal DOM; verify the selectors against the
 * demo terminal before enabling order execution.
 */
exports.Selectors = {
    login: {
        loginInput: [
            'input[placeholder*="Login" i]',
            'input[aria-label*="Login" i]',
            'input[name*="login" i]',
            'input[id*="login" i]',
            'input[type="text"]',
        ],
        passwordInput: [
            'input[type="password"]',
            'input[placeholder*="Password" i]',
            'input[name*="password" i]',
        ],
        connectButton: [
            'button:has-text("Connect")',
            'button:has-text("Login")',
            'input[type="submit"]',
            '[role="button"]:has-text("Connect")',
        ],
    },
    order: {
        volumeInput: [
            'input[aria-label*="Volume" i]',
            'input[placeholder*="Volume" i]',
            'input[name*="volume" i]',
            'input[id*="volume" i]',
            'input[title*="Volume" i]',
        ],
        buy: [
            'button:has-text("Buy")',
            '[role="button"]:has-text("Buy")',
            'button[aria-label*="Buy" i]',
        ],
        sell: [
            'button:has-text("Sell")',
            '[role="button"]:has-text("Sell")',
            'button[aria-label*="Sell" i]',
        ],
        closeMenuItem: [
            '[role="menuitem"]:has-text("Close")',
            'button:has-text("Close position")',
            'text=Close position',
            'text=Close',
        ],
        // Per-row close (✕) control in the positions table (desktop layout). Filtered by
        // geometry in order.ts so only the right-most small control of the exact row is used.
        rowCloseControl: [
            '[aria-label*="close" i]',
            '[title*="close" i]',
            '[class*="close" i]',
            '[class*="remove" i]',
            '[class*="delete" i]',
            'button',
            '[role="button"]',
            'svg',
        ],
        // Second-step confirmation, only explicit close wording (never OK/Yes/Accept).
        closeDialogConfirm: [
            '[role="dialog"] button:has-text("Close by Market")',
            '[role="dialog"] button:has-text("Close position")',
            '[role="dialog"] button:has-text("Confirm Close")',
            'button:has-text("Close by Market")',
            '[role="button"]:has-text("Close by Market")',
            'button:has-text("Confirm Close")',
        ],
        closeConfirm: [
            'button:has-text("Close")',
            'button:has-text("Confirm")',
            'button:has-text("Yes")',
            '[role="button"]:has-text("Close")',
        ],
    },
    trading: {
        tradeTab: [
            '[role="tab"]:has-text("Trade")',
            'text=Trade',
            'text=Positions',
            '[aria-label*="Trade" i]',
        ],
        quotesTab: [
            '[role="tab"]:has-text("Quotes")',
            'text=Quotes',
            'text=Market Watch',
            '[aria-label*="Quotes" i]',
        ],
    },
};
