'use strict';
// 0.9.4, the BC button's pages: shared/nsk_bc.js (a short press, read from the left stalk's switches) and the model's pages per look.
const assert = require('assert');
const { test, run } = require('./harness');
const BcButton = require('../shared/nsk_bc');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');

const F1 = 'IndicatorSteeringColumn', F2 = 'IndicatorSteeringColumnComplete';
const st = (n) => ({ operationColumnStalks: n });

/** A button on a fake clock: b.at(ms) moves the clock, b.feed() as the car would. */
function button(startAt) {
    const clock = { t: startAt || 100000 }, presses = [], lines = [];
    const b = new BcButton({ now: () => clock.t, log: { info: (m) => lines.push(m) }, onPress: (held, field) => presses.push([held, field]) });
    b.clock = clock; b.got = presses; b.said = lines;
    b.at = (dt) => { clock.t += dt; return b; };
    return b;
}

test('stalksOf: the stalk field\'s number, in a struct (any case) or bare; 255 and anything else is no value', () => {
    const s = BcButton.stalksOf;
    assert.deepStrictEqual([0, 64, 65, '64', st(64), { OperationColumnStalks: 1 }, { operationcolumnstalks: '2' }].map(s), [0, 64, 65, 64, 64, 1, 2]);
    [255, 256, -1, 3.5, NaN, Infinity, null, undefined, {}, [], 'x', '6 4', true, { other: 64 }].forEach((v) => assert.strictEqual(s(v), null, JSON.stringify(v)));
});

test('a short press counts when BC is let go; another bit (the indicators, the main beam) is no press; 255 changes nothing', () => {
    const b = button();
    b.at(10).feed(F1, st(0));
    b.at(500).feed(F1, st(64));
    b.at(40).feed(F1, st(255));                // no value: the button stays down
    b.at(260).feed(F1, st(0));
    assert.deepStrictEqual(b.got, [[300, F1]]);
    b.at(1000).feed(F1, st(1)); b.at(300).feed(F1, st(0)); b.at(300).feed(F1, st(2)); b.at(300).feed(F1, st(0));      // indicator, main beam
    assert.strictEqual(b.got.length, 1, 'the indicators are not BC');
    b.at(1000).feed(F1, st(65)); b.at(200).feed(F1, st(1));          // BC with the indicator on
    assert.deepStrictEqual(b.got[1], [200, F1]);
    b.at(1000).feed(F1, 64); b.at(150).feed(F1, '0');                 // a bare number, a digit string
    assert.deepStrictEqual(b.got[2], [150, F1]);
    assert.strictEqual(b.presses, 3);
});

test('a long press is left to BMW; the other field\'s copy of a press and a bounce are one press', () => {
    const b = button();
    b.feed(F1, st(0)); b.feed(F2, st(0));
    b.at(1000).feed(F1, st(64)); b.feed(F2, st(64));
    b.at(BcButton.LONG_MS).feed(F1, st(0)); b.feed(F2, st(0));
    assert.strictEqual(b.got.length, 0, 'held 1 s: BMW\'s own');
    assert.strictEqual(b.longs, 2);
    assert.ok(b.said.some((l) => /a long press, left to BMW/.test(l)));
    b.at(1000).feed(F1, st(64)); b.at(5).feed(F2, st(64));
    b.at(200).feed(F1, st(0)); b.at(20).feed(F2, st(0));             // the same press from the second field, 20 ms later
    assert.deepStrictEqual(b.got, [[205, F1]]);
    b.at(60).feed(F1, st(64)); b.at(60).feed(F1, st(0));             // a bounce 120 ms after the press
    assert.strictEqual(b.got.length, 1, 'the bounce');
    b.at(400).feed(F1, st(64)); b.at(120).feed(F1, st(0));           // a second press after it
    assert.strictEqual(b.got.length, 2);
});

test('a button already held as the app starts is no press, unless it is first seen down well after the start', () => {
    let b = button();
    b.at(100).feed(F1, st(64)); b.at(200).feed(F1, st(0));
    assert.strictEqual(b.got.length, 0, 'held at the start');
    b.at(300).feed(F1, st(64)); b.at(200).feed(F1, st(0));
    assert.strictEqual(b.got.length, 1, 'the next one counts');
    b = button();
    b.at(5000).feed(F2, st(64)); b.at(250).feed(F2, st(0));          // the car sends only changes: first seen down 5 s on
    assert.deepStrictEqual(b.got, [[250, F2]]);
});

