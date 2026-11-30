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
    assert.strictEqual(m.uniforms('dial_l').u_k0[3], 0);
    assert.strictEqual(m.uniforms('dial_l').u_k0[2], 0);
    assert.strictEqual(m.uniforms('gear').u_gd[0], M.GLYPH['-']);
    assert.strictEqual(m.uniforms('gear').u_gw[1], 0);
    assert.strictEqual(m.uniforms('dial_r').u_k0[3], 0);
    assert.strictEqual(m.uniforms('dial_r').u_k1[3], 0);
    const t = m.uniforms('temps');
    assert.strictEqual(t.u_da[3], 0); assert.strictEqual(t.u_db[3], 0);
    assert.strictEqual(m.view.speedInt, null);
    // no oil: only the nominal ceiling
    assert.ok(Math.abs(m.uniforms('dial_l').u_m[0] - 6500 / 7000) < 1e-9);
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
        assert.ok(Math.abs(m.uniforms('read').u_rb[3] - Math.min(1, v / 260)) < 1e-9);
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

test('a mode change involving MOTORSPORT does not travel through the gear bracket: dissolve, swap, fade in', () => {
    const m = mk({ modeSource: 'manual', manualMode: 'COMFORT' });
    m.configure({ modeSource: 'manual', manualMode: 'MOTORSPORT' });
    let minFade = 1, sawOld = false, sawNew = false;
    for (let i = 0; i < 50; i++) {
        m.step(33, CAR);
        const f = m.uniforms('temps').u_t[3];
        minFade = Math.min(minFade, f);
        const x = m.view.L.lay.cool.x;
        assert.ok(x === 1300 || x === 1790, 'temps never at an in-between x: ' + x);
        if (x === 1300) sawOld = true; else sawNew = true;
    }
    assert.ok(minFade < 0.05 && sawOld && sawNew, 'dissolved at the swap: ' + minFade);
    assert.strictEqual(m.uniforms('temps').u_t[3], 1, 'fully back at the end');
    // and a pair that does not involve MOTORSPORT travels smoothly, at full strength
    const k = mk({ modeSource: 'manual', manualMode: 'COMFORT' });
    k.configure({ modeSource: 'manual', manualMode: 'SPORT' });
    for (let i = 0; i < 10; i++) { k.step(33, CAR); assert.strictEqual(k.uniforms('dial_l').u_t[3], 1); }
});

test('the geometry tables stay out of the zones at their end states (centres of the numerals and the readings)', () => {
    BASES.forEach((mode) => {
        const L = M.LAY[mode];
        const pts = { speed: [L.speed.x, L.speed.y], gear: [L.gear.x, L.gear.y], cool: [L.cool.x, L.cool.y], oil: [L.oil.x, L.oil.y] };
        Object.keys(pts).forEach((k) => {
            const z = V.zonesAt(pts[k][0], pts[k][1], 40);
            assert.deepStrictEqual(z, [], mode + ' ' + k + ' is within 40 px of ' + z);
            assert.ok(pts[k][1] >= V.visibleFromY(pts[k][0]) + 60, mode + ' ' + k + ' is under the hood');
        });
    });
});

run('model.test.js').then((n) => process.exit(n ? 1 : 0));
