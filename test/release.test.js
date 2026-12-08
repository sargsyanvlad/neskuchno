'use strict';
// Releases (0.9.14). mgu Store offers every new commit on main as an update and installs one only under a new version: a commit under the
// version already installed shows as "<version> -> <commit hash>" and cannot be installed (the owner's photo of the Store, Dec 8 2026, for the
// other project; the ID8 SPORT redraw of Dec 6 never reached the car for the same reason). So every merge to main raises the version in
// apps/neskuchno/app.json, and STATUS.md and both READMEs name it (CLAUDE.md, "Releases").
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { test, run } = require('./harness');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const VERSION = JSON.parse(read('apps/neskuchno/app.json')).version;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
/** a is a higher x.y.z than b */
function newer(a, b) {
    const x = SEMVER.exec(a), y = SEMVER.exec(b);
    if (!x || !y) return false;
    for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i];
    return false;
}

test('the version in apps/neskuchno/app.json is x.y.z', () => {
    assert.ok(SEMVER.test(VERSION), 'app.json version ' + VERSION);
    assert.ok(newer('0.9.14', '0.9.13') && newer('0.10.0', '0.9.14') && newer('1.0.0', '0.99.99') &&
        !newer('0.9.13', '0.9.13') && !newer('0.9.9', '0.9.13') && !newer('x', '0.9.13'), 'the comparison');
});

test('STATUS.md\'s newest dated entry is this version, and README.md and README.ru.md name it in their status lines', () => {
    const first = /^[A-Z][a-z]{2} \d{1,2} \d{4} \((\d+\.\d+\.\d+)[,)]/m.exec(read('STATUS.md'));
    assert.ok(first, 'a dated entry such as "Dec 8 2026 (0.9.14, on the bench only)" in STATUS.md');
    assert.strictEqual(first[1], VERSION, 'the newest STATUS.md entry is this version');
    assert.ok(read('README.md').indexOf('**Status: ' + VERSION + ',') >= 0, 'README.md\'s "Status: ' + VERSION + '"');
    assert.ok(read('README.ru.md').indexOf('версия ' + VERSION + ',') >= 0, 'README.ru.md\'s "версия ' + VERSION + '"');
});

test('a branch that changes anything against origin/main has a higher version than main', () => {
    const git = (args) => cp.execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    let base = '';
    try { base = git(['rev-parse', '--verify', '-q', 'origin/main']).trim(); } catch (e) { base = ''; }
    if (!base) { console.log('       (no git or no origin/main here: skipped)'); return; }
    // committed and uncommitted changes of tracked files, against main
    const changed = git(['diff', '--name-only', base, '--']).split('\n').filter(Boolean);
    if (!changed.length) return;                 // this is main as it is
    const was = JSON.parse(git(['show', base + ':apps/neskuchno/app.json'])).version;
    assert.ok(newer(VERSION, was), changed.length + ' file(s) differ from main (' + changed.slice(0, 3).join(', ') + (changed.length > 3 ? ', ...' : '') +
        ') but the version is ' + VERSION + ', main has ' + was + ': raise it in apps/neskuchno/app.json (mgu Store cannot install a new commit under the same version)');
});

run('release.test.js').then((n) => process.exit(n ? 1 : 0));
