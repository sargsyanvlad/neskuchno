'use strict';
// The pure model (shared/nsk_model.js): mapping, predictive redline, layout, rectangles, uniforms, no invented values.
const assert = require('assert');
const { test, run } = require('./harness');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');
const shaders = require('../shared/nsk_shaders');
const V = require('../shared/visible');
const H = require('./helpers');

const CAR = { rpm: 2100, speed: 87, coolant: 91, oil: 98, stage: 'D', gear: 6, program: 'D', driveMode: 4, dayNight: 1 };
const LAYERS = ['bg', 'dial_l', 'dial_r', 'temps', 'read', 'gear'];
const SHADER = { bg: 'bg', dial_l: 'dial', dial_r: 'dial', temps: 'temps', read: 'read', gear: 'gear' };
const BASES = ['SPORT', 'M'];          // 0.7.0: three looks; Dec 5 2026: COMFORT gone
// the rev counter's and the speedometer's layers: the rev counter on the left (in M both are rev counters; COMFORT had it on the right)
const TACH = () => 'dial_l', SPEEDO = () => 'dial_r';
const mk = (cfg, car) => { const m = new M.NskModel(atlas.meta, cfg || {}); for (let i = 0; i < 80; i++) m.step(33, car || CAR); return m; };
// SPORT on its way to a mode, one frame in: the ribbons of a look that has its own layer (M, the 0.9.0 looks) are only drawn while it changes
const midTo = (mode, car) => { const m = mk({ modeSource: 'manual', manualMode: 'SPORT' }, car); m.configure({ modeSource: 'manual', manualMode: mode }); m.step(33, car); return m; };

test('drive mode mapping (0.7.0; COMFORT gone Dec 5 2026): Sport and Sport+ give SPORT, everything else ID8M (M without text layers); the car\'s own names for the label', () => {
    const want = { 1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'SPORT', SPORT_EXPERT: 'SPORT', 3: 'ID8M', 4: 'ID8M', 5: 'ID8M', 6: 'ID8M', 7: 'ID8M', ECO_PRO_EFFICIENT: 'ID8M', 8: 'ID8M', 9: 'ID8M', 10: 'ID8M' };
    Object.keys(want).forEach((k) => assert.strictEqual(M.modeFromDrive(isNaN(k) ? k : Number(k)), want[k], 'drive mode ' + k));
    [null, undefined, 0, 11, 99, 'NOPE'].forEach((v) => assert.strictEqual(M.modeFromDrive(v), null, String(v)));
    assert.deepStrictEqual(M.MODES, ['SPORT', 'M', 'ID8', 'ID8M', 'RING']);     // 0.9.0: four more, by hand only; Dec 5 2026: COMFORT gone; Dec 6 2026: FIVE DIAL gone
    for (let v = 0; v <= 12; v++) assert.ok([null, 'SPORT', 'ID8M'].indexOf(M.modeFromDrive(v)) >= 0, 'drive mode ' + v + ': M, ID8 and RING only by hand');
    assert.strictEqual(M.DEFAULTS.manualMode, 'M');
    const names = { 1: 'SPORT', 2: 'SPORT PLUS', 3: 'INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT PLUS', 6: 'INDIVIDUAL', 7: 'ECO PRO', 8: 'ECO PRO PLUS', 9: 'INDIVIDUAL', 10: 'ADAPTIVE', SPORT_EXPERT: 'SPORT PLUS' };
    Object.keys(names).forEach((k) => assert.strictEqual(M.driveName(isNaN(k) ? k : Number(k)), names[k], 'name of ' + k));
    [null, undefined, 0, 11].forEach((v) => assert.strictEqual(M.driveName(v), null, String(v)));
    // a saved choice of a look that is gone (MOTORSPORT, STEALTH, INDIVIDUAL; COMFORT since Dec 5 2026) shows M
    ['MOTORSPORT', 'STEALTH', 'INDIVIDUAL', 'COMFORT'].forEach((old) => assert.strictEqual(mk({ modeSource: 'manual', manualMode: old }).mode, 'M', old));
});

test('the drive label (0.7.0): the car\'s drive mode on every look, with S / M in D; a dash without it; no tray of the look\'s own name', () => {
    const label = (mode, car) => mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, car)).info().drv;
    BASES.forEach((mode) => {
        assert.strictEqual(label(mode, { driveMode: 6, program: 'D' }).text, 'INDIVIDUAL', mode);
        assert.strictEqual(label(mode, { driveMode: 2, program: 'S' }).text, 'SPORT PLUS  \u00b7  S', mode);
        assert.strictEqual(label(mode, { driveMode: 7, program: 'M' }).text, 'ECO PRO  \u00b7  M', mode);
        assert.strictEqual(label(mode, { driveMode: 4, program: 'S', stage: 'P' }).text, 'COMFORT', mode + ': no programme outside D');
        assert.strictEqual(label(mode, { driveMode: null }).text, '\u2014', mode + ': a dash, never a last value');
        assert.ok(label(mode, { driveMode: 4 }).color[3] > 0.99);
    });
    const m = mk({}, Object.assign({}, CAR, { driveMode: 6 }));
    assert.strictEqual(m.mode, 'ID8M', 'the car\'s Individual shows ID8M (the owner\'s pick, Dec 5 2026)');
    assert.deepStrictEqual(m.uniforms('read').u_ml, [0, 0, 0, 0], 'the tray\'s sprite of the look\'s name is not drawn under it');
    // no look has the tray (the wordmark and the look's name) since COMFORT went (Dec 5 2026), with text layers or without
    m.textLayers = false; m.step(33, CAR);
    assert.strictEqual(m.uniforms('read').u_mp[3], 0, 'no tray');
    const nt = mk({}, Object.assign({}, CAR, { driveMode: 4 })); nt.textLayers = false;
    for (let i = 0; i < 80; i++) nt.step(33, Object.assign({}, CAR, { driveMode: 4 }));
    assert.strictEqual(nt.mode, 'M', 'without text layers the car\'s Comfort shows M');
});