test('every raw value is logged as it changes, at most 60 lines; nothing the car sends makes it throw', () => {
    const b = button();
    b.feed(F1, st(0)); b.feed(F1, st(0));
    assert.deepStrictEqual(b.said, ['BC stalk ' + F1 + ': first value {"operationColumnStalks":0}']);
    for (let i = 0; i < 200; i++) b.at(1).feed(F2, { operationColumnStalks: i % 3, n: i });
    assert.strictEqual(b.said.length, 60);
    const bad = new BcButton({ onPress: () => { throw new Error('x'); } });
    const cyc = {}; cyc.self = cyc;
    [undefined, null, cyc, st(64), st(0), st(64), st(0)].forEach((v) => bad.feed(F1, v));       // a circular value, a throwing listener
    assert.strictEqual(new BcButton({}).presses, 0, 'defaults');
});

// ------------------------------------------------------------------------------------------------ the model's pages
const CAR = { rpm: 2100, speed: 87, coolant: 91, oil: 98, stage: 'D', gear: 6, program: 'D', driveMode: 4, dayNight: 1,
    range: 412.4, fuel: 41, cons: 9.84, consUnit: 'l/100km', tyres: { FL: 2.4, FR: 2.35, RL: null, RR: 2.5 }, pUnit: 'bar', tyreTemps: { FL: 24, FR: null, RL: 25, RR: 26 },
    tripKm: 37, tripMin: 64, avgSpeed: 51.4, speedUnit: 'km/h', title: 'Midnight City', artist: 'M83' };
const mk = (cfg, car) => { const m = new M.NskModel(atlas.meta, Object.assign({ modeSource: 'manual' }, cfg || {})); for (let i = 0; i < 80; i++) m.step(33, car || CAR); return m; };
const turn = (m, n) => { let r = null; for (let i = 0; i < (n || 1); i++) { r = m.nextPage(); m.step(33, CAR); } return r; };
const txt = (m, keys) => { const o = m.info(); return keys.map((k) => o[k].text); };
const INFO = ['lbl0', 'val0', 'unit0', 'sub0', 'lbl1', 'tFL', 'tFR', 'tRL', 'tRR', 'lbl2', 'ln2a', 'ln2b'];

test('the pages: each look\'s list, the saved text read back (anything unknown is the first page)', () => {
    // 0.9.12 (the owner, Dec 8 2026: "do it as the G05 does, the widget on the right in every look"): each look's widget on the right
    assert.deepStrictEqual(M.PAGES, { info: ['range', 'trip', 'tyres', 'media', 'off'], m: ['avg', 'trip', 'media'], id8m: ['trip', 'range', 'media', 'tyres'],
        ring: ['boost', 'trip', 'tyres', 'media'], curve: ['media', 'trip', 'range', 'tyres'], lens: ['tyres', 'media', 'trip'],
        amber: ['tyres', 'media', 'trip'], hz: ['media', 'trip', 'tyres'], pk: ['media', 'trip'] });     // 0.10.0: CURVE's widget in the middle, now playing first (the owner's picture); 0.11.0: LENS's in the row under its right dial, the tyres first (the picture); 0.12.0: AMBER's as LENS's, its own page
    Object.keys(M.PAGES).forEach((g) => assert.ok(M.PAGES[g].indexOf('media') >= 0, g + ': now playing (the owner, Dec 6 2026)'));
    assert.deepStrictEqual(M.PAGE_GROUP, { id8: 'info', m: 'm', id8m: 'id8m', ring: 'ring', curve: 'curve', lens: 'lens', amber: 'amber', hz: 'hz', pk: 'pk' });
    assert.deepStrictEqual(M.parsePages(''), { info: 'range', m: 'avg', id8m: 'trip', ring: 'boost', curve: 'media', lens: 'tyres', amber: 'tyres', hz: 'media', pk: 'media' });
    assert.deepStrictEqual(M.parsePages('info:trip m:media,id8m:range  ring:tyres curve:range lens:trip amber:media hz:tyres pk:trip'), { info: 'trip', m: 'media', id8m: 'range', ring: 'tyres', curve: 'range', lens: 'trip', amber: 'media', hz: 'tyres', pk: 'trip' });
    assert.deepStrictEqual(M.parsePages('info:fuel m:x foo:avg ring:'), M.parsePages(null));
    assert.deepStrictEqual(M.parsePages('info:main id8m:avg ring:fuel'), M.parsePages(''), '0.9.11\'s saved pages that are gone: the first page');
    assert.strictEqual(M.parsePages('id8m:tyres').id8m, 'tyres', '0.14.0: ID8 SPORT\'s tyres a page');
    const m = mk({ manualMode: 'ID8', bcPage: 'info:media ring:trip' });
    assert.strictEqual(m.pagesText(), 'info:media m:avg id8m:trip ring:trip curve:media lens:tyres amber:tyres hz:media pk:media');
    m.configure(Object.assign({}, m.cfg, { bcPage: 'm:trip' }));
    assert.strictEqual(m.pagesText(), 'info:range m:trip id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:media', 'a changed setting is read');
});

