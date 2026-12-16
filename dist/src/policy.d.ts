/**
 * Account policy: replaces the former hard-coded "demo only" gates.
 *
 * ACCOUNT_MODE=demo (default) keeps the exact checks the verified login was built on.
 * ACCOUNT_MODE=real permits read-only connection/inspection only; all automated order execution is blocked by order guards:
 *   - the declared mode must agree with the configured entry URL;
 *   - no exact server label or account-number identity is required.
 * Pure functions only, so the whole policy is unit-tested without a browser.
 */
export type AccountMode = 'demo' | 'real';
export interface Policy {
    mode: AccountMode;
    entryHosts: string[];
    terminalHost: (host: string) => boolean;
    blockedKeywords: string[];
}
export declare class PolicyError extends Error {
}
type Env = Record<string, string | undefined>;
export declare function loadPolicy(env?: Env): Policy;
export declare function hostOf(value: string): string;
/** Entry URL must be an allowed host, and its path must agree with the declared mode. */
export declare function checkEntry(p: Policy, url: string): {
    ok: boolean;
    reason: string;
};
export {};
