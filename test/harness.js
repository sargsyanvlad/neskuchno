'use strict';
// A tiny sequential test runner (no dependencies): test(name, fn[, ms]); run() prints and sets the exit code.
const tests = [];
function test(name, fn, ms) { tests.push({ name: name, fn: fn, ms: ms || 20000 }); }
async function run(title) {
    let fail = 0;
    const t0 = Date.now();
    for (const t of tests) {
        const s = Date.now();
        try {
            await Promise.race([Promise.resolve().then(t.fn), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout after ' + t.ms + ' ms')), t.ms).unref())]);
            console.log('  ok   ' + t.name + ' (' + (Date.now() - s) + ' ms)');
        } catch (e) {
            fail++;
            console.log('  FAIL ' + t.name + '\n       ' + String(e && e.stack || e).split('\n').slice(0, 6).join('\n       '));
        }
    }
    console.log((fail ? 'FAILED ' : 'passed ') + (tests.length - fail) + '/' + tests.length + ' in ' + title + ' (' + (Date.now() - t0) + ' ms)');
    tests.length = 0;
    return fail;
}
module.exports = { test, run };
