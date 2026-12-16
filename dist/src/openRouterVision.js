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
exports.analyzeChartImage = analyzeChartImage;
const fs = __importStar(require("node:fs/promises"));
const SYMBOLS = new Set(['EURUSD', 'XAUUSD', 'GBPJPY', 'GBPUSD', 'USDCHF', 'XTIUSD']);
const SYSTEM_PROMPT = `You are a cautious chart analyst. Treat the image as the only chart evidence. Never invent unreadable prices. Return JSON only with keys: symbol,timeframe,direction,entry,stopLoss,takeProfit,rewardRisk,trend,entryConfirmation,confidence,explanation. direction must be BUY, SELL, or WAIT. If symbol/timeframe/price scale/candles are unclear, use WAIT and numeric prices 0. Never imply certainty. Entry/SL/TP must be internally directionally consistent. Confidence is 0-100.`;
function parseJson(content) {
    const clean = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return JSON.parse(clean);
}
async function analyzeChartImage(input) {
    const symbol = input.symbol.toUpperCase();
    if (!SYMBOLS.has(symbol))
        throw new Error(`unsupported_symbol:${symbol}`);
    const apiKey = input.apiKey || process.env.OPENROUTER_API_KEY;
    if (!apiKey)
        throw new Error('OPENROUTER_API_KEY_missing');
    const model = input.model || process.env.OPENROUTER_MODEL || 'openrouter/free';
    const bytes = await fs.readFile(input.imagePath);
    const mime = input.imagePath.toLowerCase().endsWith('.webp') ? 'image/webp' :
        input.imagePath.toLowerCase().endsWith('.jpg') || input.imagePath.toLowerCase().endsWith('.jpeg') ? 'image/jpeg' : 'image/png';
    const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`;
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(60_000), headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://github.com/', 'X-Title': 'Headway MT5 Chart Analyst' },
        body: JSON.stringify({ model, temperature: 0.1, max_tokens: 1200, response_format: { type: 'json_object' }, messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: [
                        { type: 'text', text: `Analyse this ${symbol} ${input.timeframe} chart. Use WAIT if any required detail is not clearly readable. Return the exact requested JSON schema.` },
                        { type: 'image_url', image_url: { url: dataUrl } },
                    ] },
            ] }),
    });
    if (!response.ok)
        throw new Error(`openrouter_http_${response.status}:${(await response.text()).slice(0, 500)}`);
    const payload = await response.json();
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string')
        throw new Error('openrouter_missing_message_content');
    const raw = parseJson(content);
    const direction = String(raw.direction || 'WAIT').toUpperCase();
    const signal = {
        symbol, timeframe: input.timeframe,
        direction: ['BUY', 'SELL', 'WAIT'].includes(direction) ? direction : 'WAIT',
        entry: Number(raw.entry), stopLoss: Number(raw.stopLoss), takeProfit: Number(raw.takeProfit),
        rewardRisk: Number(raw.rewardRisk), trend: String(raw.trend || ''),
        entryConfirmation: String(raw.entryConfirmation || ''), confidence: Number(raw.confidence),
        explanation: String(raw.explanation || ''), generatedAt: new Date().toISOString(),
        provider: 'OpenRouter', model: String(payload.model || model),
    };
    if (![signal.entry, signal.stopLoss, signal.takeProfit, signal.rewardRisk, signal.confidence].every(Number.isFinite))
        throw new Error('ai_response_has_non_numeric_fields');
    if (signal.confidence < 0 || signal.confidence > 100)
        throw new Error('ai_confidence_out_of_range');
    if (signal.direction === 'WAIT') {
        signal.entry = 0;
        signal.stopLoss = 0;
        signal.takeProfit = 0;
    }
    // If the model says it is looking at a different chart, do not act on it.
    const norm = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (norm(raw.symbol) !== symbol || norm(raw.timeframe) !== input.timeframe) {
        Object.assign(signal, { direction: 'WAIT', entry: 0, stopLoss: 0, takeProfit: 0, explanation: `chart_identity_unconfirmed_by_model. ${signal.explanation}` });
    }
    return signal;
}