test('SPORT\'s right bar (0.7.0): the sport display\'s boost (0..2 bar) with its word and value, empty with a dash without it', () => {
    const sp = (car) => mk({ modeSource: 'manual', manualMode: 'SPORT' }, Object.assign({}, CAR, car));
    const a = sp({ boost: 1.12, pUnit: 'bar' });
    assert.ok(Math.abs(a.uniforms('dial_r').u_d0[0] - 1.12 / 2 * 70) < 1e-6, 'filled to 1.12 of 2 bar: ' + a.uniforms('dial_r').u_d0);
    assert.strictEqual(a.info().bstV.text, '1.1 bar');
    assert.strictEqual(a.info().bstL.text, 'BOOST');
    assert.strictEqual(sp({ boost: 1.12, pUnit: 'psi' }).info().bstV.text, '16 psi');
    assert.strictEqual(sp({ boost: 1.12, pUnit: 'kPa' }).info().bstV.text, '112 kPa');
    const n = sp({ boost: null, pUnit: 'bar' });
    assert.strictEqual(n.uniforms('dial_r').u_d0[0], 0, 'empty');
    assert.strictEqual(n.info().bstV.text, '\u2014 bar');
    assert.strictEqual(mk({}, CAR).info().bstV.color[3], 0, 'no boost text in M');
    const S = require('../shared/nsk_signals').decode;
    assert.strictEqual(S.boostOf(112, 'bar'), 1.12);
    assert.ok(Math.abs(S.boostOf(160, 'psi') - 16 / 14.5038) < 1e-9);
    assert.strictEqual(S.boostOf(255, 'bar'), null);
    assert.strictEqual(S.boostOf(undefined, 'bar'), null);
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
    BASES.forEach((mode) => check(mk({ modeSource: 'manual', manualMode: mode }), mode));
    // mid-morph rectangles, every ordered pair
    BASES.forEach((a) => BASES.forEach((b) => {
        if (a === b) return;
        const m = mk({ modeSource: 'manual', manualMode: a });
        m.configure({ modeSource: 'manual', manualMode: b });
        for (let i = 0; i < 40; i++) { m.step(33, CAR); check(m, a + '>' + b + '@' + i); }
    }));
});

test('uniforms: only names the shader declares, right widths, all finite, for every mode', () => {
    BASES.forEach((mode) => {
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
            // everything the shader needs except the samplers, u_a (engine) is sent; a layer hidden under a look's own one (M's ribbons) only its
            // 1 px rectangle and a zero u_t: nothing that changes (Dec 5 2026)
            if (m.rect(l).join() === '0,0,1,1' && u.u_t.every((x) => x === 0)) { assert.deepStrictEqual(Object.keys(u), ['u_box', 'u_t'], mode + ' ' + l + ' hidden'); return; }
            Object.keys(decl).forEach((k) => { if (decl[k] !== 'sampler2D' && k !== 'u_a') assert.ok(u[k], mode + ' ' + l + ' is missing ' + k); });
        });
    });
});

test('no invented values: null / stale inputs give dashes, flags off, empty tracks', () => {
    const none = { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null };
    const m = mk({ modeSource: 'manual', manualMode: 'SPORT' }, none);         // the shaders' own readings (M's are text layers)
    const rd = m.uniforms('read');
    assert.deepStrictEqual(rd.u_sd.slice(0, 3), [M.GLYPH['-'], M.GLYPH['-'], -1]);
    assert.strictEqual(rd.u_sd[3], 0);
    assert.strictEqual(m.uniforms(TACH(m)).u_d0[0], 0, 'no rpm: the tach is empty');
    assert.strictEqual(m.uniforms(SPEEDO(m)).u_d0[0], 0, 'no boost: SPORT\'s right bar is empty');
    const sv = midTo('ID8', none);
    assert.strictEqual(sv.uniforms(SPEEDO(sv)).u_d0[0], 0, 'no speed: the speedometer ribbon (the own-layer looks\' one, while the look changes) is empty (0.3.0)');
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
    const sport = { modeSource: 'manual', manualMode: 'SPORT' };         // its arch: the ribbons of M are under its own layer
    const m = mk(sport, Object.assign({}, CAR, { rpm: 3500 }));
    const d = m.uniforms(TACH(m));
    assert.ok(Math.abs(d.u_d0[0] - 35) < 0.1, String(d.u_d0[0]));
    assert.ok(Math.abs(d.u_d0[2] - 6500 / 7000 * 70) < 1e-9);
    assert.ok(d.u_d1[0] <= d.u_d0[2], 'the predicted limit is never above the ceiling');
    const cm = mk(sport, Object.assign({}, CAR, { rpm: 1500, oil: 45 })), cold = cm.uniforms(TACH(cm));
    assert.ok(cold.u_d1[0] < cold.u_d0[2], 'cold oil: the advisory zone starts below the ceiling: ' + cold.u_d1[0]);
    assert.ok(Math.abs(cold.u_d0[2] - 65) < 1e-9, 'the ceiling itself does not move');
    const chip = mk({}, Object.assign({}, CAR, { rpm: 1500, oil: 45 })).uniforms('gear');
    assert.strictEqual(chip.u_lp[3], 1, 'the limit chip says why');
    assert.strictEqual(mk({}, CAR).uniforms('gear').u_lp[3], 0, 'warm oil: no chip');
    // 0.3.0: the right ribbon is the speedometer: lit up to speed / speedMax * 70, the car's own value, no red zone, no limit, no shift flash
    // (since COMFORT went, Dec 5 2026, only the own-layer looks' ribbons, which carry a mode change, are speedometers)
    const rm = midTo('ID8', Object.assign({}, CAR, { speed: 130 })), r = rm.uniforms(SPEEDO(rm));
    assert.strictEqual(r.u_s2[3], 0, 'the speedometer has its lane');
    assert.ok(Math.abs(r.u_d0[0] - 130 / M.DEFAULTS.speedMax * 70) < 1e-9, 'speed tip: ' + r.u_d0);
    assert.deepStrictEqual(r.u_d0.slice(1), [0, 70, 70], 'no red zone on the speedometer');
    assert.deepStrictEqual(r.u_d1, [70, 0, 70, 70], 'no limit, no shift flash, one colour');
    const fm = midTo('ID8', Object.assign({}, CAR, { speed: 400 }));
    assert.strictEqual(fm.uniforms(SPEEDO(fm)).u_d0[0], 70, 'clamped at the end of the scale');
    const tm = mk(sport, CAR);
    assert.strictEqual(tm.uniforms(TACH(tm)).u_s2[3], 0, 'the tach has its lane');
    // M: its ribbons settled under its own layer send nothing that changes (a 1 px rectangle, alpha 0); SPORT's hidden mside layer likewise
    const mm = mk({}, Object.assign({}, CAR, { rpm: 3500 }));
    ['dial_l', 'dial_r'].forEach((l) => assert.deepStrictEqual(mm.uniforms(l), { u_box: [0, 0, 1, 1], u_t: [0, 0, 0, 0] }, 'M: ' + l));
    assert.deepStrictEqual(m.uniforms('mside').u_t, [0, 0, 0, 0], 'SPORT: mside hidden');
    assert.strictEqual(m.uniforms('mside').u_st, undefined, 'SPORT: no rpm to the hidden mside layer');
});

