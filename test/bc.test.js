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
    // 0.17.3 (the owner: "our data and the factory cluster's are shown twice: remove them"): no range page (BMW's strip shows the range); HORIZON's
    // trip on its left (no page)
    // 0.23.0 (the owner, Dec 28 2026: "apply these widgets to every look"): M's four pages in every look, in M's order from the look's own first page
    // (HORIZON's trip always on its left, POKER's tyres always in its row: no page of theirs)
    assert.deepStrictEqual(M.PAGES, { info: ['trip', 'media', 'cons', 'tyres', 'off'], m: ['trip', 'media', 'cons', 'tyres'], id8m: ['tyres', 'trip', 'media', 'cons'],      // (0.20.0: ID8 SPORT's tyres first, as its picture)
        curve: ['media', 'cons', 'tyres', 'trip'],
        amber: ['tyres', 'trip', 'media', 'cons'], hz: ['media', 'cons', 'tyres'], pk: ['gauges', 'trip', 'media', 'cons'], wd: ['tyres', 'trip', 'media', 'cons'] });     // 0.10.0: CURVE's widget in the middle, now playing first (the owner's picture); 0.12.0: AMBER's in its right dial, the tyres first (the picture); 0.19.2: LENS's went with it; 0.19.3: WHITE RING's too; 0.25.0: WHITE's between its dials, the car with its tyres first (its photos)
    // 0.22.0 (the owner, Dec 28 2026: "too much information in M's widgets, make the music a widget of its own, add the current consumption")
    Object.keys(M.PAGES).forEach((g) => ['media', 'cons'].forEach((p) => assert.ok(M.PAGES[g].indexOf(p) >= 0, g + ': ' + p + ' (the owner, Dec 6 and Dec 28 2026)')));
    Object.keys(M.PAGES).forEach((g) => { if (M.ROUTE_KEYS[g].indexOf(M.SONG2[g]) >= 0) assert.fail(g + ': a long title\'s second line in a key of the route card'); });
    assert.deepStrictEqual(M.PAGE_GROUP, { id8: 'info', m: 'm', id8m: 'id8m', curve: 'curve', amber: 'amber', hz: 'hz', pk: 'pk', wd: 'wd' });
    assert.deepStrictEqual(M.parsePages(''), { info: 'trip', m: 'trip', id8m: 'tyres', curve: 'media', amber: 'tyres', hz: 'media', pk: 'gauges', wd: 'tyres' });
    assert.deepStrictEqual(M.parsePages('info:tyres m:tyres,id8m:media  curve:tyres amber:media hz:tyres pk:trip wd:media'), { info: 'tyres', m: 'tyres', id8m: 'media', curve: 'tyres', amber: 'media', hz: 'tyres', pk: 'trip', wd: 'media' });
    assert.deepStrictEqual(M.parsePages('info:range id8m:range curve:range hz:trip'), M.parsePages(''), '0.17.3: a saved range page (and HORIZON\'s trip page): the first page');
    assert.deepStrictEqual(M.parsePages('lens:trip amber:trip'), Object.assign(M.parsePages(''), { amber: 'trip' }), '0.19.2: a saved page of LENS, which went, is dropped');
    assert.deepStrictEqual(M.parsePages('ring:tyres pk:trip'), Object.assign(M.parsePages(''), { pk: 'trip' }), '0.19.3: a saved page of WHITE RING, which went, is dropped');
    assert.deepStrictEqual(M.parsePages('info:fuel m:x foo:avg curve:'), M.parsePages(null));
    assert.deepStrictEqual(M.parsePages('info:main id8m:avg'), M.parsePages(''), '0.9.11\'s saved pages that are gone: the first page');
    assert.strictEqual(M.parsePages('m:avg').m, 'trip', '0.21.0: M\'s averages page went: the trip');
    ['media', 'cons', 'tyres'].forEach((x) => assert.strictEqual(M.parsePages('m:' + x).m, x));
    assert.strictEqual(M.parsePages('id8m:trip').id8m, 'trip', '0.20.0: a saved page of ID8 SPORT stays');
    const m = mk({ manualMode: 'ID8', bcPage: 'info:media curve:trip' });
    assert.strictEqual(m.pagesText(), 'info:media m:trip id8m:tyres curve:trip amber:tyres hz:media pk:gauges wd:tyres');
    m.configure(Object.assign({}, m.cfg, { bcPage: 'm:tyres' }));
    assert.strictEqual(m.pagesText(), 'info:trip m:tyres id8m:tyres curve:media amber:tyres hz:media pk:gauges wd:tyres', 'a changed setting is read');
});

