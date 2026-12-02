'use strict';
// The pure model (shared/nsk_model.js): mapping, predictive redline, layout, rectangles, uniforms, no invented values.
const assert = require('assert');
const { test, run } = require('./harness');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');
const shaders = require('../shared/nsk_shaders');
const V = require('../shared/visible');

const CAR = { rpm: 2100, speed: 87, coolant: 91, oil: 98, stage: 'D', gear: 6, program: 'D', driveMode: 4, dayNight: 1 };
const LAYERS = ['bg', 'dial_l', 'dial_r', 'temps', 'read', 'gear'];
const SHADER = { bg: 'bg', dial_l: 'dial', dial_r: 'dial', temps: 'temps', read: 'read', gear: 'gear' };
const BASES = ['COMFORT', 'SPORT', 'MOTORSPORT', 'EFFICIENCY', 'STEALTH'];
// the rev counter's and the speedometer's layers: COMFORT (an M car's cluster, 0.4.0) has the speedometer on the left
const TACH = (m) => (m.to.swap ? 'dial_r' : 'dial_l'), SPEEDO = (m) => (m.to.swap ? 'dial_l' : 'dial_r');
const mk = (cfg, car) => { const m = new M.NskModel(atlas.meta, cfg || {}); for (let i = 0; i < 80; i++) m.step(33, car || CAR); return m; };

test('drive mode mapping: the car\'s wire numbers and names; unknown values fall back to the manual mode', () => {
    const want = { 1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'MOTORSPORT', SPORT_EXPERT: 'MOTORSPORT', 3: 'INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT', 6: 'INDIVIDUAL', 7: 'EFFICIENCY', ECO_PRO_EFFICIENT: 'EFFICIENCY', 8: 'EFFICIENCY', 9: 'INDIVIDUAL', 10: 'COMFORT' };
    Object.keys(want).forEach((k) => assert.strictEqual(M.modeFromDrive(isNaN(k) ? k : Number(k)), want[k], 'drive mode ' + k));
    [null, undefined, 0, 11, 99, 'NOPE'].forEach((v) => assert.strictEqual(M.modeFromDrive(v), null, String(v)));
});

test('predictive redline: cold oil limits, warm oil is the ceiling, hot oil lowers it, no oil = the ceiling only', () => {
    const p = (oil) => M.predictRedline(oil, 6500);
    assert.deepStrictEqual(p(null), { rpm: 6500, reason: 'none' });
    assert.deepStrictEqual(p(undefined), { rpm: 6500, reason: 'none' });
    assert.strictEqual(p(35).rpm, 4000); assert.strictEqual(p(35).reason, 'cold');
    assert.strictEqual(p(0).rpm, 4000);
    assert.strictEqual(p(90).rpm, 6500); assert.strictEqual(p(90).reason, 'none');
    assert.strictEqual(p(112).rpm, 6500);
    assert.strictEqual(p(145).rpm, 5200); assert.strictEqual(p(145).reason, 'hot');
    assert.ok(p(200).rpm >= 5200 - 1 && p(200).rpm <= 5200);
    let last = 0;
    for (let o = 35; o <= 85; o += 5) { const r = p(o).rpm; assert.ok(r >= last, 'rising with oil temperature'); assert.ok(r % 50 === 0, 'rounded to 50'); last = r; }
    for (let o = -40; o <= 215; o += 5) { const r = p(o).rpm; assert.ok(r <= 6500 && r >= 4000 - 1 && r >= 5200 - 1300, 'never above the ceiling: ' + o); }
    assert.ok(M.predictRedline(NaN, 6500).reason === 'none', 'NaN is no oil');
});