test('a press turns the shown look\'s widget to its next page and round; each look keeps its own; the dots show, then fade', () => {
    const m = mk({ manualMode: 'ID8' });
    assert.strictEqual(m._dotsA(), 0, 'no dots before a press');
    assert.deepStrictEqual(m.nextPage(), { group: 'info', index: 1, n: 5, name: 'trip' });
    assert.strictEqual(m._dotsA(), 1);
    const u = m.uniforms('info');
    assert.deepStrictEqual(u.u_pg.slice(2), [5, 1], 'five dots, the second lit');
    assert.strictEqual(u.u_i1[3], 1);
    ['tyres', 'media', 'off', 'range', 'trip'].forEach((p) => assert.strictEqual(m.nextPage().name, p));
    for (let i = 0; i < 80; i++) m.step(33, CAR);                     // 2.64 s: fading
    assert.ok(m._dotsA() > 0 && m._dotsA() < 1 && Math.round(m._dotsA() * 10) === m._dotsA() * 10, String(m._dotsA()));
    for (let i = 0; i < 20; i++) m.step(33, CAR);
    assert.strictEqual(m._dotsA(), 0);
    assert.strictEqual(m.uniforms('info').u_i1[3], 0, 'gone');
    m.configure(Object.assign({}, m.cfg, { manualMode: 'M' }));
    for (let i = 0; i < 80; i++) m.step(33, CAR);
    assert.strictEqual(m._page('m'), 'avg', 'M\'s own page');
    assert.strictEqual(m.nextPage().name, 'trip');
    m.configure(Object.assign({}, m.cfg, { manualMode: 'ID8' }));     // back: ID8 kept its page
    for (let i = 0; i < 80; i++) m.step(33, CAR);
    assert.strictEqual(m.nextPage().name, 'tyres');
    assert.strictEqual(m.pagesText(), 'info:tyres m:trip id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:media');
});

test('no pages without the text layers, the info block or the setting: each widget on its first page, whatever was saved', () => {
    const saved = 'info:trip m:media id8m:range ring:tyres curve:trip lens:media amber:trip hz:trip pk:trip';
    [{ info: false }, { bcButton: false }].forEach((c) => {
        ['ID8', 'M', 'ID8M', 'RING', 'CURVE', 'LENS', 'AMBER', 'HORIZON', 'POKER'].forEach((mode) => {
            const m = mk(Object.assign({ manualMode: mode, bcPage: saved }, c));
            assert.strictEqual(m.nextPage(), null, mode + ' ' + JSON.stringify(c));
            assert.strictEqual(m._page(m.to.key), null);
            assert.strictEqual(m.pagesText(), saved, 'kept for later');
        });
    });
    const m = mk({ manualMode: 'ID8', bcPage: saved });
    m.textLayers = false; m.step(33, CAR);
    assert.strictEqual(m.nextPage(), null, 'no text layers');
    assert.deepStrictEqual(txt(mk({ manualMode: 'ID8', bcPage: saved, bcButton: false }), ['lbl0', 'ln2a', 'val0']), ['RANGE', '412 km', ''], 'the first page: the range');
    assert.deepStrictEqual(txt(mk({ manualMode: 'RING', bcPage: saved, bcButton: false }), ['bstL', 'bstV', 'lbl2']), ['BOOST', '\u2014', 'PRESS BAR'], 'WHITE RING: boost (not sent here: a dash)');
});

