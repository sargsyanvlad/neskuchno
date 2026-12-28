'use strict';
// The current consumption (0.22.0, shared/nsk_fuel.js): the counter of injected fuel (its turn-over, its gaps), what is shown of it in each unit,
// standing and moving, that it never shows a last value, its page in M's right wing, and the check against the trip computer in the log.
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const F = require('../shared/nsk_fuel');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');
const Signals = require('../shared/nsk_signals');

const DASH = '\u2014';
const near = (a, b, e, what) => assert.ok(a !== null && Math.abs(a - b) <= e, (what || '') + ': ' + a + ', wanted ' + b);
/** Steps a ms at a flow of lph (a step a microlitre). */
const rate = (lph) => lph / 3600 / F.STEP_L / 1000;

test('the flow is the counter\'s rise over about a second, through its turn-over; none from one sample', () => {
    const c = new F.FuelCounter();
    let raw = 65000, last = null;
    assert.strictEqual(c.feed(raw, 0), null, 'one sample says nothing');
    for (let t = 100; t <= 6000; t += 100) {
        raw = (raw + rate(18) * 100) % 65536;
        last = c.feed(Math.floor(raw), t);
        if (t < 800) assert.strictEqual(last, null, 'too short a time: ' + t);
        else near(last, 18, 0.05, 't ' + t);
    }
    // read once a second (a firmware that sends no change): the same
    for (let t = 7000; t <= 12000; t += 1000) { raw = (raw + rate(80) * 1000) % 65536; last = c.feed(Math.floor(raw), t); }
    near(last, 80, 0.05, 'once a second, near full load');
    // the engine stopped: the counter stands, the flow is 0, not nothing
    for (let t = 13000; t <= 16000; t += 1000) last = c.feed(Math.floor(raw), t);
    assert.strictEqual(last, 0);
});

test('a gap in the samples starts it anew (the counter may have gone round); a value of none, or a jump no engine makes, is no flow', () => {
    const c = new F.FuelCounter();
    for (let t = 0; t <= 2000; t += 100) c.feed(t, t);
    assert.ok(c.feed(2100, 2100) > 0);
    assert.strictEqual(c.feed(9000, 5000), null, 'after 2.9 s without a sample');
    assert.strictEqual(c.run, 1);
    assert.deepStrictEqual([65535, -1, 'x', null, undefined, NaN].map((v) => c.feed(v, 5100)), [null, null, null, null, null, null]);
    let f = null;
    for (let t = 5100; t <= 6000; t += 100) f = c.feed(9000 + (t - 5000), t);
    near(f, 3.6, 0.01, 'and goes on');
    assert.strictEqual(c.feed(200, 6100), null, 'set back to a low number: about 15 l in a second');
    assert.strictEqual(c.run, 2);
});

test('what is shown: litres per 100 km under way, per hour standing, in the car\'s own unit; the top is 99.9; unknown units say nothing', () => {
    const c = (l, v, st, u, g) => { const r = F.consumption(l, v, st, u, g); return r && [Number(r.v.toFixed(1)), r.unit]; };
    assert.deepStrictEqual(c(12, 100, false, 'l/100km'), [12, 'l/100km']);
    assert.deepStrictEqual(c(12, 100, false, null), [12, 'l/100km'], 'the unit not known yet');
    assert.deepStrictEqual(c(0.9, 0, true, 'l/100km'), [0.9, 'l/h']);
    assert.deepStrictEqual(c(10, 100, false, 'km/l'), [10, 'km/l']);
    assert.deepStrictEqual(c(10, 100, false, 'mpg', 'uk'), [28.2, 'mpg'], '10 l/100 km');
    assert.deepStrictEqual(c(10, 100, false, 'mpg', 'us'), [23.5, 'mpg']);
    assert.deepStrictEqual(c(3.785412, 0, true, 'mpg', 'us'), [1, 'gal/h']);
    assert.strictEqual(c(10, 100, false, 'mpg', null), null, 'which gallon is not known');
    assert.strictEqual(c(10, 100, false, 'kWh', null), null);
    assert.deepStrictEqual([c(90, 4, false), c(0, 100, false), c(0, 100, false, 'mpg', 'uk')], [[99.9, 'l/100km'], [0, 'l/100km'], [99.9, 'mpg']], 'its ends');
    assert.deepStrictEqual([F.shareOf(10), F.shareOf(30), F.shareOf(null), F.shareOf(30, 'mpg'), F.shareOf(3, 'km/l')], [0.5, 1, -1, 0.5, 0.1]);
});

