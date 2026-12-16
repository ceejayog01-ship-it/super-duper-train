/** Runs the adapters against a MOCK page. It checks adapter logic, not Headway's real DOM. */
import * as assert from 'assert';
import { chromium } from 'playwright';
import { readHeadwayQuote, readHeadwayEquity, readHeadwayAccountRisk, modifyAndVerifyPositionStops } from '../src/headwayAdapters';

Object.assign(process.env, {
  HW_SELECTOR_TIMEOUT_MS: '500', HW_SLTP_SETTLE_MS: '10',
  HW_QUOTE_ROW_SELECTOR: '.q', HW_QUOTE_SYMBOL_CELL_SELECTOR: '.s', HW_QUOTE_BID_CELL_SELECTOR: '.b', HW_QUOTE_ASK_CELL_SELECTOR: '.a', HW_QUOTE_TIMESTAMP_SELECTOR: 'time',
  HW_ACCOUNT_EQUITY_SELECTOR: '.eq', HW_POSITION_ROW_SELECTOR: '.p', HW_POSITION_TICKET_CELL_SELECTOR: '.t', HW_POSITION_EDIT_SELECTOR: 'button',
  HW_POSITION_SL_INPUT_SELECTOR: '#sl', HW_POSITION_TP_INPUT_SELECTOR: '#tp', HW_POSITION_SAVE_SELECTOR: '#save', HW_POSITION_CANCEL_SELECTOR: '#cancel',
  HW_POSITION_READBACK_SL_SELECTOR: '#sl', HW_POSITION_READBACK_TP_SELECTOR: '#tp',
});
const html = `<div class="q"><span class="s">EURUSD</span><span class="b">1.08540</span><span class="a">1.08550</span><time datetime="2026-12-05T12:00:00Z">t</time></div>
<span class="eq">7 034.14</span><div class="p"><span class="t">1549019250</span><button ondblclick="ed.hidden=false">edit</button></div>
<div id="ed" hidden><input id="sl"><input id="tp"><button id="save" onclick="ed.hidden=true">save</button><button id="cancel" onclick="ed.hidden=true">cancel</button></div>`;

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    assert.strictEqual((await readHeadwayQuote(page, 'eurusd')).ask, 1.0855);
    assert.strictEqual(await readHeadwayEquity(page), 7034.14);
    await assert.rejects(readHeadwayAccountRisk(page, 'EURUSD'), /positions_table_not_visible/);
    assert.strictEqual((await modifyAndVerifyPositionStops(page, '1549019250', 1.08, 1.09)).verified, true);
    assert.ok(await page.locator('#ed').isHidden());
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<span class="eq">1</span>'));
    await assert.rejects(readHeadwayEquity(page), /matches_2/);
    console.log('adapters (mock DOM): all assertions passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