test('ID8\'s card on the right (0.9.12): the range, the trip in four rows, the tyres round the car, now playing, nothing; dashes for what is not sent', () => {
    const m = mk({ manualMode: 'ID8' });
    // (0.17.0: val0 and unit0 are the route card's: the range and the fuel in ln2a and ln2b, the trip's units in wr0..wr3 (the M font), the
    // tyres' front temperatures in lbl0 and lbl2)
    assert.deepStrictEqual(txt(m, INFO), ['RANGE', '', '', 'Ø 9.8 l/100km', '', '', '', '', '', '', '412 km', '41 l'], 'the range, the fuel, the consumption');
    assert.deepStrictEqual(txt(m, ['wr0', 'wr1', 'wr2', 'wr3']), ['', '', '', '']);
    assert.strictEqual(m.uniforms('info').u_ik[3], 0, 'no car on the range');
    turn(m);
    assert.deepStrictEqual(txt(m, INFO), ['TRIP', '', '', 'Ø CONS.', 'TIME', '37', '1:04', '51', '9.8', 'Ø SPEED', '', '']);
    assert.deepStrictEqual(txt(m, ['wr0', 'wr1', 'wr2', 'wr3']), ['km', 'h', 'km/h', 'l/100km'], 'the units');
    assert.strictEqual(m.uniforms('info').u_ik[3], 0, 'no car on the trip');
    turn(m);
    assert.deepStrictEqual(txt(m, INFO), ['24°C', '', '', '', 'TYRES · BAR', '2.4', '2.4', '—', '2.5', '—°C', '25°C', '26°C']);
    assert.deepStrictEqual(txt(m, ['wr0', 'wr1', 'wr2', 'wr3']), ['', '', '', '']);
    const ik = m.uniforms('info').u_ik;
    assert.ok(ik[3] === 1 && Math.abs(ik[2] - 0.44 * 1.15) < 1e-9, 'the car in the card (1.15 times) ' + ik);
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl2', 'ln2a', 'ln2b']), ['NOW PLAYING', 'Midnight City', 'M83']);
    turn(m);
    assert.ok(txt(m, INFO).every((s) => s === ''), 'off: nothing');
    for (let i = 0; i < 120; i++) m.step(33, CAR);
    assert.deepStrictEqual(m.rect('info').slice(2), [1, 1], 'off, the dots gone: a 1 px layer');
    assert.strictEqual(m.uniforms('info').u_i1[1], 0);
    const none = Object.assign({}, CAR, { tripKm: null, tripMin: null, avgSpeed: null, cons: null, title: null, artist: null, tyreTemps: null });
    const d = mk({ manualMode: 'ID8', bcPage: 'info:trip' }, none);
    assert.deepStrictEqual(txt(d, ['tFL', 'tFR', 'tRL', 'tRR']), ['—', '—', '—', '—']);
    assert.deepStrictEqual(txt(mk({ manualMode: 'ID8', bcPage: 'info:media' }, none), ['ln2a', 'ln2b']), ['—', ''], 'nothing plays: a dash');
});

test('M\'s right wing: the averages over their bars, the trip, now playing; the bars and their scales only on the averages', () => {
    const m = mk({ manualMode: 'M' });
    const bars = () => { const u = m.uniforms('mgauge'); return [u.u_r0[0], u.u_r1[0]]; };
    assert.ok(bars().every((x) => x < 1920), 'avg: the bars');
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl0', 'val0', 'lbl2', 'ln2a', 'ln2b']), ['TRIP', '37 km', 'TIME', '1:04 h', '']);
    assert.deepStrictEqual(bars(), [4000, 4000], 'off the panel');
    const sc = m.info();
    ['sn1', 'sn3', 'sn5', 'rn1', 'rn3', 'rn5'].forEach((k) => assert.strictEqual(sc[k].text, '', k));
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl0', 'val0', 'lbl2', 'ln2a', 'ln2b']), ['NOW PLAYING', '', '', 'Midnight City', 'M83']);
    assert.strictEqual(m.info().tFL.text, '2.4', 'the left wing\'s tyres stay');
    turn(m);
    assert.ok(bars().every((x) => x < 1920), 'back');
});

