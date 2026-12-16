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
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanHtml = cleanHtml;
/** Read-only: log in to the demo terminal and save each frame's HTML for selector mapping. Places no orders. */
const fs = __importStar(require("node:fs/promises"));
const dotenv = __importStar(require("dotenv"));
const browser_1 = require("./browser");
const login_1 = require("./login");
const utils_1 = require("./utils");
dotenv.config();
async function cleanHtml(frame, secrets) {
    let html = await frame.evaluate(() => {
        const copy = document.documentElement.cloneNode(true);
        copy.querySelectorAll('script,style,svg,noscript').forEach(n => n.remove());
        copy.querySelectorAll('input').forEach(n => n.removeAttribute('value'));
        return copy.outerHTML;
    });
    for (const s of secrets)
        if (s)
            html = html.split(s).join('REDACTED');
    return html;
}
async function main() {
    const { MT5_LOGIN: login, MT5_PASSWORD: password, WEB_TERMINAL_URL: url } = process.env;
    if (!login || !password || !url || !/mt5-demo/i.test(url))
        throw new Error('demo_login_environment_required');
    const { browser, context, page } = await (0, browser_1.launchBrowser)();
    try {
        if (!(await (0, login_1.performLogin)(page, { login, password, url })))
            throw new Error('headway_login_not_verified');
        await (0, utils_1.sleep)(8000);
        await fs.mkdir('artifacts/dom', { recursive: true });
        const save = async (name) => {
            for (const [i, frame] of page.frames().entries()) {
                const html = await cleanHtml(frame, [login, password]).catch(() => '');
                if (html)
                    await fs.writeFile(`artifacts/dom/${name}-frame-${i}.html`, html);
            }
        };
        await save('main');
        const terminal = page.frames().find(f => /hw-terminal/.test(f.url())) ?? page.mainFrame();
        // Open windows only to read them. Nothing is typed into them or submitted.
        const step = async (name, open) => {
            try {
                await open();
                await (0, utils_1.sleep)(2000);
                await save(name);
            }
            catch (e) {
                console.log(`capture ${name} failed: ${e instanceof Error ? e.message.split('\n')[0] : e}`);
            }
            await page.keyboard.press('Escape').catch(() => { });
            await (0, utils_1.sleep)(1000);
        };
        await step('new-order', () => terminal.locator('[title="Show Trade Form (F9)"]').click({ timeout: 5000 }));
        await step('edit-position', () => terminal.locator('.bot-panel .tr[data-id]').first().dblclick({ timeout: 5000 }));
        for (const s of ['GBPUSD', 'GBPJPY', 'USDCHF', 'XAUUSD', 'XTIUSD']) {
            await step(`search-${s}`, () => terminal.locator('input[placeholder="Search symbol"]').fill(s, { timeout: 5000 }));
        }
    }
    finally {
        await (0, browser_1.closeBrowser)(browser, context);
    }
}
if (require.main === module)
    main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