test('a press turns the shown look\'s widget to its next page and round; each look keeps its own; the dots show, then fade', () => {
    const m = mk({ manualMode: 'ID8' });
    assert.strictEqual(m._dotsA(), 0, 'no dots before a press');
    assert.deepStrictEqual(m.nextPage(), { group: 'info', index: 1, n: 5, name: 'media' });
    assert.strictEqual(m._dotsA(), 1);
    const u = m.uniforms('info');
    assert.deepStrictEqual(u.u_pg.slice(2), [5, 1], 'five dots, the second lit');
    assert.strictEqual(u.u_i1[3], 1);
    ['cons', 'tyres', 'off', 'trip', 'media'].forEach((p) => assert.strictEqual(m.nextPage().name, p));
    for (let i = 0; i < 80; i++) m.step(33, CAR);                     // 2.64 s: fading
    assert.ok(m._dotsA() > 0 && m._dotsA() < 1 && Math.round(m._dotsA() * 10) === m._dotsA() * 10, String(m._dotsA()));
    for (let i = 0; i < 20; i++) m.step(33, CAR);
    assert.strictEqual(m._dotsA(), 0);
    assert.strictEqual(m.uniforms('info').u_i1[3], 0, 'gone');
    m.configure(Object.assign({}, m.cfg, { manualMode: 'M' }));
    for (let i = 0; i < 80; i++) m.step(33, CAR);
    assert.strictEqual(m._page('m'), 'trip', 'M\'s own page');
    assert.strictEqual(m.nextPage().name, 'media');
    m.configure(Object.assign({}, m.cfg, { manualMode: 'ID8' }));     // back: ID8 kept its page
    for (let i = 0; i < 80; i++) m.step(33, CAR);
    assert.strictEqual(m.nextPage().name, 'cons');
    assert.strictEqual(m.pagesText(), 'info:cons m:media id8m:tyres curve:media amber:tyres hz:media pk:gauges wd:tyres');
});

test('no pages without the text layers, the info block or the setting: each widget on its first page, whatever was saved', () => {
    const saved = 'info:tyres m:tyres id8m:media curve:trip amber:trip hz:tyres pk:trip wd:tyres';
    [{ info: false }, { bcButton: false }].forEach((c) => {
        ['ID8', 'M', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE'].forEach((mode) => {
            const m = mk(Object.assign({ manualMode: mode, bcPage: saved }, c));
            assert.strictEqual(m.nextPage(), null, mode + ' ' + JSON.stringify(c));
            assert.strictEqual(m._page(m.to.key), null);
            assert.strictEqual(m.pagesText(), saved, 'kept for later');
        });
    });
    const m = mk({ manualMode: 'ID8', bcPage: saved });
    m.textLayers = false; m.step(33, CAR);
    assert.strictEqual(m.nextPage(), null, 'no text layers');
    assert.deepStrictEqual(txt(mk({ manualMode: 'ID8', bcPage: saved, bcButton: false }), ['lbl0', 'tFL', 'val0']), ['TRIP', '37', ''], 'the first page: the trip (the range until 0.17.3)');
});

test('ID8\'s card on the right (0.9.12): the trip in three rows, now playing, the consumption now (0.23.0), the tyres round the car, nothing (0.17.3: the range page went); dashes for what is not sent', () => {
    const m = mk({ manualMode: 'ID8' }, Object.assign({}, CAR, { flow: 11.2 }));
    // (0.17.0: val0 and unit0 are the route card's: the trip's units in wr0..wr3 (the M font), the tyres' front temperatures in lbl0 and lbl2)
    assert.deepStrictEqual(txt(m, INFO), ['TRIP', '', '', '', 'TIME', '37', '1:04', '51', '', 'Ø SPEED', '', ''], 'the average consumption on its own page');
    assert.deepStrictEqual(txt(m, ['wr0', 'wr1', 'wr2', 'wr3']), ['km', 'h', 'km/h', ''], 'the units');
    assert.strictEqual(m.uniforms('info').u_ik[3], 0, 'no car on the trip');
    turn(m);
    assert.deepStrictEqual(txt(m, INFO), ['', '', '', '', '', '', '', '', '', 'NOW PLAYING', 'Midnight City', 'M83']);
    turn(m);
    assert.deepStrictEqual(txt(m, INFO), ['', '', '', '', 'l/100 km', '', '', '', '', 'CONSUMPTION', (11.2 / CAR.speed * 100).toFixed(1), 'Ø 9.8 l/100 km']);
    turn(m);
    assert.deepStrictEqual(txt(m, INFO), ['24°C', '', '', '', 'TYRES · BAR', '2.4', '2.4', '—', '2.5', '—°C', '25°C', '26°C']);
    assert.deepStrictEqual(txt(m, ['wr0', 'wr1', 'wr2', 'wr3']), ['', '', '', '']);
    const ik = m.uniforms('info').u_ik;
    assert.ok(ik[3] === 1 && Math.abs(ik[2] - 0.44 * 1.15) < 1e-9, 'the car in the card (1.15 times) ' + ik);
    turn(m);
    assert.ok(txt(m, INFO).every((s) => s === ''), 'off: nothing');
    for (let i = 0; i < 120; i++) m.step(33, CAR);
    assert.deepStrictEqual(m.rect('info').slice(2), [1, 1], 'off, the dots gone: a 1 px layer');
    assert.strictEqual(m.uniforms('info').u_i1[1], 0);
    const none = Object.assign({}, CAR, { tripKm: null, tripMin: null, avgSpeed: null, cons: null, title: null, artist: null, tyreTemps: null });
    const d = mk({ manualMode: 'ID8', bcPage: 'info:trip' }, none);
    assert.deepStrictEqual(txt(d, ['tFL', 'tFR', 'tRL', 'tRR']), ['—', '—', '—', '']);
    assert.deepStrictEqual(txt(mk({ manualMode: 'ID8', bcPage: 'info:media' }, none), ['ln2a', 'ln2b']), ['—', ''], 'nothing plays: a dash');
});