test('text layout: digits of the numeral, dashes for nothing, at most 3 glyphs, centred', () => {
    const l = M.layoutText('87', 200, atlas.meta);
    assert.deepStrictEqual(l.g, [8, 7, -1]);
    assert.ok(Math.abs(l.o[0] + l.o[1]) < 40, 'centred');
    assert.deepStrictEqual(M.layoutText('--', 200, atlas.meta).g, [M.GLYPH['-'], M.GLYPH['-'], -1]);
    assert.deepStrictEqual(M.layoutText('1234', 100, atlas.meta).g, [1, 2, 3]);
    assert.deepStrictEqual(M.layoutText('', 100, atlas.meta).g, [-1, -1, -1]);
    // fixed-pitch layouts (rpm, temperatures): the offsets depend only on the number of glyphs, so a changing value changes only the glyph indices
    assert.deepStrictEqual(M.layoutNum('3310', 30, atlas.meta).g, [3, 3, 1, 0]);
    assert.deepStrictEqual(M.layoutNum('----', 30, atlas.meta).g, [17, 17, 17, 17]);
    assert.deepStrictEqual(M.layoutNum('3310', 30, atlas.meta).o, M.layoutNum('1234', 30, atlas.meta).o);
    assert.deepStrictEqual(M.layoutTemp('91', 44, atlas.meta).o, M.layoutTemp('88', 44, atlas.meta).o);
    assert.deepStrictEqual(M.layoutTemp('1234', 44, atlas.meta).g, [1, 2, 3]);
    const sl = M.layoutSlots('87', 199);
    assert.deepStrictEqual(sl.g, [8, 7, -1]);
    assert.deepStrictEqual(sl.o.slice(0, 2), [-75, 75], 'two digits in 150 px slots');
});

test('every mode: layer rectangles stay in the panel and never reach the bottom telltale strip (y 652)', () => {
    const check = (m, what) => LAYERS.forEach((l) => {
        const r = m.rect(l);
        assert.ok(r.every((v) => isFinite(v) && v === Math.round(v)), what + ' ' + l + ' integer rect ' + r);
        assert.ok(r[0] >= 0 && r[1] >= 0 && r[2] > 0 && r[3] > 0 && r[0] + r[2] <= 1920 && r[1] + r[3] <= 652, what + ' ' + l + ' ' + r);
    });
    BASES.concat(['INDIVIDUAL']).forEach((mode) => check(mk({ modeSource: 'manual', manualMode: mode }), mode));
    // mid-morph rectangles, every ordered pair
    BASES.forEach((a) => BASES.forEach((b) => {
        if (a === b) return;
        const m = mk({ modeSource: 'manual', manualMode: a });
        m.configure({ modeSource: 'manual', manualMode: b });
        for (let i = 0; i < 40; i++) { m.step(33, CAR); check(m, a + '>' + b + '@' + i); }
    }));
});

test('uniforms: only names the shader declares, right widths, all finite, for every mode', () => {
    BASES.concat(['INDIVIDUAL']).forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode });
        LAYERS.forEach((l) => {
            const decl = {};
            shaders.layers[SHADER[l]].uniforms.forEach((u) => { decl[u.name] = u.type; });
            const u = m.uniforms(l);
            Object.keys(u).forEach((k) => {
                if (k === 'u_a') assert.fail('u_a belongs to the engine (the deadman)');
                assert.ok(decl[k], mode + ' ' + l + ' sends ' + k + ' which the shader does not declare');
                assert.strictEqual(u[k].length, { float: 1, vec2: 2, vec3: 3, vec4: 4 }[decl[k]], mode + ' ' + l + '.' + k);
                assert.ok(u[k].every((x) => typeof x === 'number' && isFinite(x)), mode + ' ' + l + '.' + k + ' ' + u[k]);
            });
            // everything the shader needs except the samplers, u_a (engine) is sent
            Object.keys(decl).forEach((k) => { if (decl[k] !== 'sampler2D' && k !== 'u_a') assert.ok(u[k], mode + ' ' + l + ' is missing ' + k); });
        });
    });
});

