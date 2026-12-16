/**
 * Pure geometry helpers for the per-row close (✕) control of the MT5 web
 * terminal positions table. Kept free of Playwright so they can be unit-tested.
 */
export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}
export interface Point {
    x: number;
    y: number;
}
/** Fallback click point: vertical centre of the row, `inset` px from its right edge. */
export declare function rowCloseClickPoint(row: Box, inset?: number): Point;
/** True when the point lies strictly inside the box (guards against clicking outside the row). */
export declare function pointInsideBox(p: Point, b: Box): boolean;
/**
 * Choose the candidate that looks like the row's ✕: small, vertically inside
 * the row and in the right-most part of it. Returns the index or -1.
 */
export declare function pickCloseCandidate(row: Box, candidates: Box[]): number;
/** Parse the orange panel button, e.g. "Close #1549019250 sell 0.01 EURUSD 1.08547 at 1.08553 with Loss -0.14". */
export declare function parseCloseButtonText(text: string): {
    ticket: string;
    side: 'buy' | 'sell';
    lots: number;
} | null;
/** Volume of a position row such as "EURUSD 1549019250 12.01 23:15:34 sell 0.50 1.08547 ...". */
export declare function parseRowLots(rowText: string): number | null;