test('M\'s pages in every look (0.23.0): the consumption now with its unit, its bar in the widget (the route layer\'s; M\'s the horizon layer\'s) with the average\'s mark, the average under it; per hour and an empty bar standing; dashes without data; the bar on its page only; the trip without the average consumption', () => {
    const LOOKS = { ID8: ['info', 'lbl2', 'ln2a', 'lbl1'], ID8M: ['id8m', 'lbl1', 'val0', 'ln2a'], CURVE: ['curve', 'lbl2', 'val0', 'unit0'], AMBER: ['amber', 'lbl2', 'val0', 'unit0'],
        HORIZON: ['hz', 'lbl2', 'val0', 'unit0'], POKER: ['pk', 'lbl2', 'val0', 'unit0'], WHITE: ['wd', 'lbl2', 'val0', 'unit0'] };
    const car = Object.assign({}, CAR, { flow: 11.2 }), now = 11.2 / CAR.speed * 100;
    Object.keys(LOOKS).forEach((mode) => {
        const g = LOOKS[mode][0], K = LOOKS[mode].slice(1).concat(['ln2b']), at = (c, over) => mk(Object.assign({ manualMode: mode, bcPage: g + ':cons' }, over), c);
        const m = at(car), u = m.uniforms('route'), r = m.rect('route'), hz = mode === 'HORIZON';
        assert.deepStrictEqual(txt(m, K), ['CONSUMPTION', now.toFixed(1), 'l/100 km', 'Ø 9.8 l/100 km'], mode);
        assert.ok(Math.abs(u.u_ua[3] - now / 20) < 0.003 && Math.abs(u.u_ub[3] - CAR.cons / 20) < 0.003, mode + ': now and the average on 0 to 20 l/100 km ' + [u.u_ua, u.u_ub]);
        assert.ok(u.u_ua[2] > 150 && r[0] <= u.u_ua[0] && r[0] + r[2] >= u.u_ua[0] + u.u_ua[2] && r[1] < u.u_ua[1] - 7 && r[1] + r[3] > u.u_ua[1] + 7, mode + ': the layer round the bar and its mark ' + r);
        assert.deepStrictEqual([u.u_ra[3], u.u_rb[2], u.u_t[1] > 0], [hz ? 1 : 0, 0, true], mode + ': no route card with it (HORIZON: its trip card)');
        assert.strictEqual(m.uniforms('horizon').u_wa ? m.uniforms('horizon').u_wa[3] : 0, 0, mode + ': not M\'s bar');
        const s = at(Object.assign({}, car, { speed: 0, flow: 0.9 }));
        assert.deepStrictEqual([txt(s, K.slice(1, 3)), s.uniforms('route').u_ua[3]], [['0.9', 'l/h'], -1], mode + ': standing');
        const n = at(Object.assign({}, CAR, { flow: null, cons: null }));
        assert.deepStrictEqual([txt(n, K), n.uniforms('route').u_ua[3], n.uniforms('route').u_ub[3]], [['CONSUMPTION', '—', 'l/100 km', 'Ø — l/100 km'], -1, -1], mode + ': dashes, an empty bar without its mark');
        const mpg = at(Object.assign({}, car, { consUnit: 'mpg', consGal: 'uk', cons: 28.8 }));
        assert.deepStrictEqual(txt(mpg, K.slice(2)), ['mpg', 'Ø 28.8 mpg'], mode + ': the trip computer\'s unit');
        M.PAGES[g].forEach((p) => {
            const o = mk({ manualMode: mode, bcPage: g + ':' + p }, car);
            assert.strictEqual((o.uniforms('route').u_ua || [0, 0, 0])[2] > 0, p === 'cons', mode + ' ' + p + ': the bar on its page only');
            if (!hz && p !== 'cons') assert.deepStrictEqual(o.rect('route'), [0, 0, 1, 1], mode + ' ' + p);
            const said = M.INFO_SLOTS.concat(M.WR_KEYS.map((key) => ({ key: key }))).filter((x) => /9\.8/.test(o.info()[x.key].text)).length;
            assert.strictEqual(said, p === 'cons' ? 1 : 0, mode + ' ' + p + ': the average consumption once, on its page');
        });
        const off = at(car, { info: false });
        assert.ok(off.rect('route')[2] === 1 && !off.uniforms('route').u_ua, mode + ': the info block off: no bar');
    });
});