test('no invented values: null / stale inputs give dashes, flags off, empty tracks', () => {
    const m = mk({}, { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null });
    const rd = m.uniforms('read');
    assert.deepStrictEqual(rd.u_sd.slice(0, 3), [M.GLYPH['-'], M.GLYPH['-'], -1]);
    assert.strictEqual(rd.u_sd[3], 0);
    assert.strictEqual(m.uniforms(TACH(m)).u_d0[0], 0, 'no rpm: the tach is empty');
    assert.strictEqual(m.uniforms(SPEEDO(m)).u_d0[0], 0, 'no speed: the speedometer ribbon is empty (0.3.0)');
    const g = m.uniforms('gear');
    assert.strictEqual(g.u_gd[0], M.GLYPH['-']);
    assert.strictEqual(g.u_gw[1], 0);
    assert.deepStrictEqual(g.u_rg, [M.GLYPH['-'], M.GLYPH['-'], M.GLYPH['-'], M.GLYPH['-']], 'no rpm: four dashes, no number');
    assert.strictEqual(g.u_lp[3], 0, 'no limit chip without an oil temperature');
    const t = m.uniforms('temps');
    assert.strictEqual(t.u_da[3], 0); assert.strictEqual(t.u_db[3], 0);
    assert.strictEqual(t.u_ba[3], 0); assert.strictEqual(t.u_bb[3], 0);
    assert.strictEqual(m.view.speedInt, null);
    // no oil: only the nominal ceiling
    assert.ok(Math.abs(m.uniforms(TACH(m)).u_d1[0] - 65) < 1e-9, 'the predicted limit is the ceiling');
    assert.ok(Math.abs(m.uniforms(TACH(m)).u_d0[2] - 65) < 1e-9);
});

test('the dials: the tip index is rpm / rpmMax * 70, the red zone starts at the ceiling, the limit is advisory', () => {
    const m = mk({}, Object.assign({}, CAR, { rpm: 3500 }));
    const d = m.uniforms(TACH(m));
    assert.ok(Math.abs(d.u_d0[0] - 35) < 0.1, String(d.u_d0[0]));
    assert.ok(Math.abs(d.u_d0[2] - 6500 / 7000 * 70) < 1e-9);
    assert.ok(d.u_d1[0] <= d.u_d0[2], 'the predicted limit is never above the ceiling');
    const cm = mk({}, Object.assign({}, CAR, { rpm: 1500, oil: 45 })), cold = cm.uniforms(TACH(cm));
    assert.ok(cold.u_d1[0] < cold.u_d0[2], 'cold oil: the advisory zone starts below the ceiling: ' + cold.u_d1[0]);
    assert.ok(Math.abs(cold.u_d0[2] - 65) < 1e-9, 'the ceiling itself does not move');
    const chip = mk({}, Object.assign({}, CAR, { rpm: 1500, oil: 45 })).uniforms('gear');
    assert.strictEqual(chip.u_lp[3], 1, 'the limit chip says why');
    assert.strictEqual(mk({}, CAR).uniforms('gear').u_lp[3], 0, 'warm oil: no chip');
    // 0.3.0: the right ribbon is the speedometer: lit up to speed / speedMax * 70, the car's own value, no red zone, no limit, no shift flash
    const rm = mk({}, Object.assign({}, CAR, { speed: 130 })), r = rm.uniforms(SPEEDO(rm));
    assert.strictEqual(r.u_s2[3], 0, 'the speedometer has its lane');
    assert.ok(Math.abs(r.u_d0[0] - 130 / M.DEFAULTS.speedMax * 70) < 1e-9, 'speed tip: ' + r.u_d0);
    assert.deepStrictEqual(r.u_d0.slice(1), [0, 70, 70], 'no red zone on the speedometer');
    assert.deepStrictEqual(r.u_d1, [70, 0, 70, 70], 'no limit, no shift flash, one colour');
    const fm = mk({}, Object.assign({}, CAR, { speed: 400 }));
    assert.strictEqual(fm.uniforms(SPEEDO(fm)).u_d0[0], 70, 'clamped at the end of the scale');
    const tm = mk({}, CAR);
    assert.strictEqual(tm.uniforms(TACH(tm)).u_s2[3], 0, 'the tach has its lane');
});

test('the dial knots (12, in three vectors) are packed two coordinates to a float (0.5 px), all inside the panel, exactly representable in fp32', () => {
    assert.strictEqual(M.NK, 12);
    BASES.concat(['INDIVIDUAL']).forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode });
        ['dial_l', 'dial_r'].forEach((l) => {
            const u = m.uniforms(l);
            assert.strictEqual(u.u_k3, undefined, 'three knot vectors');
            for (let k = 0; k < 3; k++) u['u_k' + k].forEach((v) => {
                assert.ok(Number.isInteger(v) && v >= 0 && v < 16777216, mode + ' ' + l + ' knot ' + v);
                const x = Math.floor(v / 4096) / 2, y = (v % 4096) / 2;
                assert.ok(x >= 0 && x <= 1920 && y >= 0 && y <= 720, mode + ' ' + l + ' knot at ' + x + ',' + y);
            });
        });
    });
});

