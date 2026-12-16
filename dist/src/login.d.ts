import { Page } from 'playwright';
export interface LoginCredentials {
    login: string;
    password: string;
    url: string;
}
/** Outcome of the most recent performLogin(), for the caller (index.ts) to record. Contains no credentials. */
export interface LoginReport {
    mode: 'demo' | 'real';
    verified: boolean;
    reason: string;
    server: string | null;
    terminalHost: string | null;
    expectedLogin: string | null;
    observedLogin: string | null;
    observedServer: string | null;
    accountIdentityVerified: boolean;
    serverIdentityVerified: boolean;
}
export declare function getLastLoginReport(): LoginReport | null;
/** Words/phrases that only exist inside a logged-in MT5 web terminal. */
export declare const TERMINAL_TEXT_MARKERS: RegExp;
export declare function performLogin(page: Page, creds: LoginCredentials): Promise<boolean>;