const unsq = (t) => t.replace(/[\ue000-\ue07f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000));     // the M font's squared numerals, read back
test('M (0.6.0; Dec 5 2026 after the ID7 Sport picture): the mside layer draws both rev counters (boomerangs, the rpm along the rim), mgauge the corner arcs, the car and the bars; the ribbons give way', () => {
    const car = Object.assign({}, CAR, { rpm: 3500, speed: 134, gear: 4, oil: 104, coolant: 93 });
    const m = mk({ modeSource: 'manual', manualMode: 'M' }, car);
    assert.ok(m.to.twin && m.to.ms === 1);
    // the ribbons have a 1 px rectangle and no alpha; the mside and mgauge layers stay above BMW's strip
    ['dial_l', 'dial_r'].forEach((l) => { assert.deepStrictEqual(m.rect(l), [0, 0, 1, 1]); assert.strictEqual(m.uniforms(l).u_t[3], 0); });
    ['mside', 'mgauge'].forEach((l) => { const r = m.rect(l); assert.ok(r[0] >= 0 && r[0] + r[2] <= 1920 && r[1] + r[3] <= 652, l + ' ' + r); });
    // the scale runs to the next even thousand over rpmMax (7000: 8000), as the picture's 0 2 4 6 8
    const u = m.uniforms('mside');
    assert.ok(Math.abs(u.u_st[0] - 3500 / 8000) < 0.01, 'lit to 3500 of 8000 rpm: ' + u.u_st);
    assert.ok(Math.abs(u.u_st[1] - 6500 / 8000) < 1e-9, 'the red end from the ceiling');
    assert.deepStrictEqual(u.u_ky.slice(0, 2), [8, 1], 'eight thousands, the rev counters shown');
    // the edges are the measured ones; the band is a boomerang (narrow ends, wide bend) and the rpm runs evenly along the rim
    const S = M.M_SIDE, hyp = (k, y) => { const d = y - k[4]; return k[0] + k[1] * d + k[2] * (Math.sqrt(d * d + k[3] * k[3]) - k[3]); };
    const w = (y) => Math.min(hyp(S.inn, y), S.innMax) - hyp(S.rim, y);
    assert.ok(w(S.yT) < 55 && w(S.rim[4]) > 75 && w(S.yB) < 70, 'widths ' + [w(S.yT), w(S.rim[4]), w(S.yB)].map(Math.round));
    assert.ok(S.yT === 118 && S.yB === 612, 'the picture\'s 8 and 0, on the panel');
    const len = [];
    for (let k = 0; k < 8; k++) {
        let L = 0, y0 = M.mY(k / 8), x0 = hyp(S.rim, y0);
        for (let i = 1; i <= 50; i++) { const y = M.mY((k + i / 50) / 8), x = hyp(S.rim, y); L += Math.hypot(x - x0, y - y0); x0 = x; y0 = y; }
        len.push(L);
    }
    assert.ok(Math.max.apply(null, len) / Math.min.apply(null, len) < 1.05, 'the thousands along the rim: ' + len.map(Math.round));
    assert.ok(Math.abs(M.mY(0) - S.yB) < 1 && Math.abs(M.mY(1) - S.yT) < 1, 'the band ends at 0 and at the top');
    // the numerals: 0 2 4 6 and the top on both rev counters in the squared numerals; the right wing's bars' scales at the odd keys
    const inf = m.info(), shown = (p) => [0, 2, 4, 6, 7].map((k) => unsq(inf[p + k].text)).filter((t) => t).join(' ');
    assert.strictEqual(shown('sn'), '0 2 4 6 8');
    assert.strictEqual(shown('rn'), '0 2 4 6 8');
    assert.strictEqual([1, 3, 5].map((k) => inf['sn' + k].text).join(' '), '0 10 20', 'the consumption bar: 0 to 20 l/100 km');
    assert.strictEqual([1, 3, 5].map((k) => inf['rn' + k].text).join(' '), '0 50 100', 'the average speed bar');
    const sl = {}; m.slots().forEach((x) => { sl[x.key] = x; });
    assert.ok(M.SCALE_KEYS.concat(M.M_KEYS).every((k) => sl[k].font === 'm'), 'in the M font');
    assert.ok(sl.sn4.x > hyp(S.inn, M.mY(4 / 8)) && sl.rn4.x + sl.rn4.w < 1920 - hyp(S.inn, M.mY(4 / 8)), 'beside the bands, inside');
    // M's readings: D with the gear's number left of it (bstV), the speed in the squared numerals, the temperatures' numbers over their unit
    assert.strictEqual(unsq(inf.mGear.text), 'D');
    assert.strictEqual(unsq(inf.bstV.text), '4');
    assert.strictEqual(inf.bstL.text, '1/min x 1000');
    assert.strictEqual(unsq(inf.mSpeed.text), '134');
    assert.strictEqual(inf.mCoolV.text, '93');
    assert.strictEqual(inf.mOilV.text, '104');
    assert.strictEqual(inf.mCoolL.text, '°C');
    assert.ok(inf.mGear.color[3] > 0.99);
    const p = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { stage: 'P' })).info();
    assert.strictEqual(unsq(p.mGear.text), 'P');
    assert.strictEqual(p.bstV.text, '', 'no number beside P');
    const st = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { speed: null, coolant: null, rpm: null })).info();
    assert.strictEqual(unsq(st.mSpeed.text), '--');
    assert.strictEqual(st.mUnit.text, '', 'NO DATA (the read layer) instead of the unit');
    assert.strictEqual(st.mCoolV.text, '—');
    assert.strictEqual(mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { rpm: null })).uniforms('mside').u_st[0], -1, 'no rpm: no fill, no bar');
    // the corner arcs: the coolant's and the oil's share of their range; none: -1 (no needle, nothing lit)
    const g = m.uniforms('mgauge');
    assert.deepStrictEqual(g.u_gv.slice(0, 2).map((v) => Math.round(v * 1000) / 1000), [(93 - 50) / 80, (104 - 50) / 100].map((v) => Math.round(v * 1000) / 1000));
    assert.deepStrictEqual(mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { coolant: null, oil: null })).uniforms('mgauge').u_gv.slice(0, 2), [-1, -1]);
    // the wings: the tyres round the car (pressures; temperatures in the car's unit), the averages over their bars; dashes without them
    const w2 = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { tyres: { FL: 2.4, FR: 2.4, RL: 2.5, RR: 2.6 }, pUnit: 'bar',
        tyreTemps: { FL: 34, FR: 33.6, RL: null, RR: 25 }, cons: 7.14, consUnit: 'l/100km', avgSpeed: 76.4, speedUnit: 'km/h' }));
    const wi = w2.info();
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR'].map((k) => wi[k].text), ['2.4', '2.4', '2.5', '2.6']);
    assert.deepStrictEqual(['wr0', 'wr1', 'wr2', 'wr3'].map((k) => wi[k].text), ['34', '34', '—', '25']);
    assert.deepStrictEqual([wi.unit0.text, wi.sub0.text, wi.lbl1.text], ['bar', '°C', 'TYRES']);
    assert.deepStrictEqual([wi.lbl0.text, wi.val0.text, wi.lbl2.text, wi.ln2a.text], ['Ø l/100 km', '7.1', 'Ø km/h', '76']);
    assert.deepStrictEqual(w2.uniforms('mgauge').u_r0.slice(2), [217.8, 7.14 / 20]);
    const f = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { tyreTemps: { FL: 35, FR: 35, RL: 35, RR: 35 }, tUnit: 'F' })).info();
    assert.strictEqual(f.wr0.text, '95', 'in the car\'s unit');
    assert.strictEqual(f.sub0.text, '°F');
    // the info block's setting off: the tyres, their temperatures, the bars and their scales go; the arcs stay
    const off = mk({ modeSource: 'manual', manualMode: 'M', info: false }, car);
    assert.strictEqual(off.uniforms('mgauge').u_gc[2], 0);
    assert.ok(['wr0', 'sn1', 'rn3'].every((k) => off.info()[k].color[3] === 0));
    assert.ok(off.info().wr4.color[3] > 0, 'COOLANT over its arc');
    // the shaders' own gear, speed and temperature rows give way to the text layers ...
    assert.strictEqual(m.uniforms('read').u_nv[0], 0);
    assert.strictEqual(m.uniforms('gear').u_gd[0], -1);
    assert.strictEqual(m.uniforms('temps').u_c0[3], 0);
    // ... but not on a service without text layers: then M keeps them
    const nt = mk({ modeSource: 'manual', manualMode: 'M' }, car);
    nt.textLayers = false;
    nt.step(33, car);
    assert.strictEqual(nt.uniforms('read').u_nv[0], 1);
    assert.strictEqual(nt.uniforms('gear').u_gd[0], 4);
    assert.ok(nt.uniforms('temps').u_c0[3] > 0.99);
    assert.strictEqual(nt.info().mGear.color[3], 0);
    // the shift layer is the rail under the gear and the triangles beside it, one segment, never lit, even at the limit
    const hot = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { rpm: 6450, gear: 3 }));
    assert.ok(hot.view.shift > 0, 'the shift cue is on (the rev counters flash)');
    assert.deepStrictEqual(hot.uniforms('shift').u_sl.slice(0, 2).concat([hot.uniforms('shift').u_sl[3]]), [0, 0, 1], 'the rail stays a rail');
    const sr = hot.rect('shift'), sb = hot.uniforms('shift').u_sb;
    assert.ok(sr[1] <= sb[1] - 64.2 - 10.9, 'the triangles inside the shift layer\'s rectangle: ' + sr);
    // every design: the side layout (the info block in the wings; no cards), M's own text layers alpha 0 elsewhere
    Object.keys(M.DESIGNS).forEach((d) => {
        const md = mk({ modeSource: 'manual', manualMode: 'M', design: d }, car);
        const iu = md.uniforms('info');
        assert.ok(iu.u_i1[1] === 0 || (iu.u_r0[3] === 0 && iu.u_r1[3] === 0 && iu.u_r2[3] === 0), d + ': no cards');      // 0.9.4: nothing to draw, nothing sent
        md.slots().filter((x) => M.INFO_SLOTS.some((y) => y.key === x.key)).forEach((x) => assert.ok(x.x + x.w <= 500 || x.x >= 1460, d + ' ' + x.key + ' at ' + x.x));
    });
    // SPORT keeps its ribbons and the shaders' readings; the mside and mgauge layers are 1 px rectangles there
    const c = mk({ modeSource: 'manual', manualMode: 'SPORT' }, car);
    assert.ok(!c.to.twin && c.rect('dial_l')[2] > 1 && c.uniforms('dial_l').u_t[3] === 1, 'SPORT: its arch');
    assert.deepStrictEqual(c.rect('mside'), [0, 0, 1, 1]);
    assert.deepStrictEqual(c.rect('mgauge'), [0, 0, 1, 1]);
    assert.deepStrictEqual(c.uniforms('mgauge').u_t, [0, 0, 0, 0], 'SPORT: mgauge hidden');
    assert.strictEqual(c.info().mGear.color[3], 0);
    assert.strictEqual(c.uniforms('read').u_nv[0], 1);
});

