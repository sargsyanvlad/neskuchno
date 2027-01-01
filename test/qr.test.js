'use strict';
// The log as QR codes (0.9.8): the encoder (shared/nsk_qr.js) against an independent one's matrices and the standard's fixed values; the
// export (shared/nsk_logqr.js) round trip, its limits, and the Log view's screens on the kit's canvas (0.9.9: the key lines, and nothing
// drawn outside the part of the page the car shows).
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

test('the export: every code fits the export version (23 at M since 0.9.9; 26 in 0.9.8) in the alphanumeric set, stands alone and gives its lines back in order (UTF-8 too)', () => {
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

// what of the 1600 x 520 page the car shows (kit/runtime/display.js FULL.src): the rest is under the header or past the screen's edge
const SHOWN = { x: 12, y: 38, w: 1576, h: 482 };
const BG = 5;          // '#05070b'
function outside(cv) {
    const bad = [];
    for (let y = 0; y < 520; y++) {
        for (let x = 0; x < 1600; x++) {
            const inside = x >= SHOWN.x && x < SHOWN.x + SHOWN.w && y >= SHOWN.y && y < SHOWN.y + SHOWN.h;
            if (!inside && cv.d[(y * 1600 + x) * 4] !== BG && bad.length < 5) bad.push(x + ',' + y);
        }
    }
    return bad;
}

test('the Log view: two codes a screen on the right, module by module as encoded, in a quiet zone, inside the part the car shows', () => {
    assert.deepStrictEqual(LogQR.SHOWN, SHOWN, 'the kit\'s full layout');
    const e = LogQR.exportLog(LOG, { now: 0 });
    e.src = LOG;
    const cv = new Canvas(1600, 520);
    cv.clear('#05070b');
    const cache = {};
    LogQR.drawScreen(cv, e, 1, cache);
    const px = (x, y) => cv.d[(y * 1600 + x) * 4];
    const x0 = LogQR.QR_X, y0 = LogQR.QR_Y;
    assert.ok(x0 >= 560, 'room for the left column: ' + x0);
    assert.ok(y0 >= SHOWN.y && y0 + LogQR.QR_SIDE <= SHOWN.y + SHOWN.h && x0 + 2 * LogQR.QR_SIDE <= SHOWN.x + SHOWN.w, 'the codes inside the part shown');
    [0, 1].forEach((k) => {
        const q = cache[k], ox = x0 + k * LogQR.QR_SIDE;
        assert.ok(q && q.size === LogQR.VERSION * 4 + 17, 'version ' + LogQR.VERSION);
        for (let i = 0; i < 4 * 4; i++) { assert.strictEqual(px(ox + i, y0 + 60), 255, 'quiet zone left'); assert.strictEqual(px(ox + 60, y0 + i), 255, 'quiet zone top'); }
        for (let y = 0; y < q.size; y += 3) {
            for (let x = 0; x < q.size; x += 5) assert.strictEqual(px(ox + (4 + x) * 4 + 2, y0 + (4 + y) * 4 + 2), q.get(x, y) ? 0 : 255, 'module ' + x + ',' + y);
        }
    });
    // nothing of the left column reaches the codes; nothing outside the part shown
    for (let y = 0; y < 520; y += 2) for (let x = x0 - 12; x < x0; x++) assert.strictEqual(px(x, y), BG, 'clear at ' + x + ',' + y);
    assert.deepStrictEqual(outside(cv), [], 'drawn outside the part the car shows');
    assert.strictEqual(LogQR.screens(e), Math.ceil(e.codes.length / 2));
    const lastCv = new Canvas(1600, 520);
    lastCv.clear('#05070b');
    LogQR.drawScreen(lastCv, e, LogQR.screens(e), cache);
    assert.deepStrictEqual(outside(lastCv), [], 'the last screen too');
    assert.ok(Object.keys(cache).length >= 3, 'the codes are made once and kept');
    LogQR.drawScreen(new Canvas(1600, 520), { codes: [], counts: [], src: [] }, 1, {});
});

const at = (s, msg, lvl) => '2026-12-07T' + s + '.123Z ' + (lvl || 'INFO') + ' ' + msg;
const SLOTS = 'KOMBI slots shown: 0x101: 0x1000351 class 0 map 1, 0x111: 0x10003a0 class 2 map 1, 0x203: 0x10004f8 class 0 map 1, ' +
    '0x204: 0x1000208 class 1 map 2, 0x300: 0x1000222 class 0 map 1, 0x301: 0x1000223 class 0 map 1, 0x302: 0x1000224 class 0 map 1';
const KEYLOG = [
    at('18:31:00', 'log opened, version 0.9.9: health: on, mode M | turn box 0x105: 0x1000310 class 3 map 0 status 2'),
    at('18:30:56', 'CarPlay turn box (slots 0x103 / 0x105, content 0x1000310): 0x105: 0x1000310 class 3 map 0 status 2'),
    at('18:30:54', SLOTS),
    at('18:30:53', 'assist DisplayDataServer: {"ldmStatusSpeedLimit":2,"ldmSpeedLimitValue":50} -> {"limit":50}'),
    at('18:30:40', 'layer text wr6 shown'),
    at('18:30:30', 'CarPlay turn box (slots 0x103 / 0x105, content 0x1000310): no row'),
    at('18:30:20', 'target panel shown guide_disabled 0'),
    at('18:30:10', 'KOMBI slots shown: 0x101: 0x1000351 class 0 map 1, 0x203: 0x10004f8 class 0 map 1'),
    at('18:30:00', 'KOMBI slots shown: none'),
    at('18:29:57', 'FAIL-SAFE: the car is switching off', 'WARN'),
    at('18:29:00', 'CarPlay turn box (slots 0x103 / 0x105, content 0x1000310): 0x103: 0x0 class 0 map 0 status 0'),
    at('18:28:00', 'CarPlay turn box (slots 0x103 / 0x105, content 0x1000310): older, not shown'),
];

test('the key lines (0.9.9): the newest of each kind, in full, grouped; a kind not in the log is said so', () => {
    const k = LogQR.keyLines(KEYLOG);
    const by = {};
    k.forEach((g) => { by[g.name] = g.items; });
    assert.deepStrictEqual(by['CarPlay turn box'].map((i) => i.time), ['18:30:56', '18:30:30', '18:29:00'], 'the newest three, newest first');
    assert.deepStrictEqual(by['KOMBI slots shown'].map((i) => i.time), ['18:30:54', '18:30:10']);
    assert.strictEqual(by['KOMBI slots shown'][0].msg, SLOTS, 'the whole line');
    assert.strictEqual(by['cluster-render target'][0].msg, 'target panel shown guide_disabled 0');
    assert.strictEqual(by.snapshot.length, 1);
    assert.strictEqual(by['display data'].length, 1);
    // wrapped rows give the line back unchanged; none wider than asked
    const cv = new Canvas(1600, 520);
    const rows = LogQR.wrapText(cv, SLOTS, 22, 700);
    assert.ok(rows.length > 1);
    assert.strictEqual(rows.join(''), SLOTS);
    rows.forEach((r) => assert.ok(cv.textWidth(r, 22, { literal: true }) <= 700, r));
    assert.deepStrictEqual(LogQR.wrapText(cv, 'x'.repeat(300), 22, 200).join(''), 'x'.repeat(300), 'a word longer than a row is cut');
    // the screen: every key line's whole text in its rows, inside the part shown; nothing on the codes' place is needed
    cv.clear('#05070b');
    LogQR.drawKeys(cv, k, { version: '0.9.9', screens: 15 });
    const L = LogQR.keyRows(cv, k);
    assert.ok(!L.cut && L.rows.length <= LogQR.KEY_ROWS);
    const text = L.rows.map((r) => r.text).join('');
    k.forEach((g) => g.items.forEach((i) => assert.ok(text.indexOf(i.msg) >= 0, 'in full: ' + i.msg.slice(0, 40))));
    assert.deepStrictEqual(outside(cv), [], 'drawn outside the part the car shows');
    const none = LogQR.keyRows(cv, LogQR.keyLines([at('18:00:00', 'layer text wr6 shown')]));
    assert.ok(none.rows.some((r) => /^CarPlay turn box: not in the log$/.test(r.text)));
    LogQR.drawKeys(new Canvas(1600, 520), LogQR.keyLines([]), {});
});

test('the key lines: too many for the screen keep the first of each kind and say the rest is in the codes', () => {
    const long = (i) => SLOTS + ', 0x3' + i + '0: 0x1000' + i + '22 class 0 map 1'.repeat(6);
    const lines = [];
    for (let i = 0; i < 4; i++) lines.push(at('18:3' + i + ':00', 'CarPlay turn box (slots 0x103 / 0x105, content 0x1000310): ' + long(i)));
    for (let i = 0; i < 4; i++) lines.push(at('18:2' + i + ':00', long(i)));
    lines.push(at('18:10:00', 'target panel shown guide_disabled 1'));
    lines.push(at('18:09:00', 'log opened, version 0.9.9: health: ' + long(9)));
    for (let i = 0; i < 4; i++) lines.push(at('18:0' + i + ':00', 'assist DisplayDataServer: ' + long(i)));
    const cv = new Canvas(1600, 520);
    cv.clear('#05070b');
    const k = LogQR.keyLines(lines);
    const L = LogQR.keyRows(cv, k);
    assert.ok(L.cut, 'some left out');
    assert.ok(L.rows.length <= LogQR.KEY_ROWS - 1, 'a row kept for the note');
    const firsts = L.rows.filter((r) => r.time).map((r) => r.time);
    ['18:30:00', '18:20:00', '18:10:00'].forEach((t) => assert.ok(firsts.indexOf(t) >= 0, 'the newest of its kind: ' + t));
    LogQR.drawKeys(cv, k, { version: '0.9.9', screens: 3 });
    assert.deepStrictEqual(outside(cv), [], 'drawn outside the part the car shows');
});

test('the key lines (0.9.14): what the unit lacks and the route\'s lines come first, before the CarPlay turn box; 0.9.15: the kinds the unit refused', () => {
    const lines = [
        at('18:40:00', 'route: no turn for 15 s: the widgets show their pages until a turn comes'),
        at('18:39:30', 'route: asking without INCLUDE_ALONG_MAIN_ROAD: this unit\'s list does not know it; asking for INCLUDE_ACTIVE_MANEUVERS, INCLUDE_LANE_GUIDINGS, INCLUDE_DESTINATIONS'),
        at('18:39:00', 'route: reply events [intersection] first {"intersection":{"direction":"LEFT"}}'),
        at('18:38:00', 'route: a route runs (provider CAR_PLAY): asking for its turns while Neskuchno shows'),
        at('18:37:00', 'route flag guiding provider: raw "CAR_PLAY" -> CAR_PLAY'),
        at('18:36:00', 'route flag CarPlay guiding: raw false -> no'),
        at('18:35:00', 'this unit has no de.bmw.infotainment.navigation.guiding.GuidanceEventList - running without it: the route\'s next turn', 'WARN'),
    ].concat(KEYLOG);
    const k = LogQR.keyLines(lines);
    const by = {};
    k.forEach((g) => { by[g.name] = g.items; });
    assert.deepStrictEqual(by['unit lacks'].map((i) => i.time), ['18:35:00']);
    assert.deepStrictEqual(by['route flags'].map((i) => i.time), ['18:37:00', '18:36:00']);
    assert.deepStrictEqual(by.route.map((i) => i.time), ['18:40:00', '18:38:00']);
    assert.deepStrictEqual(by['route list'].map((i) => i.time), ['18:39:30', '18:39:00']);
    const cv = new Canvas(1600, 520);
    const L = LogQR.keyRows(cv, k);
    const text = L.rows.map((r) => r.text).join('');
    ['this unit has no', 'raw "CAR_PLAY"', 'a route runs (provider CAR_PLAY)', 'asking without INCLUDE_ALONG_MAIN_ROAD', 'reply events [intersection]', 'no turn for 15 s'].forEach((w) =>
        assert.ok(text.indexOf(w) >= 0, 'on the screen: ' + w));
    const none = LogQR.keyRows(cv, LogQR.keyLines([]));
    assert.deepStrictEqual(none.rows.slice(0, 4).map((r) => r.text), ['unit lacks: not in the log', 'route flags: not in the log', 'route: not in the log', 'route list: not in the log']);
});

test('a fail-safe\'s reason is a key line (0.19.1), the first of them; the end of a drive is not', () => {
    const lines = [at('18:50:00', 'FAIL-SAFE: layer isrev error: GL: link failed -> all layers dropped, factory cluster restored, staying off', 'WARN')].concat(KEYLOG);
    const k = LogQR.keyLines(lines);
    assert.deepStrictEqual(k[0].items.map((i) => i.time), ['18:50:00'], 'not 18:29:57, the car switching off');
    assert.ok(/^FAIL-SAFE: layer isrev error/.test(LogQR.keyRows(new Canvas(1600, 520), k).rows[0].text));
});

test('what was on the cluster at a fail-safe and how its layers came are key lines (0.25.1), on the first screen; no row without them', () => {
    const li = [at('21:47:56', 'at the fail-safe: look WHITE, 15 of 15 layers + 49 text made, 2100 frames, 5200 messages, panel target unavailable, the cluster\'s display up 130 s, vehicle state 10 (FAHREN) | rpm 820, speed 0'),
        at('21:47:56', 'FAIL-SAFE: the KOMBI\'s display went away under Neskuchno\'s layers (target panel unavailable) -> all layers dropped, factory cluster restored, staying off', 'WARN'),
        at('21:46:55', 'layers: all made 8.5 s after the first'), at('21:46:49', 'layers: the look is whole 2.8 s after the first (mode WHITE, 7 layers + 49 text)'),
        at('21:46:46', 'cluster display: up 61 s, the layers come'), at('21:46:10', 'cluster display: just up (25 s), no layer until it has been up 30 s')];
    const k = LogQR.keyLines(li.concat(KEYLOG)), by = {};
    k.forEach((g) => { by[g.name] = g.items.map((i) => i.time); });
    assert.deepStrictEqual(by.layers, ['21:46:55', '21:46:49', '21:46:46']);
    assert.deepStrictEqual(by['at the fail-safe'], ['21:47:56']);
    const text = (l) => LogQR.keyRows(new Canvas(1600, 520), LogQR.keyLines(l)).rows.map((r) => r.text).join('');
    ['look WHITE, 15 of 15 layers', 'display up 130 s', 'all made 8.5 s', 'whole 2.8 s', 'up 61 s'].forEach((w) => assert.ok(text(li.concat(KEYLOG)).indexOf(w) >= 0, 'on the screen: ' + w));
    assert.ok(!/cluster display|layers: |at the fail-safe/.test(text(KEYLOG)), 'quiet: no row before a first Show');
});

test('the fuel counter\'s lines are key lines (0.22.0): its raw value and its litres against the trip computer\'s; no row without them', () => {
    const li = [at('18:52:00', 'fuel counter: over 20 km 1.81 l by the counter (a step a microlitre), 1.80 l by the trip computer (+-0.23)'),
        at('18:42:00', 'fuel counter: over 10 km 0.91 l by the counter (a step a microlitre), 0.90 l by the trip computer (+-0.20)'), at('18:30:00', 'fuel counter: raw {"injectionVolumeFuelEngine":1234,"oilTemperature":138}')];
    const row = (l) => LogQR.keyLines(l).filter((k) => k.name === 'fuel counter')[0];
    assert.deepStrictEqual(row(li).items.map((i) => i.time), ['18:52:00', '18:42:00', '18:30:00']);
    const text = (l) => LogQR.keyRows(new Canvas(1600, 520), LogQR.keyLines(l.concat(KEYLOG))).rows.map((r) => r.text).join('');
    ['1.81 l by the counter', '1.80 l by the trip computer'].forEach((w) => assert.ok(text(li).indexOf(w) >= 0, 'on the screen: ' + w));
    assert.ok(text([]).indexOf('fuel counter') < 0, 'quiet: no row while the car sends none');
});

test('the smoothness lines are key lines (0.16.2): the newest two, on the first screen', () => {
    const sm = (t, n) => at(t, 'smoothness: frames ' + n + ' (longest gap 64 ms, over 50 ms 3, over 100 ms 0, longest work 4 ms) | car rpm 598 samples (usual gap 100 ms, longest 410 ms), speed 301 samples (usual gap 200 ms, longest 2000 ms) | bars run 125 / 250 ms behind');
    const k = LogQR.keyLines([sm('18:42:00', 1799), sm('18:41:00', 1798), sm('18:40:00', 1797)].concat(KEYLOG));
    const by = {};
    k.forEach((g) => { by[g.name] = g.items; });
    assert.deepStrictEqual(by.smoothness.map((i) => i.time), ['18:42:00', '18:41:00']);
    const text = LogQR.keyRows(new Canvas(1600, 520), k).rows.map((r) => r.text).join('');
    ['frames 1799', 'usual gap 100 ms', 'bars run 125 / 250 ms behind'].forEach((w) => assert.ok(text.indexOf(w) >= 0, 'on the screen: ' + w));
});

test('the automatic Show\'s lines are key lines (0.17.0): the start with the setting on, the tries, the guard; no row without them', () => {
    const lines = [
        at('07:01:30', 'automatic Show: a clean minute, the guard\'s mark cleared'),
        at('07:00:31', 'automatic Show: on (the guard watches it a minute)'),
        at('07:00:30', 'automatic Show (try 1 of 6, vehicle state 10 (FAHREN))'),
        at('07:00:20', 'Neskuchno started: state off, nothing is drawn until Show or, by the setting, until the car is ready (automatic Show)'),
    ].concat(KEYLOG);
    const k = LogQR.keyLines(lines);
    const by = {};
    k.forEach((g) => { by[g.name] = g.items; });
    assert.deepStrictEqual(by['automatic Show'].map((i) => i.time), ['07:01:30', '07:00:31', '07:00:30', '07:00:20'], 'the newest four, the start with them');
    const text = LogQR.keyRows(new Canvas(1600, 520), k).rows.map((r) => r.text).join('');
    ['try 1 of 6', 'a clean minute'].forEach((w) => assert.ok(text.indexOf(w) >= 0, 'on the screen: ' + w));
    const start = LogQR.keyLines([lines[3]]).filter((g) => g.name === 'automatic Show')[0];
    assert.strictEqual(start.items.length, 1, 'the start with the setting on');
    assert.strictEqual(LogQR.keyLines([at('07:00:20', 'Neskuchno started: state off, nothing is drawn until Show')]).filter((g) => g.name === 'automatic Show')[0].items.length, 0, 'not without the setting');
    const none = LogQR.keyRows(new Canvas(1600, 520), LogQR.keyLines(KEYLOG)).rows.map((r) => r.text).join('');
    assert.ok(none.indexOf('automatic Show') < 0, 'quiet: no row while absent');
});

run('qr.test.js').then((n) => process.exit(n ? 1 : 0));
