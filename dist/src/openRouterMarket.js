"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzeYahooCandles = analyzeYahooCandles;
const ALLOWED = new Set(['EURUSD', 'XAUUSD', 'GBPJPY', 'GBPUSD', 'USDCHF', 'XTIUSD']);
const SYSTEM = `You are a cautious quantitative market analyst. Analyze only the supplied OHLC candles and derived indicators. Do not claim access to live bid/ask, volume, order flow, or broker data. Return JSON only with keys: symbol,timeframe,direction,entry,stopLoss,takeProfit,rewardRisk,trend,entryConfirmation,confidence,explanation. direction is BUY, SELL, or WAIT. If data is insufficient or setup is unclear, return WAIT and zero entry/stopLoss/takeProfit. Prices must be directionally consistent. Never invent prices. Confidence 0-100.`;
function parseJson(s) { return JSON.parse(s.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
function indicators(c) {
    const closes = c.map(x => x.close), last = closes.at(-1);
    const mean = (n) => closes.slice(-n).reduce((a, b) => a + b, 0) / Math.min(n, closes.length);
    const tr = c.slice(-15).map((x, i) => Math.max(x.high - x.low, i ? Math.abs(x.high - c[c.length - 15 + i - 1].close) : 0, i ? Math.abs(x.low - c[c.length - 15 + i - 1].close) : 0));
    return { lastClose: last, sma20: mean(20), sma50: mean(50), atr14: tr.slice(-14).reduce((a, b) => a + b, 0) / Math.max(1, tr.length), recentHigh: Math.max(...c.slice(-20).map(x => x.high)), recentLow: Math.min(...c.slice(-20).map(x => x.low)) };
}
async function analyzeYahooCandles(data) {
    const symbol = data.symbol.toUpperCase();
    if (!ALLOWED.has(symbol))
        throw new Error(`unsupported_symbol:${symbol}`);
    const key = process.env.OPENROUTER_API_KEY;
    if (!key)
        throw new Error('OPENROUTER_API_KEY_missing');
    const model = process.env.OPENROUTER_MODEL || 'openrouter/free';
    const candles = data.candles.slice(-200);
    const derived = indicators(candles);
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(60000), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://github.com/', 'X-Title': 'Yahoo Finance Market Analyst' }, body: JSON.stringify({ model, temperature: 0.1, max_tokens: 1200, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify({ symbol, timeframe: data.timeframe, provider: data.provider, ticker: data.ticker, priceSemantics: data.priceSemantics, latestCandleAt: data.latestCandleAt, derived, candles }) }] }) });
    if (!response.ok)
        throw new Error(`openrouter_http_${response.status}:${(await response.text()).slice(0, 500)}`);
    const payload = await response.json();
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string')
        throw new Error('openrouter_missing_message_content');
    const raw = parseJson(content);
    const direction = String(raw.direction || 'WAIT').toUpperCase();
    const signal = { symbol, timeframe: data.timeframe, direction: ['BUY', 'SELL', 'WAIT'].includes(direction) ? direction : 'WAIT', entry: Number(raw.entry), stopLoss: Number(raw.stopLoss), takeProfit: Number(raw.takeProfit), rewardRisk: Number(raw.rewardRisk), trend: String(raw.trend || ''), entryConfirmation: String(raw.entryConfirmation || ''), confidence: Number(raw.confidence), explanation: String(raw.explanation || ''), generatedAt: new Date().toISOString(), provider: 'OpenRouter', model: String(payload.model || model) };
    if (![signal.entry, signal.stopLoss, signal.takeProfit, signal.rewardRisk, signal.confidence].every(Number.isFinite) || signal.confidence < 0 || signal.confidence > 100)
        throw new Error('ai_response_invalid_numeric_fields');
    if (signal.direction === 'WAIT') {
        signal.entry = 0;
        signal.stopLoss = 0;
        signal.takeProfit = 0;
    }
    return signal;
}
