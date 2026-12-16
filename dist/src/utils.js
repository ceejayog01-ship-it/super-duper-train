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
exports.findFirstVisible = findFirstVisible;
exports.safeClick = safeClick;
exports.safeFill = safeFill;
exports.screenshotOnFailure = screenshotOnFailure;
exports.sleep = sleep;
exports.savePostLoginDiagnostics = savePostLoginDiagnostics;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
async function findFirstVisible(page, selectors, timeout = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        for (const frame of page.frames()) {
            for (const sel of selectors) {
                try {
                    const loc = frame.locator(sel).first();
                    if (await loc.isVisible({ timeout: 800 }).catch(() => false))
                        return loc;
                }
                catch {
                    // Continue through remaining selectors and frames.
                }
            }
        }
        await page.waitForTimeout(400);
    }
    return null;
}
async function safeClick(page, selectors, description, timeout = 15000) {
    const el = await findFirstVisible(page, selectors, timeout);
    if (!el) {
        console.error(`[safeClick] Could not find: ${description}`);
        return false;
    }
    await el.click({ timeout: 5000 });
    console.log(`[safeClick] Clicked: ${description}`);
    return true;
}
async function safeFill(page, selectors, value, description, timeout = 15000) {
    const el = await findFirstVisible(page, selectors, timeout);
    if (!el) {
        console.error(`[safeFill] Could not find: ${description}`);
        return false;
    }
    await el.fill(value, { timeout: 5000 });
    console.log(`[safeFill] Filled: ${description}`);
    return true;
}
async function screenshotOnFailure(page, name) {
    try {
        const dir = path.join(process.cwd(), 'artifacts');
        if (!fs.existsSync(dir))
            fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${name}-${Date.now()}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`[screenshot] Saved → ${file}`);
    }
    catch (e) {
        console.warn('[screenshot] Failed to capture', e);
    }
}
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
/** Save a screenshot and structured, credential-free diagnostics for login verification. */
async function savePostLoginDiagnostics(page, name, report) {
    const dir = path.join(process.cwd(), 'artifacts');
    if (!fs.existsSync(dir))
        fs.mkdirSync(dir, { recursive: true });
    const stamp = Date.now();
    const screenshotPath = path.join(dir, `${name}-${stamp}.png`);
    const jsonPath = path.join(dir, `${name}-${stamp}.json`);
    // Save each artifact independently: a screenshot failure must never prevent
    // the machine-readable diagnostic report from being written (or vice versa).
    try {
        await page.screenshot({ path: screenshotPath, fullPage: true });
        console.log(`[diagnostics] Screenshot saved: ${screenshotPath}`);
    }
    catch (error) {
        console.warn('[diagnostics] Screenshot capture failed:', error);
    }
    try {
        fs.writeFileSync(jsonPath, JSON.stringify({
            capturedAt: new Date().toISOString(),
            pageUrl: page.url().split('?')[0],
            ...report,
        }, null, 2) + '\n');
        console.log(`[diagnostics] Report saved: ${jsonPath}`);
    }
    catch (error) {
        console.warn('[diagnostics] JSON report could not be saved:', error);
    }
}