test('the number changes twice a second, evened out; standing it is per hour without a bar, moving again from 6 km/h; without data nothing at once', () => {
    const n = new F.ConsNow(), go = (ms, i) => { let ch = 0, was = JSON.stringify(n.shown); for (let t = 0; t < ms; t += 33) { n.step(33, i); const s = JSON.stringify(n.shown); if (s !== was) ch++; was = s; } return ch; };
    n.step(33, { flow: 10, speed: 100 });
    assert.deepStrictEqual([n.shown.v, n.shown.unit, n.share], [10, 'l/100km', 0.5], 'the first value at once');
    const ch = go(3000, { flow: 20, speed: 100 });
    assert.ok(ch >= 4 && ch <= 6, 'changes in 3 s: ' + ch);
    near(n.shown.v, 20, 0.7, 'there after 3 s');
    n.step(33, { flow: 1, speed: 3 });
    assert.deepStrictEqual([n.shown.unit, n.share], ['l/h', -1], 'under 4 km/h');
    go(5000, { flow: 1, speed: 5 });
    assert.strictEqual(n.shown.unit, 'l/h', '5 km/h: still');
    near(n.shown.v, 1, 0.1);
    n.step(33, { flow: 4, speed: 7 });
    assert.strictEqual(n.shown.unit, 'l/100km');
    assert.ok(n.share >= 0);
    n.step(33, { flow: null, speed: 100 });
    assert.deepStrictEqual([n.shown, n.share], [null, -1], 'never a last value');
    n.step(33, { flow: 6, speed: 100 });
    assert.strictEqual(n.shown.v, 6);
    n.step(33, { flow: 6, speed: null });
    assert.deepStrictEqual([n.shown, n.share], [null, -1], 'no speed either');
});

test('M\'s page: the number over its bar with a mark at the average, the average under it; dashes without the counter; on another page none of it', () => {
    const CAR = { rpm: 1850, speed: 118, coolant: 91, oil: 98, stage: 'D', gear: 6, driveMode: 4, dayNight: 1, boost: 0.3, fuel: 40, cons: 9.6, consUnit: 'l/100km', avgSpeed: 76, speedUnit: 'km/h',
        tripKm: 284, tripMin: 197, title: 'Nightcall', artist: 'Kavinsky', flow: 14.9 };
    const mk = (page, over) => { const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'M', bcPage: 'm:' + page }); for (let i = 0; i < 80; i++) m.step(33, Object.assign({}, CAR, over)); return m; };
    const K = ['mOilL', 'lbl0', 'val0', 'lbl1', 'lbl2', 'ln2a', 'ln2b', 'tFL', 'tRR'], text = (m) => { const o = m.info(); return K.map((k) => o[k].text); };
    const bar = (m) => m.uniforms('horizon').u_wa.map((v) => Math.round(v * 1000) / 1000);
    const c = mk('cons');
    assert.deepStrictEqual(text(c), ['CONSUMPTION', '', '12.6', 'l/100 km', '\u00d8 9.6 l/100 km', '', '', '', '']);
    assert.deepStrictEqual(bar(c), [1, 0.632, 0.48, 1], '12.6 and 9.6 of 20 l/100 km');
    const st = mk('cons', { speed: 0, flow: 0.93 });
    assert.deepStrictEqual([text(st).slice(2, 5), bar(st)], [['0.9', 'l/h', '\u00d8 9.6 l/100 km'], [1, -1, 0.48, 1]], 'standing');
    const no = mk('cons', { flow: null, cons: null, consUnit: null });
    assert.deepStrictEqual([text(no).slice(2, 5), bar(no)], [[DASH, 'l/100 km', '\u00d8 ' + DASH + ' l/100 km'], [1, -1, -1, 1]], 'no counter, no average');
    const us = mk('cons', { cons: 24.5, consUnit: 'mpg', consGal: 'us' });
    assert.deepStrictEqual(text(us).slice(2, 5), ['18.6', 'mpg', '\u00d8 24.5 mpg']);
    // the bar's own place: beside the left wing's in the horizon layer, which reaches over there on this page only
    const U = M.MW.use, r = c.rect('horizon'), src = require('fs').readFileSync(require('path').join(__dirname, '..', 'shaders', 'horizon.glsl'), 'utf8');
    assert.ok(r[0] + r[2] >= U.x + U.w + 2 && r[1] <= U.y - 9 && r[1] + r[3] >= U.y + 12, String(r));
    assert.ok(src.indexOf('vec2(' + M.MW.bar.x.toFixed(1) + ' + ' + (U.x - M.MW.bar.x).toFixed(1) + ' * r, ' + M.MW.bar.y[0] + ' + ' + (M.MW.bar.y[1] - M.MW.bar.y[0]).toFixed(1) + ' * two - ' + (M.MW.bar.y[1] - U.y).toFixed(1) + ' * r)') >= 0, 'the shader\'s place is the model\'s');
    assert.ok(U.w === M.MW.bar.w && U.y > 345, 'as wide as the others, in the shader\'s lower half');
    ['trip', 'media', 'tyres'].forEach((p) => { const m = mk(p); assert.deepStrictEqual([bar(m), m.rect('horizon')[2] < 300], [[1, -1, -1, 0], true], p); });
    // without the info block no page, no bar
    const off = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'M', bcPage: 'm:cons', info: false });
    for (let i = 0; i < 80; i++) off.step(33, CAR);
    assert.deepStrictEqual(bar(off), [1, -1, -1, 0]);
    // hidden for a while: what the car says now
    c.wake(60000);
    assert.strictEqual(c.info().val0.text, DASH);
});

