"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.launchBrowser = launchBrowser;
exports.closeBrowser = closeBrowser;
const playwright_extra_1 = require("playwright-extra");
const puppeteer_extra_plugin_stealth_1 = __importDefault(require("puppeteer-extra-plugin-stealth"));
const dotenv = __importStar(require("dotenv"));
dotenv.config();
// Apply stealth
playwright_extra_1.chromium.use((0, puppeteer_extra_plugin_stealth_1.default)());
async function launchBrowser(opts = {}) {
    const headless = opts.headless ?? process.env.HEADLESS === 'true';
    const slowMo = opts.slowMo ?? Number(process.env.SLOW_MO || 80);
    const userDataDir = opts.userDataDir || process.env.USER_DATA_DIR || undefined;
    const proxyServer = opts.proxyServer || process.env.PROXY_SERVER || undefined;
    const timeout = opts.timeout ?? Number(process.env.DEFAULT_TIMEOUT || 45000);
    console.log('[browser] Launching with options:', {
        headless,
        slowMo,
        userDataDir: userDataDir ? 'yes' : 'no',
        proxy: proxyServer ? 'yes' : 'no',
    });
    const launchArgs = [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-infobars',
        '--window-size=1280,900',
        '--disable-dev-shm-usage',
    ];
    let browser;
    let context;
    if (userDataDir) {
        // Persistent context = real-ish profile
        context = await playwright_extra_1.chromium.launchPersistentContext(userDataDir, {
            headless,
            slowMo,
            args: launchArgs,
            viewport: { width: 1280, height: 900 },
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
            locale: 'en-US',
            timezoneId: 'Africa/Lagos',
            proxy: proxyServer ? { server: proxyServer } : undefined,
            ignoreHTTPSErrors: false,
        });
        browser = context.browser();
    }
    else {
        browser = await playwright_extra_1.chromium.launch({
            headless,
            slowMo,
            args: launchArgs,
            proxy: proxyServer ? { server: proxyServer } : undefined,
        });
        context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
            locale: 'en-US',
            timezoneId: 'Africa/Lagos',
            ignoreHTTPSErrors: false,
        });
    }
    // Extra stealth tweaks
    await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        // @ts-ignore
        window.chrome = { runtime: {} };
    });
    const page = context.pages()[0] || (await context.newPage());
    page.setDefaultTimeout(timeout);
    return { browser, context, page };
}
async function closeBrowser(browser, context) {
    try {
        await context.close();
        await browser.close();
    }
    catch (e) {
        console.warn('[browser] Close warning:', e);
    }
}
