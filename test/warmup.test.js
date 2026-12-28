'use strict';
// The warm-up and turbo cool-down line (0.8.0, shared/nsk_warmup.js): when it shows what, its estimate, that it never shows a last value, and
// how the model and the signals carry it (the line's text and colour, the oil bar's warm mark, the gearbox oil that counts once it moves).
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const W = require('../shared/nsk_warmup');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');
const Signals = require('../shared/nsk_signals');

const READY = M.oilReadyAt(6500);
const DOT = '  \u00b7  ';
/** Run a warm-up for `ms` in steps of `dt` with the signals f(t ms) gives. */
function drive(w, ms, f, dt) {
    const d = dt || 250;
    let st = null;
    for (let t = 0; t < ms; t += d) st = w.step(d, f(t), READY);
    return st;
}
const car = (o) => Object.assign({ rpm: 1500, speed: 40, stage: 'D', oil: 50, gearbox: null, torque: null, boost: null }, o);

test('the warm-up ends where the LIMIT chip goes: the oil temperature from which the predicted redline is the ceiling', () => {
    [6000, 6500, 7000].forEach((c) => {
        const r = M.oilReadyAt(c);
        assert.strictEqual(M.predictRedline(r, c).reason, 'none', c + ': warm at ' + r);
        assert.strictEqual(M.predictRedline(r - 1, c).reason, 'cold', c + ': cold under ' + r);
    });
    assert.strictEqual(READY, 83);
    assert.ok(M.oilReadyAt(4000) < -40, 'a ceiling the cold curve never limits: never cold');
});

test('warming: the target first, then N MIN LEFT once 90 s of samples show the rate; the minutes come from the rate', () => {
    const w = new W.Warmup();
    let st = w.step(250, car({ oil: 50 }), READY);
    assert.strictEqual(st.phase, 'warmup');
    assert.strictEqual(st.text, 'WARM-UP' + DOT + 'OIL TO 83 \u00b0C');
    assert.strictEqual(st.tone, 'accent3');
    // 2 degC a minute
    st = drive(w, 80000, (t) => car({ oil: Math.floor(50 + 2 * t / 60000) }));
    assert.strictEqual(st.eta, null, 'under 90 s of samples: no estimate');
    st = drive(w, 60000, (t) => car({ oil: Math.floor(50 + 2 * (80000 + t) / 60000) }));
    assert.ok(st.eta !== null, 'an estimate after 90 s');
    const want = (READY - 54) / 2;
    assert.ok(Math.abs(st.eta - want) < 2, 'about ' + want + ' min, got ' + st.eta);
    assert.ok(/^WARM-UP {2}\u00b7 {2}\d+ MIN LEFT$/.test(st.text), st.text);
});

test('too slow to tell (idling), no oil or no rpm: no estimate, or no line at all', () => {
    let w = new W.Warmup();
    let st = drive(w, 200000, () => car({ oil: 40, rpm: 750, stage: 'P' }));
    assert.strictEqual(st.eta, null, 'no rise: no estimate');
    assert.strictEqual(st.text, 'WARM-UP' + DOT + 'OIL TO 83 \u00b0C');
    w = new W.Warmup();
    assert.strictEqual(w.step(250, car({ oil: null }), READY).phase, 'none', 'no valid oil: no line');
    assert.strictEqual(w.step(250, car({ rpm: null }), READY).phase, 'none', 'no valid rpm: no line');
    assert.strictEqual(w.step(250, car({ rpm: 0, stage: 'P' }), READY).phase, 'none', 'the engine is off');
    assert.strictEqual(w.step(250, car({ rpm: 0, stage: 'D' }), READY).phase, 'warmup', 'stopped in D (start / stop): still warming up');
});

