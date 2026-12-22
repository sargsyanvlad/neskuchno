'use strict';
// Runs every test file in its own process: node test/run_all.js   (exit 1 if any fails)
const cp = require('child_process');
const path = require('path');
const files = ['release', 'map', 'model', 'bc', 'route', 'ready', 'picker', 'layout', 'engine', 'safety', 'build', 'logbook', 'qr', 'warmup', 'zones', 'budget'].map((n) => path.join(__dirname, n + '.test.js'));
let fail = 0;
files.forEach((f) => {
    if (!require('fs').existsSync(f)) return;
    console.log('== ' + path.basename(f));
    const r = cp.spawnSync(process.execPath, [f], { stdio: 'inherit' });
    if (r.status !== 0) fail++;
});
console.log(fail ? '\n' + fail + ' test file(s) FAILED' : '\nall test files passed');
process.exit(fail ? 1 : 0);