test('ID8 SPORT (0.14.0): the widget in the plate: the trip, the range, now playing, the tyres round the car (it shows on that page only)', () => {
    const m = mk({ manualMode: 'ID8M' });
    const on = () => { const u = m.uniforms('isport'); return [u.u_ia[1], u.u_ic[3]]; };
    const tyres = () => txt(m, ['tFL', 'tFR', 'tRL', 'tRR', 'wr0', 'lbl1']);
    const T = ['2.4', '2.4', '—', '2.5', '24°C', 'TYRES · BAR'];       // 0.10.2: the unit in one label over the car (0.14.0: the widget's title)
    const none = ['', '', '', '', ''];
    assert.deepStrictEqual(on(), [1, 0], 'the car not on the trip\'s page');
    assert.deepStrictEqual(tyres().slice(0, 5), none);
    assert.deepStrictEqual(txt(m, ['lbl1', 'val0', 'ln2a', 'ln2b']), ['TRIP', '37 km', '1:04 h  ·  Ø 51 km/h', 'Ø 9.8 l/100km']);
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl1', 'val0', 'ln2a', 'ln2b']), ['RANGE', '412 km', 'FUEL  41 l', 'Ø 9.8 l/100km']);
    assert.deepStrictEqual([on(), tyres().slice(0, 5)], [[1, 0], none]);
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl1', 'val0', 'ln2a', 'ln2b']), ['NOW PLAYING', '', 'Midnight City', 'M83']);
    assert.deepStrictEqual([on(), tyres().slice(0, 5)], [[1, 0], none]);
    turn(m);
    assert.deepStrictEqual([on(), tyres(), txt(m, ['val0', 'ln2a', 'ln2b'])], [[1, 1], T, ['', '', '']], 'the tyres\' page: the car, the pressures, their temperatures');
    turn(m);
    assert.strictEqual(txt(m, ['lbl1'])[0], 'TRIP', 'round');
    const off = mk({ manualMode: 'ID8M', info: false }), oi = off.info();
    assert.deepStrictEqual(['lbl1', 'val0', 'tFL', 'wr0'].map((k) => oi[k].color[3]), [0, 0, 0, 0], 'no info block: no widget, no tyres');
    assert.strictEqual(off.uniforms('isport').u_ia[1], 0, 'nor the car');
});

test('WHITE RING (0.9.12): fuel and the range on the left always; the right dial the widget: boost, the trip, the tyres round a small car, now playing', () => {
    const m = mk({ manualMode: 'RING' });
    const w = () => { const u = m.uniforms('wring'); return [u.u_wa[3], u.u_wd[3]]; };
    const left = () => txt(m, ['val0', 'tRL', 'lbl1', 'tRR']);
    const L = ['49%', '412 km', 'E', 'F'];
    assert.ok(w()[0] >= 0 && w()[0] <= 1 && w()[1] === -1, 'fuel, and boost\'s scale (no value sent here: an empty track)');
    assert.deepStrictEqual(left(), L);
    assert.deepStrictEqual(txt(m, ['bstL', 'bstV', 'tFL', 'tFR', 'unit0', 'lbl2']), ['BOOST', '\u2014', '-1.0', '0', '1.0', 'PRESS BAR']);
    assert.deepStrictEqual(m.uniforms('info').u_pg.slice(2), [4, 0], 'its dots, always there (boost\'s five went)');
    turn(m);
    assert.strictEqual(w()[1], -2, 'no boost scale');
    assert.ok(w()[0] >= 0, 'the fuel scale stays');
    assert.deepStrictEqual(txt(m, ['tFL', 'bstV', 'sub0', 'lbl2', 'bstL']), ['TRIP KM', '37', '1:04 h  ·  Ø 51 km/h', 'Ø 9.8 l/100km', '']);
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl2', 'tFL', 'tFR', 'unit0', 'sub0']), ['TYRES · BAR', '2.4', '2.4', '—', '2.5']);
    assert.strictEqual(m.uniforms('info').u_ik[3], 1, 'the car in the dial');
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl2', 'sub0', 'unit0']), ['NOW PLAYING', 'Midnight City', 'M83']);
    assert.strictEqual(m.uniforms('info').u_io[3], 1, 'the ring under them');
    assert.deepStrictEqual(left().concat(txt(m, ['mCoolL', 'mOilL'])), L.concat(['H', 'C']), 'the other dials\' words stay (0.17.0: H and C in the M font)');
    turn(m);
    assert.strictEqual(w()[1], -1, 'boost again');
});

