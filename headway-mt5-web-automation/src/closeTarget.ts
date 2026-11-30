/**
 * Pure geometry helpers for the per-row close (✕) control of the MT5 web
 * terminal positions table. Kept free of Playwright so they can be unit-tested.
 */
export interface Box { x: number; y: number; width: number; height: number; }
export interface Point { x: number; y: number; }

/** Fallback click point: vertical centre of the row, `inset` px from its right edge. */
export function rowCloseClickPoint(row: Box, inset = 24): Point {
  const safeInset = Math.min(inset, row.width / 2);
  return { x: row.x + row.width - safeInset, y: row.y + row.height / 2 };
}

/** True when the point lies strictly inside the box (guards against clicking outside the row). */
export function pointInsideBox(p: Point, b: Box): boolean {
  return p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height;
}

/**
 * Choose the candidate that looks like the row's ✕: small, vertically inside
 * the row and in the right-most part of it. Returns the index or -1.
 */
export function pickCloseCandidate(row: Box, candidates: Box[]): number {
  let best = -1;
  let bestRight = -Infinity;
  const rowRight = row.x + row.width;
  candidates.forEach((c, i) => {
    if (c.width <= 0 || c.height <= 0 || c.width > 60 || c.height > 60) return;
    const cx = c.x + c.width / 2;
    const cy = c.y + c.height / 2;
    if (cy < row.y || cy > row.y + row.height) return;
    if (cx < rowRight - 90) return; // must sit in the right-hand ~90px of the row
    if (cx > bestRight) { bestRight = cx; best = i; }
  });
  return best;
}