test('the 0.9.0 looks: each draws with its own layer (hexa: ID8; isport and isrev: ID8 SPORT; rings and wring: WHITE RING) and its numerals; a layer left behind keeps alpha 0; no text layers: M', () => {
    const own = { ID8: ['hexa'], ID8M: ['isport', 'isrev'], RING: ['rings', 'wring'] };
    const OWN = ['hexa', 'rings', 'wring', 'isport', 'isrev'];
    const alpha = (m, l) => (l === 'hexa' ? m.uniforms(l).u_hv[1] : l === 'rings' ? m.uniforms(l).u_rv[1] : l === 'wring' ? m.uniforms(l).u_we[3] : l === 'isrev' ? m.uniforms(l).u_ra[0] : m.uniforms(l).u_ia[0]);
    Object.keys(own).forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode, info: false }, Object.assign({ fuel: 41.5, boost: 0.42 }, CAR));
        const ls = own[mode], others = OWN.filter((x) => ls.indexOf(x) < 0);
        assert.strictEqual(m.mode, mode);
        ls.forEach((l) => assert.ok(m.rect(l)[2] > 600 && alpha(m, l) === 1, mode + ': ' + l + ' draws'));
        ['dial_l', 'dial_r', 'mside'].concat(others).forEach((x) => assert.deepStrictEqual(m.rect(x), [0, 0, 1, 1], mode + ': ' + x + ' is a 1 px rectangle'));
        others.forEach((x) => {
            assert.strictEqual(alpha(m, x), 0, mode + ': ' + x + ' alpha 0');
            assert.deepStrictEqual(m.uniforms(x).u_t, [0, 0, 0, 0], mode + ': ' + x + ' gets no start-up reveal (no traffic)');
        });
        const inf = m.info();
        if (mode === 'ID8M') {         // ID8 SPORT (Dec 6 2026): the rev bar's thousands 0..8 (rn0..rn7, sn7), the gauges' labels (sn1..sn6); D and the gear
            assert.deepStrictEqual(M.SCALE_KEYS.map((k) => unsq(inf[k].text)).join(' '), ' 160 100 50 1/1 1/2 0 8 0 1 2 3 4 5 6 7', mode + ': the rev bar\'s numerals, the gauges\' labels');
            assert.ok(inf.rn3.color[3] > 0 && inf.sn2.color[3] > 0 && inf.sn0.color[3] === 0, mode + ': shown with the info block off; the empty key hidden');
            assert.strictEqual(unsq(inf.mGear.text), 'D6');
            assert.strictEqual(inf.bstL.text, 'RPM x 1000');
            const r = m.uniforms('isrev');      // the rpm on the 0..8 bar, the ceiling; coolant 91 on 50 / 100 / 160 (100 half way up), fuel 41.5 of 83 l
            assert.ok(Math.abs(r.u_ra[1] - 2100 / 8000) < 1e-6 && Math.abs(r.u_g0[3] - 3 / 7) < 1e-6 && Math.abs(r.u_g1[3] - 4 / 7) < 1e-6 && Math.abs(r.u_gz[0] - 4 / 7) < 1e-6, mode + ': the bar and the gauges (whole segments: 91 degC 3 of 7, half a tank 4)');
            const sum = (k) => inf[k].color[0] + inf[k].color[1] + inf[k].color[2];
            assert.ok(sum('rn2') > sum('rn3') && sum('rn3') === sum('rn1'), mode + ': the numeral at the rpm (2100: 2) bright, the others grey');
            const cold = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { oil: 50 })), sh = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { rpm: 6300, gear: 3 }));
            assert.ok(cold.uniforms('isrev').u_ra[2] === cold.view.redl.rpm / 8000 && cold.view.redl.rpm < 7000, mode + ': the bar warms from the lower limit on cold oil');
            assert.strictEqual(sh.uniforms('isrev').u_ra[3], 0.8, mode + ': the shift cue from the shift point, before the flash');
            const nd = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { coolant: null, fuel: null })).uniforms('isrev');
            assert.ok(nd.u_g0[3] === -1 && nd.u_g1[3] === -1, mode + ': no coolant, no fuel: no fill (the gauges show an empty dim track), never a last value');
            const lo = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { coolant: 52, fuel: 0 })).uniforms('isrev');
            assert.ok(lo.u_g0[3] === 1 / 7 && lo.u_g1[3] === 0, mode + ': a value above the foot lights one segment at least, an empty tank none');
            const mo = mk({ modeSource: 'manual', manualMode: mode });       // to SPORT: its own text fades out in its own places, never M's corner readings
            const at = (x) => { const o = {}; x.slots().forEach((sl) => { o[sl.key] = sl.x + ',' + sl.y; }); return o; }, before = at(mo), g0 = mo.info().mGear.text;
            mo.configure({ modeSource: 'manual', manualMode: 'SPORT' });
            for (let i = 0; i < 40; i++) {
                mo.step(33, CAR);
                const mi = mo.info(), now = at(mo);
                if (mo.morphT >= 1) break;
                assert.ok(['mCoolL', 'mCoolV', 'mOilL', 'mOilV'].every((k) => mi[k].text === '' || mi[k].color[3] === 0), mode + ' -> SPORT: no M corner reading at ' + mo.morphT);
                assert.ok(['mGear', 'mSpeed', 'mUnit'].every((k) => now[k] === before[k]) && (mi.mGear.text === g0 || mi.mGear.color[3] === 0), mode + ' -> SPORT: the gear and the speed stay in place at ' + mo.morphT);
            }
        } else if (mode === 'RING') {  // WHITE RING (Dec 5 2026): 0..260 every 20 and 0..8; its dials' words in the info keys, shown with the info block off
            assert.deepStrictEqual(M.SCALE_KEYS.concat(M.WR_KEYS).map((k) => inf[k].text).join(' '), '0 20 40 60 80 100 120 140 0 1 2 3 4 5 6 7 160 180 200 220 240 260 8');
            assert.ok(inf.wr5.color[3] > 0 && inf.wr6.color[3] > 0, mode + ': the scales\' numerals show');
            assert.deepStrictEqual(['lbl0', 'val0', 'lbl1', 'tRR', 'tFL', 'tFR', 'tRL', 'lbl2', 'ln2a', 'ln2b'].map((k) => inf[k].text),
                ['x1000 r/min', '50%', 'E', 'F', '-1.0', '0', '1.0', 'PRESS BAR', 'H', 'C']);
            assert.ok(inf.val0.color[3] > 0 && inf.unit0.color[3] === 0, mode + ': the words whatever the info setting, the empty keys hidden');
            assert.deepStrictEqual([inf.mGear.text, inf.mCoolV.text, inf.bstL.text, inf.bstV.text], ['D6', '91\u00b0C', 'BOOST', '0.4']);
            const w = m.uniforms('wring');
            assert.ok(Math.abs(w.u_wa[3] - 0.5) < 1e-3 && Math.abs(w.u_wd[3] - 0.605) < 1e-3 && w.u_wc[3] === -1, mode + ': fuel 41.5 of 83 l, 0.42 bar of -2..2, no set speed');
        } else {
            assert.ok(unsq(inf.sn1.text) === '40' && unsq(inf.sn7.text) === '280' && unsq(inf.rn3.text) === '3' && inf.sn1.color[3] > 0, mode + ': the scales\' numerals');
        }
        assert.ok(inf.mSpeed.color[3] > 0 && inf.mGear.color[3] > 0, mode + ': the speed and the gear as text layers');
        // leave it for M: the own layer ends hidden with alpha 0 (a layer keeps its last uniforms; the next morph gives it its whole rectangle again)
        m.configure({ modeSource: 'manual', manualMode: 'M' });
        for (let i = 0; i < 80; i++) m.step(33, CAR);
        ls.forEach((l) => {
            assert.deepStrictEqual(m.rect(l), [0, 0, 1, 1]);
            assert.strictEqual(alpha(m, l), 0, mode + ' -> M: ' + l + ' alpha 0');
        });
    });
    // a service without text layers: the three looks show M (their numerals and readings are text; M keeps the shaders' own)
    const t = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'RING' });
    t.textLayers = false;
    for (let i = 0; i < 80; i++) t.step(33, CAR);
    assert.strictEqual(t.mode, 'M');
    // Dec 6 2026: FIVE DIAL is gone; a choice of it saved on the car shows M
    const f = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'FIVE' });
    f.textLayers = true;
    for (let i = 0; i < 80; i++) f.step(33, CAR);
    assert.strictEqual(f.mode, 'M');
});