test('M\'s right wing (0.22.0): one page at a time: the trip, now playing, the current consumption, the tyres round the four wheels; the left wing\'s bars on every page', () => {
    const m = mk({ manualMode: 'M' }, Object.assign({}, CAR, { flow: 11.2 })), K = ['mOilL', 'lbl0', 'val0', 'lbl1', 'lbl2', 'tFL', 'tFR', 'tRL', 'tRR', 'ln2a', 'ln2b'];
    const scales = () => txt(m, ['sn1', 'sn3', 'sn5', 'rn1', 'rn3', 'rn5']), S = ['50', '100', '150', '0.0', '0.5', '1.0'];
    const next = () => { m.nextPage(); m.step(33, {}); };
    const P = { trip: ['TRIP', '1:04 h', '37 km', 'Ø 51 km/h', '', '', '', '', '', '', ''], media: ['NOW PLAYING', '', '', '', '', '', '', '', '', 'Midnight City', 'M83'],
        cons: ['CONSUMPTION', '', (11.2 / CAR.speed * 100).toFixed(1), 'l/100 km', 'Ø 9.8 l/100 km', '', '', '', '', '', ''],
        tyres: ['TYRES · BAR', '24°C', '—°C', '25°C', '26°C', '2.4', '2.4', '—', '2.5', '', ''] };      // each temperature under its pressure
    ['trip', 'media', 'cons', 'tyres', 'trip'].forEach((p, j) => {
        if (j) next();
        assert.deepStrictEqual([m._page('m'), txt(m, K), scales()], [p, P[p], S]);
        // its icons (mgauge), the four wheels on the tyres' page alone (info), the consumption's bar on its own alone (horizon)
        const w = m.uniforms('info').u_ik;
        assert.deepStrictEqual([m.uniforms('mgauge').u_wp[1], w ? w[3] : 0, m.uniforms('horizon').u_wa[3]], [j % 4, p === 'tyres' ? 1 : 0, p === 'cons' ? 1 : 0], p);
    });
});

