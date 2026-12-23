#!/usr/bin/env node
/**
 * Authenticated, read-only Headway DOM inventory.
 * It never submits orders or edits positions. Candidate selectors are diagnostic only.
 */
import * as dotenv from 'dotenv';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { launchBrowser, closeBrowser } from '../src/browser';
import { performLogin, type LoginCredentials } from '../src/login';
import { sleep } from '../src/utils';

dotenv.config();

type SelectorCandidate = { selector: string; matchCount: number; unique: boolean };
type Candidate = {
  frameUrl: string;
  tag: string;
  text: string;
  selectorCandidates: SelectorCandidate[];
  attributes: Record<string, string>;
  outerHTML: string;
};

async function inspectFrame(frame: import('playwright').Frame): Promise<Candidate[]> {
  return frame.locator('body').evaluate((body) => {
    const visible = (el: Element) => {
      const e = el as HTMLElement;
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const cssEscape = (v: string) =>
      (window.CSS && CSS.escape)
        ? CSS.escape(v)
        : v.replace(/[^a-zA-Z0-9_-]/g, '\\$&');

    const elements = Array.from(body.querySelectorAll(
      'tr,[role="row"],table,button,[role="button"],input,select,textarea,' +
      '[role="gridcell"],[role="cell"],label,[data-testid],[aria-label], [contenteditable="true"]'
    ));
    return elements.filter(visible).slice(0, 2500).map((el) => {
      const attrs: Record<string, string> = {};
      for (const name of ['id','class','name','type','role','aria-label','title','placeholder','data-testid','data-value']) {
        const value = el.getAttribute(name);
        if (value) attrs[name] = value.slice(0, 180);
      }
      const rawCandidates: string[] = [];
      if (attrs.id) rawCandidates.push(`#${cssEscape(attrs.id)}`);
      if (attrs['data-testid']) rawCandidates.push(`[data-testid="${attrs['data-testid'].replace(/"/g, '\\"')}"]`);
      if (attrs.name) rawCandidates.push(`${el.tagName.toLowerCase()}[name="${attrs.name.replace(/"/g, '\\"')}"]`);
      if (attrs['aria-label']) rawCandidates.push(`${el.tagName.toLowerCase()}[aria-label="${attrs['aria-label'].replace(/"/g, '\\"')}"]`);
      if (attrs.placeholder) rawCandidates.push(`${el.tagName.toLowerCase()}[placeholder="${attrs.placeholder.replace(/"/g, '\\"')}"]`);

      const selectorCandidates = Array.from(new Set(rawCandidates)).map((selector) => {
        let matchCount = 0;
        try { matchCount = document.querySelectorAll(selector).length; } catch { /* invalid candidate */ }
        return { selector, matchCount, unique: matchCount === 1 };
      });
      const h = el as HTMLElement;
      const text = (h.innerText || el.getAttribute('aria-label') || '')
        .trim().replace(/\s+/g, ' ').slice(0, 220);
      return {
        tag: el.tagName.toLowerCase(),
        text,
        selectorCandidates,
        attributes: attrs,
        outerHTML: el.outerHTML.slice(0, 1200)
      };
    });
  }).then(items => items.map(item => ({ ...item, frameUrl: frame.url() })));
}

async function main() {
  const url = process.env.WEB_TERMINAL_URL;
  const login = process.env.MT5_LOGIN;
  const password = process.env.MT5_PASSWORD;
  if (!url || !login || !password) throw new Error('Headway demo credentials required for selector discovery');
  if (process.env.ACCOUNT_MODE !== 'demo' || !/mt5-demo/i.test(url)) {
    throw new Error('selector_discovery_demo_only');
  }

  const { browser, context, page } = await launchBrowser();
  try {
    const credentials: LoginCredentials = { url, login, password };
    const ok = await performLogin(page, credentials);
    if (!ok) throw new Error('headway_login_not_verified');
    await sleep(5000);

    const candidates: Candidate[] = [];
    const frameErrors: string[] = [];
    for (const frame of page.frames()) {
      try {
        candidates.push(...await inspectFrame(frame));
      } catch (error) {
        frameErrors.push(`${frame.url()}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const bodyText = await page.locator('body').innerText().catch(() => '');
    const equityTextHints = bodyText.split('\n').map(s => s.trim())
      .filter(s => /equity/i.test(s)).slice(0, 20);

    const result = {
      generatedAt: new Date().toISOString(),
      mode: 'demo',
      authenticated: true,
      purpose: 'read-only DOM discovery; no orders or position edits are performed',
      pageUrl: page.url(),
      frameUrls: page.frames().map(f => f.url()),
      frameInspectionErrors: frameErrors,
      equityTextHints,
      candidateCount: candidates.length,
      uniqueCandidateCount: candidates.reduce((n, c) => n + c.selectorCandidates.filter(s => s.unique).length, 0),
      candidates,
      requiredEnvironmentVariables: [
        'HW_ACCOUNT_EQUITY_SELECTOR',
        'HW_POSITION_ROW_SELECTOR',
        'HW_POSITION_TICKET_CELL_SELECTOR',
        'HW_POSITION_EDIT_SELECTOR',
        'HW_POSITION_SL_INPUT_SELECTOR',
        'HW_POSITION_TP_INPUT_SELECTOR',
        'HW_POSITION_SAVE_SELECTOR',
        'HW_POSITION_CANCEL_SELECTOR',
        'HW_POSITION_READBACK_SL_SELECTOR',
        'HW_POSITION_READBACK_TP_SELECTOR'
      ],
      limitations: [
        'Selectors are candidates, not automatically trusted mappings.',
        'Uniqueness counts are measured within each frame document.',
        'Closed shadow roots, canvas-rendered controls, and inaccessible cross-origin content cannot be inspected by this DOM inventory.',
        'A human must confirm each element meaning before enabling automated order execution.'
      ]
    };

    const outDir = path.resolve('artifacts/headway-selector-discovery');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'dom-inventory.json'), JSON.stringify(result, null, 2) + '\n');
    await page.screenshot({ path: path.join(outDir, 'authenticated-terminal.png'), fullPage: true }).catch(() => {});
    console.log(JSON.stringify({
      status: 'DISCOVERY_COMPLETE',
      candidateCount: candidates.length,
      uniqueCandidateCount: result.uniqueCandidateCount,
      artifact: path.join(outDir, 'dom-inventory.json')
    }, null, 2));
  } finally {
    await closeBrowser(browser, context);
  }
}

main().catch(error => {
  console.error('[headway-selector-discovery]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