test('the scales are proportional (0.6.0): the thousands are evenly spread along every ribbon scale (SPORT; COMFORT\'s until Dec 5 2026; M: mY)', () => {
    ['SPORT'].forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode });
        m._ribbonsOf(m.to).forEach((r) => {
            const P = r.path, acc = [0];
            for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
            const at = (idx) => { let j = 0; while (j < P.length - 2 && P[j + 1][4] < idx) j++; const f = (idx - P[j][4]) / (P[j + 1][4] - P[j][4]); return acc[j] + f * (acc[j + 1] - acc[j]); };
            const g = []; for (let k = 1; k <= 7; k++) g.push(at(k * 10) - at((k - 1) * 10));
            assert.ok(Math.max.apply(null, g) / Math.min.apply(null, g) < 1.06, mode + ' ' + r.name + ': ' + g.map(Math.round));
        });
    });
});

test('the M font (0.6.0): the metrics the model sizes its text layers by are the baked font\'s; sq() picks the squared numerals', () => {
    const f = require('../shared/nsk_textfont_m');
    assert.strictEqual(M.MFONT.line, f.line);
    assert.deepStrictEqual(M.MFONT.sq, f.sq);
    assert.deepStrictEqual(M.MFONT.tx, f.tx);
    const have = {}; f.glyphs.split(' ').forEach((g) => { have[Number(g.split(':')[0])] = true; });
    '0123456789PRND-'.split('').forEach((c) => assert.ok(have[M.sq(c).charCodeAt(0)], 'squared ' + c));
    'COOLANT OIL km/h 0123456789\u00b0\u2014'.split('').forEach((c) => assert.ok(have[c.charCodeAt(0)], c));
});