test('LENS (0.11.0; 0.12.2: in the right dial over the gear): the tyres round the four wheels, each temperature under its pressure, now playing (its label, the song over its singer), the trip; the range and the coolant in the row always', () => {
    const m = mk({ manualMode: 'LENS' });
    const W = ['tFL', 'tFR', 'tRL', 'tRR', 'lbl2', 'ln2a', 'ln2b', 'val0', 'unit0'];
    const shown = () => { const o = m.info(); return W.map((k) => (o[k].color[3] > 0 && o[k].text ? o[k].text : null)); };
    assert.deepStrictEqual(shown(), ['2.4', '2.4', '\u2014', '2.5', 'TYRES \u00b7 BAR', '25\u00b0C', '26\u00b0C', '24\u00b0C', '\u2014\u00b0C'], 'the tyres first, as the picture, each temperature under its pressure');
    assert.strictEqual(m.uniforms('info').u_ik[3], 1, 'the wheels between them');
    assert.deepStrictEqual(m.uniforms('info').u_pg.slice(2), [3, 0], 'three pages');
    const sl = (k) => m.slots().filter((x) => x.key === k)[0], gear = m.slots().filter((x) => x.key === 'mGear')[0];
    assert.ok(sl('tFR').x > 1300 && sl('tFR').y + sl('tFR').h < gear.y, 'in the right dial, over the gear');
    turn(m);
    assert.deepStrictEqual(shown(), [null, null, null, null, 'NOW PLAYING', 'Midnight City', 'M83', null, null], 'the song over its singer, under its label');
    assert.deepStrictEqual(txt(mk({ manualMode: 'LENS', bcPage: 'lens:media' }, Object.assign({}, CAR, { title: null, artist: null })), ['lbl2', 'ln2a', 'ln2b']), ['NOW PLAYING', '\u2014', ''], 'nothing plays: a dash');
    assert.strictEqual(m.uniforms('info').u_ik[3], 0, 'no wheels');
    turn(m);
    assert.deepStrictEqual(shown(), [null, null, null, null, 'TRIP', '1:04 h  \u00b7  \u00d8 51 km/h', '\u00d8 9.8 l/100km', '37 km', null]);
    turn(m);
    assert.strictEqual(m._page('lens'), 'tyres', 'round');
    const row = m.info();
    assert.ok(row.mOilV.color[3] > 0 && row.mCoolV.color[3] > 0, 'the range and the coolant stay in the row');
    const none = mk({ manualMode: 'LENS' }, Object.assign({}, CAR, { range: null, coolant: null }));
    assert.deepStrictEqual(['mOilV', 'mCoolV'].map((k) => none.info()[k].text), ['\u2014', '\u2014'], 'dashes, never a last value');
});

test('the info text layers hold the same glyph count in every look and page (a text layer keeps the count it was made with)', () => {
    M.MODES.forEach((mode) => {
        const m = mk({ manualMode: mode });
        const g = M.PAGE_GROUP[m.to.key];
        M.PAGES[g].forEach(() => {
            m.slots().filter((sl) => M.KEY_MAX[sl.key] !== undefined).forEach((sl) => assert.strictEqual(sl.max, M.KEY_MAX[sl.key], mode + ' ' + m._page(m.to.key) + ' ' + sl.key));
            const keys = m.slots().map((sl) => sl.key);
            assert.deepStrictEqual(keys.slice(0, 12), INFO, mode + ': the twelve keys first, in order');
            turn(m);
        });
    });
});

run('bc.test.js').then((n) => process.exit(n ? 1 : 0));