test('READY for 8 s once a warm-up was seen; never for an engine that was warm from the start', () => {
    let w = new W.Warmup();
    drive(w, 5000, () => car({ oil: 80 }));
    let st = w.step(250, car({ oil: 83 }), READY);
    assert.deepStrictEqual([st.phase, st.text, st.tone], ['ready', 'READY', 'ink']);
    st = drive(w, 7000, () => car({ oil: 84 }));
    assert.strictEqual(st.phase, 'ready');
    st = drive(w, 1500, () => car({ oil: 84 }));
    assert.strictEqual(st.phase, 'none', 'gone after 8 s');
    w = new W.Warmup();
    assert.strictEqual(drive(w, 3000, () => car({ oil: 95 })).phase, 'none');
});

test('the gearbox oil, when the car sends it, keeps the warm-up on until 60 degC', () => {
    const w = new W.Warmup();
    let st = w.step(250, car({ oil: 90, gearbox: 41 }), READY);
    assert.strictEqual(st.text, 'WARM-UP' + DOT + 'GEARBOX TO 60 \u00b0C');
    st = w.step(250, car({ oil: 90, gearbox: null }), READY);
    assert.strictEqual(st.phase, 'ready', 'without a valid gearbox oil only the engine oil counts');
});

test('turbo cool-down: hard use heats the estimate; in P the line counts idling down, then TURBO COOLED for 8 s', () => {
    const w = new W.Warmup();
    let st = drive(w, 60000, () => car({ oil: 100, rpm: 5600, speed: 140, torque: 420 }));
    assert.strictEqual(st.phase, 'none', 'never while driving');
    assert.ok(st.heat > 0.7, 'a minute at full load: heat ' + st.heat);
    st = drive(w, 2000, () => car({ oil: 100, rpm: 900, speed: 0, stage: 'D' }));
    assert.strictEqual(st.phase, 'none', 'not at a standstill in D (a traffic light)');
    st = w.step(250, car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }), READY);
    assert.strictEqual(st.phase, 'cooldown');
    assert.ok(/^TURBO COOL-DOWN {2}\u00b7 {2}\d:\d\d$/.test(st.text), st.text);
    assert.strictEqual(st.tone, 'accent3');
    const left = st.left;
    assert.ok(left > 90 && left < 180, 'about two minutes: ' + left);
    st = drive(w, 30000, () => car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }));
    assert.ok(Math.abs(st.left - (left - 30)) < 1, 'idling counts it down in real time: ' + st.left);
    st = drive(w, (left - 30 - 4) * 1000 + 500, () => car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }));
    assert.deepStrictEqual([st.phase, st.text, st.tone], ['cooled', 'TURBO COOLED', 'ink']);
    st = drive(w, 8500, () => car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }));
    assert.strictEqual(st.phase, 'none');
});

test('cool-down: leaving P ends the line without TURBO COOLED; switching off ends it; a short burst asks for nothing', () => {
    let w = new W.Warmup();
    drive(w, 60000, () => car({ oil: 100, rpm: 5600 }));
    assert.strictEqual(w.step(250, car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }), READY).phase, 'cooldown');
    assert.strictEqual(w.step(250, car({ oil: 100, rpm: 900, speed: 3, stage: 'D' }), READY).phase, 'none');
    assert.strictEqual(w.step(250, car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }), READY).phase, 'cooldown', 'back in P: on again');
    assert.strictEqual(w.step(250, car({ oil: 100, rpm: 0, speed: 0, stage: 'P' }), READY).phase, 'none', 'the engine is off');
    w = new W.Warmup();
    drive(w, 3000, () => car({ oil: 100, rpm: 4200 }));
    assert.strictEqual(w.step(250, car({ oil: 100, rpm: 800, speed: 0, stage: 'P' }), READY).phase, 'none', 'a short pull: nothing to cool');
    assert.ok(Math.abs(W.loadOf({ rpm: 3000, torque: 400 }) - (400 * 3000 / 9549 - 60) / 110) < 1e-9, 'the power counts when the torque is sent');
    assert.strictEqual(W.loadOf({ rpm: 2000, torque: null, boost: null }), 0);
});