test('the dial knots (12, in three vectors) are packed two coordinates to a float (0.5 px), all inside the panel, exactly representable in fp32', () => {
    assert.strictEqual(M.NK, 12);
    // every look's line: SPORT's as it is, the others' at the end of a change to them (settled, their ribbons are under their own layer)
    M.MODES.forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: 'SPORT' });
        if (mode !== 'SPORT') { m.configure({ modeSource: 'manual', manualMode: mode }); for (let i = 0; i < 400 && m.morphT < 0.97; i++) m.step(5, CAR); }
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
    // M to SPORT (COMFORT to SPORT until Dec 5 2026, when COMFORT went): M's ribbons come up from under its own layer as they travel
    const m = mk({ modeSource: 'manual', manualMode: 'M' });
    m.configure({ modeSource: 'manual', manualMode: 'SPORT' });
    m.step(11, CAR);
    const k0 = m.uniforms('dial_l').u_k0.slice();            // M's line (its ribbons send nothing while they are under its own layer)
    const rl = m.rect('dial_l').join(), rr = m.rect('dial_r').join();
    let steps = 1, sawMid = false;
    while (m.morphT < 1 && steps < 200) {
        m.step(11, CAR); steps++;
        if (m.morphT < 1) {
            assert.strictEqual(m.rect('dial_l').join(), rl, 'the dial rectangle is stable during the morph');
            assert.strictEqual(m.rect('dial_r').join(), rr);
        }
        if (m.morphT < 1) {
            ['hexa', 'rings', 'wring', 'isport'].forEach((l) => assert.strictEqual(m.rect(l).join(), '0,0,1,1', l + ': neither end has it, 1 px all through the morph'));
        }
        if (m.morphT > 0.3 && m.morphT < 0.7) {
            sawMid = true;
            const u = m.uniforms('dial_l');
            assert.notDeepStrictEqual(u.u_k0, k0);
            assert.ok(u.u_t[3] > 0 && u.u_t[3] <= 1, 'the shape travels as M\'s layer gives way: ' + u.u_t[3]);
        }
    }
    assert.ok(sawMid);
    assert.ok(Math.abs(steps * 11 - M.MORPH_MS) <= 22, 'the morph lasts ' + M.MORPH_MS + ' ms: ' + steps * 11);
    const sport = mk({ modeSource: 'manual', manualMode: 'SPORT' });
    for (let i = 0; i < 3; i++) m.step(33, CAR);
    assert.deepStrictEqual(m.uniforms('dial_l').u_k0, sport.uniforms('dial_l').u_k0, 'ends on the SPORT line');
    assert.strictEqual(m.uniforms('dial_l').u_t[3], 1, 'at full strength');
    // a change that is interrupted starts from what is on screen, not from the old look
    const n = mk({ modeSource: 'manual', manualMode: 'M' });
    n.configure({ modeSource: 'manual', manualMode: 'SPORT' });
    for (let i = 0; i < 40; i++) n.step(11, CAR);
    const mid = n.uniforms('dial_l').u_k1.slice();
    n.configure({ modeSource: 'manual', manualMode: 'ID8' });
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
    const base = Object.assign({}, CAR, { driveMode: 1, range: 412.4, cons: 9.84, consUnit: 'l/100km', tyres: { FL: 2.4, FR: 2.35, RL: null, RR: 2.5 }, pUnit: 'bar',
        tripKm: 37, tripMin: 64, avgSpeed: 51.4, speedUnit: 'km/h', title: null, artist: null });      // Sport: SPORT, the bottom layout
    // ID8 SPORT (Dec 6 2026): only the tyres, each pressure with its unit after it and its temperature (a dash where unknown); nothing else
    let inf = mk({}, Object.assign({}, base, { driveMode: 4, tyreTemps: { FL: 24, FR: null, RL: 25, RR: 26 } })).info();
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR', 'lbl0', 'unit0', 'sub0', 'lbl2', 'wr0', 'wr1', 'wr2', 'wr3'].map((k) => inf[k].text),
        ['2.4', '2.4', '\u2014', '2.5', 'bar', 'bar', 'bar', 'bar', '24\u00b0C', '\u2014\u00b0C', '25\u00b0C', '26\u00b0C']);
    assert.deepStrictEqual(['val0', 'lbl1', 'ln2a', 'ln2b', 'mCoolV', 'mOilV'].map((k) => inf[k].text), ['', '', '', '', '', ''], 'ID8 SPORT: no range, no trip, no now playing');
    inf = mk({}, base).info();
    const t = (k) => inf[k].text;
    assert.deepStrictEqual(Object.keys(inf), M.INFO_SLOTS.map((x) => x.key).concat(M.SCALE_KEYS, M.M_KEYS, M.X_KEYS, M.A_KEYS, M.WR_KEYS));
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

