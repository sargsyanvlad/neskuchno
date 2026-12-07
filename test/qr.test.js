'use strict';
// The log as QR codes (0.9.8): the encoder (shared/nsk_qr.js) against an independent one's matrices and the standard's fixed values; the
// export (shared/nsk_logqr.js) round trip, its limits, and the Log view's screen on the kit's canvas.
const assert = require('assert');
const crypto = require('crypto');
const { test, run } = require('./harness');
const QR = require('../shared/nsk_qr');
const LogQR = require('../shared/nsk_logqr');
const { Canvas } = require('../kit/runtime/canvas');

const rowsOf = (q) => { const r = []; for (let y = 0; y < q.size; y++) { let s = ''; for (let x = 0; x < q.size; x++) s += q.get(x, y); r.push(s); } return r; };
const sha = (q) => crypto.createHash('sha256').update(rowsOf(q).join('\n')).digest('hex');

test('the encoder: the same matrices as an independent encoder (segno 1.6.6, mask given; every version and level checked on the bench)', () => {
    // sha-256 of the rows ('0' light, '1' dark, a line each), as segno made them for the same text, version, level and mask
    const golden = [
        ['HELLO WORLD', 1, 'M', 2, '20a31645fff40fd6d0acd4dd9a52d2b3967b0f7093f822bd8fc34d75d0ca388c'],
        ['NSK1:TPOS1J:1:16:ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', 7, 'Q', 5, '80687400a4aa4cc21ff822957a03556337bdd3ac1cd3254b12e85c0a576c44af'],
        ['0123456789'.repeat(100) + 'AB', 26, 'M', 6, '06258647e2935ee07f92b62c9287761384e929a056163859ceabaa27cdfc0e93'],
        ['NESKUCHNO '.repeat(30) + 'X', 15, 'H', 0, '268420f09da24351ea3eb2e5ff226a5619c278099c0e94834b47608e4d33ae07'],
        ['LOG:'.repeat(300) + 'Z', 40, 'L', 7, '4c5d43f759743cf09a9f6ca440b056a0550b06f35b6d4f2a727a9b2b216a39ac'],
    ];
    golden.forEach((g) => {
        const q = QR.encode(g[0], { version: g[1], ecl: g[2], mask: g[3] });
        assert.strictEqual(q.size, g[1] * 4 + 17);
        assert.strictEqual(sha(q), g[4], 'version ' + g[1] + ' ' + g[2] + ' mask ' + g[3]);
    });
});

