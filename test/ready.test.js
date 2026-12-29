'use strict';
// 0.9.11, BMW's words in the tachometer (the G05 owner's manual: OFF in standby, READY while Auto Start/Stop has stopped the engine): when the
// model shows them, and where each look puts them (the rev counter's unit text; ID8: under its gear). That ID8's word sits on nothing in any design,
// page or route card is test/layout.test.js's (it measures the slot with READY).
const assert = require('assert');
const { test, run } = require('./harness');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');

const STOP = { rpm: 0, speed: 0, stage: 'D', gear: 1, program: 'D', driveMode: null, dayNight: 1, coolant: 90, oil: 95 };
const at = (mode) => new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode });
const steps = (m, n, input, dt) => { for (let i = 0; i < n; i++) m.step(dt || 33, input); return m; };
// every look: its key, the set of the font its word is written in, the unit it takes the place of
const plain = (s) => s;
const LOOKS = {
    M: ['m', plain, '1/min x 1000'], ID8: ['id8', plain, ''], ID8M: ['id8m', M.it, 'RPM x 1000'], CURVE: ['curve', M.lt, ''], AMBER: ['amber', M.mt, '1/min x 1000'],
    HORIZON: ['hz', plain, 'RPM x 1000'], POKER: ['pk', M.mt, 'x1000 rpm'], WHITE: ['wd', M.it, 'RPM x 1000'],
};

test('READY: drive-ready (state 10) with the engine stopped, once a valid rpm under 300 has held 800 ms; never while cranking', () => {
    const m = at('M');
    const s = Object.assign({}, STOP, { vstate: 10 });
    steps(m, 24, s);                                         // 792 ms
    assert.strictEqual(m.engineWord(), null, 'not before the hold');
    steps(m, 1, s);                                          // 825 ms
    assert.strictEqual(m.engineWord(), 'READY');
    steps(m, 1, Object.assign({}, s, { rpm: 700 }));
    assert.strictEqual(m.engineWord(), null, 'the engine runs again: no word');
    steps(m, 10, s);
    assert.strictEqual(m.engineWord(), null, 'the hold starts again after the engine ran');
    steps(m, 20, Object.assign({}, s, { rpm: 280 }));
    assert.strictEqual(m.engineWord(), 'READY', 'under 300 is stopped');
    steps(m, 1, Object.assign({}, s, { rpm: 300 }));
    assert.strictEqual(m.engineWord(), null, '300 is running');
});

test('OFF: ignition on (state 7) with a valid rpm under 300, at once; no word with the rpm or the state missing, or in other states', () => {
    const m = at('M');
    steps(m, 1, Object.assign({}, STOP, { vstate: 7 }));
    assert.strictEqual(m.engineWord(), 'OFF');
    steps(m, 1, Object.assign({}, STOP, { vstate: 7, rpm: 700 }));
    assert.strictEqual(m.engineWord(), null);
    steps(m, 40, Object.assign({}, STOP, { vstate: 7, rpm: null }));
    assert.strictEqual(m.engineWord(), null, 'a stale or missing rpm shows no word');
    steps(m, 40, Object.assign({}, STOP, { vstate: null }));
    assert.strictEqual(m.engineWord(), null, 'an unknown state shows no word');
    [5, 8, 12].forEach((v) => { steps(m, 40, Object.assign({}, STOP, { vstate: v })); assert.strictEqual(m.engineWord(), null, 'state ' + v); });
});

test('no word during a mode change or the start-up sweep', () => {
    const m = steps(at('M'), 40, Object.assign({}, STOP, { vstate: 10 }));
    assert.strictEqual(m.engineWord(), 'READY');
    m.configure({ modeSource: 'manual', manualMode: 'ID8' });
    steps(m, 2, Object.assign({}, STOP, { vstate: 10 }));
    assert.ok(m.morphT < 1, 'morphing');
    assert.strictEqual(m.engineWord(), null);
    steps(m, 40, Object.assign({}, STOP, { vstate: 10 }));
    assert.strictEqual(m.engineWord(), 'READY', 'settled');
    m.startupStart(true);
    steps(m, 2, Object.assign({}, STOP, { vstate: 10 }));
    assert.strictEqual(m.engineWord(), null, 'the sweep');
});

test('each look puts the word in its rev counter\'s unit text (ID8: under its gear), shown; the unit is back when the engine runs', () => {
    assert.deepStrictEqual(Object.keys(LOOKS).sort(), M.MODES.slice().sort(), 'every look');
    Object.keys(LOOKS).forEach((mode) => {
        const key = LOOKS[mode][0], set = LOOKS[mode][1];
        ['READY', 'OFF'].forEach((w) => {
            const m = steps(at(mode), 40, Object.assign({}, STOP, { vstate: w === 'OFF' ? 7 : 10 }));
            assert.strictEqual(m.to.key, key, mode);
            const t = m.info().bstL;
            assert.strictEqual(t.text, set(w), mode + ' ' + w);
            assert.ok(t.color[3] > 0, mode + ': shown');
            const sl = m.slots().filter((x) => x.key === 'bstL')[0];
            assert.ok(sl && Array.from(w).length <= (sl.max || M.KEY_MAX[sl.key]), mode + ': fits its slot\'s glyphs');
        });
        const r = steps(at(mode), 40, Object.assign({}, STOP, { vstate: 10, rpm: 750 }));
        assert.strictEqual(r.info().bstL.text, set(LOOKS[mode][2]), mode + ': the unit while the engine runs');
    });
    const id8 = steps(at('ID8'), 40, Object.assign({}, STOP, { vstate: 10 })).slots().filter((x) => x.key === 'bstL')[0];
    const gear = at('ID8').slots().filter((x) => x.key === 'mGear')[0];
    assert.ok(Math.abs(id8.x + id8.w / 2 - (gear.x + gear.w / 2)) < 1, 'ID8: centred under its gear');
    assert.ok(id8.y > gear.y, 'ID8: under the gear');
});

run('ready.test.js').then((n) => process.exit(n ? 1 : 0));
