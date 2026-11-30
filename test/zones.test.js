'use strict';
// The real fragment shaders, rendered in headless Chrome (software WebGL), layer by layer onto a transparent canvas:
// no layer paints a factory zone, the readings stay in the visible area, no layer is cut off by its own rectangle.
// Scenes: every mode with realistic signals, stale signals, night, the start-up frames and 40 mid-morph states.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { test, run } = require('./harness');
const { ROOT } = require('./helpers');

const CHROME = '/usr/bin/google-chrome';
function check(args) {
    try {
        const out = cp.execFileSync('python3', ['-I', path.join(ROOT, 'tools/zone_check.py')].concat(args), { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
        return out.split('\n').filter((l) => !/^console:/.test(l)).join('\n');
    } catch (e) {
        throw new Error('zone check failed:\n' + String(e.stdout || '').split('\n').filter((l) => !/^console:/.test(l)).join('\n') + String(e.stderr || '').slice(0, 800));
    }
}

test('every preview scene: nothing in a zone, readings visible, nothing cut off', () => {
    if (!fs.existsSync(CHROME)) { console.log('       (no Chrome here: pixel zone check skipped)'); return; }
    cp.execFileSync('node', [path.join(ROOT, 'tools/make_preview.js')], { cwd: ROOT });
    const out = check([]);
    assert.ok(/0 violations/.test(out), out);
}, 240000);

test('mode changes caught in the middle (every ordered pair of base modes, 35 % and 65 %)', () => {
    if (!fs.existsSync(CHROME)) return;
    cp.execFileSync('node', [path.join(ROOT, 'tools/make_preview.js'), '--morphs'], { cwd: ROOT });
    const out = check(['--file', 'scenes_morph.json']);
    assert.ok(/0 violations/.test(out), out);
}, 240000);

run('zones.test.js').then((n) => process.exit(n ? 1 : 0));
