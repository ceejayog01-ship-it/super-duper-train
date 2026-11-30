import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

const loginSource = fs.readFileSync(path.join(__dirname, '../src/login.ts'), 'utf8');
assert.ok(!loginSource.includes('server_label_missing'), 'login must not abort on exact server-label visibility');
assert.ok(!loginSource.includes('checkServerLabel'), 'login must not invoke exact server-name matching');
assert.ok(loginSource.includes('terminalEvidence && !loginFormVisible && !authError'),
  'downstream execution requires a successful terminal workspace, not merely submitted credentials');
console.log('login contract: no exact server label gate; successful workspace required');

// Regression (run 46528501522): a fully loaded terminal showing only the symbol list, the positions
// table headers and the status bar must count as an authenticated workspace.
import { TERMINAL_TEXT_MARKERS } from '../src/login';
const loadedTerminal = 'EURUSD, H1 symbol bid ask daily ch... audcad 0.94339 symbol ticket time type volume price s / l t / p price swap profit comment balance: 7 063.64 equity: 7 034.14 margin: 54.44 free margin: 6 979.70 level: 12 920.90%';
assert.ok(TERMINAL_TEXT_MARKERS.test(loadedTerminal), 'loaded terminal must be recognised');
assert.ok(!TERMINAL_TEXT_MARKERS.test('login password connect to account'), 'login page must not be recognised as a terminal');
console.log('login contract: loaded-terminal regression passed');