test('the shift cue needs a valid rpm, a forward gear in D, and the (predicted) redline within the margin', () => {
    const at = (car, cfg) => mk(cfg || {}, car).view.shift;
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: 3000 })), 0);
    assert.ok(at(Object.assign({}, CAR, { rpm: 6200 })) > 0, 'near the redline');
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: 6600, stage: 'N', gear: 0 })), 0, 'not in D');
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: 6600, stage: 'P', gear: 0 })), 0);
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: 6600, gear: 0 })), 0, 'no gear');
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: null })), 0, 'no rpm');
    // cold oil: the predicted limit is low, so the cue comes early
    assert.ok(at(Object.assign({}, CAR, { rpm: 3800, oil: 40 })) > 0, 'cold oil, cue before 4000');
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: 3800, oil: 98 })), 0);
    assert.strictEqual(at(Object.assign({}, CAR, { rpm: 6300 }), { shiftBefore: 0 }), 0, 'cue off with 0 margin until the limit itself');
});

test('the speed numeral is the rounded car speed, the shelf bar is its fraction', () => {
    [0, 1, 49.4, 49.6, 87, 130.5, 250].forEach((v) => {
        const m = mk({}, Object.assign({}, CAR, { speed: v }));
        assert.strictEqual(m.view.speedInt, Math.round(v), String(v));
        assert.ok(Math.abs(m.uniforms('read').u_rb[3] - Math.min(1, v / M.DEFAULTS.speedMax)) < 1e-9);
    });
});

test('the needle is the only smoothed value: it reaches the rpm within a second, and a falling rpm falls', () => {
    const m = mk({}, Object.assign({}, CAR, { rpm: 5000 }));
    assert.ok(Math.abs(m.rpmDisp - 5000) < 5);
    for (let i = 0; i < 30; i++) m.step(33, Object.assign({}, CAR, { rpm: 1000 }));
    assert.ok(Math.abs(m.rpmDisp - 1000) < 5);
});

test('night: dims to the night level (follows the car, or the setting), never below 0.2', () => {
    const d = mk({}, Object.assign({}, CAR, { dayNight: 1 })).uniforms('bg').u_t[2];
    const n = mk({}, Object.assign({}, CAR, { dayNight: 2 })).uniforms('bg').u_t[2];
    assert.ok(d > 0.99 && n < 0.7 && n >= 0.2, d + ' ' + n);
    const forced = mk({ dayNight: 'night' }, CAR).uniforms('bg').u_t[2];
    assert.ok(Math.abs(forced - n) < 1e-3);
    assert.ok(mk({ brightness: 40 }, CAR).uniforms('bg').u_t[2] >= 0.2 - 1e-9);
});