test('ID8 SPORT (0.14.0): the widget in the plate: the tyres round the car (it shows on that page only; 0.20.0: the first page), the trip, now playing, the consumption now (0.23.0; 0.17.3: the range page went)', () => {
    const m = mk({ manualMode: 'ID8M' });
    const on = () => [m.uniforms('info').u_iv[2], m.uniforms('isport').u_ic[3]];
    const tyres = () => { const i = m.info(); return ['wr0', 'wr1', 'wr2', 'wr3', 'wr4', 'wr5', 'wr6', 'bstV', 'tFL', 'lbl1'].map((k) => i[k].text); };
    const P = (n) => M.sq(n) + ' ' + M.iu('bar');       // 0.20.0: each pressure with its unit after it, its temperature under its line (0.10.2: the unit in one label over the car)
    const T = [P('2.4'), P('2.4'), '—', P('2.5'), '24°C'], none = ['', '', '', '', ''];
    assert.deepStrictEqual([on(), tyres().slice(0, 5), tyres().slice(8), txt(m, ['val0', 'ln2a', 'ln2b'])], [[1, 1], T, ['', ''], ['', '', '']], 'the tyres\' page first: the car, the pressures, their temperatures');
    turn(m);
    assert.deepStrictEqual([on(), tyres().slice(0, 5)], [[0, 0], none], 'the car not on the trip\'s page');
    assert.deepStrictEqual(txt(m, ['lbl1', 'val0', 'ln2a', 'ln2b']), ['TRIP', '37 km', '1:04 h  ·  Ø 51 km/h', '']);
    turn(m);
    assert.deepStrictEqual(txt(m, ['lbl1', 'val0', 'ln2a', 'ln2b']), ['NOW PLAYING', '', 'Midnight City', 'M83']);
    assert.deepStrictEqual([on(), tyres().slice(0, 5)], [[0, 0], none]);
    turn(m);
    assert.deepStrictEqual([on(), tyres().slice(0, 5), txt(m, ['lbl1', 'ln2b'])], [[0, 0], none, ['CONSUMPTION', 'Ø 9.8 l/100 km']]);
    turn(m);
    assert.deepStrictEqual([on(), tyres().slice(0, 5)], [[1, 1], T], 'round');
    const off = mk({ manualMode: 'ID8M', info: false }), oi = off.info();
    assert.deepStrictEqual(['lbl1', 'val0', 'tFL', 'wr0'].map((k) => oi[k].color[3]), [0, 0, 0, 0], 'no info block: no widget, no tyres');
    assert.deepStrictEqual([off.uniforms('isport').u_ic[3], ['wr0', 'wr4', 'bstV'].map((k) => oi[k].text)], [0, ['', '', '']], 'nor the car, nor its tyres');
});

test('AMBER (0.12.0; 0.12.2: in the right dial over the gear): the tyres round the four wheels, each temperature under its pressure, the trip, now playing (its label, the song over its singer), the consumption now (0.23.0); the coolant in the row always, the fuel\'s bar with no number (0.17.3: BMW\'s strip shows the range)', () => {
    const m = mk({ manualMode: 'AMBER' });
    const W = ['tFL', 'tFR', 'tRL', 'tRR', 'lbl2', 'ln2a', 'ln2b', 'val0', 'unit0'];
    const shown = () => { const o = m.info(); return W.map((k) => (o[k].color[3] > 0 && o[k].text ? o[k].text : null)); };
    assert.deepStrictEqual(shown(), ['2.4', '2.4', '\u2014', '2.5', 'TYRES \u00b7 BAR', '25\u00b0C', '26\u00b0C', '24\u00b0C', '\u2014\u00b0C'], 'the tyres first, as the picture, each temperature under its pressure');
    assert.strictEqual(m.uniforms('info').u_ik[3], 1, 'the wheels between them');
    assert.deepStrictEqual(m.uniforms('info').u_pg.slice(2), [4, 0], 'four pages');
    const sl = (k) => m.slots().filter((x) => x.key === k)[0], gear = m.slots().filter((x) => x.key === 'mGear')[0];
    assert.ok(sl('tFR').x > 1300 && sl('tFR').y + sl('tFR').h < gear.y, 'in the right dial, over the gear');
    turn(m);
    assert.deepStrictEqual(shown(), [null, null, null, null, 'TRIP', '1:04 h  \u00b7  \u00d8 51 km/h', null, '37 km', null]);
    turn(m);
    assert.deepStrictEqual(shown(), [null, null, null, null, 'NOW PLAYING', 'Midnight City', 'M83', null, null], 'the song over its singer, under its label');
    assert.deepStrictEqual(txt(mk({ manualMode: 'AMBER', bcPage: 'amber:media' }, Object.assign({}, CAR, { title: null, artist: null })), ['lbl2', 'ln2a', 'ln2b']), ['NOW PLAYING', '\u2014', ''], 'nothing plays: a dash');
    assert.strictEqual(m.uniforms('info').u_ik[3], 0, 'no wheels');
    turn(m);
    assert.deepStrictEqual(shown(), [null, null, null, null, 'CONSUMPTION', null, '\u00d8 9.8 l/100 km', '\u2014', 'l/100 km'], 'no counter: a dash');
    turn(m);
    assert.strictEqual(m._page('amber'), 'tyres', 'round');
    const row = m.info();
    assert.ok(row.mCoolV.color[3] > 0 && row.mOilV.text === '' && row.mOilL.text === '', 'the coolant stays in the row; no range');
    assert.ok(m.uniforms('shift').u_lb[0] > 0, 'the fuel\'s bar');
    const none = mk({ manualMode: 'AMBER' }, Object.assign({}, CAR, { fuel: null, coolant: null }));
    assert.deepStrictEqual([none.info().mCoolV.text, none.uniforms('shift').u_lb[0]], ['\u2014', -1], 'a dash, an empty bar: never a last value');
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
