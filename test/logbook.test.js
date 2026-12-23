'use strict';
// The app's log (0.6.0, shared/nsk_logbook.js): collected (the kit's file, the lines kept in memory) and read back newest first, a page at
// a time, on the app page. It touches nothing but the app's own data directory.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, run } = require('./harness');
const H = require('./helpers');
const { LogBook, page, tail } = require('../shared/nsk_logbook');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nsk-log-'));

test('wrap keeps every line but debug in memory and passes each to the log it wraps', () => {
    const inner = H.makeLog();
    const b = new LogBook({ dataDir: '', now: () => Date.UTC(2026, 11, 2, 10, 0, 0) });
    const log = b.wrap(inner);
    log.info('Show'); log.warn('a pop-up', 'slot 0x202'); log.debug('noise'); log.error(new Error('boom'));
    assert.deepStrictEqual(inner.lines.slice(0, 2), ['I Show', 'W a pop-up']);
    assert.strictEqual(b.ring.length, 3, 'debug is not kept');
    assert.strictEqual(b.ring[0], '2026-12-02T10:00:00.000Z INFO Show');
    assert.ok(/WARN a pop-up slot 0x202$/.test(b.ring[1]));
    assert.ok(/ERROR Error: boom \| at /.test(b.ring[2]), 'a stack on one line: ' + b.ring[2]);
    for (let i = 0; i < 500; i++) log.info('x' + i);
    assert.strictEqual(b.ring.length, 400, 'the memory keeps the latest 400');
    assert.ok(/ x499$/.test(b.ring[399]));
});

test('lines(): the kit\'s file newest first, its rotated part too when the file is short, else the memory', () => {
    const dir = tmp();
    const b = new LogBook({ dataDir: dir, id: 'neskuchno' });
    b.wrap(H.makeLog()).info('only in memory');
    assert.deepStrictEqual(b.lines().map((l) => l.replace(/^\S+ /, '')), ['INFO only in memory'], 'no file yet: the memory');
    fs.writeFileSync(path.join(dir, 'neskuchno.log.1'), 'old 1\nold 2\n');
    fs.writeFileSync(path.join(dir, 'neskuchno.log'), 'new 1\nnew 2\n\n');
    assert.deepStrictEqual(b.lines(), ['new 2', 'new 1', 'old 2', 'old 1']);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['neskuchno.log', 'neskuchno.log.1'], 'reading writes nothing');
});

test('all() (0.19.1): both files whole: a line logged once at the start is still found after hours of health lines; lines() has only the tail', () => {
    const dir = tmp(), at = '2026-12-07T10:00:00.000Z INFO ';
    const b = new LogBook({ dataDir: dir, id: 'neskuchno' });
    b.wrap(H.makeLog()).info('only in memory');
    assert.deepStrictEqual(b.all().map((l) => l.replace(/^\S+ /, '')), ['INFO only in memory']);
    const fill = (n) => { let s = ''; while (s.length < n) s += at + 'health: on, mode M ' + 'x'.repeat(500) + '\n'; return s; };
    fs.writeFileSync(path.join(dir, 'neskuchno.log.1'), at + 'route flag CarPlay guiding: raw true -> yes\n' + fill(250 * 1024));
    fs.writeFileSync(path.join(dir, 'neskuchno.log'), at + 'this unit has no x.Y - running without it\n' + fill(150 * 1024));
    const { keyLines } = require('../shared/nsk_logqr');
    const count = (ls) => { const o = {}; keyLines(ls).forEach((g) => { o[g.name] = g.items.length; }); return [o['unit lacks'], o['route flags']]; };
    assert.deepStrictEqual(count(b.lines()), [0, 0], 'out of the tail');
    assert.deepStrictEqual(count(b.all()), [1, 1]);
});

test('tail() reads only the end of a big file and drops the line it cut into', () => {
    const dir = tmp(), f = path.join(dir, 'big.log');
    const rows = []; for (let i = 0; i < 5000; i++) rows.push('line ' + i + ' ' + 'x'.repeat(40));
    fs.writeFileSync(f, rows.join('\n') + '\n');
    const t = tail(f, 4096);
    assert.ok(t.length <= 4096 && /^line \d+ x+\n/.test(t), 'starts on a whole line');
    assert.ok(/line 4999 x+\n$/.test(t));
    assert.strictEqual(tail(path.join(dir, 'none.log'), 4096), '');
});

test('page(): rows a page, long lines wrapped and indented, pages counted from 1, past the last is the last', () => {
    const lines = ['a'.repeat(250), 'b', 'c', 'd'];
    const p1 = page(lines, 1, 3, 100);
    assert.deepStrictEqual(p1.rows, ['a'.repeat(100), '  ' + 'a'.repeat(98), '  ' + 'a'.repeat(52)]);
    assert.strictEqual(p1.pages, 2);
    assert.deepStrictEqual(page(lines, 2, 3, 100).rows, ['b', 'c', 'd']);
    assert.deepStrictEqual(page(lines, 9, 3, 100), { rows: ['b', 'c', 'd'], page: 2, pages: 2 });
    assert.deepStrictEqual(page([], 1, 13, 100), { rows: [], page: 1, pages: 1 });
});

run('logbook.test.js').then((n) => process.exit(n ? 1 : 0));
