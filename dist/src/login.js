"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TERMINAL_TEXT_MARKERS = void 0;
exports.getLastLoginReport = getLastLoginReport;
exports.performLogin = performLogin;
const selectors_1 = require("../config/selectors");
const utils_1 = require("./utils");
const policy_1 = require("./policy");
let lastLoginReport = null;
function getLastLoginReport() { return lastLoginReport; }
/** Words/phrases that only exist inside a logged-in MT5 web terminal. */
exports.TERMINAL_TEXT_MARKERS = /market watch|toolbox|navigator|positions|orders|trade|quotes|disconnect|log out|logout|balance:|equity:|free margin|\bsymbol\b.*\bbid\b.*\bask\b|\bm1\b.*\bm5\b.*\bh1\b|\bticket\b.*\bvolume\b/i;
async function inspectConnectedTerminal(page, policy, entryUrl) {
    const frames = page.frames();
    let terminalHostName = '';
    let authError = false;
    let loginFormVisible = false;
    let terminalEvidence = false;
    const frameReports = [];
    for (const [index, frame] of frames.entries()) {
        const url = frame.url();
        const host = (0, policy_1.hostOf)(url);
        const approvedTerminalFrame = policy.terminalHost(host);
        const text = await frame.locator('body').innerText({ timeout: 2500 }).catch(() => '');
        const normalized = text.replace(/\s+/g, ' ').trim();
        const lower = normalized.toLowerCase();
        const hasLoginInput = await frame.locator('input[type="password"], input[name*="login" i], input[placeholder*="login" i]').count().catch(() => 0);
        const visibleLoginInput = hasLoginInput > 0 && await frame.locator('input[type="password"], input[name*="login" i], input[placeholder*="login" i]').first().isVisible().catch(() => false);
        if (visibleLoginInput)
            loginFormVisible = true;
        if (approvedTerminalFrame)
            terminalHostName = host;
        if (/invalid (login|password)|authorization failed|account is disabled|connection failed|wrong password|login failed/i.test(lower))
            authError = true;
        // Authentication evidence is a live terminal workspace, not account-number
        // matching, balances, Market Watch layout, or a visible price chart.
        // Text markers cover every state the terminal renders (empty or full positions table,
        // symbol list or search panel, status bar). The old list needed words like "trade"/"positions"
        // that are not always on screen, so a fully loaded terminal was reported as "not confirmed".
        const textMarker = exports.TERMINAL_TEXT_MARKERS.test(lower);
        // Structural marker: the approved terminal frame is drawing its chart canvas.
        const hasCanvas = approvedTerminalFrame && !visibleLoginInput
            ? (await frame.locator('canvas').count().catch(() => 0)) > 0
            : false;
        const workspaceMarker = textMarker || hasCanvas;
        if (workspaceMarker)
            terminalEvidence = true;
        frameReports.push({ index, host, approvedTerminalFrame, visibleLoginInput, workspaceMarker, authError });
    }
    const entryOk = (0, policy_1.checkEntry)(policy, entryUrl).ok;
    const success = entryOk && terminalEvidence && !loginFormVisible && !authError;
    return { success, accountMode: policy.mode, terminalHostName, terminalEvidence, loginFormVisible, authError, frameReports };
}
async function performLogin(page, creds) {
    const policy = (0, policy_1.loadPolicy)();
    const fail = (reason) => {
        lastLoginReport = { mode: policy.mode, verified: false, reason, server: null, terminalHost: null, expectedLogin: null, observedLogin: null, observedServer: null, accountIdentityVerified: false, serverIdentityVerified: false };
        return false;
    };
    console.log(`[login] Account mode: ${policy.mode.toUpperCase()}`);
    console.log('[login] Navigating to', creds.url);
    try {
        await page.goto(creds.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    }
    catch (e) {
        console.error('[login] Navigation failed:', e);
        await (0, utils_1.screenshotOnFailure)(page, 'nav-failed');
        return fail('navigation_failed');
    }
    await (0, utils_1.sleep)(4000);
    const bodyText = (await page.locator('body').innerText().catch(() => '')).toLowerCase();
    if (bodyText.includes('verifying') || bodyText.includes('cloudflare'))
        await (0, utils_1.sleep)(8000);
    // Require an allowed Headway entry point whose path agrees with the declared mode.
    const entry = (0, policy_1.checkEntry)(policy, creds.url);
    if (!entry.ok) {
        console.error(`[login] SAFETY ABORT: URL rejected for ${policy.mode} mode (${entry.reason}).`);
        await (0, utils_1.screenshotOnFailure)(page, 'entry-url-abort');
        return fail(entry.reason);
    }
    // Do not require the exact server label or account-number identity.
    // Headway may render the server selector differently across sessions.
    // Submit the configured credentials and verify that the login form disappears
    // and a terminal workspace is established before allowing any downstream action.
    console.log(`[login] ${policy.mode} endpoint accepted; submitting credentials without exact server-label matching.`);
    if (!await (0, utils_1.safeFill)(page, selectors_1.Selectors.login.loginInput, creds.login, 'Login field')) {
        await (0, utils_1.screenshotOnFailure)(page, 'login-field-missing');
        return fail('login_field_missing');
    }
    if (!await (0, utils_1.safeFill)(page, selectors_1.Selectors.login.passwordInput, creds.password, 'Password field')) {
        await (0, utils_1.screenshotOnFailure)(page, 'password-field-missing');
        return fail('password_field_missing');
    }
    if (!await (0, utils_1.safeClick)(page, selectors_1.Selectors.login.connectButton, 'Connect to account button')) {
        await (0, utils_1.screenshotOnFailure)(page, 'connect-button-missing');
        return fail('connect_button_missing');
    }
    console.log(`[login] Credentials submitted to the confirmed ${policy.mode} endpoint; waiting for terminal state.`);
    const deadline = Date.now() + 45000;
    let result = await inspectConnectedTerminal(page, policy, creds.url);
    while (Date.now() < deadline && !result.success && !result.authError) {
        await (0, utils_1.sleep)(1500);
        result = await inspectConnectedTerminal(page, policy, creds.url);
    }
    if (result.success) {
        console.log(`[login] LOGIN SUCCESS: ${policy.mode} terminal workspace established; no exact server-label or account-number matching required.`);
        await (0, utils_1.savePostLoginDiagnostics)(page, 'login-verified', result);
        lastLoginReport = { mode: policy.mode, verified: true, reason: 'authenticated_terminal_session', server: null, terminalHost: result.terminalHostName, expectedLogin: null, observedLogin: null, observedServer: null, accountIdentityVerified: false, serverIdentityVerified: false };
        return true;
    }
    console.error('[login] AUTHENTICATION NOT CONFIRMED:', {
        terminalEvidence: result.terminalEvidence, loginFormVisible: result.loginFormVisible, authError: result.authError,
    });
    await (0, utils_1.savePostLoginDiagnostics)(page, 'login-unverified', result);
    const reason = result.authError ? 'auth_error' : (result.loginFormVisible ? 'login_form_still_visible' : 'terminal_session_not_confirmed');
    lastLoginReport = {
        mode: policy.mode, verified: false, reason, server: null,
        terminalHost: result.terminalHostName || null, expectedLogin: null,
        observedLogin: null, observedServer: null, accountIdentityVerified: false, serverIdentityVerified: false,
    };
    return false;
}
