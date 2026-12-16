export interface AuthResult {
    schema: 2;
    status: 'verified' | 'failed';
    reason: string;
    account_mode: 'demo' | 'real';
    server: string | null;
    terminal_host: string | null;
    url_path: string;
    verified_at: string;
    run_id: string;
}
/** Machine-readable login outcome consumed by the Python bridge. Never contains credentials or balances. */
export declare function writeAuthResult(status: 'verified' | 'failed', reason: string, mode: 'demo' | 'real', server: string | null, terminalHost: string | null, url: string): void;