test('the assistants (0.9.0): the display data decode; the older display data first, DisplayDataServer2 where only it reports; the limiter; the lane keeping; nothing valid gives nothing, never a last value', () => {
    assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 9, 'LDM_ACTIVE', 'LDM_STANDBY', 'LDM_OFF', 'X', undefined].map(DEC.ldmStateOf),
        ['off', 'on', 'standby', 'standby', 'warn', 'on', null, 'on', 'standby', 'off', null, null]);
    assert.deepStrictEqual([undefined, 0, 1, 3, 5, 6, 7, 12, 16, 35, 68, 'LDM_SYM_DCC', 'LDM_SYM_ACC_ASSIST', 'LDM_SYM_SLD_AUTO', 'LDM_SYM_NONE', 'LDM_SYM_ASSIST', 'LDM_SYM_HDC'].map(DEC.ldmKindOf),
        ['cc', null, 'cc', 'cc', 'cc', null, 'lim', 'lim', null, 'assist', 'assist', 'cc', 'cc', 'lim', null, 'assist', null]);
    assert.deepStrictEqual([0, 1, 2, 'ACTIVE_GREEN', 'INACTIVE_GREY', 'OFF', 7].map(DEC.setColourOf), ['off', 'on', 'standby', 'on', 'standby', 'off', null]);
    assert.deepStrictEqual([120, 0, 400, -5, 'x', 59.6, 65535].map(DEC.setSpeedOf), [120, -1, -1, -1, -1, 60, -1]);
    assert.deepStrictEqual([100, 0, 255, 3, 155, 50, 33].map((v) => DEC.limitOf(v)), [100, -1, -1, -1, -1, 50, -1]);
    assert.deepStrictEqual([2, 1, 0, 'LDM_VZA_VSLI_SPEED_LIMIT', 'LDM_VZA_VSLI_NO_RESTRICTION'].map((sym) => DEC.limitOf(100, sym)), [100, -1, -1, 100, -1], 'only a speed limit symbol');
    assert.deepStrictEqual([0, 1, 2, 4, 8, 'LDM_STW_GREEN', 9].map((w) => DEC.wheelOf(w)), ['off', 'grey', 'green', 'warn', 'warn', 'green', null]);
    assert.strictEqual(DEC.wheelOf(2, 1), 'warn', 'the evasive steering warning');
    assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 'LDM_LINE_GREEN_INTERRUPTED', undefined].map(DEC.lineOf), [0, 1, 2, 3, 4, -1, 4, -1]);
    assert.deepStrictEqual(DEC.laneOf('green', 3, 2), { wheel: 'green', left: { green: true, dashed: false }, right: { green: false, dashed: true } });
    assert.deepStrictEqual(DEC.laneOf('off', 1, -1), { wheel: null, left: { green: false, dashed: false }, right: null });
    assert.ok(DEC.laneOf('warn', 3, 3) === null && DEC.laneOf('off', 0, 0) === null, 'a warning (BMW\'s own) or nothing: none');
    const fake = H.makeSignals();
    const s = new S({ signals: fake, log: H.makeLog() }, { now: () => 1000 });
    return s.start().then(() => {
        assert.ok(s.read().cruise === null && s.read().lane === null, 'nothing yet');
        fake.cruise(1, 120, 100);
        assert.deepStrictEqual(s.read().cruise, { state: 'on', speed: 120, lim: false });
        assert.strictEqual(s.read().limitSign, 100);
        fake.cruise('LDM_STANDBY', 120, 0);
        assert.deepStrictEqual(s.read().cruise, { state: 'standby', speed: 120, lim: false });
        assert.strictEqual(s.read().limitSign, null, 'the sign went: none (never the last one)');
        fake.cruise2('ACTIVE_GREEN', 90);
        assert.deepStrictEqual(s.read().cruise, { state: 'standby', speed: 120, lim: false }, 'the older display data first (seen on a car)');
        fake.cruise(0, 65535, 0);
        assert.deepStrictEqual(s.read().cruise, { state: 'on', speed: 90, lim: false }, 'DisplayDataServer2 where only it reports one');
        fake.cruise2('OFF', 0);
        assert.strictEqual(s.read().cruise, null, 'off');
        fake.cruise(1, 0, 80);
        assert.deepStrictEqual(s.read().cruise, { state: 'on', speed: null, lim: false }, 'on without a set speed');
        fake.cruise(1, 80, 0, { ldmSym: 'LDM_SYM_SLD' });
        assert.deepStrictEqual(s.read().cruise, { state: 'on', speed: 80, lim: true }, 'the speed limiter');
        fake.cruise(1, 65535, 0, { ldmSym: 35 });
        assert.strictEqual(s.read().cruise, null, 'the driving assistant without a set speed: no cruise control');
        fake.cruise(1, 110, 0, { ldmSym: 35 });
        assert.deepStrictEqual(s.read().cruise, { state: 'on', speed: 110, lim: false });
        fake.cruise(4, 110, 0);
        assert.strictEqual(s.read().cruise, null, 'critical: BMW\'s own warning, no mark of ours');
        fake.cruise2('ACTIVE_GREEN', 120);
        fake.cruise(4, 120, 100, { ldmSym: 3, trafficJamAssist: { steeringWheel: 2, laneMarkingLeft: 3, laneMarkingRight: 3 } });
        assert.ok(s.read().cruise === null && s.read().limitSign === null && s.read().lane === null, 'critical: nothing of ours, not DisplayDataServer2\'s either');
        fake.cruise(1, 120, 100);
        assert.strictEqual(s.read().cruise.state, 'on');
        fake.cruise(9, 120, 100);
        assert.strictEqual(s.read().cruise.speed, 120, 'an unknown colour: DisplayDataServer2 (green) only');
        fake.cruise2('OFF', 0);
        fake.cruise(1, 120, 100);
        fake.cruise(undefined, 110, 100);
        assert.strictEqual(s.read().cruise, null, 'no colour: none, never the last state');
        fake.cruise(1, 120, 100, { trafficJamAssist: { steeringWheel: 4, laneMarkingLeft: 3, laneMarkingRight: 3 } });
        assert.ok(s.read().cruise === null && s.read().limitSign === null && s.read().lane === null, 'a yellow wheel: BMW warns, none of our marks');
        fake.cruise(0, 0, 0, { xSpeedLimitAssist: { vSLISpeedValue: 90, vSLISymbol: 1 } });
        assert.strictEqual(s.read().limitSign, null, 'the end of the limits: no sign');
        fake.cruise(0, 0, 0, { xSpeedLimitAssist: { vSLISpeedValue: 90, vSLISymbol: 2 } });
        assert.strictEqual(s.read().limitSign, 90);
        fake.cruise(0, 0, 0, { trafficJamAssist: { steeringWheel: 'LDM_STW_GREEN', laneMarkingLeft: 3, laneMarkingRight: 4, staESA: 0 } });
        assert.deepStrictEqual(s.read().lane, { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } });
        fake.cruise(0, 0, 0, { trafficJamAssist: { steeringWheel: 8, laneMarkingLeft: 3, laneMarkingRight: 3 } });
        assert.strictEqual(s.read().lane, null, 'red wheel: BMW warns, nothing of ours');
        fake.cruise(0, 0, 0, { trafficJamAssist: { steeringWheel: 1, laneMarkingLeft: 1, laneMarkingRight: 1 } });
        assert.strictEqual(s.read().lane.wheel, 'grey');
        fake.cruise(0, 0, 0);
        assert.strictEqual(s.read().lane, null, 'not in the message: none, never the last one');
        fake.cruise(1, 120, 100, { trafficJamAssist: { steeringWheel: 2 } });
        fake.setAvailable(fake.I.DDS, false);
        assert.ok(s.read().cruise === null && s.read().limitSign === null && s.read().lane === null, 'the provider went: nothing');
        s.stop();
    });
});