test('the encoder: the standard\'s format and version bits, alignment centres and capacities', () => {
    // format bits for mask 0 of each level (ISO/IEC 18004 table C.1)
    assert.strictEqual(QR.formatBits(1, 0), 0x77c4, 'L');
    assert.strictEqual(QR.formatBits(0, 0), 0x5412, 'M');
    assert.strictEqual(QR.formatBits(3, 0), 0x355f, 'Q');
    assert.strictEqual(QR.formatBits(2, 0), 0x1689, 'H');
    // version 7's version bits (000111 110010010100) in the top right block, read back from a matrix
    const q = QR.encode('A', { version: 7, ecl: 'L', mask: 0 });
    let bits = 0;
    for (let i = 17; i >= 0; i--) bits = (bits << 1) | q.get(q.size - 11 + (i % 3), Math.floor(i / 3));
    assert.strictEqual(bits, 0x07c94);
    assert.deepStrictEqual(QR.alignmentPositions(1), []);
    assert.deepStrictEqual(QR.alignmentPositions(2), [6, 18]);
    assert.deepStrictEqual(QR.alignmentPositions(7), [6, 22, 38]);
    assert.deepStrictEqual(QR.alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
    assert.deepStrictEqual(QR.alignmentPositions(40), [6, 30, 58, 86, 114, 142, 170]);
    // alphanumeric capacities (the standard's table 7)
    assert.strictEqual(QR.alnumCapacity(1, 'M'), 20);
    assert.strictEqual(QR.alnumCapacity(10, 'H'), 174);
    assert.strictEqual(QR.alnumCapacity(26, 'M'), 1542);
    assert.strictEqual(QR.alnumCapacity(40, 'L'), 4296);
    // the smallest version that fits is taken; too much is an error, not a cut
    assert.strictEqual(QR.encode('HELLO WORLD', { ecl: 'M' }).version, 1);
    assert.strictEqual(QR.encode('A'.repeat(21), { ecl: 'M' }).version, 2);
    assert.throws(() => QR.encode('A'.repeat(1543), { version: 26, ecl: 'M' }), /do not fit/);
    assert.throws(() => QR.encode('lower case', { mode: 'alnum' }), /not alphanumeric/);
});

test('the encoder: with no mask given the lowest penalty is taken and the format bits name it', () => {
    const q = QR.encode('NSK1:ABC:1:1:' + 'QWERTY234567'.repeat(40), { ecl: 'M' });
    // the format bits next to the top left finder, unmasked, give the level and the mask
    let f = 0;
    const at = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    at.forEach((p, i) => { f |= q.get(p[0], p[1]) << i; });
    f ^= 0x5412;
    assert.strictEqual(f >>> 13, 0, 'level M');
    assert.strictEqual((f >>> 10) & 7, q.mask, 'the mask in the format bits');
});

const LOG = (() => {
    const out = [];
    let t = Date.UTC(2026, 11, 7, 17, 46, 30);
    const kinds = ['INFO health: on, mode M, 14 layers + 48 text, rpm 660  speed 0  oil 57 C  drive mode COMFORT | turn box no row', 'INFO click BTN_LOG',
        'INFO KOMBI slots shown: 0x200: 0x1000351 class 0 map 1, 0x203: 0x10004f8 class 0 map 1', 'WARN layer isrev waiting (target not shown)',
        'INFO now playing (first value): {"title":"Вальс","artist":"ANDRO, Rakhim"}'];
    for (let i = 0; i < 900; i++) { out.push(new Date(t).toISOString() + ' ' + kinds[(i * 7 + (i >> 2)) % kinds.length] + ' #' + i); t -= 1300; }
    return out;
})();

test('the export: every code fits version 26 at M in the alphanumeric set, stands alone and gives its lines back in order (UTF-8 too)', () => {
    const e = LogQR.exportLog(LOG, { now: Date.UTC(2026, 11, 7, 17, 46, 31) });
    assert.ok(e.codes.length > 1);
    assert.strictEqual(e.lines, LOG.length);
    assert.strictEqual(e.left, 0);
    let back = [];
    e.codes.forEach((c, i) => {
        assert.ok(QR.isAlnum(c), 'alphanumeric');
        assert.ok(c.length <= QR.alnumCapacity(LogQR.VERSION, LogQR.ECL), 'fits: ' + c.length);
        const r = LogQR.readCode(c);
        assert.strictEqual(r.id, e.id);
        assert.strictEqual(r.n, i + 1);
        assert.strictEqual(r.of, e.codes.length);
        assert.strictEqual(r.lines.length, e.counts[i]);
        back = back.concat(r.lines);
    });
    assert.deepStrictEqual(back, LOG, 'all the lines, newest first');
    assert.strictEqual(LogQR.codeOf(e.codes[0]).version, LogQR.VERSION);
    assert.strictEqual(LogQR.readCode('NOT OURS'), null);
});

test('the export: a line too long for a code alone is cut and marked; past the limit older lines are left out and counted', () => {
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed >>> 8; };
    const long = '2026-12-07T17:46:31.000Z ERROR ' + Array.from({ length: 4000 }, () => String.fromCharCode(33 + (rnd() % 90))).join('');     // hardly compressible
    const e = LogQR.exportLog([long, 'short'], { now: 0 });
    assert.strictEqual(e.codes.length, 2);
    const first = LogQR.readCode(e.codes[0]).lines[0];
    assert.ok(/ \[cut\]$/.test(first) && first.length < long.length && long.indexOf(first.slice(0, -6)) === 0, 'cut from the end');
    assert.deepStrictEqual(LogQR.readCode(e.codes[1]).lines, ['short']);
    const few = LogQR.exportLog(LOG, { now: 0, maxCodes: 2 });
    assert.strictEqual(few.codes.length, 2);
    assert.strictEqual(few.lines + few.left, LOG.length);
    assert.ok(few.left > 0);
    assert.strictEqual(LogQR.base32(LogQR.unbase32('MZXW6YTBOI')), 'MZXW6YTBOI');
    assert.strictEqual(LogQR.base32(Buffer.from('foobar')), 'MZXW6YTBOI');     // RFC 4648's test vector, without its padding
});

test('the Log view: two codes a screen on the right, module by module as encoded, in a quiet zone; the left column stays clear of them', () => {
    const e = LogQR.exportLog(LOG, { now: 0 });
    e.src = LOG;
    const cv = new Canvas(1600, 520);
    cv.clear('#05070b');
    const cache = {};
    LogQR.drawScreen(cv, e, 1, cache);
    const px = (x, y) => cv.d[(y * 1600 + x) * 4];
    const x0 = 1600 - 2 * LogQR.QR_SIDE - 2;
    assert.ok(x0 >= 560, 'room for the left column: ' + x0);
    [0, 1].forEach((k) => {
        const q = cache[k], ox = x0 + k * LogQR.QR_SIDE, oy = 2;
        assert.ok(q && ox + LogQR.QR_SIDE <= 1600 && oy + LogQR.QR_SIDE <= 520, 'inside the page');
        for (let i = 0; i < 4 * 4; i++) assert.strictEqual(px(ox + i, oy + 60), 255, 'quiet zone');
        for (let y = 0; y < q.size; y += 3) {
            for (let x = 0; x < q.size; x += 5) assert.strictEqual(px(ox + (4 + x) * 4 + 2, oy + (4 + y) * 4 + 2), q.get(x, y) ? 0 : 255, 'module ' + x + ',' + y);
        }
    });
    // nothing of the left column reaches the codes
    for (let y = 0; y < 520; y += 2) for (let x = x0 - 12; x < x0; x++) assert.strictEqual(px(x, y), 5, 'clear at ' + x + ',' + y);
    assert.strictEqual(LogQR.screens(e), Math.ceil(e.codes.length / 2));
    const lastCv = new Canvas(1600, 520);
    LogQR.drawScreen(lastCv, e, LogQR.screens(e), cache);
    assert.ok(Object.keys(cache).length >= 3, 'the codes are made once and kept');
    LogQR.drawScreen(new Canvas(1600, 520), { codes: [], counts: [], src: [] }, 1, {});
});

run('qr.test.js').then((n) => process.exit(n ? 1 : 0));