test('a mode change is one morph of MORPH_MS: knots move with a stagger, the dial rectangles do not change meanwhile, it ends on the target', () => {
    const m = mk({ modeSource: 'manual', manualMode: 'COMFORT' });
    const k0 = m.uniforms('dial_l').u_k0.slice();
    m.configure({ modeSource: 'manual', manualMode: 'SPORT' });
    m.step(11, CAR);
    const rl = m.rect('dial_l').join(), rr = m.rect('dial_r').join();
    let steps = 1, sawMid = false;
    while (m.morphT < 1 && steps < 200) {
        m.step(11, CAR); steps++;
        if (m.morphT < 1) {
            assert.strictEqual(m.rect('dial_l').join(), rl, 'the dial rectangle is stable during the morph');
            assert.strictEqual(m.rect('dial_r').join(), rr);
        }
        if (m.morphT > 0.3 && m.morphT < 0.7) {
            sawMid = true;
            const u = m.uniforms('dial_l');
            assert.notDeepStrictEqual(u.u_k0, k0);
            assert.ok(u.u_t[3] === 1, 'full strength: nothing dissolves, the shape travels');
        }
    }
    assert.ok(sawMid);
    assert.ok(Math.abs(steps * 11 - M.MORPH_MS) <= 22, 'the morph lasts ' + M.MORPH_MS + ' ms: ' + steps * 11);
    const sport = mk({ modeSource: 'manual', manualMode: 'SPORT' });
    for (let i = 0; i < 3; i++) m.step(33, CAR);
    assert.deepStrictEqual(m.uniforms('dial_l').u_k0, sport.uniforms('dial_l').u_k0, 'ends on the SPORT line');
    // a change that is interrupted starts from what is on screen, not from the old look
    const n = mk({ modeSource: 'manual', manualMode: 'COMFORT' });
    n.configure({ modeSource: 'manual', manualMode: 'SPORT' });
    for (let i = 0; i < 40; i++) n.step(11, CAR);
    const mid = n.uniforms('dial_l').u_k1.slice();
    n.configure({ modeSource: 'manual', manualMode: 'EFFICIENCY' });
    n.step(1, CAR);
    n.uniforms('dial_l').u_k1.forEach((v, i) => assert.ok(Math.abs(v - mid[i]) < 4096 * 20, 'continuous at the interruption'));
});

test('the geometry tables stay out of the zones at their end states (centres of the numerals and the readings)', () => {
    BASES.forEach((mode) => {
        const L = M.LAY[mode];
        const pts = { speed: [L.speed.x, L.speed.y], gear: [L.gear.x, L.gear.y], cool: [L.cool.x + 75, L.cool.y], oil: [L.oil.x + 75, L.oil.y], rpm: [L.rpm.x, L.rpm.y] };
        Object.keys(pts).forEach((k) => {
            const z = V.zonesAt(pts[k][0], pts[k][1], 40);
            assert.deepStrictEqual(z, [], mode + ' ' + k + ' is within 40 px of ' + z);
            assert.ok(pts[k][1] >= V.visibleFromY(pts[k][0]) + 60, mode + ' ' + k + ' is under the hood');
        });
    });
});

// ---------------------------------------------------------------------------------------------- the info block (0.3.0)
const S = require('../shared/nsk_signals');
const DEC = S.decode;

test('info block: range, consumption, tyres in the car\'s unit, the trip; dashes for what is not valid; now playing when it plays', () => {
    const base = Object.assign({}, CAR, { range: 412.4, cons: 9.84, consUnit: 'l/100km', tyres: { FL: 2.4, FR: 2.35, RL: null, RR: 2.5 }, pUnit: 'bar',
        tripKm: 37, tripMin: 64, avgSpeed: 51.4, speedUnit: 'km/h', title: null, artist: null });
    let inf = mk({}, base).info();
    const t = (k) => inf[k].text;
    assert.deepStrictEqual(Object.keys(inf), M.INFO_SLOTS.map((x) => x.key).concat(M.SCALE_KEYS));
    assert.strictEqual(t('val0'), '412 km');
    assert.strictEqual(t('sub0'), 'Ø 9.8 l/100km');
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR'].map(t), ['2.4', '2.4', '—', '2.5']);
    assert.strictEqual(t('ln2a'), '37 km  ·  1:04');
    assert.strictEqual(t('ln2b'), 'Ø 51 km/h');
    inf = mk({}, Object.assign({}, base, { pUnit: 'psi', tyres: { FL: 35.2, FR: 35, RL: 36, RR: 36 } })).info();
    assert.strictEqual(inf.lbl1.text, 'TYRES · PSI');
    assert.strictEqual(inf.tFL.text, '35', 'psi whole');
    inf = mk({}, Object.assign({}, base, { range: null, cons: null, tyres: null, pUnit: null, tripKm: null, tripMin: null, avgSpeed: null })).info();
    ['val0', 'tFL', 'tFR', 'tRL', 'tRR'].forEach((k) => assert.strictEqual(inf[k].text, '—', k));
    assert.strictEqual(inf.sub0.text, 'Ø —');
    assert.strictEqual(inf.ln2a.text, '—  ·  —');
    inf = mk({}, Object.assign({}, base, { title: 'Midnight City', artist: 'M83' })).info();
    assert.deepStrictEqual([inf.lbl2.text, inf.ln2a.text, inf.ln2b.text], ['NOW PLAYING', 'Midnight City', 'M83']);
});