test('the assistants (0.9.0): the set speed green while it holds the speed, grey in standby, a dash without one; the sign (none in WHITE RING); only once settled; hidden: a 1 px rectangle, no traffic', () => {
    const green = (c) => c[1] > c[0] + 0.3 && c[1] > c[2] + 0.3;
    M.MODES.forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { cruise: { state: 'on', speed: 120 }, limitSign: 100 }));
        const inf = m.info();
        assert.strictEqual(inf.ccV.text, '120', mode);
        assert.ok(green(inf.ccV.color) && inf.ccV.color[3] === 1, mode + ' green ' + inf.ccV.color);
        const u = m.uniforms('assist');
        if (mode === 'RING') {          // the owner (Dec 6 2026): no speed limit sign in WHITE RING, the speed in the speedometer's middle
            assert.ok(inf.slV.text === '' && u.u_sa[3] === 0 && u.u_ca[3] === 1 && green(u.u_cc), mode + ': no sign ' + JSON.stringify(u));
            const sp = m.slots().filter((x) => x.key === 'mSpeed')[0], d = m.uniforms('wring').u_wb;
            assert.ok(Math.abs(sp.x + sp.w / 2 - d[0]) < 1 && sp.align === 'center', 'the speed in the middle: ' + JSON.stringify(sp) + ' ' + d);
        } else {
            assert.ok(inf.slV.text === '100' && inf.slV.color[3] === 1 && inf.slV.color[0] < 0.2, mode + ': the sign\'s dark number');
            assert.ok(u.u_sa[3] === 1 && u.u_ca[3] === 1 && green(u.u_cc), mode + ' ' + JSON.stringify(u));
        }
        const r = m.rect('assist');
        assert.ok(r[2] > 40 && r[1] + r[3] <= 652, mode + ' rect ' + r);
    });
    let m = mk({}, Object.assign({}, CAR, { cruise: { state: 'standby', speed: 130 } }));
    assert.ok(m.info().ccV.text === '130' && !green(m.info().ccV.color), 'standby: grey');
    assert.strictEqual(m.info().slV.text, '');
    assert.strictEqual(m.uniforms('assist').u_sa[3], 0, 'no sign');
    m = mk({}, Object.assign({}, CAR, { cruise: { state: 'on', speed: null } }));
    assert.strictEqual(m.info().ccV.text, '\u2014');
    m = mk({}, Object.assign({}, CAR, { cruise: { state: 'on', speed: 120 }, limitSign: 100 }));
    m.step(33, { cruise: null, limitSign: null });
    assert.ok(m.info().ccV.text === '' && m.info().slV.text === '' && m.info().ccV.color[3] === 0, 'gone: nothing, never a last value');
    assert.deepStrictEqual(m.rect('assist'), [0, 0, 1, 1]);
    assert.deepStrictEqual(m.uniforms('assist').u_t, [0, 0, 0, 0]);
    // the speed limiter: the symbol with its stop bar, white
    m = mk({}, Object.assign({}, CAR, { cruise: { state: 'on', speed: 80, lim: true } }));
    assert.ok(m.info().ccV.text === '80' && !green(m.info().ccV.color) && m.info().ccV.color[0] > 0.85, 'the limiter: white');
    assert.strictEqual(m.uniforms('assist').u_cc[3], 1, 'the stop bar');
    // the lane keeping: the wheel and the lines as the car's own, on every look; nothing else shown: still its rectangle
    const lane = { wheel: 'green', left: { green: true, dashed: false }, right: { green: false, dashed: true } };
    M.MODES.forEach((mode) => {
        const ml = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { lane: lane }));
        const u = ml.uniforms('assist'), r = ml.rect('assist');
        assert.ok(u.u_la[3] === 1 && u.u_sa[3] === 0 && u.u_ca[3] === 0, mode + ' ' + JSON.stringify(u));
        assert.ok(u.u_wc[3] === 1 && green(u.u_wc) && u.u_lc[3] === 0 && green(u.u_lc) && u.u_rc[3] === 1 && !green(u.u_rc), mode + ' colours');
        assert.ok(r[0] <= u.u_la[0] - u.u_la[2] && r[0] + r[2] >= u.u_la[0] + u.u_la[2] && r[1] <= u.u_la[1] - u.u_la[2] && r[1] + r[3] >= u.u_la[1] + u.u_la[2] && r[1] + r[3] <= 652, mode + ' rect ' + r);
    });
    m = mk({}, Object.assign({}, CAR, { lane: { wheel: null, left: { green: false, dashed: false }, right: null } }));
    assert.ok(m.uniforms('assist').u_wc[3] === 0 && m.uniforms('assist').u_rc[3] === -1, 'no wheel, no right line');
    // during a mode change: nothing (they do not travel with a morph)
    m = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, CAR, { cruise: { state: 'on', speed: 120 } }));
    m.configure({ modeSource: 'manual', manualMode: 'RING' });
    m.step(33, {});
    assert.strictEqual(m.info().ccV.text, '');
    for (let i = 0; i < 80; i++) m.step(33, {});
    assert.strictEqual(m.info().ccV.text, '120');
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

test('one car in every look (the owner, Dec 6 2026): M, ID8 SPORT and the info block\'s tyre card draw shaders/car.glsl\'s car, and only those', () => {
    Object.keys(shaders.layers).forEach((l) => {
        const has = /void carIcon\(/.test(shaders.layers[l].fs), calls = /\bcarIcon\(acc/.test(shaders.layers[l].fs);
        assert.strictEqual(has && calls, ['mgauge', 'isport', 'info'].indexOf(l) >= 0, l);
    });
    // the info block's car is shown where its tyre card is (SPORT, ID8 and every design's layouts), at 0.4 (ID8's larger block: 0.46)
    [['SPORT', 0.4], ['ID8', 0.46]].forEach((x) => {
        const u = mk({ modeSource: 'manual', manualMode: x[0] }).uniforms('info');
        assert.ok(u.u_ik[3] === 1 && Math.abs(u.u_ik[2] - x[1]) < 1e-9, x[0] + ' ' + u.u_ik);
    });
    assert.strictEqual((mk({ modeSource: 'manual', manualMode: 'M' }).uniforms('info').u_ik || [0, 0, 0, 0])[3], 0, 'M: the mgauge layer\'s car');
});

run('model.test.js').then((n) => process.exit(n ? 1 : 0));
