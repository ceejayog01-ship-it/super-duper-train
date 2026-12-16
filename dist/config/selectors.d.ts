/**
 * Playwright selector fallbacks for the Headway MT5 web terminal.
 * The original file in the supplied repository archive was 4,806 NUL bytes
 * (not valid TypeScript), so these selector arrays reconstruct the contract
 * used by login.ts, order.ts, account.ts and positions.ts.
 *
 * Headway may change its web-terminal DOM; verify the selectors against the
 * demo terminal before enabling order execution.
 */
export declare const Selectors: {
    readonly login: {
        readonly loginInput: readonly ["input[placeholder*=\"Login\" i]", "input[aria-label*=\"Login\" i]", "input[name*=\"login\" i]", "input[id*=\"login\" i]", "input[type=\"text\"]"];
        readonly passwordInput: readonly ["input[type=\"password\"]", "input[placeholder*=\"Password\" i]", "input[name*=\"password\" i]"];
        readonly connectButton: readonly ["button:has-text(\"Connect\")", "button:has-text(\"Login\")", "input[type=\"submit\"]", "[role=\"button\"]:has-text(\"Connect\")"];
    };
    readonly order: {
        readonly volumeInput: readonly ["input[aria-label*=\"Volume\" i]", "input[placeholder*=\"Volume\" i]", "input[name*=\"volume\" i]", "input[id*=\"volume\" i]", "input[title*=\"Volume\" i]"];
        readonly buy: readonly ["button:has-text(\"Buy\")", "[role=\"button\"]:has-text(\"Buy\")", "button[aria-label*=\"Buy\" i]"];
        readonly sell: readonly ["button:has-text(\"Sell\")", "[role=\"button\"]:has-text(\"Sell\")", "button[aria-label*=\"Sell\" i]"];
        readonly closeMenuItem: readonly ["[role=\"menuitem\"]:has-text(\"Close\")", "button:has-text(\"Close position\")", "text=Close position", "text=Close"];
        readonly rowCloseControl: readonly ["[aria-label*=\"close\" i]", "[title*=\"close\" i]", "[class*=\"close\" i]", "[class*=\"remove\" i]", "[class*=\"delete\" i]", "button", "[role=\"button\"]", "svg"];
        readonly closeDialogConfirm: readonly ["[role=\"dialog\"] button:has-text(\"Close by Market\")", "[role=\"dialog\"] button:has-text(\"Close position\")", "[role=\"dialog\"] button:has-text(\"Confirm Close\")", "button:has-text(\"Close by Market\")", "[role=\"button\"]:has-text(\"Close by Market\")", "button:has-text(\"Confirm Close\")"];
        readonly closeConfirm: readonly ["button:has-text(\"Close\")", "button:has-text(\"Confirm\")", "button:has-text(\"Yes\")", "[role=\"button\"]:has-text(\"Close\")"];
    };
    readonly trading: {
        readonly tradeTab: readonly ["[role=\"tab\"]:has-text(\"Trade\")", "text=Trade", "text=Positions", "[aria-label*=\"Trade\" i]"];
        readonly quotesTab: readonly ["[role=\"tab\"]:has-text(\"Quotes\")", "text=Quotes", "text=Market Watch", "[aria-label*=\"Quotes\" i]"];
    };
};
export type SelectorsType = typeof Selectors;
