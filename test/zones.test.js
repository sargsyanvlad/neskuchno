'use strict';
// The real fragment shaders, rendered in headless Chrome (software WebGL), layer by layer onto a transparent canvas:
// nothing paints BMW's bottom strip, no reading sits in any factory zone, the readings stay in the visible area, no layer is cut off
// by its own rectangle.
// Scenes: every mode with realistic signals, stale signals, night, the start-up frames and 40 mid-morph states.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { test, run } = require('./harness');
const { ROOT } = require('./helpers');

// Chrome with a software WebGL path (NSK_CHROME, else the usual Linux or macOS place) and Python with playwright + numpy
const CHROME = process.env.NSK_CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter((c) => fs.existsSync(c))[0] || '/usr/bin/google-chrome';
const PY = process.env.NSK_PYTHON || 'python3';
let toolsOk = null;
function haveTools() {
    if (toolsOk === null) {
        try { cp.execFileSync(PY, ['-I', '-c', 'import playwright, numpy, PIL'], { stdio: 'ignore' }); toolsOk = fs.existsSync(CHROME); } catch (e) { toolsOk = false; }
    }
    return toolsOk;
}
function check(args) {
    try {
        const out = cp.execFileSync(PY, ['-I', path.join(ROOT, 'tools/zone_check.py')].concat(args), { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
        return out.split('\n').filter((l) => !/^console:/.test(l)).join('\n');
    } catch (e) {
        throw new Error('zone check failed:\n' + String(e.stdout || '').split('\n').filter((l) => !/^console:/.test(l)).join('\n') + String(e.stderr || '').slice(0, 800));
    }
}

test('every preview scene: nothing in a zone, readings visible, nothing cut off', () => {
    if (!haveTools()) { console.log('       (no Chrome or no playwright / numpy / PIL here: pixel zone check skipped)'); return; }
    cp.execFileSync('node', [path.join(ROOT, 'tools/make_preview.js')], { cwd: ROOT });
    const out = check([]);
    assert.ok(/0 violations/.test(out), out);
}, 240000);

test('mode changes caught in the middle (every ordered pair of base modes, 35 % and 65 %)', () => {
    if (!haveTools()) return;
    cp.execFileSync('node', [path.join(ROOT, 'tools/make_preview.js'), '--morphs'], { cwd: ROOT });
    const out = check(['--file', 'scenes_morph.json']);
    assert.ok(/0 violations/.test(out), out);
}, 240000);

test('HORIZON: the actual map hole passes every changing pixel only inside the card', () => {
    if (!haveTools()) return;
    cp.execFileSync(PY, ['-I', path.join(ROOT, 'tools/map_check.py')], { cwd: ROOT, stdio: 'inherit' });
}, 60000);

run('zones.test.js').then((n) => process.exit(n ? 1 : 0));
