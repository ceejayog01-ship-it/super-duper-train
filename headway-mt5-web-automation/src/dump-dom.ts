/** Read-only: log in to the demo terminal and save each frame's HTML for selector mapping. Places no orders. */
import * as fs from 'node:fs/promises';
import * as dotenv from 'dotenv';
import type { Frame } from 'playwright';
import { launchBrowser, closeBrowser } from './browser';
import { performLogin } from './login';
import { sleep } from './utils';

dotenv.config();

export async function cleanHtml(frame: Frame, secrets: string[]): Promise<string> {
  let html = await frame.evaluate(() => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('script,style,svg,noscript').forEach(n => n.remove());
    copy.querySelectorAll('input').forEach(n => n.removeAttribute('value'));
    return copy.outerHTML;
  });
  for (const s of secrets) if (s) html = html.split(s).join('REDACTED');
  return html;
}

async function main() {
  const { MT5_LOGIN: login, MT5_PASSWORD: password, WEB_TERMINAL_URL: url } = process.env;
  if (!login || !password || !url || !/mt5-demo/i.test(url)) throw new Error('demo_login_environment_required');
  const { browser, context, page } = await launchBrowser();
  try {
    if (!(await performLogin(page, { login, password, url }))) throw new Error('headway_login_not_verified');
    await sleep(8000);
    await fs.mkdir('artifacts/dom', { recursive: true });
    for (const [i, frame] of page.frames().entries()) {
      const html = await cleanHtml(frame, [login, password]).catch(() => '');
      if (html) await fs.writeFile(`artifacts/dom/frame-${i}.html`, html);
    }
  } finally { await closeBrowser(browser, context); }
}
if (require.main === module) main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
