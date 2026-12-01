import assert from 'assert';
import { rowCloseClickPoint, pointInsideBox, pickCloseCandidate } from '../src/closeTarget';

// Geometry taken from the CI screenshot: row spans x=49..1280, y=708..737; ✕ centre ≈ (1256, 722)
const row = { x: 49, y: 708, width: 1231, height: 30 };
const p = rowCloseClickPoint(row);
assert.ok(pointInsideBox(p, row), 'fallback point must be inside the row');
assert.ok(Math.abs(p.x - 1256) <= 2 && Math.abs(p.y - 723) <= 3, `unexpected point ${JSON.stringify(p)}`);

const cands = [
  { x: 60, y: 712, width: 40, height: 20 },    // symbol cell: far left, ignored
  { x: 1000, y: 712, width: 60, height: 20 },  // profit cell: not in right 90px
  { x: 1245, y: 711, width: 24, height: 24 },  // the ✕
  { x: 1245, y: 900, width: 24, height: 24 },  // other row: wrong y
  { x: 1100, y: 710, width: 300, height: 25 }, // too wide
];
assert.strictEqual(pickCloseCandidate(row, cands), 2);
assert.strictEqual(pickCloseCandidate(row, cands.slice(0, 2)), -1);
assert.ok(!pointInsideBox({ x: 1300, y: 720 }, row));
console.log('close-target: all assertions passed');

import { parseCloseButtonText, parseRowLots } from '../src/closeTarget';
const btn = parseCloseButtonText('Close #1549019250 sell 0.01 EURUSD\n1.08547 at 1.08553 with Loss -0.14');
assert.deepStrictEqual(btn, { ticket: '1549019250', side: 'sell', lots: 0.01 });
assert.strictEqual(parseCloseButtonText('Modify'), null);
assert.strictEqual(parseRowLots('EURUSD 1549019250 12.01 23:15:34 sell 0.50 1.08547 1.08563 -8.00'), 0.5);
console.log('close-target: panel parsing passed');
