"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rowCloseClickPoint = rowCloseClickPoint;
exports.pointInsideBox = pointInsideBox;
exports.pickCloseCandidate = pickCloseCandidate;
exports.parseCloseButtonText = parseCloseButtonText;
exports.parseRowLots = parseRowLots;
/** Fallback click point: vertical centre of the row, `inset` px from its right edge. */
function rowCloseClickPoint(row, inset = 24) {
    const safeInset = Math.min(inset, row.width / 2);
    return { x: row.x + row.width - safeInset, y: row.y + row.height / 2 };
}
/** True when the point lies strictly inside the box (guards against clicking outside the row). */
function pointInsideBox(p, b) {
    return p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height;
}
/**
 * Choose the candidate that looks like the row's ✕: small, vertically inside
 * the row and in the right-most part of it. Returns the index or -1.
 */
function pickCloseCandidate(row, candidates) {
    let best = -1;
    let bestRight = -Infinity;
    const rowRight = row.x + row.width;
    candidates.forEach((c, i) => {
        if (c.width <= 0 || c.height <= 0 || c.width > 60 || c.height > 60)
            return;
        const cx = c.x + c.width / 2;
        const cy = c.y + c.height / 2;
        if (cy < row.y || cy > row.y + row.height)
            return;
        if (cx < rowRight - 90)
            return; // must sit in the right-hand ~90px of the row
        if (cx > bestRight) {
            bestRight = cx;
            best = i;
        }
    });
    return best;
}
/** Parse the orange panel button, e.g. "Close #1549019250 sell 0.01 EURUSD 1.08547 at 1.08553 with Loss -0.14". */
function parseCloseButtonText(text) {
    const m = text.replace(/\s+/g, ' ').match(/Close\s+#(\d{7,})\s+(buy|sell)\s+(\d+(?:\.\d+)?)/i);
    if (!m)
        return null;
    return { ticket: m[1], side: m[2].toLowerCase(), lots: Number(m[3]) };
}
/** Volume of a position row such as "EURUSD 1549019250 12.01 23:15:34 sell 0.50 1.08547 ...". */
function parseRowLots(rowText) {
    const m = rowText.replace(/\s+/g, ' ').match(/\b(?:buy|sell)\s+(\d+(?:\.\d+)?)/i);
    return m ? Number(m[1]) : null;
}