test('the signal: the counter read only, its flow gone 3 s after its last sample; its raw value once in the log, its litres against the trip computer\'s after 10 km', async () => {
    const fake = H.makeSignals(), clock = { t: 100000 }, log = H.makeLog();
    const s = new Signals({ signals: fake, log: log }, { now: () => clock.t });
    await s.start();
    let raw = 1234;
    fake.speed(100); fake.injected(raw);
    assert.strictEqual(s.read().flow, null, 'one sample');
    // 100 km/h at 9 l/h: 9 l/100 km by the counter, 9.0 by the trip computer; 25 km
    for (let i = 1; i <= 900; i++) {
        clock.t += 1000; raw = (raw + 9 / 3600 / F.STEP_L) % 65536;
        fake.injected(raw);
        if (i % 10 === 0) { fake.average(9, 60); fake.travel(0, 30 + i / 60, Math.floor(100 + i / 36)); }
    }
    near(s.read().flow, 9, 0.01);
    const lines = log.lines.filter((l) => /fuel counter: over/.test(l));
    assert.strictEqual(lines.length, 2, lines.join('\n'));
    assert.ok(/over 10 km 0\.[89]\d l by the counter \(a step a microlitre\), 0\.90 l by the trip computer \(\+-0\.20\)$/.test(lines[0]), lines[0]);
    assert.ok(/over 20 km 1\.(7|8)\d l by .*, 1\.80 l by the trip computer/.test(lines[1]), lines[1]);
    assert.strictEqual(log.lines.filter((l) => /fuel counter: raw/.test(l)).length, 1);
    clock.t += 2900;
    assert.ok(s.read().flow !== null);
    clock.t += 200;
    assert.strictEqual(s.read().flow, null, 'never a last value');
    // the trip set back: compared anew, not across it
    fake.travel(0, 1, 0);
    assert.strictEqual(log.lines.filter((l) => /fuel counter: over/.test(l)).length, 2);
    s.stop();
    assert.deepStrictEqual([1, 2, 3, 'MPG_UK', 'VERBRAUCH_MPG_US', 4].map(Signals.decode.gallonOf), [null, 'uk', 'us', 'uk', 'us', null]);
});

run('fuel.test.js').then((n) => process.exit(n ? 1 : 0));