test('the model: the line as a text layer in every look (amber while warming, ink when READY), the oil bar\'s warm mark, off in the settings', () => {
    const run2 = (cfg, c, n) => { const m = new M.NskModel(atlas.meta, Object.assign({ modeSource: 'manual' }, cfg)); for (let i = 0; i < (n || 90); i++) m.step(33, c); return m; };
    const cold = { rpm: 1400, speed: 30, stage: 'D', gear: 2, oil: 45, coolant: 50 };
    M.MODES.forEach((mode) => {
        const m = run2({ manualMode: mode }, cold);
        const i = m.info();
        assert.strictEqual(i.wrm.text, 'WARM-UP' + DOT + 'OIL TO 83 \u00b0C', mode);
        assert.ok(i.wrm.color[3] > 0, mode + ': shown');
        const th = M.THEMES[mode].accent3.replace('#', '');
        assert.ok(Math.abs(i.wrm.color[0] - Math.round(parseInt(th.slice(0, 2), 16) / 255 * 20) / 20) < 0.051, mode + ': amber');
        assert.ok(m.slots().some((sl) => sl.key === 'wrm'), mode + ': a slot');
    });
    // the temperature rows of the temps layer: M's without the service's text layers (COMFORT's until Dec 5 2026, SPORT's until Dec 7 2026)
    const noText = (cfg, c) => { const x = new M.NskModel(atlas.meta, Object.assign({ modeSource: 'manual' }, cfg)); x.textLayers = false; for (let i = 0; i < 90; i++) x.step(33, c); return x; };
    let m = noText({ manualMode: 'M' }, cold);
    assert.deepStrictEqual(m.uniforms('temps').u_wm.map((v) => Math.round(v * 1000) / 1000), [Math.round((83 - 40) / 110 * 1000) / 1000, 0.85, 0, 0]);
    m = run2({ manualMode: 'M' }, cold);
    assert.strictEqual(m.uniforms('horizon').u_wb[3], (83 - 50) / 100, 'M: the warm mark on the oil\'s bar in the left wing (0.21.0; on its corner arc until then)');
    m = noText({ manualMode: 'M', warmup: false }, cold);
    assert.strictEqual(m.info().wrm.text, '');
    assert.strictEqual(m.info().wrm.color[3], 0);
    assert.strictEqual(m.uniforms('temps').u_wm[1], 0, 'no warm mark');
    m = run2({ manualMode: 'M', warmup: false }, cold);
    assert.strictEqual(m.uniforms('horizon').u_wb[3], -1, 'no warm mark in M');
    m = run2({ manualMode: 'ID8' }, Object.assign({}, cold, { oil: null }));
    assert.strictEqual(m.info().wrm.text, '', 'no oil: no line (never a last value)');
});

test('signals: the torque and the gearbox oil decode; the gearbox oil counts only once it has moved from its first value', () => {
    const S = Signals.decode;
    assert.strictEqual(S.torqueOf(Math.round((350 + 1023.5) * 2)), 350);
    assert.strictEqual(S.torqueOf(4095), null);
    assert.strictEqual(S.torqueOf(undefined), null);
    assert.strictEqual(S.gearboxOf(48 + 41), 41);
    assert.strictEqual(S.gearboxOf(255), null);
    const fake = H.makeSignals();
    const s = new Signals({ signals: fake, log: H.makeLog() }, { now: () => 1000 });
    return s.start().then(() => {
        fake.gearboxOil(40);
        assert.strictEqual(s.read().gearbox, null, 'a first value alone does not count');
        fake.gearboxOil(40);
        assert.strictEqual(s.read().gearbox, null);
        fake.gearboxOil(41);
        assert.strictEqual(s.read().gearbox, 41, 'it moved: it counts');
        fake.torque(280);
        assert.strictEqual(s.read().torque, 280);
        s.stop();
    });
});

run('warmup.test.js').then((n) => process.exit(n ? 1 : 0));
