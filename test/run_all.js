'use strict';
// Runs every test file in its own process: node test/run_all.js   (exit 1 if any fails)
// 0.19.1: the files run side by side (as many as the machine has cores for, four at most: Chrome's software renderer in the zone check takes
// several by itself), each one's output printed whole and in the list's order; then engine.test.js on its own: it measures times.
// NSK_JOBS=1 runs them one after another. To run them on the head unit's own Node: <node 8.16.2> test/run_all.js
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ALONE = ['engine'];
const files = ['release', 'model', 'fit', 'bc', 'route', 'map', 'ready', 'picker', 'layout', 'safety', 'build', 'logbook', 'qr', 'warmup', 'fuel', 'messages', 'zones', 'budget', 'engine'];
const jobs = Math.max(1, Number(process.env.NSK_JOBS) || Math.min(4, os.cpus().length - 1));
const results = {};
let printed = 0, fail = 0;

/** Prints what has finished, in the list's order: a file waits for the ones before it. */
function print() {
    while (printed < files.length && results[files[printed]]) {
        const n = files[printed++], r = results[n];
        console.log('== ' + n + '.test.js\n' + r.out.replace(/\n$/, ''));
        if (r.bad) fail++;
    }
    if (printed < files.length) return;
    console.log(fail ? '\n' + fail + ' test file(s) FAILED' : '\nall test files passed');
    process.exitCode = fail ? 1 : 0;
}

function runOne(n, done) {
    const f = path.join(__dirname, n + '.test.js');
    // a file on the list that is not there is a failure: it must not pass by its absence
    if (!fs.existsSync(f)) { results[n] = { out: 'no such test file', bad: true }; print(); return done(); }
    const p = cp.spawn(process.execPath, [f], { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => out.push(d));
    p.on('close', (code, sig) => {
        results[n] = { out: Buffer.concat(out).toString('utf8') + (sig ? '\nkilled by ' + sig : ''), bad: code !== 0 };
        print();
        done();
    });
}

function pool(list, n, done) {
    const rest = list.slice();
    let running = 0;
    const next = () => {
        while (running < n && rest.length) { running++; runOne(rest.shift(), () => { running--; next(); }); }
        if (!running && !rest.length) done();
    };
    next();
}

// the longest first, so that nothing long is left for the end
const SLOW = ['zones', 'layout', 'model'];
const side = files.filter((n) => ALONE.indexOf(n) < 0).sort((a, b) => (SLOW.indexOf(a) + 1 || 99) - (SLOW.indexOf(b) + 1 || 99));
pool(side, jobs, () => pool(ALONE, 1, () => {}));