test('info block: colours follow the palette and brightness; the start-up reveals it; the setting turns it off', () => {
    const m = new M.NskModel(atlas.meta, {});
    m.startupStart(false);
    m.step(1, CAR);
    assert.ok(m.info().val0.color[3] < 0.2, 'hidden at the start of the start-up');
    for (let i = 0; i < 200; i++) m.step(33, CAR);
    assert.strictEqual(m.info().val0.color[3], 1);
    const off = mk({ info: false });
    assert.strictEqual(off.info().val0.color[3], 0);
    assert.strictEqual(off.uniforms('info').u_i1[1], 0, 'no plates');
    const dim = mk({ brightness: 50 });
    assert.ok(dim.info().val0.color[0] < mk({}).info().val0.color[0], 'dimmer with the brightness');
    // the plates' layer: one rectangle, above BMW's strip, clear of every zone
    const r = mk({}).rect('info');
    assert.ok(r[1] + r[3] <= 652);
    Object.keys(V.ZONES).forEach((z) => { const q = V.ZONES[z]; assert.ok(r[0] + r[2] <= q[0] || r[0] >= q[2] || r[1] + r[3] <= q[1] || r[1] >= q[3], 'info plates in ' + z); });
});

test('info block signals: pressure / consumption / speed units, tyre values, now playing from either line order, text cleaned', () => {
    assert.deepStrictEqual([1, 2, 3, 'BAR', 'UNIT_KPA', 'PSI', 7, undefined].map(DEC.pressureUnitOf), ['bar', 'kPa', 'psi', 'bar', 'kPa', 'psi', null, null]);
    assert.deepStrictEqual([1, 2, 4, 'VERBRAUCH_IN_L_S_100KM', 9].map(DEC.consUnitOf), ['l/100km', 'mpg', 'km/l', 'l/100km', null]);
    assert.deepStrictEqual([1, 2, 'MPH__MLS', 'KM_S_H__KM', 5].map(DEC.speedUnitOf), ['km/h', 'mph', 'mph', 'km/h', null]);
    assert.deepStrictEqual([24, 410, 65532, 65535, 0, -3, 'x'].map(DEC.tyreOf), [2.4, 41, null, null, null, null, null]);
    assert.deepStrictEqual(DEC.mediaOf({ sink: 0, firstLineText: 'A', firstLineType: 3, secondLineText: 'B', secondLineType: 1 }), { title: 'A', artist: 'B' });
    assert.deepStrictEqual(DEC.mediaOf({ sink: 'FRONT', firstLineText: 'Artist', firstLineType: 'ARTIST', secondLineText: 'Song', secondLineType: 'TITLE' }), { title: 'Song', artist: 'Artist' });
    assert.strictEqual(DEC.mediaOf({ sink: 1, firstLineText: 'rear screen', firstLineType: 3 }), null, 'only the front screen');
    assert.deepStrictEqual(DEC.mediaOf({ threeRowText: 'One\nTwo\nThree' }), { title: 'One', artist: 'Two' });
    assert.strictEqual(DEC.cleanText('  a\u0007b\n\tc  '), 'a b c');
    assert.strictEqual(Array.from(DEC.cleanText('x'.repeat(200))).length, 64);
    // every character of the strings the block itself writes is in the font
    const tf = require('../shared/nsk_textfont');
    const have = new Set(tf.glyphs.split(' ').map((g) => Number(g.split(':')[0])));
    'RANGE TYRES · BAR KPA PSI NOW PLAYING TRIP Ø — km l/100km mpg km/l km/h mph 0123456789 :.'.split('').forEach((c) => assert.ok(have.has(c.charCodeAt(0)), 'the font lacks ' + JSON.stringify(c)));
    for (let c = 0x410; c < 0x450; c++) assert.ok(have.has(c), 'the font lacks U+' + c.toString(16));
});

run('model.test.js').then((n) => process.exit(n ? 1 : 0));
