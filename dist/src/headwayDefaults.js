"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_RISK_SPECS_JSON = exports.HEADWAY_SELECTOR_DEFAULTS = void 0;
exports.applyHeadwayDefaults = applyHeadwayDefaults;
/** Selectors read from captured pages of the Headway demo terminal. A non-blank env value overrides each one. */
exports.HEADWAY_SELECTOR_DEFAULTS = {
    HW_CHART_SYMBOL_INPUT_SELECTOR: 'input[placeholder="Search symbol"]',
    HW_CHART_SYMBOL_OPTION_SELECTOR: '.market-watch tr[title="{symbol}"]',
    HW_CHART_IDENTITY_SELECTOR: '.chart .title',
    HW_CHART_SCREENSHOT_SELECTOR: '.chart',
    HW_CHART_TIMEFRAME_M30_SELECTOR: '.icon-button[title="30 Minutes"]',
    HW_CHART_TIMEFRAME_H1_SELECTOR: '.icon-button[title="1 Hour"]',
    HW_CHART_TIMEFRAME_H4_SELECTOR: '.icon-button[title="4 Hours"]',
    HW_QUOTE_ROW_SELECTOR: '.market-watch tbody tr',
    HW_QUOTE_SYMBOL_CELL_SELECTOR: '.name .text',
    HW_QUOTE_BID_CELL_SELECTOR: 'td:nth-child(2)',
    HW_QUOTE_ASK_CELL_SELECTOR: 'td:nth-child(3)',
    HW_ACCOUNT_EQUITY_SELECTOR: '.bot-panel .tr.sticky .layout > div:has-text("Equity:")',
    HW_POSITION_ROW_SELECTOR: '.bot-panel .tr[data-id]',
    HW_POSITION_TICKET_CELL_SELECTOR: '.td:nth-child(2)',
    HW_POSITION_EDIT_SELECTOR: '.td:nth-child(1)',
    HW_POSITION_SL_INPUT_SELECTOR: '.modify-form .sl input',
    HW_POSITION_TP_INPUT_SELECTOR: '.modify-form .tp input',
    HW_POSITION_SAVE_SELECTOR: 'button.trade-button:has-text("Modify")',
    HW_POSITION_CANCEL_SELECTOR: '.left-panel .header .close [title="Close"]',
    HW_POSITION_READBACK_SL_SELECTOR: '.modify-form .sl input',
    HW_POSITION_READBACK_TP_SELECTOR: '.modify-form .tp input',
    HW_SYMBOL_ADD_SELECTOR: 'button.item[title^="{symbol}"] [title="Add Symbol"]',
};
/** Estimates for a USD standard account; check each against Headway. GBPJPY/USDCHF depend on current rates.
 *  XTIUSD stays at 0 (rejected) until its contract size is read from the terminal. */
const SPECS = [
    { symbol: 'EURUSD', tickSize: 1e-05, tickValuePerLot: 1, minLot: 0.01, maxLot: 0.5, lotStep: 0.01, maxEntryDeviationTicks: 30 },
    { symbol: 'GBPUSD', tickSize: 1e-05, tickValuePerLot: 1, minLot: 0.01, maxLot: 0.5, lotStep: 0.01, maxEntryDeviationTicks: 30 },
    { symbol: 'GBPJPY', tickSize: 0.001, tickValuePerLot: 0.667, minLot: 0.01, maxLot: 0.5, lotStep: 0.01, maxEntryDeviationTicks: 50 },
    { symbol: 'USDCHF', tickSize: 1e-05, tickValuePerLot: 1.25, minLot: 0.01, maxLot: 0.5, lotStep: 0.01, maxEntryDeviationTicks: 30 },
    { symbol: 'XAUUSD', tickSize: 0.01, tickValuePerLot: 1, minLot: 0.01, maxLot: 0.5, lotStep: 0.01, maxEntryDeviationTicks: 100 },
    { symbol: 'XTIUSD', tickSize: 0, tickValuePerLot: 0, minLot: 0.01, maxLot: 0.5, lotStep: 0.01, maxEntryDeviationTicks: 10 },
];
exports.DEFAULT_RISK_SPECS_JSON = JSON.stringify(Object.fromEntries(SPECS.map(s => [s.symbol, s])));
function applyHeadwayDefaults(env = process.env) {
    for (const [key, value] of Object.entries(exports.HEADWAY_SELECTOR_DEFAULTS))
        if (!env[key]?.trim())
            env[key] = value;
    if (!env.INSTRUMENT_RISK_SPECS_JSON?.trim())
        env.INSTRUMENT_RISK_SPECS_JSON = exports.DEFAULT_RISK_SPECS_JSON;
}
