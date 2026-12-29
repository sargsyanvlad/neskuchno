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
const LAYERS = Object.keys(shaders.layers);          // every layer in every look (0.19.1; four layers and two looks until then)
const BASES = ['M', 'ID8'];          // 0.7.0: three looks; Dec 5 2026: COMFORT gone; Dec 7 2026: SPORT gone (ID8 stands in: the info block, the shaders' layers)
const mk = (cfg, car) => { const m = new M.NskModel(atlas.meta, cfg || {}); for (let i = 0; i < 80; i++) m.step(33, car || CAR); return m; };
// without the service's text layers (the shaders' own gear, speed and temperature rows: M's)
const mkNoText = (cfg, car) => { const m = new M.NskModel(atlas.meta, cfg || {}); m.textLayers = false; for (let i = 0; i < 80; i++) m.step(33, car || CAR); return m; };

test('drive mode mapping (0.7.0; COMFORT gone Dec 5 2026, SPORT Dec 7 2026): Sport and Sport+ give M, everything else ID8M (M without text layers); the car\'s own names for the label', () => {
    const want = { 1: 'M', SPORT_DYNAMIC: 'M', 2: 'M', SPORT_EXPERT: 'M', 3: 'ID8M', 4: 'ID8M', 5: 'ID8M', 6: 'ID8M', 7: 'ID8M', ECO_PRO_EFFICIENT: 'ID8M', 8: 'ID8M', 9: 'ID8M', 10: 'ID8M' };
    Object.keys(want).forEach((k) => assert.strictEqual(M.modeFromDrive(isNaN(k) ? k : Number(k)), want[k], 'drive mode ' + k));
    [null, undefined, 0, 11, 99, 'NOPE'].forEach((v) => assert.strictEqual(M.modeFromDrive(v), null, String(v)));
    assert.deepStrictEqual(M.MODES, ['M', 'ID8', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE']);     // 0.9.0: four more, by hand only; Dec 5 2026: COMFORT gone; Dec 6 2026: FIVE DIAL gone; Dec 7 2026: SPORT gone; 0.10.0: CURVE; 0.12.0: AMBER; 0.16.0: POKER; 0.19.2: LENS (0.11.0) gone; 0.19.3: WHITE RING (0.9.0) gone; 0.25.0: WHITE
    for (let v = 0; v <= 12; v++) assert.ok([null, 'M', 'ID8M'].indexOf(M.modeFromDrive(v)) >= 0, 'drive mode ' + v + ': ID8, CURVE and AMBER only by hand');
    assert.strictEqual(M.DEFAULTS.manualMode, 'M');
    const names = { 1: 'SPORT', 2: 'SPORT PLUS', 3: 'INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT PLUS', 6: 'INDIVIDUAL', 7: 'ECO PRO', 8: 'ECO PRO PLUS', 9: 'INDIVIDUAL', 10: 'ADAPTIVE', SPORT_EXPERT: 'SPORT PLUS' };
    Object.keys(names).forEach((k) => assert.strictEqual(M.driveName(isNaN(k) ? k : Number(k)), names[k], 'name of ' + k));
    [null, undefined, 0, 11].forEach((v) => assert.strictEqual(M.driveName(v), null, String(v)));
    // 0.9.8: the car sends the mode by name (COMFORT seen Dec 7 2026: the label showed a dash and AUTO kept the manual look); the same modes by name
    const byName = { COMFORT: ['ID8M', 'COMFORT'], COMFORT_PLUS: ['ID8M', 'COMFORT PLUS'], SPORT: ['M', 'SPORT'], SPORT_PLUS: ['M', 'SPORT PLUS'], SPORT_INDIVIDUAL: ['ID8M', 'INDIVIDUAL'],
        ECO_PRO: ['ID8M', 'ECO PRO'], ECO_PRO_PLUS: ['ID8M', 'ECO PRO PLUS'], ADAPTIVE: ['ID8M', 'ADAPTIVE'], INDIVIDUAL: ['ID8M', 'INDIVIDUAL'] };
    Object.keys(byName).forEach((k) => { assert.strictEqual(M.modeFromDrive(k), byName[k][0], k); assert.strictEqual(M.driveName(k), byName[k][1], k); });
    ['NONE', 'INVALID', 'constructor', 'toString', 'comfort'].forEach((v) => { assert.strictEqual(M.modeFromDrive(v), null, v); assert.strictEqual(M.driveName(v), null, v); });
    const auto = mk({ modeSource: 'auto', manualMode: 'ID8' }, Object.assign({}, CAR, { driveMode: 'COMFORT' }));
    assert.strictEqual(auto.mode, 'ID8M', 'AUTO follows COMFORT by name');
    // a saved choice of a look that is gone (MOTORSPORT, STEALTH, INDIVIDUAL; COMFORT since Dec 5 2026, FIVE Dec 6, SPORT Dec 7) shows M
    ['MOTORSPORT', 'STEALTH', 'INDIVIDUAL', 'COMFORT', 'FIVE', 'SPORT'].forEach((old) => assert.strictEqual(mk({ modeSource: 'manual', manualMode: old }).mode, 'M', old));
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

test('the sport display\'s boost (0.7.0; POKER\'s boost card; SPORT\'s right bar until Dec 7 2026, WHITE RING\'s dial until 0.19.3): its word and value in bar, a dash without it; no boost words elsewhere', () => {
    const pk = (car) => mk({ modeSource: 'manual', manualMode: 'POKER' }, Object.assign({}, CAR, car));
    const a = pk({ boost: 1.12, pUnit: 'psi' });
    assert.strictEqual(a.info().bstV.text, M.mt('1.1'), 'in bar, as the card\'s bar, whatever the pressure unit');
    assert.strictEqual(a.info().wr5.text, M.mt('Boost'));
    assert.ok(a.info().bstV.color[3] > 0.99);
    const n = pk({ boost: null });
    assert.strictEqual(n.info().bstV.text, '\u2014', 'a dash, never a last value');
    assert.deepStrictEqual([Math.round(a.uniforms('faces').u_ps[1] * 100), n.uniforms('faces').u_ps[1]], [56, -1], 'the card\'s bar shows the boost (0..2 bar), empty without it');
    ['ID8', 'ID8M'].forEach((mode) => assert.strictEqual(mk({ modeSource: 'manual', manualMode: mode, bcPage: 'id8m:trip' }, Object.assign({}, CAR, { boost: 1.12 })).info().bstV.text, '', mode));     // (ID8 SPORT's tyres' page: a temperature, 0.20.0)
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
    M.MODES.forEach((mode) => check(mk({ modeSource: 'manual', manualMode: mode }), mode));
    // mid-morph rectangles, every ordered pair
    M.MODES.forEach((a) => M.MODES.forEach((b) => {
        if (a === b) return;
        const m = mk({ modeSource: 'manual', manualMode: a });
        m.configure({ modeSource: 'manual', manualMode: b });
        for (let i = 0; i < 40; i++) { m.step(33, CAR); if (i % 4 === 0) check(m, a + '>' + b + '@' + i); }
    }));
});

test('uniforms: only names the shader declares, right widths, all finite, for every mode', () => {
    const all = {};
    M.MODES.forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode });
        const other = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { rpm: 5200, speed: 31, coolant: 60, oil: 55, gear: 2 }));
        LAYERS.forEach((l) => {
            const decl = {};
            shaders.layers[l].uniforms.forEach((u) => { decl[u.name] = u.type; });
            const u = m.uniforms(l);
            Object.keys(u).forEach((k) => {
                if (k === 'u_a') assert.fail('u_a belongs to the engine (the deadman)');
                assert.ok(decl[k], mode + ' ' + l + ' sends ' + k + ' which the shader does not declare');
                assert.strictEqual(u[k].length, { float: 1, vec2: 2, vec3: 3, vec4: 4 }[decl[k]], mode + ' ' + l + '.' + k);
                assert.ok(u[k].every((x) => typeof x === 'number' && isFinite(x)), mode + ' ' + l + '.' + k + ' ' + u[k]);
            });
            // everything the shader needs except the samplers, u_a (engine) is sent; a layer hidden in this look only its
            // 1 px rectangle and a zero u_t: nothing that changes (Dec 5 2026)
            // (0.19.1: or constants of its own: the same whatever the car sends)
            if (m.rect(l).join() === '0,0,1,1' && u.u_t.every((x) => x === 0)) { assert.deepStrictEqual(u, other.uniforms(l), mode + ' ' + l + ' hidden'); return; }
            Object.keys(decl).forEach((k) => {
                if (decl[k] === 'sampler2D' || k === 'u_a') return;
                all[l + '.' + k] = all[l + '.' + k] || !!u[k];
                // (0.19.1: a layer two looks share leaves out the part that does not show, skipped by the shader while its alpha is 0)
                if (['bg', 'read', 'gear', 'temps', 'mside'].indexOf(l) >= 0) assert.ok(u[k], mode + ' ' + l + ' is missing ' + k);
            });
        });
    });
    Object.keys(all).forEach((k) => assert.ok(all[k], k + ' is sent in no look: left over'));
});

test('no invented values: null / stale inputs give dashes, flags off, empty tracks', () => {
    const none = { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null };
    const m = mkNoText({ modeSource: 'manual', manualMode: 'M' }, none);         // the shaders' own readings (without the service's text layers)
    const rd = m.uniforms('read');
    assert.deepStrictEqual(rd.u_sd.slice(0, 3), [M.GLYPH['-'], M.GLYPH['-'], -1]);
    assert.strictEqual(rd.u_sd[3], 0);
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
    assert.deepStrictEqual(m.view.redl, { rpm: 6500, reason: 'none' }, 'the predicted limit is the ceiling');
});

test('the ribbons are gone (0.9.6; no look drew them after SPORT went, Dec 7 2026): no layer, no shader; in every look, every change between two looks and a change of mind half way, the looks\' own layers add up to one (never neither); the limit chip says why', () => {
    const NskEngine = require('../shared/nsk_engine');
    assert.ok(NskEngine.LAYERS.every((l) => l.shader !== 'dial' && !/^dial/.test(l.name)), 'no ribbon layer');
    assert.strictEqual(shaders.layers.dial, undefined, 'no ribbon shader');
    const car = Object.assign({}, CAR, { rpm: 3500 });
    const own = (L) => L.ms + L.hx + L.is + L.cv + L.ln + L.hz + L.pk + L.wd;
    [true, false].forEach((text) => M.MODES.forEach((a) => M.MODES.forEach((b) => [null].concat(M.MODES).forEach((c) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: a });
        m.textLayers = text;
        for (let i = 0; i < 40; i++) m.step(33, car);
        if (b !== a) m.configure({ modeSource: 'manual', manualMode: b });
        for (let i = 0; i < 40; i++) {
            m.step(33, car);
            if (c && i === 15) m.configure({ modeSource: 'manual', manualMode: c });      // a change of mind half way: from what is on screen
            const w = own(m.view.L);
            assert.ok(Math.abs(w - 1) < 1e-9, (text ? '' : 'no text: ') + a + ' > ' + b + (c ? ' > ' + c : '') + ' frame ' + i + ': own layers ' + w);
        }
    }))));
    const i8 = mk({ modeSource: 'manual', manualMode: 'ID8' }, car);
    assert.deepStrictEqual(i8.uniforms('mside').u_t, [0, 0, 0, 0], 'ID8: mside hidden');
    assert.strictEqual(i8.uniforms('mside').u_st, undefined, 'ID8: no rpm to the hidden mside layer');
    const chip = mk({}, Object.assign({}, CAR, { rpm: 1500, oil: 45 })).uniforms('gear');
    assert.strictEqual(chip.u_lp[3], 1, 'the limit chip says why');
    assert.strictEqual(mk({}, CAR).uniforms('gear').u_lp[3], 0, 'warm oil: no chip');
});

const unsq = (t) => t.replace(/[\ue000-\ue07f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000));     // the M font's squared numerals, read back
test('M (0.6.0; 0.21.0 after the owner\'s photo): the mside layer draws both rev counters (boomerangs, the rpm along the rim), mgauge the fuel\'s and the coolant\'s corner arcs, the trip\'s icons, horizon the oil\'s and the boost\'s bars', () => {
    const car = Object.assign({}, CAR, { rpm: 3500, speed: 134, gear: 4, oil: 104, coolant: 93, fuel: 41.5, boost: 0.62 });
    const m = mk({ modeSource: 'manual', manualMode: 'M' }, car);
    assert.ok(m.to.twin && m.to.ms === 1);
    // the mside and mgauge layers stay above BMW's strip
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
    // the numerals: 0 2 4 6 and the top on both rev counters in the squared numerals; the left wing's bars' scales at the odd keys
    const inf = m.info(), shown = (p) => [0, 2, 4, 6, 7].map((k) => unsq(inf[p + k].text)).filter((t) => t).join(' ');
    assert.strictEqual(shown('sn'), '0 2 4 6 8');
    assert.strictEqual(shown('rn'), '0 2 4 6 8');
    assert.strictEqual([1, 3, 5].map((k) => inf['sn' + k].text).join(' '), '50 100 150', 'the oil\'s bar');
    assert.strictEqual([1, 3, 5].map((k) => inf['rn' + k].text).join(' '), '0.0 0.5 1.0', 'the boost\'s bar');
    const sl = {}; m.slots().forEach((x) => { sl[x.key] = x; });
    assert.ok(M.SCALE_KEYS.concat(M.M_KEYS).every((k) => sl[k].font === 'm'), 'in the M font');
    assert.ok(sl.sn4.x > hyp(S.inn, M.mY(4 / 8)) && sl.rn4.x + sl.rn4.w < 1920 - hyp(S.inn, M.mY(4 / 8)), 'beside the bands, inside');
    // M's readings: D with the gear's number left of it (bstV), the speed in the squared numerals; 0.21.0: the oil's and the boost's numbers over their bars
    assert.strictEqual(unsq(inf.mGear.text), 'D');
    assert.strictEqual(unsq(inf.bstV.text), '4');
    assert.strictEqual(inf.bstL.text, '1/min x 1000');
    assert.strictEqual(unsq(inf.mSpeed.text), '134');
    assert.strictEqual(inf.mOilV.text, '104 °C');
    assert.deepStrictEqual([inf.mCoolV.text, inf.mCoolL.text], ['93', '°C'], 'the coolant in the right arc, over its unit');
    assert.deepStrictEqual(['wr0', 'wr1', 'wr2', 'wr3', 'wr4', 'wr5'].map((k) => inf[k].text), ['42', 'L', 'FUEL', 'COOLANT', '0.6 bar', ''], 'the fuel in the left arc over its unit, the arcs\' words, the boost over its bar');
    assert.ok(inf.mGear.color[3] > 0.99);
    const p = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { stage: 'P' })).info();
    assert.strictEqual(unsq(p.mGear.text), 'P');
    assert.strictEqual(p.bstV.text, '', 'no number beside P');
    const st = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { speed: null, coolant: null, oil: null, boost: null, fuel: null, rpm: null })).info();
    assert.strictEqual(unsq(st.mSpeed.text), '--');
    assert.strictEqual(st.mUnit.text, '', 'NO DATA (the read layer) instead of the unit');
    assert.deepStrictEqual([st.mOilV.text, st.wr4.text, st.mCoolV.text, st.wr0.text], ['— °C', '— bar', '—', '—']);
    assert.strictEqual(mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { rpm: null })).uniforms('mside').u_st[0], -1, 'no rpm: no fill, no bar');
    // the corner arcs (0.21.0): the fuel's share of the tank, the coolant's of its range; the left wing's bars: the oil's, the boost's, the oil's hot
    // mark and its warm one; none: -1 (no needle, nothing lit)
    const r3 = (a) => a.map((v) => Math.round(v * 1000) / 1000), wb = (o, c) => r3(mk(Object.assign({ modeSource: 'manual', manualMode: 'M' }, c), Object.assign({}, car, o)).uniforms('horizon').u_wb);
    assert.deepStrictEqual(r3(m.uniforms('mgauge').u_gv), r3([41.5 / 83, (93 - 50) / 80, (115 - 50) / 80, 0]));
    assert.deepStrictEqual(wb({}), r3([0.54, 0.62, 0.75, (m.oilReady() - 50) / 100]));
    assert.deepStrictEqual([wb({ boost: 1.3 })[1], wb({ boost: -0.6 })[1], wb({ oil: 40 })[0], wb({ oil: 160 })[0]], [1, 0, 0, 1], 'a bar ends at its ends');
    assert.strictEqual(wb({}, { warmup: false })[3], -1, 'no warm mark with the warm-up line off');
    const none = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { coolant: null, oil: null, fuel: null, boost: null }));
    assert.deepStrictEqual([none.uniforms('mgauge').u_gv.slice(0, 2), none.uniforms('horizon').u_wb.slice(0, 2)], [[-1, -1], [-1, -1]]);
    // the right wing (0.22.0, one page at a time): the trip (its length and the average speed, its time in the header), now playing, the current
    // consumption (test/fuel.test.js), the tyres; dashes without them
    const W = Object.assign({}, car, { tripKm: 284.2, tripMin: 197, cons: 7.14, consUnit: 'l/100km', avgSpeed: 76.4, speedUnit: 'km/h', title: 'Nightcall', artist: 'Kavinsky' }), T = ['mOilL', 'lbl0', 'val0', 'lbl1', 'lbl2', 'ln2a', 'ln2b'];
    const text = (x, ks) => { const o = x.info(); return ks.map((k) => o[k].text); };
    const w2 = mk({ modeSource: 'manual', manualMode: 'M' }, W), pageOf = (p, c) => mk({ modeSource: 'manual', manualMode: 'M', bcPage: 'm:' + p }, c || W);
    assert.deepStrictEqual(text(w2, T), ['TRIP', '3:17 h', '284 km', 'Ø 76 km/h', '', '', '']);
    assert.deepStrictEqual(text(m, T), ['TRIP', '— h', '— km', 'Ø — km/h', '', '', '']);
    assert.deepStrictEqual(text(pageOf('media'), T), ['NOW PLAYING', '', '', '', '', 'Nightcall', 'Kavinsky']);
    assert.deepStrictEqual(text(pageOf('media', car), T), ['NOW PLAYING', '', '', '', '', '—', '']);
    assert.deepStrictEqual(['trip', 'media', 'cons', 'tyres'].map((p) => pageOf(p).uniforms('mgauge').u_wp), [[1, 0, 0, 0], [1, 1, 0, 0], [1, 2, 0, 0], [1, 3, 0, 0]], 'its hairlines, its page\'s icons');
    assert.deepStrictEqual([w2.uniforms('horizon').u_wa, w2.uniforms('shift').u_sl], [[1, -1, -1, 0], [1, 0, 1, 0]], 'the left wing\'s bars and icons');
    // the info block's setting off: the right wing goes; the arcs and the left wing's bars are readings, they stay
    const off = mk({ modeSource: 'manual', manualMode: 'M', info: false }, W), oi = off.info();
    assert.deepStrictEqual(off.uniforms('mgauge').u_wp, [0, 0, 0, 0]);
    assert.ok(T.every((k) => oi[k].color[3] === 0), 'no words in the right wing: ' + T.map((k) => oi[k].color[3]));
    assert.ok(['mOilV', 'mCoolV', 'sn1', 'rn3', 'wr0', 'wr4'].every((k) => oi[k].color[3] > 0) && off.uniforms('horizon').u_wa[0] === 1, 'the readings stay');
    // the shaders draw the wings where the model puts their words (MW, MG)
    const src = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', 'shaders', f + '.glsl'), 'utf8'), f1 = (v) => (v % 1 ? String(v) : v.toFixed(1));
    const G = M.MW, has = (f, x) => assert.ok(src(f).indexOf(x) >= 0, f + '.glsl: ' + x);
    has('horizon', ' * r, ' + f1(G.bar.y[0]) + ' + ' + (G.bar.y[1] - G.bar.y[0]).toFixed(1) + ' * two - ');      // (the whole place: test/fuel.test.js)
    assert.strictEqual(src('horizon').split(f1(G.bar.w)).length - 1, 4, 'the bars\' width');
    has('horizon', 'floor(e.x / ' + G.bar.w / 4 + ' + 0.5) * ' + G.bar.w / 4);
    has('shift', 'vec2(' + f1(G.icon[0][0]) + ', ' + f1(G.icon[0][1]) + ' + ' + f1(G.icon[1][1] - G.icon[0][1]) + ' * two)');
    has('mgauge', 'vec2(mix(' + f1(G.hair[0][2]) + ', ' + f1(G.hair[1][2]) + ', dn) - p.x, p.y - mix(' + f1(G.hair[0][1]) + ', ' + f1(G.hair[1][1]) + ', dn))');
    has('mgauge', 'vec2(' + f1(G.rows.x - G.rows.icon) + ', ' + f1(G.rows.y[0]) + ' + ' + f1(G.rows.y[1] - G.rows.y[0]) + ' * w)');
    has('mgauge', 'floor((p.y - ' + f1((3 * G.rows.y[0] - G.rows.y[1]) / 2) + ') / ' + f1(G.rows.y[1] - G.rows.y[0]) + ')');
    assert.ok(G.song[1] === G.rows.y[0] && G.now[1] === G.rows.y[0], 'the note and the drop in the first line');
    has('bg', 'corners(p - vec2(' + f1(M.MG.icon[0][0]) + ', ' + f1(M.MG.icon[0][1]) + '))');
    has('bg', 'o.x -= ' + f1(M.MG.icon[1][0] - M.MG.icon[0][0]) + ';');
    // the owner (Dec 28 2026: "the old geometry needed no change"): the arcs one the other's mirror image, the left wing's bars the mirror image of the
    // averages' in the right one until 0.20.0 (x 1503.2, w 217.8), the wings' road back
    assert.ok(Math.abs(G.bar.x + G.bar.w + 1503.2 - 1920) < 0.05 && M.MG.icon[0][0] + M.MG.icon[1][0] === 1920);
    assert.deepStrictEqual([m.uniforms('bg').u_mw.slice(0, 2), m.uniforms('bg').u_w[3], mk({ modeSource: 'manual', manualMode: 'ID8' }, car).uniforms('bg').u_w[3]], [[1, 1], 1, 0], 'the wings, the road and the icons beside the arcs');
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
    // the shift layer is the rail under the gear and the icons over the left wing's bars, never lit, even at the limit
    const hot = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, car, { rpm: 6450, gear: 3 }));
    assert.ok(hot.view.shift > 0, 'the shift cue is on (the rev counters flash)');
    assert.deepStrictEqual(hot.uniforms('shift').u_sl, [1, 0, 1, 0], 'the rail stays a rail');
    assert.strictEqual(nt.uniforms('shift').u_sl[0], 0, 'no text layers: no icons without their numbers');
    const sr = hot.rect('shift');
    assert.ok(M.MW.icon.every((c) => sr[0] <= c[0] - 23 && sr[1] <= c[1] - 17 && sr[0] + sr[2] >= c[0] + 24 && sr[1] + sr[3] >= c[1] + 15), 'the icons inside the shift layer\'s rectangle: ' + sr);
    // every design: the side layout (the info block in the wings; no cards), M's own text layers alpha 0 elsewhere
    Object.keys(M.DESIGNS).forEach((d) => {
        const md = mk({ modeSource: 'manual', manualMode: 'M', design: d }, car);
        const iu = md.uniforms('info');
        assert.ok(iu.u_i1[1] === 0 || (iu.u_r0[3] === 0 && iu.u_r1[3] === 0 && iu.u_r2[3] === 0), d + ': no cards');      // 0.9.4: nothing to draw, nothing sent
        md.slots().filter((x) => M.INFO_SLOTS.some((y) => y.key === x.key)).forEach((x) => assert.ok(M.ROUTE_KEYS.m.indexOf(x.key) >= 0     // (0.17.0: the route card's under the speed)
            ? x.x >= 700 && x.x + x.w <= 1220 && x.y > 520 : x.x + x.w <= 500 || x.x >= 1460, d + ' ' + x.key + ' at ' + x.x));
    });
    // another look (ID8): the mside and mgauge layers are 1 px rectangles there
    const c = mk({ modeSource: 'manual', manualMode: 'ID8' }, car);
    assert.ok(!c.to.twin, 'ID8: one rev counter');
    assert.deepStrictEqual(c.rect('mside'), [0, 0, 1, 1]);
    assert.deepStrictEqual(c.rect('mgauge'), [0, 0, 1, 1]);
    assert.deepStrictEqual(c.uniforms('mgauge').u_t, [0, 0, 0, 0], 'ID8: mgauge hidden');
});

test('the 0.9.0 looks: each draws with its own layer (hexa: ID8; isport, isrev and, 0.20.0, isgauge: ID8 SPORT; horizon: HORIZON) and its numerals; a layer left behind keeps alpha 0; no text layers: M', () => {
    const own = { ID8: ['hexa'], ID8M: ['isport', 'isrev', 'isgauge'], HORIZON: ['horizon'] };
    const OWN = ['hexa', 'horizon', 'isport', 'isrev', 'isgauge'];
    const alpha = (m, l) => (l === 'hexa' ? m.uniforms(l).u_hv[1] : l === 'horizon' ? m.uniforms(l).u_hz[0] : l === 'isrev' ? m.uniforms(l).u_ra[0] : l === 'isgauge' ? m.uniforms(l).u_gz[0] : m.uniforms(l).u_ia[0]);
    Object.keys(own).forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode, info: false }, Object.assign({ fuel: 41.5, boost: 0.42 }, CAR));
        const ls = own[mode], others = OWN.filter((x) => ls.indexOf(x) < 0);
        assert.strictEqual(m.mode, mode);
        ls.forEach((l) => assert.ok(m.rect(l)[2] > (l === 'isgauge' ? 300 : 600) && alpha(m, l) === 1, mode + ': ' + l + ' draws'));
        ['mside'].concat(others).forEach((x) => assert.deepStrictEqual(m.rect(x), [0, 0, 1, 1], mode + ': ' + x + ' is a 1 px rectangle'));
        others.forEach((x) => {
            assert.strictEqual(alpha(m, x), 0, mode + ': ' + x + ' alpha 0');
            assert.deepStrictEqual(m.uniforms(x).u_t, [0, 0, 0, 0], mode + ': ' + x + ' gets no start-up reveal (no traffic)');
        });
        const inf = m.info();
        if (mode === 'ID8M') {         // ID8 SPORT (Dec 6 2026): the rev bar's thousands 0..8 (rn0..rn7, sn7), the gauges' labels (sn1..sn6); D and the gear
            assert.deepStrictEqual(M.SCALE_KEYS.map((k) => unsq(inf[k].text)).join(' '), M.it('\u00b0C') + ' 160 100 50 1/1 1/2 0 8 0 1 2 3 4 5 6 7', mode + ': the rev bar\'s numerals, the gauges\' labels');
            assert.ok(inf.rn3.color[3] > 0 && inf.sn2.color[3] > 0 && inf.sn0.color[3] > 0, mode + ': shown with the info block off; the coolant\'s unit by its thermometer (0.20.0)');
            assert.strictEqual(unsq(inf.mGear.text), 'D6');
            assert.deepStrictEqual([inf.bstL.text, inf.mUnit.text], [M.it('RPM x 1000'), M.it('km/h')], mode + ': slanted (0.20.0)');
            const r = m.uniforms('isrev'), g = m.uniforms('isgauge');      // the rpm on the 0..8 bar, the ceiling; coolant 91 on 50 / 100 / 160 (100 half way up), fuel 41.5 of 83 l
            assert.ok(Math.abs(r.u_ra[1] - 2100 / 8000) < 1e-6 && Math.abs(g.u_g0[3] - 3 / 7) < 1e-6 && Math.abs(g.u_g1[3] - 4 / 7) < 1e-6 && Math.abs(g.u_gz[1] - 4 / 7) < 1e-6, mode + ': the bar and the gauges (whole segments: 91 degC 3 of 7, half a tank 4)');
            const sum = (k) => inf[k].color[0] + inf[k].color[1] + inf[k].color[2];
            assert.ok(sum('rn2') > sum('rn3') && sum('rn3') === sum('rn1'), mode + ': the numeral at the rpm (2100: 2) bright, the others grey');
            const cold = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { oil: 50 })), sh = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { rpm: 6300, gear: 3 }));
            assert.ok(cold.uniforms('isrev').u_ra[2] === cold.view.redl.rpm / 8000 && cold.view.redl.rpm < 7000, mode + ': the bar warms from the lower limit on cold oil');
            assert.strictEqual(sh.uniforms('isrev').u_ra[3], 0.8, mode + ': the shift cue from the shift point, before the flash');
            const nd = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { coolant: null, fuel: null })).uniforms('isgauge');
            assert.ok(nd.u_g0[3] === -1 && nd.u_g1[3] === -1, mode + ': no coolant, no fuel: no fill (the gauges show an empty dim track), never a last value');
            const lo = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { coolant: 52, fuel: 0 })).uniforms('isgauge');
            assert.ok(lo.u_g0[3] === 1 / 7 && lo.u_g1[3] === 0, mode + ': a value above the foot lights one segment at least, an empty tank none');
        } else if (mode === 'HORIZON') {      // its numerals, row and words: its own tests below
            assert.ok(inf.sn1.text !== '' && inf.sn1.color[3] > 0 && inf.rn1.color[3] > 0, mode + ': the scale\'s numerals');
        } else {
            assert.ok(unsq(inf.sn1.text) === '40' && unsq(inf.sn7.text) === '280' && unsq(inf.rn3.text) === '3' && inf.sn1.color[3] > 0, mode + ': the scales\' numerals');
        }
        assert.ok(inf.mSpeed.color[3] > 0 && inf.mGear.color[3] > 0, mode + ': the speed and the gear as text layers');
        // leave it for M: the own layer ends hidden with alpha 0 (a layer keeps its last uniforms; the next morph gives it its whole rectangle again)
        m.configure({ modeSource: 'manual', manualMode: 'M' });
        for (let i = 0; i < 80; i++) m.step(33, CAR);
        ls.forEach((l) => {
            assert.deepStrictEqual(m.rect(l), l === 'horizon' ? [194, 276, 228, 144] : [0, 0, 1, 1]);      // (0.21.0: the bars in M's left wing)
            assert.strictEqual(alpha(m, l), 0, mode + ' -> M: ' + l + ' alpha 0');
        });
    });
    // a service without text layers: these looks show M (their numerals and readings are text; M keeps the shaders' own)
    const t = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'ID8' });
    t.textLayers = false;
    for (let i = 0; i < 80; i++) t.step(33, CAR);
    assert.strictEqual(t.mode, 'M');
    // Dec 6 2026: FIVE DIAL is gone; a choice of it saved on the car shows M
    const f = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'FIVE' });
    f.textLayers = true;
    for (let i = 0; i < 80; i++) f.step(33, CAR);
    assert.strictEqual(f.mode, 'M');
});

test('the M font (0.6.0): the metrics the model sizes its text layers by are the baked font\'s; sq() picks the squared numerals', () => {
    const f = require('../shared/nsk_textfont_m');
    assert.strictEqual(M.MFONT.line, f.line);
    assert.deepStrictEqual(M.MFONT.sq, f.sq);
    assert.deepStrictEqual(M.MFONT.tx, f.tx);
    assert.deepStrictEqual(M.MFONT.lt, f.lt);
    const have = {}; f.glyphs.split(' ').forEach((g) => { have[Number(g.split(':')[0])] = true; });
    '0123456789PRND-'.split('').forEach((c) => assert.ok(have[M.sq(c).charCodeAt(0)], 'squared ' + c));
    'COOLANT OIL km/h 0123456789\u00b0\u2014'.split('').forEach((c) => assert.ok(have[c.charCodeAt(0)], c));
});

test('CURVE (0.10.0): its numerals, speed, gear and units in the light set (Inter Light at U+E080): every glyph it writes is in the M font, the speed\'s advances are the font\'s', () => {
    const f = require('../shared/nsk_textfont_m'), g = {};
    f.glyphs.split(' ').forEach((x) => { const c = x.split(':'); g[Number(c[0])] = c[1].split(',').map(Number); });
    assert.strictEqual(f.ltBase, 0xE080);
    const words = ['0123456789', '-- 6.5 1.8', 'km/h', '1/min x 1000', 'READY', 'OFF', 'D S1 S8 M1 M8 P R N'];
    words.forEach((w) => Array.from(M.lt(w)).forEach((c) => assert.ok(c.charCodeAt(0) >= 0xE080 && g[c.charCodeAt(0)], JSON.stringify(w) + ': ' + c.charCodeAt(0).toString(16))));
    Object.keys(M.LT_ADV).forEach((c) => assert.strictEqual(M.LT_ADV[c], g[0xE080 + c.charCodeAt(0)][6], 'the advance of ' + c));
    const inf = mk({ modeSource: 'manual', manualMode: 'CURVE' }, Object.assign({}, CAR, { speed: 98, stage: 'D', program: 'D' })).info();
    assert.deepStrictEqual([inf.mSpeed.text, inf.mUnit.text, inf.mGear.text, inf.sn7.text, inf.wr0.text], [M.lt('98'), M.lt('km/h'), M.lt('D'), M.lt('220'), '']);
    assert.strictEqual(inf.bstL.text, '', '0.10.2 (the owner): no km/h after the scale\'s 220, no 1/min x 1000 (READY / OFF still show there)');
});

test('AMBER (0.12.1, "check that no line is crooked"): the glass line convex, no hollow; joined to the bottom\'s line by the fillet, no step', () => {
    const G = M.LN, k = (a) => { const h = 1e-3, r = M.lnR(a), r1 = (M.lnR(a + h) - M.lnR(a - h)) / (2 * h), r2 = (M.lnR(a + h) - 2 * r + M.lnR(a - h)) / (h * h); return (r * r + 2 * r1 * r1 - r * r2) / Math.pow(r * r + r1 * r1, 1.5); };
    for (let d = -95; d <= 113; d += 0.5) assert.ok(k(d * Math.PI / 180) >= -1e-5, 'the glass line bends inwards (a hollow) at ' + d + ' degrees');
    // the line drawn: on the series away from the bottom, on the bottom's line past the corner, and no jump between
    let last = null;
    for (let d = -125; d <= -40; d += 0.25) {
        const a = d * Math.PI / 180, r = M.lnRo(a), y = G.c[1] - Math.sin(a) * r;
        assert.ok(r <= M.lnR(a) + 1e-6 && y <= G.bot + 1e-6, 'the drawn line outside the series or under the bottom\'s line at ' + d);
        if (last !== null) assert.ok(Math.abs(r - last) < 1.5, 'the drawn line jumps at ' + d + ' degrees');
        last = r;
    }
    assert.ok(Math.abs(G.c[1] - Math.sin(-120 * Math.PI / 180) * M.lnRo(-120 * Math.PI / 180) - G.bot) < 0.01, 'past the corner the line is the bottom\'s');
    assert.ok(Math.abs(M.lnRo(-40 * Math.PI / 180) - M.lnR(-40 * Math.PI / 180)) < 0.01, 'away from the corner the line is the series');
});

test('the M font\'s further sets: AMBER\'s and POKER\'s Montserrat (0.12.1, U+E100), ID8 SPORT\'s slanted words (0.20.0, U+E180; AMBER\'s Saira Expanded there until then): every glyph is in the font, the advances are the font\'s', () => {
    const f = require('../shared/nsk_textfont_m'), g = {};
    f.glyphs.split(' ').forEach((x) => { const c = x.split(':'); g[Number(c[0])] = c[1].split(',').map(Number); });
    assert.deepStrictEqual([f.mtBase, f.itBase], [0xE100, 0xE180]);
    assert.deepStrictEqual(M.MFONT.mt, f.mt); assert.deepStrictEqual(M.MFONT.it, f.it);
    const words = ['0123456789', '-- 1/2', 'km/h', 'km', '\u00b0C', '1/min x 1000', 'READY', 'OFF', 'D S1 S8 M1 M8 P R N',
        'COMFORT', 'COMFORT+', 'SPORT', 'SPORT+', 'ECO PRO', 'ECO PRO+', 'INDIVIDUAL', 'ADAPTIVE'];
    const all = (f, base, ws) => ws.forEach((w) => Array.from(f(w)).forEach((c) => assert.ok(c.charCodeAt(0) >= base && g[c.charCodeAt(0)], JSON.stringify(w) + ': ' + c.charCodeAt(0).toString(16))));
    all(M.mt, 0xE100, words);
    Object.keys(M.MT_ADV).forEach((c) => assert.strictEqual(M.MT_ADV[c], g[0xE100 + (c === '\u00b0' ? 0x7F : c.charCodeAt(0))][6], 'the advance of ' + c));     // (the degree sign at base + 0x7F)
    // the slanted words: every name of the drive mode with its programme, the units, READY / OFF; as wide as the upright ones they are made from
    const slant = ['km/h', 'mph', 'RPM x 1000', 'READY', 'OFF', '\u00b0C', '\u00b0F'].concat([1, 2, 3, 4, 5, 6, 7, 8, 10].reduce((a, d) => a.concat([M.driveName(d), M.driveName(d) + '  \u00b7  S', M.driveName(d) + '  \u00b7  M']), []));
    all(M.it, 0xE180, slant);
    all(M.iu, 0xE180, ['bar', 'psi', 'kPa']);
    slant.forEach((w) => Array.from(w).forEach((c, j) => assert.strictEqual(g[Array.from(M.it(w))[j].charCodeAt(0)][6], g[c.charCodeAt(0)][6], 'as wide: ' + c)));
    const at = (mode) => mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { speed: 98, stage: 'D', program: 'D', driveMode: 'COMFORT' })).info();
    const a = at('AMBER');
    assert.deepStrictEqual([a.mSpeed.text, a.mUnit.text, a.mGear.text, a.sn7.text, a.wr0.text], [M.mt('98'), M.mt('km/h'), M.mt('D'), M.mt('220'), M.mt('260')], 'Montserrat (0.13.0)');
    assert.deepStrictEqual([a.bstL.text, a.drv.text], [M.mt('1/min x 1000'), M.mt('COMFORT')], 'the rpm\'s unit and the drive mode Montserrat');
});

test('ID8 (0.13.0, the owner: "widen it to the edges, the numerals inside if need be"; "they run into each other"): the chevrons further out (110 px; 66 since 0.23.1, clear of BMW\'s lamps), their numerals inside, each level with its tick and a step apart, the widget in the right wedge', () => {
    const m = mk({ modeSource: 'manual', manualMode: 'ID8' }, CAR), u = m.uniforms('hexa');
    assert.deepStrictEqual(u.u_hg, [360, 90, 84, 391], 'the top point and the vertex (then: "the 0 and 280, 0 and 7 past the edges", the scale y 90..620)');
    assert.deepStrictEqual(u.u_hb.slice(0, 3), [294, 620, 514], 'the bottom point and the wedge\'s inner x');
    assert.strictEqual(u.u_hv[0], 30, 'the glass and the edge 30 px past the scale\'s ends');
    const edge = (y) => (y < 391 ? 84 + (391 - y) * 276 / 301 : 84 + (y - 391) * 210 / 229);     // the left chevron's line at a height
    // the glass's top and bottom: in what the panel shows (the hood over the right one's top), over BMW's strip
    const V = require('../shared/visible'), gTop = 90 - 30, gBot = 620 + 30;
    assert.ok(gTop >= Math.max(V.visibleFromY(edge(gTop)), V.visibleFromY(1920 - edge(gTop))) && gBot < 652, 'the glass y ' + gTop + '..' + gBot);
    const at = {}, box = {};
    m.slots().filter((sl) => /^(sn|rn)\d$/.test(sl.key)).forEach((sl) => { at[sl.key] = [sl.x + sl.w / 2, sl.y + sl.h / 2]; box[sl.key] = sl; });
    for (let k = 0; k < 8; k++) {
        const l = at['sn' + k], r = at['rn' + k];
        assert.ok(l[0] - edge(l[1]) > 40, 'sn' + k + ' inside the left chevron: ' + l);
        assert.ok(1920 - edge(r[1]) - r[0] > 40, 'rn' + k + ' inside the right chevron: ' + r);
        assert.ok(Math.abs(l[0] + r[0] - 1920) < 1.01 && Math.abs(l[1] - r[1]) < 1e-9, 'the right numerals the left ones\' mirror');
    }
    // each level with its tick (the vertex's at the vertex's height), the left ones' left ends and the right ones' right ends 47 px across from it,
    // so neighbours stand a step apart down the panel, round the vertex too (71 px; 46 px of room under a 25 px numeral)
    for (let k = 0; k < 8; k++) {
        const f = k / 7, up = f > 3 / 7, t = up ? [84 + (360 - 84) * (f - 3 / 7) / (4 / 7), 391 - (391 - 90) * (f - 3 / 7) / (4 / 7)] : [84 + (294 - 84) * (1 - f / (3 / 7)), 391 + (620 - 391) * (1 - f / (3 / 7))];
        const l = box['sn' + k], r = box['rn' + k];
        assert.ok(Math.abs(at['sn' + k][1] - t[1]) <= 1 && l.align === 'left' && Math.abs(l.x - t[0] - 47) <= 1, 'sn' + k + ' level with its tick, 47 px across: ' + [l.x, at['sn' + k][1]] + ' ' + t);
        assert.ok(r.align === 'right' && Math.abs(r.x + r.w - (1920 - t[0] - 47)) <= 1, 'rn' + k + ' its mirror');
        if (k) assert.ok(at['sn' + (k - 1)][1] - at['sn' + k][1] > 70, 'sn' + k + ' a step over sn' + (k - 1));
        [l, r].forEach((b) => assert.ok(b.y + b.h * 0.3 > gTop && b.y + b.h * 0.7 < gBot, b.key + ' inside the glass\'s height: ' + [b.y, b.h]));
    }
    const card = m.rect('info');
    [card[1], card[1] + card[3]].forEach((y) => assert.ok(card[0] + card[2] < 1920 - edge(y) - 30, 'the widget inside the right chevron at y ' + y));
    assert.ok(card[0] > 1920 - 514 - 40, 'the widget in the right wedge: ' + card);
});

test('CURVE (0.10.2): the chevrons 1.07 times as large; the shader scales them round the model\'s point by the model\'s factor, its uniforms at the picture\'s size', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'shaders', 'curve.glsl'), 'utf8');
    const a = /const vec2 CA = vec2\(([-\d.]+), ([-\d.]+)\);/.exec(src), k = /const float CK = ([\d.]+);/.exec(src);
    assert.ok(a && k, 'the shader names its point and factor');
    assert.deepStrictEqual([Number(a[1]), Number(a[2]), Number(k[1])], M.CV_A.concat([M.CV_K]));
    const m = mk({ modeSource: 'manual', manualMode: 'CURVE' }, CAR), g = m.uniforms('curve').u_gb;
    assert.deepStrictEqual(g.slice(2).map((v) => Math.round(v * 10) / 10), [91, 616], 'the top and bottom lines at the picture\'s size (0.13.0: the top 3 px lower on the panel)');
    const top = M.CV_A[1] + (g[2] - M.CV_A[1]) * M.CV_K, bot = M.CV_A[1] + (616 - M.CV_A[1]) * M.CV_K;
    assert.ok(top > 75 && bot < 645, 'on the panel: y ' + top.toFixed(1) + '..' + bot.toFixed(1) + ', clear of the hood and of BMW\'s strip (y 652)');
    // 0.13.0 ("to the edges"): both chevrons 39.2 px further out than round x 10; 0.23.1: 55 px back in, clear of BMW's lamps; the outer edge's top corners (and the others') in what the panel shows
    const V = require('../shared/visible'), ga = m.uniforms('curve').u_ga, px = (x) => M.CV_A[0] + (x - M.CV_A[0]) * M.CV_K;
    const was = 10 + (ga[0] - 10) * M.CV_K;
    assert.ok(Math.abs(px(ga[0]) - (was + 15.82)) < 1e-6, 'the outer vertex: ' + px(ga[0]));
    [[ga[0], ga[1]], [ga[2], ga[3]], [g[0], g[1]]].forEach((v) => {
        const x = px(v[0] - 0.972 * (g[2] - v[1]));      // the edge at the top line (its upper arm)
        assert.ok(top >= Math.max(V.visibleFromY(x), V.visibleFromY(1920 - x)) + 1, 'the top corner at x ' + x.toFixed(1) + ' (and its mirror) seen: from y ' + V.visibleFromY(x).toFixed(1) + ' / ' + V.visibleFromY(1920 - x).toFixed(1));
    });
});

test('AMBER (0.12.0): the shaders draw the model\'s outline (LN: its middle, series, press, knots); the scales\' values; the lamps\' zone as visible.js\'s', () => {
    const fs = require('fs'), path = require('path'), L = M.LN;
    const src = fs.readFileSync(path.join(__dirname, '..', 'shaders', 'shift.glsl'), 'utf8');
    const c = /const vec2 LC = vec2\(([\d.]+), ([\d.]+)\);/.exec(src), k = /const float LW = ([\d.]+), KX = ([\d.]+), KY = ([\d.]+), AY = ([\d.]+), LL = ([\d.]+);/.exec(src);
    assert.ok(c && k, 'the shift shader names the outline\'s middle, frequency, press, anchor and px per knot');
    assert.deepStrictEqual([Number(c[1]), Number(c[2])], L.c);
    assert.ok(Math.abs(Number(k[1]) - L.w) < 1e-6, 'the frequency ' + k[1]);
    assert.deepStrictEqual([Number(k[2]), Number(k[3]), Number(k[4]), Number(k[5])], [L.kx, L.ky, L.ay, L.L]);
    assert.ok(src.indexOf('960.0 - abs(p.x - 960.0) / KX') >= 0, 'pressed about the middle (0.23.1)');
    const road = fs.readFileSync(path.join(__dirname, '..', 'shaders', 'horizon.glsl'), 'utf8');      // (0.20.0: isport's until then)
    assert.ok(road.indexOf(L.ay.toFixed(1) + ' + (p.y - ' + L.ay.toFixed(1) + ') / ' + L.ky) >= 0, 'the road pressed as the dials');
    assert.deepStrictEqual(L.lamps, require('../shared/visible').ZONES.lamps, 'the lamps\' zone (the model does not require visible.js)');
    const at = (car) => { const m = mk({ modeSource: 'manual', manualMode: 'AMBER' }, Object.assign({}, CAR, car)); return m.uniforms('shift'); };
    const u = at({ speed: 220, rpm: 7000 });
    assert.deepStrictEqual([u.u_lf, u.u_lg, u.u_lh], [L.cs.slice(0, 4), L.sn.slice(0, 4), [L.c0, L.cs[4], L.cs[5], L.sn[4]]], 'the outline\'s series');
    const kn = u.u_k0.concat(u.u_k1);
    kn.forEach((x, i) => { if (i) assert.ok(x > kn[i - 1], 'the knots in order'); });
    assert.ok(Math.abs(u.u_la[0] - 7) < 1e-9 && Math.abs(u.u_la[1] - L.rpmU) < 1e-9, '220 km/h at the seventh knot, 7000 rpm at the scale\'s 7: ' + u.u_la);
    assert.ok(Math.abs(at({ speed: 82 }).u_la[0] - 3.55) < 1e-9, '82 km/h between 60 and 100');
    assert.ok(Math.abs(at({ speed: 40 }).u_la[0] - 2) < 1e-9 && Math.abs(at({ speed: 999 }).u_la[0] - 8) < 1e-9, '40 at the second knot; past 260 at the end');
    assert.deepStrictEqual(at({ speed: null, rpm: null }).u_la.slice(0, 2), [-1, -1], 'no speed, no rpm: nothing lit');
    assert.deepStrictEqual(mk({ modeSource: 'manual', manualMode: 'M' }, CAR).uniforms('shift').u_la, [-1, -1, 0, 0], 'M: no AMBER');
});

test('AMBER (0.13.0: LENS\'s shapes in its own light; 0.19.2, LENS gone): the shader draws the model\'s notch, bottom, box, ticks and row; one light, no blend; a change to it from another look only fades', () => {
    const L = M.LN;
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'shaders', 'shift.glsl'), 'utf8');
    const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v * 100) / 100)), sp = (d) => Math.pow(6 * d / 145, 2);
    const has = (str, what) => assert.ok(src.indexOf(str) >= 0, what + ': ' + str);
    has('w = clamp((q.x - ' + f(L.notch[1]) + ') / 145.0', 'the notch\'s start');
    has('(q.y - 53.5 - ' + f(L.notch[0]) + ' * w * w', 'its depth');
    has('inversesqrt(1.0 + ' + f(sp(L.notch[0])) + ' * w * w', 'its slope\'s normalisation');
    has('tl = ' + f(L.bot) + ' - q.y', 'the bottom\'s line'); has('cov(abs(tl - 0.6) - 0.7)', 'drawn past the lobe, where the lobe\'s is');
    has('hs = clamp(0.5 + ' + f(0.5 / L.fil) + ' * (tl - R + r), 0.0, 1.0)', 'the fillet'); has('mix(tl, R - r, hs) - ' + f(L.fil) + ' * hs * (1.0 - hs)', 'the fillet\'s smooth minimum');
    has('yb = ' + f(L.box[0]) + ' + ' + f(L.box[1]) + ' * smoothstep(' + f(L.box[2]) + ', ' + f(L.box[3]) + ', X)', 'the box');
    has('bp = p - vec2(mix(294.5, 1805.5, rt), ' + f(L.bar) + ')', 'the row\'s bars'); has('ip = p - vec2(mix(' + f(L.icons[0][0]) + ', ' + f(L.icons[1][0]) + ', rt), ' + f(L.icons[0][1]) + ')', 'its icons'); assert.strictEqual(L.icons[0][1], L.icons[1][1]);
    has('hw = mix(' + f((L.fuel[1] - L.fuel[0]) / 2) + ', ' + f((L.cool[1] - L.cool[0]) / 2) + ', rt)', 'the bars\' half widths');
    has('mix(' + f((L.fuel[0] + L.fuel[1]) / 2) + ', ' + f((L.cool[0] + L.cool[1]) / 2) + ', rt)', 'the bars\' middles');
    has('mj = mix(5.0, 8.0, big)', 'the ticks'); has('cov(abs(t - 7.0 - mj) - mj)', 'from 7 px in');
    assert.ok(!/u_lc/.test(src) && src.indexOf('vec3 GLW') < 0, 'no second light');
    const at = (mode, car) => mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, car));
    assert.deepStrictEqual([at('AMBER', CAR).uniforms('horizon').u_lv, at('AMBER', CAR).uniforms('isgauge').u_lv], [[1, 0, 0, 0], [1, 0, 0, 0]], 'the road\'s layer, the car\'s');
    // from another look: the outline's own numbers at once, only the alpha runs
    const m = at('M', CAR), end = at('AMBER', CAR).uniforms('shift');
    m.configure({ modeSource: 'manual', manualMode: 'AMBER' });
    for (let i = 0; i < 300 && m.morphT < 0.5; i++) m.step(10, CAR);
    const h = m.uniforms('shift');
    assert.ok(h.u_la[3] > 0 && h.u_la[3] < 1, JSON.stringify(h.u_la));
    ['u_lf', 'u_lg', 'u_lh', 'u_k0', 'u_k1', 'u_s0', 'u_s1', 'u_r0', 'u_r1', 'u_q0', 'u_q1'].forEach((k) => assert.deepStrictEqual(h[k], end[k], k));
    Object.keys(h).forEach((k) => (Array.isArray(h[k]) ? h[k] : [h[k]]).forEach((x) => assert.ok(isFinite(x), k)));
});

test('WHITE RING (0.9.0) went in 0.19.3 (the owner: "remove white ring"): no mode, theme, layout, page or layer of it; a saved choice of it shows M, by hand and while AUTO waits for the drive mode', () => {
    assert.ok(M.MODES.indexOf('RING') < 0 && !M.THEMES.RING && !M.LAY.RING && !M.PAGES.ring && !M.ROUTE_KEYS.ring && !M.INFO_LAYOUTS.ring && !M.ASSIST_AT.ring);
    assert.ok(!shaders.layers.rings && !shaders.layers.wring && shaders.layers.horizon, 'its layers went; HORIZON\'s light has the one they shared to itself');
    const m = mk({ modeSource: 'manual', manualMode: 'RING', bcPage: 'ring:media' }, CAR);
    assert.strictEqual(m.mode, 'M');
    assert.strictEqual(mk({ modeSource: 'auto', manualMode: 'RING' }, Object.assign({}, CAR, { driveMode: null })).chosenMode(), 'M');
});

test('LENS (0.11.0) went in 0.19.2 (the owner: "remove the LENS look"): no mode, theme, layout or page of it; a saved choice of it shows M, by hand and while AUTO waits for the drive mode', () => {
    assert.ok(M.MODES.indexOf('LENS') < 0 && !M.THEMES.LENS && !M.LAY.LENS && !M.PAGES.lens && !M.ROUTE_KEYS.lens && !M.INFO_LAYOUTS.lens && !M.ASSIST_AT.lens);
    const m = mk({ modeSource: 'manual', manualMode: 'LENS', bcPage: 'lens:media' }, CAR);
    assert.deepStrictEqual([m.chosenMode(), m.mode, m.to.key], ['M', 'M', 'm']);
    assert.strictEqual(mk({ modeSource: 'auto', manualMode: 'LENS' }, Object.assign({}, CAR, { driveMode: null })).chosenMode(), 'M');
    assert.deepStrictEqual(m.uniforms('shift').u_la, [-1, -1, 0, 0], 'M\'s rail alone in the shift layer');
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

test('the speed numeral is the rounded car speed, the shelf bar is its fraction (once it has run to it: 0.16.2)', () => {
    [0, 1, 49.4, 49.6, 87, 130.5, 250].forEach((v) => {
        const m = mk({}, Object.assign({}, CAR, { speed: v }));
        assert.strictEqual(m.view.speedInt, Math.round(v), String(v));
        assert.ok(Math.abs(m.uniforms('read').u_rb[3] - Math.min(1, v / M.DEFAULTS.speedMax)) < 1e-9);
    });
});

test('the needle reaches the rpm within a second, and a falling rpm falls', () => {
    const m = mk({}, Object.assign({}, CAR, { rpm: 5000 }));
    assert.ok(Math.abs(m.rpmDisp - 5000) < 5);
    for (let i = 0; i < 30; i++) m.step(33, Object.assign({}, CAR, { rpm: 1000 }));
    assert.ok(Math.abs(m.rpmDisp - 1000) < 5);
});

// 0.16.2 (the owner: the tachometer's and the speedometer's runners were not smooth; "smooth both"): the bars run through the car's samples
test('the rpm\'s and the speed\'s bars run evenly through the car\'s samples, never past the newest; the speed\'s numeral is the car\'s own value (0.16.2)', () => {
    // a steady rise (500 rpm and 10 km/h a second), the car's samples every S ms with their arrival times, frames of 33 ms
    const run = (S, ages) => {
        const m = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, CAR, { rpm: 1000, speed: 50 }));
        let t = 0, at = 0, next = 0, rpm = 1000, sp = 50, last = null, lastSp = null;
        const mv = [], mvSp = [];
        for (let i = 0; i < 160; i++) {
            t += 33;
            while (t >= next) { at = next; rpm = 1000 + 0.5 * next; sp = 50 + 0.01 * next; next += S; }
            m.step(33, Object.assign({}, CAR, { rpm: rpm, speed: sp, rpmAge: ages ? t - at : undefined, speedAge: ages ? t - at : undefined }));
            assert.ok(m.view.rpm <= rpm + 1e-6 && m.view.speedBar <= sp + 1e-9, 'never past the newest sample: ' + m.view.rpm + ' ' + rpm);
            assert.strictEqual(m.view.speedInt, Math.round(sp), 'the numeral is the newest sample, rounded');
            if (i > 40) { mv.push(m.view.rpm - last); mvSp.push(m.view.speedBar - lastSp); }
            last = m.view.rpm; lastSp = m.view.speedBar;
        }
        const uneven = (a) => { const avg = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - avg) * (y - avg), 0) / a.length) / avg; };
        return [uneven(mv), uneven(mvSp), m];
    };
    [[50, true], [100, true], [200, true], [100, false], [200, false]].forEach(([S, ages]) => {
        const r = run(S, ages);
        assert.ok(r[0] < (ages ? 0.06 : 0.2) && r[1] < (ages ? 0.06 : 0.2), 'even at samples every ' + S + ' ms' + (ages ? '' : ' (no arrival times)') + ': ' + r[0].toFixed(3) + ' ' + r[1].toFixed(3));
        assert.ok(r[2].rpmF.len >= 50 && r[2].rpmF.len <= 300, 'the bars run about one interval behind: ' + r[2].rpmF.len);
    });
    // the 60 ms approach before 0.16.2 stood still between samples 200 ms apart: unevenness 0.87 (the owner's stop and go)
    // a value that goes: no bar at once (a dash, -1); the next value shows at once, not run up to from a last one
    const m = mk({ modeSource: 'manual', manualMode: 'ID8' }, Object.assign({}, CAR, { speed: 120 }));
    m.step(33, Object.assign({}, CAR, { speed: null }));
    assert.strictEqual(m.view.speedBar, null);
    assert.strictEqual(m.uniforms('hexa').u_fl[0], -1, 'no speed: no bar');
    m.step(33, Object.assign({}, CAR, { speed: 40 }));
    assert.strictEqual(m.view.speedBar, 40, 'the next value at once');
    // a falling speed falls, never below the new value
    for (let i = 0; i < 3; i++) m.step(33, Object.assign({}, CAR, { speed: 100 }));
    m.step(33, Object.assign({}, CAR, { speed: 30 }));
    for (let i = 0; i < 30; i++) { m.step(33, Object.assign({}, CAR, { speed: 30 })); assert.ok(m.view.speedBar >= 30 - 1e-9 && m.view.speedBar <= 100, String(m.view.speedBar)); }
    assert.ok(Math.abs(m.view.speedBar - 30) < 0.01, 'reaches it: ' + m.view.speedBar);
});

test('night: dims to the night level (follows the car, or the setting), never below 0.2', () => {
    const d = mk({}, Object.assign({}, CAR, { dayNight: 1 })).uniforms('bg').u_t[2];
    const n = mk({}, Object.assign({}, CAR, { dayNight: 2 })).uniforms('bg').u_t[2];
    assert.ok(d > 0.99 && n < 0.7 && n >= 0.2, d + ' ' + n);
    const forced = mk({ dayNight: 'night' }, CAR).uniforms('bg').u_t[2];
    assert.ok(Math.abs(forced - n) < 1e-3);
    assert.ok(mk({ brightness: 40 }, CAR).uniforms('bg').u_t[2] >= 0.2 - 1e-9);
});

test('a mode change is one morph of MORPH_MS: one look\'s layer gives way as the other\'s comes up, it ends on the target; an interrupted change starts from what is on screen', () => {
    // M to ID8 (M to SPORT, whose ribbons travelled, until Dec 7 2026)
    const m = mk({ modeSource: 'manual', manualMode: 'M' });
    m.configure({ modeSource: 'manual', manualMode: 'ID8' });
    let steps = 0, sawMid = false, last = 1;
    while (m.morphT < 1 && steps < 200) {
        m.step(11, CAR); steps++;
        const L = m.view.L;
        assert.ok(Math.abs(L.ms + L.hx - 1) < 1e-9, 'one layer or the other, never neither: ' + L.ms + ' + ' + L.hx);
        assert.ok(L.ms <= last + 1e-12, 'M\'s layer only gives way'); last = L.ms;
        if (m.morphT < 1) ['isport', 'curve'].forEach((l) => assert.strictEqual(m.rect(l).join(), '0,0,1,1', l + ': neither end has it, 1 px all through the morph'));
        if (m.morphT > 0.3 && m.morphT < 0.7) { sawMid = true; assert.ok(L.ms > 0 && L.hx > 0, 'both layers while it changes'); }
    }
    assert.ok(sawMid);
    assert.ok(Math.abs(steps * 11 - M.MORPH_MS) <= 22, 'the morph lasts ' + M.MORPH_MS + ' ms: ' + steps * 11);
    m.step(33, CAR);
    assert.strictEqual(m.mode, 'ID8');
    assert.deepStrictEqual(m.rect('mside'), [0, 0, 1, 1], 'it ends on the target: M\'s layer gone');
    // a change that is interrupted starts from what is on screen, not from the old look
    const n = mk({ modeSource: 'manual', manualMode: 'M' });
    n.configure({ modeSource: 'manual', manualMode: 'ID8' });
    for (let i = 0; i < 50; i++) n.step(11, CAR);
    const mid = n.view.L.ms;
    assert.ok(mid > 0.05 && mid < 0.95, 'half way: ' + mid);
    n.configure({ modeSource: 'manual', manualMode: 'ID8M' });
    n.step(1, CAR);
    assert.ok(Math.abs(n.view.L.ms - mid) < 0.05, 'continuous at the interruption: ' + n.view.L.ms + ' / ' + mid);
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

test('info block: consumption, tyres in the car\'s unit, the trip, now playing, each on its page; dashes for what is not valid; no range (0.17.3: BMW\'s strip shows it)', () => {
    const base = Object.assign({}, CAR, { driveMode: 1, range: 412.4, cons: 9.84, consUnit: 'l/100km', tyres: { FL: 2.4, FR: 2.35, RL: null, RR: 2.5 }, pUnit: 'bar',
        tripKm: 37, tripMin: 64, avgSpeed: 51.4, speedUnit: 'km/h', title: null, artist: null });
    const i8 = (car) => mk({ modeSource: 'manual', manualMode: 'ID8' }, car).info();       // ID8: the info block (the bottom layout, larger)
    // ID8 SPORT (Dec 6 2026): the tyres, each pressure and its temperature (a dash where unknown; 0.10.2: the unit in one label over the car);
    // 0.14.0: the widget in the plate, the power and the torque where it was (no torque here: dashes); the range by the fuel gauge (wr4) until
    // 0.17.3; 0.20.0: the tyres its first page, each pressure with its unit after it (wr0..wr3), its temperature under it (wr4..wr6, bstV)
    const tt = { driveMode: 4, tyreTemps: { FL: 24, FR: null, RL: 25, RR: 26 } };
    let inf = mk({ bcPage: 'id8m:trip' }, Object.assign({}, base, tt)).info();
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR', 'lbl0', 'unit0', 'sub0', 'lbl2', 'wr0', 'wr1', 'wr2', 'wr3', 'wr4', 'bstV'].map((k) => inf[k].text),
        ['', '', '', '', '', '', '', '', '', '', '', '', '', '']);
    assert.deepStrictEqual(['val0', 'lbl1', 'ln2a', 'ln2b', 'mCoolL', 'mCoolV', 'mOilL', 'mOilV'].map((k) => inf[k].text),
        ['37 km', 'TRIP', '1:04 h  \u00b7  \u00d8 51 km/h', '', 'POWER \u00b7 hp', '\u2014', 'TORQUE \u00b7 Nm', '\u2014'], 'ID8 SPORT: the trip in the widget');
    inf = mk({}, Object.assign({}, base, tt)).info();
    const P = (n, u) => M.sq(n) + ' ' + M.iu(u);
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR', 'lbl1', 'lbl0', 'unit0', 'sub0', 'lbl2', 'val0', 'ln2a', 'ln2b'].map((k) => inf[k].text).join(''), '', 'ID8 SPORT, the tyres\' page: nothing else in the plate\'s left part');
    assert.deepStrictEqual(['wr0', 'wr1', 'wr2', 'wr3', 'wr4', 'wr5', 'wr6', 'bstV'].map((k) => inf[k].text),
        [P('2.4', 'bar'), P('2.4', 'bar'), '\u2014', P('2.5', 'bar'), '24\u00b0C', '\u2014\u00b0C', '25\u00b0C', '26\u00b0C'], 'ID8 SPORT: the pressures and the temperatures');
    // in kPa the left ones start further left, clear of the leaders; in no unit the number alone
    const kp = (u) => mk({}, Object.assign({}, base, tt, { pUnit: u, tyres: { FL: 240, FR: 240, RL: 260, RR: 260 } })), x = (m, k) => m.slots().filter((sl) => sl.key === k)[0].x;
    assert.deepStrictEqual([kp('kPa').info().wr2.text, kp(null).info().wr2.text], [P('260', 'kPa'), M.sq('260')]);
    assert.deepStrictEqual(['wr0', 'wr1', 'wr2', 'wr3'].map((k) => x(kp('kPa'), k) - x(kp('psi'), k)), [-30, 0, -30, 0]);
    // ID8 (0.9.12): one card on the right, as the G05's widget; its first page the trip (the range until 0.17.3), the others by BC (bcPage)
    const pg8 = (car, page) => mk({ modeSource: 'manual', manualMode: 'ID8', bcPage: page ? 'info:' + page : '' }, car).info();
    inf = i8(base);
    const t = (k) => inf[k].text;
    assert.deepStrictEqual(Object.keys(inf), M.INFO_SLOTS.map((x) => x.key).concat(M.SCALE_KEYS, M.M_KEYS, M.X_KEYS, M.A_KEYS, M.WR_KEYS, ['cc']));      // (0.24.0: cc, the words of BMW's message)
    // (0.17.0: val0 and unit0 the route card's; 0.17.3: the trip the first page)
    assert.deepStrictEqual(['lbl0', 'lbl1', 'lbl2', 'sub0', 'tFL', 'tFR', 'tRL', 'tRR', 'wr0', 'wr3'].map(t), ['TRIP', 'TIME', 'Ø SPEED', '', '37', '1:04', '51', '', 'km', '']);
    assert.deepStrictEqual(['ln2a', 'ln2b', 'val0', 'unit0'].map(t), ['', '', '', ''], 'the trip page alone');
    inf = pg8(base, 'tyres');
    assert.deepStrictEqual(['lbl1', 'tFL', 'tFR', 'tRL', 'tRR'].map(t), ['TYRES · BAR', '2.4', '2.4', '—', '2.5']);
    inf = pg8(base, 'trip');
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR', 'wr0', 'wr1', 'wr2', 'wr3'].map(t), ['37', '1:04', '51', '', 'km', 'h', 'km/h', '']);      // (0.17.0: the units in wr0..wr2; 0.23.0: the average consumption on its own page)
    assert.strictEqual(pg8(base, 'cons').ln2b.text, 'Ø 9.8 l/100 km');
    inf = pg8(Object.assign({}, base, { pUnit: 'psi', tyres: { FL: 35.2, FR: 35, RL: 36, RR: 36 } }), 'tyres');
    assert.strictEqual(inf.lbl1.text, 'TYRES · PSI');
    assert.strictEqual(inf.tFL.text, '35', 'psi whole');
    const none = Object.assign({}, base, { range: null, cons: null, tyres: null, pUnit: null, tripKm: null, tripMin: null, avgSpeed: null });
    inf = i8(none);
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL'].map((k) => inf[k].text), ['—', '—', '—']);
    inf = pg8(none, 'tyres');
    ['tFL', 'tFR', 'tRL', 'tRR'].forEach((k) => assert.strictEqual(inf[k].text, '—', k));
    inf = pg8(none, 'trip');
    ['tFL', 'tFR', 'tRL'].forEach((k) => assert.strictEqual(inf[k].text, '—', 'trip ' + k));
    assert.strictEqual(pg8(none, 'cons').ln2b.text, 'Ø — l/100 km');
    inf = pg8(Object.assign({}, base, { title: 'Midnight City', artist: 'M83' }), 'media');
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

test('the assistants (0.9.0): the set speed green while it holds the speed, grey in standby, a dash without one; the sign; only once settled; hidden: a 1 px rectangle, no traffic', () => {
    const green = (c) => c[1] > c[0] + 0.3 && c[1] > c[2] + 0.3;
    M.MODES.forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, CAR, { cruise: { state: 'on', speed: 120 }, limitSign: 100 }));
        const inf = m.info();
        assert.strictEqual(inf.ccV.text, '120', mode);
        assert.ok(green(inf.ccV.color) && inf.ccV.color[3] === 1, mode + ' green ' + inf.ccV.color);
        const u = m.uniforms('assist');
        assert.ok(inf.slV.text === '100' && inf.slV.color[3] === 1 && inf.slV.color[0] < 0.2, mode + ': the sign\'s dark number');
        assert.ok(u.u_sa[3] === 1 && u.u_ca[3] === 1 && green(u.u_cc), mode + ' ' + JSON.stringify(u));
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
    m.configure({ modeSource: 'manual', manualMode: 'ID8' });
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

test('ID8 SPORT (0.14.0): the power (PS, from the car\'s torque and rpm) and the torque where the widget was, the numbers held 250 ms, the bars live; dashes without, never a last value', () => {
    const car = Object.assign({}, CAR, { driveMode: 4, rpm: 2100, torque: 300 });
    const m = mk({ modeSource: 'manual', manualMode: 'ID8M' }, car);
    const nums = () => { const i = m.info(); return [i.mCoolV.text, i.mOilV.text]; };
    const bars = () => m.uniforms('isrev').u_pw;
    assert.strictEqual(M.psOf(300, 2100).toFixed(1), '89.7', 'P = T x n / 7023.5');
    assert.deepStrictEqual(nums(), [M.sq('90'), M.sq('300')]);
    assert.deepStrictEqual(bars(), [0.26, 0.67, M.IS_PW.bar[0], M.IS_PW.bar[1]], 'shares of 340 PS and 450 Nm, in hundredths');
    m.step(33, Object.assign({}, car, { torque: null }));
    m.step(33, car);                                             // a fresh value: shown at once, then held
    m.step(33, Object.assign({}, car, { torque: 400 }));
    assert.deepStrictEqual(nums(), [M.sq('90'), M.sq('300')], 'the numbers held');
    assert.deepStrictEqual(bars().slice(0, 2), [0.35, 0.89], 'the bars at once');
    for (let i = 0; i < 8; i++) m.step(33, Object.assign({}, car, { torque: 400 }));
    assert.deepStrictEqual(nums(), [M.sq('120'), M.sq('400')], 'then the new ones');
    m.step(33, Object.assign({}, car, { torque: null }));
    assert.deepStrictEqual([nums(), bars().slice(0, 2)], [['\u2014', '\u2014'], [-1, -1]], 'no torque: dashes and the empty tracks at once');
    m.step(33, Object.assign({}, car, { rpm: null }));
    assert.deepStrictEqual([nums(), bars().slice(0, 2)], [['\u2014', M.sq('300')], [-1, 0.67]], 'no rpm: no power');
    for (let i = 0; i < 9; i++) m.step(33, Object.assign({}, car, { torque: -60 }));
    assert.deepStrictEqual([nums(), bars().slice(0, 2)], [[M.sq('0'), M.sq('0')], [0, 0]], 'the engine braking: 0');
    for (let i = 0; i < 9; i++) m.step(33, Object.assign({}, car, { torque: 1400, rpm: 7000 }));
    assert.deepStrictEqual([nums(), bars().slice(0, 2)], [['\u2014', '\u2014'], [1, 1]], 'more than 999: a dash (the bars full)');
    const k = mk({ modeSource: 'manual', manualMode: 'ID8' }, car).info();
    assert.deepStrictEqual([k.mCoolL.text, k.mOilL.text].filter((x) => /POWER|TORQUE/.test(x)), [], 'ID8 SPORT only (ID8\'s own coolant reading in these keys)');
    // the shader's bars start where the model's widget edge is (262 px right of the rev bar's outer line) and end at the hairline's right end
    const fs = require('../shared/nsk_shaders.js').layers.isrev.fs;
    assert.ok(/wu = u - 262\.0/.test(fs) && /er = u_rh\.y - p\.x/.test(fs), 'isrev: the bars from the widget\'s edge to the hairline\'s end');
    const boxes = mk({ modeSource: 'manual', manualMode: 'ID8M' }, car).layoutBoxes().boxes.map((b) => b.id);
    assert.ok(boxes.indexOf('powerBar') >= 0 && boxes.indexOf('torqueBar') >= 0 && boxes.indexOf('car') >= 0, 'the bars in the layout; the car on the first page (0.20.0)');
});

test('HORIZON (0.15.0): the rpm as dawn on the horizon (the horizon layer; its sky and floor the bg layer\'s), the shaders\' numbers the model\'s; the row, the gear\'s number after its letter; dashes without data', () => {
    const fs = require('fs'), path = require('path'), H = M.HZ, f1 = (v) => v.toFixed(1);
    const R = fs.readFileSync(path.join(__dirname, '..', 'shaders', 'horizon.glsl'), 'utf8'), B = fs.readFileSync(path.join(__dirname, '..', 'shaders', 'bg.glsl'), 'utf8');
    [['horizon', R], ['bg', B]].forEach((x) => {
        assert.ok(x[1].indexOf('p.y - ' + f1(H.y) + ' - ' + f1(H.bend) + ' * ax * ax') >= 0 && x[1].indexOf('/ ' + f1(H.half)) >= 0, x[0] + ': the horizon\'s line is the model\'s');
    });
    assert.ok(R.indexOf('tq * ' + (H.half / 7).toFixed(3)) >= 0 && R.indexOf('* ' + (H.half / 28).toFixed(3)) >= 0, 'horizon: a thousand every half / 7 px, quarters');
    assert.ok(R.indexOf('mix(' + f1(H.row.x[0]) + ', ' + f1(H.row.x[1])) >= 0 && R.indexOf('mix(' + f1(H.row.x[2]) + ', ' + f1(H.row.x[3])) >= 0, 'horizon: the bars\' places');
    assert.ok(R.indexOf('vec2(bx + ' + f1(H.row.w / 2) + ', ' + f1(H.row.bar) + '), vec2(' + f1(H.row.w / 2) + ', ' + f1(H.row.bh) + ')') >= 0, 'horizon: the bars\' size');
    assert.strictEqual(M.hzY(960 + H.half), H.y + H.bend);
    const car = Object.assign({}, CAR, { torque: 180 });
    const m = mk({ modeSource: 'manual', manualMode: 'HORIZON' }, car), u = m.uniforms('horizon'), red = Math.min(1, m.view.redl.rpm / H.rpmMax);
    assert.deepStrictEqual([u.u_hz[0], u.u_hz[1].toFixed(3), u.u_hz[2]], [1, '0.300', red], 'its alpha, the rpm\'s share (2100 of 7000), the red ends');
    assert.deepStrictEqual(u.u_hb.map((v) => v.toFixed(3)), ['0.350', '0.480', (M.psOf(180, 2100) / 340).toFixed(3), '0.400'], 'the coolant 70..130, the oil 50..150, the power to 340, the torque to 450');
    assert.deepStrictEqual([m.rect('horizon'), m.uniforms('bg').u_mw[2]], [[0, 312, 1920, 340], 1], 'the light under its sky (bg)');
    const t = (mm) => { const i = mm.info(), o = {}; Object.keys(i).forEach((k) => { o[k] = i[k].text; }); return o; };
    const a = t(m);
    assert.deepStrictEqual([a.mSpeed, a.mUnit, a.mGear, a.bstV, a.bstL, a.drv], [M.lt('87'), 'KM/H', M.lt('D'), M.lt('6'), 'RPM x 1000', 'COMFORT']);
    assert.deepStrictEqual([a.mCoolL, a.mCoolV, a.mOilL, a.mOilV, a.wr0, a.wr1, a.wr2, a.wr3], ['COOLANT \u00b7 \u00b0C', M.lt('91'), 'OIL \u00b7 \u00b0C', M.lt('98'),
        'POWER \u00b7 hp', M.lt('54'), 'TORQUE \u00b7 Nm', M.lt('180')]);
    assert.deepStrictEqual(M.SCALE_KEYS.map((k) => a[k]), ['', '1', '2', '3', '4', '5', '6', '7', '', '1', '2', '3', '4', '5', '6', '7'].map((x) => (x ? M.lt(x) : '')), 'the 1..7 either side');
    const c = m.info(), reddish = (k) => c[k].color[0] > 0.9 && c[k].color[1] < 0.5;
    assert.ok(red * 7 > 6 && reddish('rn7') && reddish('sn7') && !reddish('rn6') && !reddish('sn6'), 'red from the predicted limit (6500: the 7)');
    const cold = mk({ modeSource: 'manual', manualMode: 'HORIZON' }, Object.assign({}, car, { oil: 30 })), cc = cold.info();
    assert.ok(cold.view.redl.rpm < 5000 && cc.rn5.color[0] > 0.9 && cc.rn5.color[1] < 0.5 && cold.uniforms('horizon').u_hz[2] < 5 / 7, 'cold: the limit lower, the numerals and the ends red from it');
    const s = t(mk({ modeSource: 'manual', manualMode: 'HORIZON' }, Object.assign({}, car, { program: 'S', gear: 4 })));
    assert.deepStrictEqual([s.mGear, s.bstV, s.drv], [M.lt('S'), M.lt('4'), 'COMFORT  \u00b7  S']);
    const p = t(mk({ modeSource: 'manual', manualMode: 'HORIZON' }, Object.assign({}, car, { stage: 'P', gear: 0 })));
    assert.deepStrictEqual([p.mGear, p.bstV], [M.lt('P'), '']);
    const n = mk({ modeSource: 'manual', manualMode: 'HORIZON' }, Object.assign({}, car, { coolant: null, oil: null, torque: null, rpm: null }));
    const d = t(n), un = n.uniforms('horizon');
    assert.deepStrictEqual([d.mCoolV, d.mOilV, d.wr1, d.wr3, un.u_hz[1], un.u_hb], ['\u2014', '\u2014', '\u2014', '\u2014', '\u2014', -1, [-1, -1, -1, -1]].filter((x, j) => j !== 4), 'dashes, no light, empty tracks');
    const off = mk({ modeSource: 'manual', manualMode: 'M' }, car);
    assert.deepStrictEqual([off.rect('horizon'), off.uniforms('horizon').u_hz, off.uniforms('bg').u_mw[2]], [[194, 276, 228, 144], [0, -1, 1, 0], 0], 'M: none of it (and none left over; 0.21.0: M\'s left wing\'s bars in the layer)');
    assert.strictEqual(mkNoText({ modeSource: 'manual', manualMode: 'HORIZON' }, car).to.key, 'm', 'without text layers: M');
});

test('POKER (0.18.0, after the owner\'s picture): two dials ringed with chips (mgauge, hexa, assist), the box and the row (assist), the cards (faces; temps until 0.24.0), the horizon and the road (bg), the car (isgauge; isport until 0.20.0), the shaders\' numbers the model\'s; the readings; dashes without data', () => {
    const fs = require('fs'), path = require('path'), P = M.PK, C = P.cards, f1 = (v) => v.toFixed(1), rd = (d, n) => (d * Math.PI / 180).toFixed(n);
    const src = (n) => fs.readFileSync(path.join(__dirname, '..', 'shaders', n + '.glsl'), 'utf8');
    const G = src('mgauge'), H = src('hexa'), A = src('assist'), T = src('faces'), B = src('bg');
    const has = (s, str, what) => assert.ok(s.indexOf(str) >= 0, what + ': ' + str);
    // the dials: their middles (level), scales, face, band, rings, ticks and chips
    assert.ok(P.dl[1] === P.dr[1] && P.dl[0] + P.dr[0] === 1920, 'the dials level, either side of the middle');
    const mid = 'vec2(mix(' + f1(P.dr[0]) + ', ' + f1(P.dl[0]) + ', s), ' + f1(P.dl[1]) + ')';
    [G, H].forEach((S, j) => {
        has(S, mid, ['mgauge', 'hexa'][j] + ': the dials\' middles');
        has(S, 'mix(' + rd(P.rp.a0, 4) + ', ' + rd(P.sp.a0, 4) + ', s)', 'the scales\' starts');
        has(S, 'mix(' + rd(P.rp.span, 4) + ', ' + rd(P.sp.span, 4) + ', s)', 'their spans');
    });
    has(H, 'mix(' + rd(P.rp.step, 5) + ', ' + rd(P.sp.step, 5) + ', s)', 'hexa: the ticks\' steps (500 rpm, 10 / 15 km/h)');
    const tk = P.ticks, half = (tk[1] - tk[0]) / 4;
    has(H, 'cov(abs(l - ' + f1(tk[1] - half) + ' + ' + f1(half) + ' * mj) - ' + f1(half) + ' - ' + f1(half) + ' * mj)', 'hexa: the ticks, the long ones every other');
    has(G, 'cov(l - ' + f1(P.band[0]) + ')', 'mgauge: the face'); has(G, 'cov(abs(l - ' + f1((P.band[0] + P.band[1]) / 2) + ') - ' + f1((P.band[1] - P.band[0]) / 2) + ')', 'the band');
    has(G, 'abs(l - ' + f1(P.ring) + ')', 'the bronze ring'); has(G, 'abs(l - ' + f1(P.disc) + ')', 'the inner disc\'s rim');
    has(A, '(p.x < 960.0 ? ' + f1(P.dl[0]) + ' : ' + f1(P.dr[0]) + ', ' + f1(P.dl[1]) + ')', 'assist: the chips\' dials');
    has(A, 'n * ' + f1(P.chipR), 'their radius'); has(A, 'vec2(' + f1(P.chip[0]) + ', ' + f1(P.chip[1]) + '), ' + f1(P.chip[2]) + ')', 'their size');
    // the box, its lines, the row's separators and icons, the cards and the bars, the horizon
    has(A, 'abs(p - vec2(' + f1(P.box[0]) + ', ' + f1(P.box[1]) + '))', 'the box'); has(A, 'max(h.y - ' + f1(P.box[2]) + ', (h.x + h.y - ' + f1(P.box[3]) + ')', 'its sides');
    has(A, 'abs(p.y - ' + f1(P.lines[0]) + ')', 'its lines'); has(A, 'step(' + f1(P.lines[1]) + ', h.x) * sstep(' + f1(P.lines[2]) + ', ', 'their ends');
    has(A, 'abs(p.x - ' + f1(P.sep[0]) + '), abs(p.x - ' + f1(P.sep[1]) + ')), abs(p.x - ' + f1(P.sep[2]) + ')', 'the separators'); has(A, 'abs(p.y - ' + f1(P.row) + ')', 'on the row');
    has(A, 'vec2(' + f1(C.x[0] + C.icon[0]) + ' + ' + f1(C.x[1] - C.x[0]) + ' * j, ' + f1(C.y + C.icon[1]) + '), vec2(' + f1(P.pump[0]) + ', ' + f1(P.pump[1]) + ')', 'the icons');
    assert.ok(C.x[2] - C.x[1] === C.x[1] - C.x[0] && C.x[1] === 960 && P.pump[1] === P.row, 'the cards evenly round the middle');
    has(T, 'floor((p.x - ' + f1(C.x[0] - (C.x[1] - C.x[0]) / 2) + ') / ' + f1(C.x[1] - C.x[0]) + ')', 'faces: the card nearer');
    has(T, 'vec2(mix(960.0, ' + f1(C.x[0]) + ' + ' + f1(C.x[1] - C.x[0]) + ' * j, w), ' + f1(C.y) + ')', 'their middles');
    has(T, 'q - vec2(' + f1(C.bar[0]) + ', ' + f1(C.bar[1]) + '), p - vec2(' + f1(P.fuel[0]) + ', ' + f1(P.row) + ')', 'the bars');
    has(T, 'sdBox(q, vec2(mix(' + f1(C.wide) + ', ' + f1(C.hw) + ', w), ' + f1(C.hh) + '), ' + f1(C.r) + ')', 'the cards\' size'); has(T, 'mix(' + f1(C.bar[2]) + ', ' + f1(P.fuel[1] - P.fuel[0]) + ', fu)', 'the bars\' lengths');
    has(B, 'p.y - ' + f1(P.road.horizon) + ' - ', 'bg: the horizon');
    const car = Object.assign({}, CAR, { rpm: 3500, speed: 82, oil: 104, coolant: 90, boost: 1.2, fuel: 66, driveMode: 2, tyres: { FL: 2.5, FR: 2.5, RL: 2.6, RR: 2.6 }, pUnit: 'bar' });
    const m = mk({ modeSource: 'manual', manualMode: 'POKER' }, car), lim = m.view.redl.rpm / P.rp.max, sp = M.pkSpeedU(m.view.speedBar);
    assert.deepStrictEqual([0, 20, 140, 170, 260, 400].map(M.pkSpeedU).map((v) => v.toFixed(4)), [0, 25 / 275, 175 / 275, 200 / 275, 1, 1].map((v) => v.toFixed(4)), 'the speed\'s scale');
    const f3 = (a) => a.map((v) => v.toFixed(3));
    assert.deepStrictEqual(f3(m.uniforms('mgauge').u_pr), f3([1, 0.5, lim, sp]), 'mgauge: its alpha, 3500 of 7000, the predicted limit, the speed');
    assert.deepStrictEqual(f3(m.uniforms('hexa').u_pv), f3([1, 0.5, sp, 0]), 'hexa: the needles');
    assert.deepStrictEqual(f3(m.uniforms('faces').u_ps), f3([54 / 80, 0.6, 40 / 70, 66 / 83]), 'the cards\' bars: the oil 50..130, the boost 0..2 bar, the coolant 50..120; the fuel of the tank');
    assert.deepStrictEqual([m.uniforms('faces').u_pa.slice(0, 2), m.uniforms('assist').u_pk, m.uniforms('bg').u_mw[3], m.uniforms('isgauge').u_lv], [[1, 1], [1, 1, 0, 0], 1, [1, 0, P.road.car[2], P.road.car[1]]]);
    assert.deepStrictEqual([m.rect('mgauge'), m.rect('hexa')], [[100, 63, 1720, 542], [150, 113, 1620, 442]], 'the dials, their ticks');
    const t = (mm) => { const i = mm.info(), o = {}; Object.keys(i).forEach((k) => { o[k] = i[k].text; }); return o; };
    const a = t(m);
    assert.deepStrictEqual([a.mSpeed, a.mUnit, a.mGear, a.bstL, a.drv], ['82', 'km/h', 'D', 'x1000 rpm', 'SPORT+'].map(M.mt), 'the dials\' middles, the box');
    assert.deepStrictEqual([a.mOilL, a.mOilV, a.unit0, a.wr5, a.bstV, a.val0, a.mCoolL, a.mCoolV, a.lbl2], [M.mt('Oil Temp'), M.mt('104'), '°C', M.mt('Boost'), M.mt('1.2'), 'bar', M.mt('Coolant'), M.mt('90'), '°C'], 'the cards');
    assert.deepStrictEqual([a.tFL, a.tFR, a.tRL, a.tRR, a.wr6], ['2.5', '2.5', '2.6', '2.6', M.mt('bar')], 'the tyres');
    assert.deepStrictEqual(M.SCALE_KEYS.concat(['wr0', 'wr1', 'wr2', 'wr3']).map((k) => a[k]), ['0', '20', '40', '60', '80', '100', '120', '140', '0', '1', '2', '3', '4', '5', '6', '7', '170', '200', '230', '260'].map(M.mt), 'the scales');
    const c = m.info(), reddish = (k) => c[k].color[0] > 0.9 && c[k].color[1] < 0.5;
    assert.ok(reddish('rn7') && !reddish('rn5') && !reddish('sn7') && !reddish('mGear'), 'the rev counter\'s numerals red from the predicted limit');
    const g = (prog, stage, gear) => t(mk({ modeSource: 'manual', manualMode: 'POKER' }, Object.assign({}, car, { program: prog, stage: stage, gear: gear }))).mGear;
    assert.deepStrictEqual([g('S', 'D', 4), g('M', 'D', 3), g('D', 'D', 5), g('D', 'P', 0), g('D', 'R', 0)], ['S4', 'M3', 'D', 'P', 'R'].map(M.mt), 'the gear as AMBER\'s');
    // the info block off: the gauges\' page, its units shown; the tyres not
    const io = mk({ modeSource: 'manual', manualMode: 'POKER', info: false }, car).info();
    assert.ok(['unit0', 'val0', 'lbl2', 'mOilV', 'bstV'].every((k) => io[k].color[3] > 0) && ['tFL', 'wr6'].every((k) => io[k].color[3] === 0), 'without the info block: the cards whole, no tyres');
    // the widget\'s other pages: one wide card, no gauges
    m.nextPage(); for (let i = 0; i < 3; i++) m.step(33, car);
    const b = t(m);
    assert.deepStrictEqual([m._page('pk'), b.lbl2, b.mOilL, b.mOilV, b.wr5, b.bstV, b.unit0, m.uniforms('faces').u_pa[1], m.uniforms('assist').u_pk[1]], ['trip', 'TRIP', '', '', '', '', '', 0, 0], 'the trip');
    const rt = mk({ modeSource: 'manual', manualMode: 'POKER' }, Object.assign({}, car, { route: { active: true, turn: { kind: 'turn', angle: 90, other: 0, side: 'right', say: 'TURN RIGHT', dist: '300', unit: 'm', metres: 300, road: 'Tverskaya St' } } }));
    const r = t(rt);
    assert.deepStrictEqual([rt.uniforms('route').u_ra.slice(0, 3), r.lbl0, r.lbl1, r.wr4, r.sub0, r.mOilL], [M.PK_RC.arrow, 'TURN RIGHT', '300', M.mt('m'), 'Tverskaya St', M.mt('Oil Temp')], 'a route: over the box, the cards stay');
    const n = mk({ modeSource: 'manual', manualMode: 'POKER' }, Object.assign({}, car, { coolant: null, oil: null, rpm: null, fuel: null, boost: null, speed: null, stage: null, gear: null }));
    const d = t(n);
    assert.deepStrictEqual([d.mCoolV, d.mOilV, d.bstV, d.mGear, n.uniforms('mgauge').u_pr[1], n.uniforms('mgauge').u_pr[3], n.uniforms('hexa').u_pv.slice(1, 3), n.uniforms('faces').u_ps],
        ['—', '—', '—', M.mt('-'), -1, -1, [-1, -1], [-1, -1, -1, -1]], 'dashes, no needle, empty bars');
    const off = mk({ modeSource: 'manual', manualMode: 'M' }, car);
    assert.deepStrictEqual([off.uniforms('mgauge').u_pr[0], off.uniforms('hexa').u_pv[0], off.uniforms('bg').u_mw[3], off.uniforms('faces').u_pa[0], off.uniforms('assist').u_pk[0], off.rect('hexa')], [0, 0, 0, 0, 0, [0, 0, 1, 1]], 'M: none of it');
    assert.strictEqual(mkNoText({ modeSource: 'manual', manualMode: 'POKER' }, car).to.key, 'm', 'without text layers: M');
});

test('WHITE (0.25.0, after the owner\'s photos of a white-faced cluster): two dials with needles (faces, msg, the ground between them isgauge), the shaders\' numbers the model\'s; the speed, the rpm, the fuel and the oil on their scales; red in Sport, dark by night; dashes and no needle without data; nothing of it in another look', () => {
    const fs = require('fs'), path = require('path'), W = M.WD, f1 = (v) => v.toFixed(1), src = (n) => fs.readFileSync(path.join(__dirname, '..', 'shaders', n + '.glsl'), 'utf8');
    const F = src('faces'), N = src('msg'), A = src('assist'), G = src('isgauge');
    const has = (s, str, what) => assert.ok(s.indexOf(str) >= 0, what + ': ' + str);
    assert.ok(W.dl[1] === W.dr[1] && W.dl[0] + W.dr[0] === 1920, 'the dials level, either side of the middle');
    has(F, 'vec2(mix(' + f1(W.dl[0]) + ', ' + f1(W.dr[0]) + ', s), ' + f1(W.dl[1]) + ')', 'faces: the dials\' middles');
    has(N, 'vec2(p.x < 960.0 ? ' + f1(W.dl[0]) + ' : ' + f1(W.dr[0]) + ', ' + f1(W.dl[1]) + ')', 'msg: the needles\'');
    // the scale: its span, a long tick at every numeral (12 of the speed's, 9 of the rpm's) and one between; the px of arc a share of it is at r
    has(F, 'a / ' + f1(W.span) + ' + 0.5, n = mix(' + f1(2 * (W.speed.length - 1)) + ', ' + f1(2 * W.rpmMax / 1000) + ', s)', 'the scale'); has(F, 'px = ' + (W.span * Math.PI / 180).toFixed(4) + ' * r', 'its arc');
    has(F, 'max(r - ' + f1(W.face) + ', -ft)', 'the face'); has(F, 'cov(r - ' + f1(W.disc) + ')', 'its disc'); has(F, 'q.y - ' + f1(W.small[1]) + ')', 'the foot\'s gauge'); has(F, 'cov((u_wd.w - ' + W.amber / W.rpmMax + ' - f) * px)', 'the amber zone'); has(F, 'step(u_wd.w - ' + W.amber / W.rpmMax + ', m)', 'the rim\'s');
    has(F, 'q - vec2(' + f1(W.plate[0]) + ', ' + f1(W.plate[1]) + ')', 'the gear\'s plate'); has(F, 'vec2(' + f1(W.plate[2]) + ', ' + f1(W.plate[3]) + '), 7.0)', 'its size');
    has(F, 'vec2(g.x - ' + f1(W.ef[0]) + ', q.y - ' + f1(W.ef[1]) + ')', 'E and F');
    has(F, '(p.x - mix(' + f1(W.corner.bar[0]) + ', ' + f1(1920 - W.corner.bar[1]) + ', s)) / ' + f1(W.corner.bar[1] - W.corner.bar[0]), 'the corners\' bars'); has(F, 'abs(p.y - ' + f1(W.corner.bar[2]) + ')', 'their height');
    has(G, 'abs(p.x - 960.0) - ' + f1((W.line[1] - W.line[0]) / 2 - 10) + ', 0.0), p.y - ' + f1(W.line[2] + 10) + ')) - 10.0)', 'the line over BMW\'s strip');
    has(N, 'length(v) - mix(' + f1(W.hub) + ', ' + f1(W.small[2]) + ', j)', 'the hubs'); has(N, 'n = mix(' + f1(W.needle[0] / 2) + ', ' + f1(W.needle[1] / 2) + ', j)', 'the needles\' lengths'); has(N, 'q.y - ' + f1(W.small[1]) + ', j)', 'the small one\'s hub');
    const I = W.icon;
    has(A, 'vec2(mix(mix(' + f1(I[0][0]) + ', ' + f1(I[2][0]) + ', lo), mix(' + f1(I[1][0]) + ', ' + f1(I[3][0]) + ', lo), rt), mix(' + f1(I[0][1]) + ', ' + f1(I[2][1]) + ', lo))', 'assist: the icons');
    // the speed's scale: linear between its numerals, never off it
    assert.deepStrictEqual([-5, 0, 20, 110, 120, 135, 270, 400].map(M.wdSpeedU).map((v) => v.toFixed(4)), [0, 0, 1 / 11, 5.5 / 11, 6 / 11, 6.5 / 11, 1, 1].map((v) => v.toFixed(4)));
    const car = Object.assign({}, CAR, { rpm: 3000, speed: 60, oil: 120, coolant: 90, fuel: 83 / 2, driveMode: 4, dayNight: 1, tyres: { FL: 2.4, FR: 2.4, RL: 2.5, RR: 2.5 }, pUnit: 'bar' });
    const at = (o, cfg) => mk(Object.assign({ modeSource: 'manual', manualMode: 'WHITE' }, cfg), Object.assign({}, car, o)), ang = (u, k) => Math.atan2(u[k], u[k + 1]) * 180 / Math.PI;
    const m = at({}), g = m.uniforms('msg'), near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.05, what + ': ' + a + ' for ' + b);
    // each needle points at its numeral: the numeral's own middle (wdAt) on the needle's line
    [0, 1].forEach((j) => { const c = j ? W.dr : W.dl, p = M.wdAt(j, 3); near(ang(j ? g.u_w1 : g.u_w0, 0), Math.atan2(p[0] - c[0], c[1] - p[1]) * 180 / Math.PI, ['60 km/h', '3000 rpm'][j]); });
    near(ang(g.u_w0, 2), 0, 'half a tank: straight down'); near(ang(g.u_w1, 2), 0, 'the oil at 120: straight down');
    near(ang(at({ fuel: 0 }).uniforms('msg').u_w0, 2), -W.foot / 2, 'an empty tank at E'); near(ang(at({ oil: 200 }).uniforms('msg').u_w1, 2), W.foot / 2, 'the oil past its scale: its end');
    assert.ok(M.wdAt(0, 0)[0] < W.dl[0] && W.ef[0] > 0, 'E on the left, as the 0');
    const t = (mm) => { const i = mm.info(), o = {}; Object.keys(i).forEach((k) => { o[k] = i[k].text; }); return o; }, a = t(m), plain = (x) => Array.from(x).map((c) => { const u = c.codePointAt(0); return u >= 0xE000 ? String.fromCharCode((u - 0xE000) % 0x80) : c; }).join('');
    assert.deepStrictEqual(['mSpeed', 'mGear', 'drv', 'mCoolV', 'mOilV', 'tFL', 'tRR', 'lbl2'].map((k) => a[k]), [M.sq('60'), M.sq('D'), M.it('COMFORT'), M.mt('90 \u00b0C'), M.mt('120 \u00b0C'), '2.4', '2.5', 'TYRES \u00b7 BAR']);
    assert.deepStrictEqual(M.SCALE_KEYS.concat(M.WR_KEYS).map((k) => plain(a[k])), W.speed.slice(0, 8).concat([0, 1, 2, 3, 4, 5, 6, 7], W.speed.slice(8), [8, 70, 170]).map(String), 'every numeral of both scales, the oil\'s ends');
    // Sport and Sport+ red (and dark), the others not; by night dark, not red
    const st = (o, cfg) => { const u = at(o, cfg).uniforms('faces').u_wd; return u.slice(1, 3); };
    assert.deepStrictEqual([st({}), st({ driveMode: 1 }), st({ driveMode: 2 }), st({ driveMode: 7 }), st({ dayNight: 2 }), st({}, { dayNight: 'night' }), st({ driveMode: null })], [[0, 0], [1, 1], [1, 1], [0, 0], [0, 1], [0, 1], [0, 0]]);
    // the words in the discs: dark ink on the light disc, light on the dark one
    const lum = (o, k) => { const c = at(o).info()[k].color; return (c[0] + c[1] + c[2]) / 3; };
    ['drv', 'mUnit', 'bstL'].forEach((k) => assert.ok(lum({}, k) < 0.35 && lum({ driveMode: 2 }, k) > 0.6 && lum({ dayNight: 2 }, k) > 0.6, k + ': ' + [lum({}, k), lum({ driveMode: 2 }, k), lum({ dayNight: 2 }, k)]));
    // dashes, no needle, empty bars without data (a cosine of 9: no needle in the shader)
    const n = at({ rpm: null, speed: null, oil: null, coolant: null, fuel: null, stage: null, gear: null }), u = n.uniforms('msg'), d = t(n);
    assert.deepStrictEqual([u.u_w0, u.u_w1, n.uniforms('faces').u_wb.slice(0, 2)], [[0, 9, 0, 9], [0, 9, 0, 9], [-1, -1]]);
    assert.ok([d.mCoolV, d.mOilV].every((x) => x.indexOf('\u2014') === 0) && plain(d.mGear) === '-' && !/\d/.test(plain(d.mSpeed)), JSON.stringify([d.mCoolV, d.mOilV, d.mGear, d.mSpeed]));
    // the car on the tyres' page alone, with the info block; the line over BMW's strip gone under a message's card
    const iv = (o, cfg) => at(o, cfg).uniforms('info').u_iv || [0, 0, 0, 0];      // (none: the layer 1 px)
    assert.deepStrictEqual([iv({}), iv({}, { bcPage: 'wd:trip' })[2], iv({}, { info: false })[2]], [[W.car[0], W.car[1], 1, W.car[2]], 0, 0]);
    const line = (mm) => mm.uniforms('isgauge').u_wg.slice(0, 2), msg = at({});
    msg.message({ text: 'Driver\'s door open', tone: 'white', kind: 'words' }, 1000); for (let k = 0; k < 40; k++) msg.step(50, car);
    assert.deepStrictEqual([line(m), line(msg)], [[1, 1], [1, 0]], 'the stripes and the line; the line gone under a message');
    // the rev counter's numerals from the predicted limit red, as the photos' (the 8 too), whatever the drive mode; the speed's never
    const isRed = (c) => c[0] > 0.3 && c[1] < 0.2 * c[0];
    const red = (o) => { const i = at(o).info(); return M.SCALE_KEYS.slice(8).concat(['wr4']).map((k) => (isRed(i[k].color) ? 1 : 0)).join(''); };
    assert.deepStrictEqual([red({}), red({ driveMode: 2 }), red({ dayNight: 2 }), red({ oil: 60 })], ['000000011', '000000011', '000000011', '000000111'], 'warm: the 7 and the 8; oil at 60 (a limit of 5250): the 6 too');
    M.SCALE_KEYS.slice(0, 8).concat(['wr0', 'wr3', 'wr5', 'wr6']).forEach((k) => assert.ok(a[k] && !isRed(m.info()[k].color), k));
    // nothing of it in another look (each skipped in its shader, its layer 1 px)
    const off = mk({ modeSource: 'manual', manualMode: 'M' }, car), drawn = (mm) => [mm.uniforms('faces').u_wd[0], mm.uniforms('msg').u_wc[3], mm.uniforms('assist').u_pk[2], mm.uniforms('isgauge').u_wg[0]];
    assert.deepStrictEqual([drawn(off), off.rect('faces'), off.rect('isgauge')], [[0, 0, 0, 0], [0, 0, 1, 1], [0, 0, 1, 1]]);
    // a change from it: its white faces, needles, icons and ground gone before the next look's light words come (a quarter of the change), and they stay gone
    // when another look is chosen on the way; a change to it brings them with its words
    const go = at({}), to = (x, k) => { x.configure(Object.assign({}, x.cfg, { modeSource: 'manual', manualMode: k })); }, run = (x, ms) => { for (let k = 0; k < ms / 10; k++) x.step(10, car); };
    to(go, 'AMBER'); run(go, 100); const early = drawn(go);
    assert.ok(early.every((v) => v > 0 && v < 1 && v === early[0]), 'going together: ' + early);
    run(go, 250); assert.deepStrictEqual([drawn(go), go.view.L.wd > 0.5], [[0, 0, 0, 0], true], 'gone while its share of the words still stands');
    to(go, 'POKER'); run(go, 100); assert.deepStrictEqual(drawn(go), [0, 0, 0, 0], 'another look on the way: still gone');
    to(go, 'WHITE'); run(go, 600); assert.ok(drawn(go).every((v) => v > 0.2 && v < 1), 'back to it: ' + drawn(go)); run(go, 1500);
    assert.deepStrictEqual(drawn(go), [1, 1, 1, 1]);
    assert.ok(off.rect('msg')[2] < 400, 'the msg layer round the limit chip at most ' + off.rect('msg'));
    assert.strictEqual(mkNoText({ modeSource: 'manual', manualMode: 'WHITE' }, car).to.key, 'm', 'without text layers: M');
});

test('no reading BMW\'s strip shows (0.17.3, the owner: "our data and the factory cluster\'s are shown twice: remove them, except the drive modes"): no look, page, route or no route, writes the range; the fuel\'s gauges stay', () => {
    // BMW's strip under the panel: the range, the clock, the drive mode and the gear's letter, the outside temperature. The drive mode and the
    // gear stay (the owner\'s word; ours with its number); nothing of ours writes a clock or an outside temperature
    const car = Object.assign({}, CAR, { range: 7777, fuel: 54, tripKm: 37, tripMin: 64, cons: 9.8, avgSpeed: 51, tyres: { FL: 2.4, FR: 2.4, RL: 2.5, RR: 2.5 }, pUnit: 'bar', title: 'Song', artist: 'Band' });
    const plain = (x) => String(x || '').replace(/[\ue000-\ue1ff]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 0xe000) % 0x80));     // every set's glyphs read back
    const seen = [];
    M.MODES.forEach((mode) => {
        [null, { active: true, turn: null }].forEach((route) => {
            const m = mk({ modeSource: 'manual', manualMode: mode }, Object.assign({}, car, { route: route }));
            M.PAGES[M.PAGE_GROUP[m.to.key]].forEach(() => {
                const inf = m.info();
                Object.keys(inf).forEach((k) => { const t = plain(inf[k].text); if (/7777|RANGE/.test(t)) seen.push(mode + ' ' + m._page(m.to.key) + ' ' + k + ' ' + JSON.stringify(t)); });
                m.nextPage(); for (let i = 0; i < 3; i++) m.step(33, Object.assign({}, car, { route: route }));
            });
        });
    });
    assert.deepStrictEqual(seen, []);
    assert.ok(Object.keys(M.PAGES).every((g) => M.PAGES[g].indexOf('range') < 0), 'no range page');
    // the fuel's gauges stay (the owner: "keep the gauges"): ID8 SPORT's gauge, POKER's bar (its stack until 0.18.0), AMBER's bar
    const lit = (mode, layer, key, j) => mk({ modeSource: 'manual', manualMode: mode }, car).uniforms(layer)[key][j];
    assert.ok(lit('ID8M', 'isgauge', 'u_g1', 3) > 0 && lit('POKER', 'faces', 'u_ps', 3) > 0 && lit('AMBER', 'shift', 'u_lb', 0) > 0);
});

test('one car in every look but ID8 SPORT (the owner, Dec 6 2026): the info block\'s tyre card draws shaders/car.glsl\'s wheels (0.21.0: M\'s too, in its right wing); ID8 SPORT its whole car (0.20.0, after its picture) on its tyres\' page', () => {
    Object.keys(shaders.layers).forEach((l) => {
        const has = /void carIcon\(/.test(shaders.layers[l].fs), calls = /\bcarIcon\(acc/.test(shaders.layers[l].fs);
        assert.strictEqual(has && calls, l === 'info', l);
    });
    const is = (o) => { const m = mk(Object.assign({ modeSource: 'manual', manualMode: 'ID8M' }, o)); return [m.uniforms('info').u_iv || [0, 0, 0, 0], m.uniforms('isport').u_ic[3], (m.uniforms('info').u_ik || [])[3], m.rect('info')]; };
    const a = is({}), b = is({ bcPage: 'id8m:trip' }), off = is({ info: false });
    assert.ok(a[0][2] === 1 && a[1] === 1 && a[2] === 0, 'the tyres\' page: the whole car, what is round it, no four wheels');
    assert.ok(a[3][0] <= a[0][0] - 100 && a[3][0] + a[3][2] >= a[0][0] + 100 && a[3][1] <= a[0][1] - 180 && a[3][1] + a[3][3] >= a[0][1] + 185, 'the info layer\'s rectangle round it, its shadow and the dots: ' + a[3]);
    assert.deepStrictEqual([b[0][2], b[1], off[1]], [0, 0, 0], 'another page, the info block off: none');
    assert.strictEqual(mk({ modeSource: 'manual', manualMode: 'ID8', bcPage: 'info:tyres' }).uniforms('info').u_iv[2], 0, 'no other look (but WHITE, 0.25.0: its test)');
    assert.strictEqual(a[0][3], 0, 'ID8 SPORT\'s blue, at 1');
    // the info block's car is shown on ID8's tyres page (0.9.12: its card on the right, 1.15 times: 0.506), not on its first page (the trip)
    const u = mk({ modeSource: 'manual', manualMode: 'ID8', bcPage: 'info:tyres' }).uniforms('info');
    assert.ok(u.u_ik[3] === 1 && Math.abs(u.u_ik[2] - 0.44 * 1.15) < 1e-9, 'ID8 tyres ' + u.u_ik);
    assert.strictEqual(mk({ modeSource: 'manual', manualMode: 'ID8' }).uniforms('info').u_ik[3], 0, 'ID8: no car on the trip page');
    assert.strictEqual((mk({ modeSource: 'manual', manualMode: 'M' }).uniforms('info').u_ik || [0, 0, 0, 0])[3], 0, 'M: none on the trip\'s page');
    assert.strictEqual(mk({ modeSource: 'manual', manualMode: 'M', bcPage: 'm:tyres' }).uniforms('info').u_ik[3], 1, 'M: on the tyres\' page');
});

test('the LIMIT line\'s digits (0.19.1): shaders/gear.glsl sets them the model\'s pitch apart, at least as far as the widest digit is wide', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'shaders', 'gear.glsl'), 'utf8');
    const pitch = /pw = ([0-9.]+) \* h;/.exec(src), wide = /num4\(p - u_lp\.xy, u_lg, [^;]*, h, ([0-9.]+)\);/.exec(src);
    assert.ok(pitch && wide, 'the LIMIT line in shaders/gear.glsl');
    assert.strictEqual(Number(pitch[1]), M.LIM_PITCH);
    const G = atlas.meta, em = G.glyphPt / G.digitH;       // px of em per px of digit height
    const widest = Math.max.apply(null, '0123456789'.split('').map((d) => G.glyphs[d].adv)) * em * Number(wide[1]);
    assert.ok(widest <= M.LIM_PITCH, 'the widest digit takes ' + widest.toFixed(3) + ' of its height, the pitch is ' + M.LIM_PITCH);
});

// --- 0.19.1: what an audit of the model found --------------------------------------------------------------------------------------
test('the rpm\'s bar and its numerals (0.19.1): in every look the bar stands at its numeral, whatever the setting "Maximum rpm"; the numerals move with the setting at once', () => {
    const at = (mode, rpmMax, rpm) => mk({ modeSource: 'manual', manualMode: mode, rpmMax: rpmMax }, Object.assign({}, CAR, { rpm: rpm }));
    // [look, the bar's thousands on its scale, the scale's top] of the shaders' uniforms
    const bars = {
        M: [(m) => m.uniforms('mside').u_st[0] * m.uniforms('mside').u_ky[0], (x) => 2 * Math.ceil(x / 2000)],
        ID8: [(m) => m.uniforms('hexa').u_fl[1] * 7, () => 7],
        ID8M: [(m) => m.uniforms('isrev').u_ra[1] * m.uniforms('isrev').u_rc[2], null],
        HORIZON: [(m) => m.uniforms('horizon').u_hz[1] * 7, () => 7],
        POKER: [(m) => m.uniforms('mgauge').u_pr[1] * 7, () => 7],
        WHITE: [(m) => { const w = m.uniforms('msg').u_w1; return (Math.atan2(w[0], w[1]) * 180 / Math.PI / M.WD.span + 0.5) * 8; }, () => 8],      // (the needle's angle)
    };
    Object.keys(bars).forEach((mode) => [6000, 7000, 8000].forEach((max) => [3000, 6700, 7900].forEach((rpm) => {
        const top = bars[mode][1] ? bars[mode][1](max) : 2 * Math.ceil(max / 2000), k = bars[mode][0](at(mode, max, rpm));
        assert.ok(Math.abs(k - Math.min(rpm / 1000, top)) < 0.01, mode + ' max ' + max + ' at ' + rpm + ': the bar at ' + k.toFixed(2) + ' of ' + top);
    })));
    M.MODES.forEach((mode) => [6000, 8000].forEach((max) => {
        const a = at(mode, 7000, 3000), b = at(mode, max, 3000);
        a.info(a.slots());
        a.configure({ rpmMax: max });
        for (let i = 0; i < 3; i++) a.step(33, Object.assign({}, CAR, { rpm: 3000 }));
        const want = b.slots(), got = a.slots();
        M.SCALE_KEYS.forEach((k) => {
            const p = (l) => { const s = l.filter((x) => x.key === k)[0]; return [s.x, s.y, s.w, s.h]; };
            assert.deepStrictEqual(p(got), p(want), mode + ' 7000 -> ' + max + ' ' + k);
        });
    }));
});

test('a new sample after a pause (0.19.1): the bars go to it, whatever the two clocks say', () => {
    const m = mk({ modeSource: 'manual', manualMode: 'M' }, Object.assign({}, CAR, { rpm: 3000, speed: 100, rpmAge: 0, speedAge: 0 }));
    // the process stood 5 s (the model's own clock runs at most 250 ms a frame), then a sample 200 ms old
    m.step(5000, Object.assign({}, CAR, { rpm: 1000, speed: 40, rpmAge: 700, speedAge: 700 }));
    for (let i = 1; i < 30; i++) m.step(33, Object.assign({}, CAR, { rpm: 1000, speed: 40, rpmAge: 700 + 33 * i, speedAge: 700 + 33 * i }));
    assert.ok(Math.abs(m.view.rpm - 1000) < 5, 'the rpm\'s bar: ' + m.view.rpm);
    assert.ok(Math.abs(m.view.speedBar - 40) < 0.1, 'the speed\'s: ' + m.view.speedBar);
});

test('no flicker at a threshold (0.19.1): warm oil that goes a degree or two back stays warm; the boost\'s number holds 250 ms; never -0.0', () => {
    const ready = M.oilReadyAt(6500), car = (o) => Object.assign({}, CAR, { rpm: 1500 }, o);
    const m = mk({ modeSource: 'manual', manualMode: 'M' }, car({ oil: ready - 10 }));
    assert.strictEqual(m.view.redl.reason, 'cold');
    assert.strictEqual(m.warmState.phase, 'warmup');
    m.step(33, car({ oil: ready }));
    const seen = {};
    for (let i = 0; i < 40; i++) { m.step(33, car({ oil: ready - (i % 2 ? 2 : 0) })); seen[m.view.redl.reason] = 1; seen[m.warmState.phase] = 1; }
    assert.deepStrictEqual(Object.keys(seen).sort(), ['none', 'ready'], 'no LIMIT, no WARM-UP again: ' + Object.keys(seen));
    m.step(33, car({ oil: ready - 4 }));
    assert.deepStrictEqual([m.view.redl.reason, m.warmState.phase], ['cold', 'warmup'], 'four degrees back: cold again');
    ['POKER'].forEach((mode) => {
        const b = mk({ modeSource: 'manual', manualMode: mode }, car({ boost: 0.44 })), text = () => b.info().bstV.text;
        const plain = (t) => Array.from(t).map((c) => { const u = c.codePointAt(0); return u >= 0xE100 ? String.fromCharCode(u - 0xE100) : c; }).join('');
        let changes = 0, was = text();
        for (let i = 0; i < 60; i++) { b.step(33, car({ boost: i % 2 ? 0.44 : 0.46 })); if (text() !== was) { changes++; was = text(); } }
        assert.ok(changes <= 8, mode + ': ' + changes + ' changes in 2 s');
        for (let i = 0; i < 10; i++) b.step(33, car({ boost: -0.03 }));
        assert.strictEqual(plain(text()), '0.0', mode);
        for (let i = 0; i < 10; i++) b.step(33, car({ boost: 1.26 }));
        assert.strictEqual(plain(text()), '1.3', mode + ': the car\'s value');
        b.step(33, car({ boost: null }));
        assert.strictEqual(text(), '\u2014', mode + ': gone at once');
    });
});

test('a frame builds no look while the look stays the same (0.19.1); a changed setting or drive mode still counts', () => {
    const m = mk({ modeSource: 'manual', manualMode: 'M' });
    const to = m.to;
    for (let i = 0; i < 10; i++) m.step(33, CAR);
    assert.strictEqual(m.to, to);
    m.configure({ design: 'bold' });
    m.step(33, CAR);
    assert.notStrictEqual(m.to, to, 'another design');
    m.configure({ manualMode: 'ID8' });
    for (let i = 0; i < 60; i++) m.step(33, CAR);
    assert.strictEqual(m.to.key, 'id8');
    m.configure({ modeSource: 'auto' });
    for (let i = 0; i < 60; i++) m.step(33, Object.assign({}, CAR, { driveMode: 'SPORT' }));
    assert.strictEqual(m.mode, 'M');
});

// ------------------------------------------------------------------------------------------ BMW's own lamps and messages (0.23.1)
const glsl = (n) => require('fs').readFileSync(require('path').join(__dirname, '..', 'shaders', n + '.glsl'), 'utf8');
test('BMW\'s lamps (0.23.1, the owner: PARK, Auto Hold and the lane departure warning not seen under our looks): the shaders clear the place visible.js names, in every layer that reaches it', () => {
    const L = V.LAMPS, src = glsl('common'), f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
    const body = /float lamps\(vec2 p\) \{([\s\S]*?)\n\}/.exec(src)[1];
    [['x = abs(p.x - ' + f(V.W / 2) + ')', 'the middle'], ['y = p.y - ' + f(L.mid), 'the parabola\'s height'], ['x - ' + f(L.x0), 'its inner side'],
        ['x - ' + f(L.half) + ' + ' + L.bend + ' * y * y', 'the factory dials\' line'], ['y + ' + f(L.mid - L.y0), 'its top'], [f(L.y1 - L.mid) + ' - y', 'its foot']]
        .forEach((q) => assert.ok(body.indexOf(q[0]) >= 0, q[1] + ': ' + q[0]));
    // AUTO H and PARK as measured on the owner's photo of the factory cluster (5 px either way), whole inside it
    [[1774, 175, 1871, 205], [1835, 220, 1905, 249]].forEach((b) => [b[0], b[2]].forEach((x) => [b[1], b[3]].forEach((y) => assert.ok(V.lampAt(x, y), 'BMW\'s lamp at ' + [x, y]))));
    assert.ok(!V.lampAt(960, 300) && !V.lampAt(300, 300) && !V.lampAt(1900, 500), 'not the rest of the panel');
    // the background and every look's own layers that reach there cut themselves (the pixels: tools/zone_check.py)
    ['bg', 'mgauge', 'hexa', 'isport', 'isrev', 'curve', 'shift', 'horizon', 'assist', 'faces'].forEach((n) => assert.ok(/finish\(.*lamps\(p\).*\);/.test(glsl(n)), n + '.glsl'));
});

const LOOKS7 = ['M', 'ID8', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE'], GROUP7 = { M: 'm', ID8: 'info', ID8M: 'id8m', CURVE: 'curve', AMBER: 'amber', HORIZON: 'hz', POKER: 'pk', WHITE: 'wd' };
const fitter = () => new (require('../shared/nsk_fit').Fitter)({ j: require('../shared/nsk_textfont'), m: require('../shared/nsk_textfont_m') });
const TURN = { active: true, turn: { kind: 'turn', angle: 90, other: 0, side: 'right', say: 'TURN RIGHT', dist: '350', unit: 'm', metres: 350, road: 'Leningradskoye Shosse' } };
const ENGINE = { text: 'Motor zu hei\u00df. Vorsichtig anhalten.', tone: 'red', kind: 'warn' };

test('BMW\'s message on the look (0.24.0, the owner: "shrinking, cutting off and so on will not do. Either read these messages and draw them on ours, or take them away"): the card over BMW\'s own box, the box\'s lower half covered, BMW\'s clock, belt lamp, drive mode and gear beside it', () => {
    const src = glsl('msg'), K = M.MSG, B = V.MESSAGES.box, S = V.STRIP;
    assert.ok(/p\.y > 651\.0 && p\.x > u_mk\.z && p\.x < u_mk\.w \? 1\.0/.test(src), 'the black over the box\'s lower half: between u_mk\'s two');
    assert.ok(Math.abs(K.strip[0] - B[0]) <= 3 && Math.abs(K.strip[1] - B[2]) <= 3, 'as wide as BMW\'s box (read off photos, 3 px either way)');
    assert.ok(K.strip[0] > S.belt[1] + 40 && K.strip[0] > S.clock && K.strip[1] <= S.drive && K.strip[1] < S.gear);
    assert.ok(K.y + K.h <= 652 && K.y < B[1], 'the card itself ends over the strip and starts over the box');
    LOOKS7.forEach((mode) => {
        const m = mk({ modeSource: 'manual', manualMode: mode }, CAR);
        m.fit = fitter();
        const at = K.at[m.to.key] || K.at.any;
        assert.ok(at[0] <= B[0] && at[0] + at[1] >= (B[0] + B[2]) / 2, mode + ': over it');      // (ID8 SPORT's ends left of its gauges; the look itself is opaque there: tools/zone_check.py)
        assert.ok(m.rect('msg')[1] + m.rect('msg')[3] <= 652, mode + ': nothing under y 652 without a message');
        assert.strictEqual(m.uniforms('msg').u_ms[0], 0);
        m.message(ENGINE, true); m.step(0, CAR);
        const u = m.uniforms('msg'), r = m.rect('msg');
        assert.deepStrictEqual(u.u_mb, [at[0], K.y, at[1], K.h]);
        assert.deepStrictEqual([u.u_ms[0], u.u_ms[3], u.u_mk[2], u.u_mk[3]], [1, 1, K.strip[0], K.strip[1]]);
        assert.deepStrictEqual(u.u_me.slice(0, 3), M.MSG_TONE.red);
        assert.ok(r[1] + r[3] === 720 && r[0] <= Math.min(at[0], K.strip[0]) && r[0] + r[2] >= Math.max(at[0] + at[1], K.strip[1]), mode + ': its layer holds it');
        LAYERS.filter((l) => l !== 'msg').forEach((l) => assert.ok(m.rect(l)[1] + m.rect(l)[3] <= 652, mode + ' ' + l + ': no other layer goes there'));
        m.message(null, true); m.step(0, CAR);
        assert.ok(m.rect('msg')[1] + m.rect('msg')[3] <= 652, mode + ': nor after it');
    });
});

test('BMW\'s message: the look stays whole and at its size: no layer and no word of it is made smaller; what stood in the card\'s place goes whole or stands in its other place; after it all is as before', () => {
    const LONG = Object.assign({}, CAR, { cruise: { state: 'on', speed: 120 }, limitSign: 130, lane: { wheel: 2, left: 2, right: 2 }, coolant: 40, oil: 35 });
    assert.ok(!/\bat\((px|u_box)/.test(['bg', 'mside', 'info', 'shift', 'curve', 'msg'].map(glsl).join('\n')), 'no shader has a second size of its look');
    let words = 0, gone = {};
    LOOKS7.forEach((mode) => M.PAGES[GROUP7[mode]].forEach((page) => [null, TURN].forEach((route) => {
        const g = GROUP7[mode], where = mode + ' ' + page + (route ? ' with a route' : '') + ': ';
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode, bcPage: g + ':' + page });
        m.fit = fitter();
        const car = Object.assign({}, LONG, route ? { route: route } : {});
        for (let i = 0; i < 90; i++) m.step(33, car);
        const look = () => {
            const inf = m.info(), o = { rects: LAYERS.filter((l) => l !== 'msg').map((l) => m.rect(l)), at: {} };
            m.slots().forEach((sl) => { if (inf[sl.key].text && inf[sl.key].color[3] > 0) o.at[sl.key] = [inf[sl.key].text, sl.w, sl.h, sl.x, sl.y, inf[sl.key].color[3]]; });
            return o;
        };
        const before = look();
        m.message(ENGINE, true); m.step(0, car);
        const now = look(), room = M.MSG_ROOM[m.to.key] || {}, q = m._msgBox();
        Object.keys(before.at).forEach((k) => {
            const a = before.at[k], b = now.at[k];
            words++;
            if (!b) {
                const sl = m.slots().filter((x) => x.key === k)[0], x = m.fit.box(a[0], sl);
                assert.ok((room.route && (room.route.gone || []).indexOf(k) >= 0) || (x[0] < q[0] + q[2] + 2 && x[2] > q[0] - 2 && x[3] > q[1] - 2), where + k + ' went without need');
                gone[mode + ' ' + k] = true;
                return;
            }
            assert.deepStrictEqual(b.slice(0, 3).concat(b[5]), a.slice(0, 3).concat(a[5]), where + k + ': the same word, size and colour');
            const moved = b[3] !== a[3] || b[4] !== a[4];
            if (moved) assert.ok(m._roomOf(k) || (room.assist && M.A_KEYS.indexOf(k) >= 0), where + k + ' moved');
        });
        assert.deepStrictEqual(Object.keys(now.at).filter((k) => !before.at[k]), ['cc'], where + 'the car\'s words, nothing else new');
        LAYERS.filter((l) => l !== 'msg').forEach((l, n) => { if (['route', 'assist', 'info'].indexOf(l) < 0) assert.deepStrictEqual(now.rects[n], before.rects[n], where + l); });
        m.message(null, true); m.step(0, car);
        assert.deepStrictEqual(look(), before, where + 'all as before');
    })));
    assert.ok(words > 1000, words + ' words looked at');
    // the speed, the gear and the drive mode never go
    ['mSpeed', 'mGear', 'drv', 'mUnit'].forEach((k) => LOOKS7.forEach((mode) => assert.ok(!gone[mode + ' ' + k], mode + ' ' + k)));
});

test('BMW\'s message: its words whole, as large as they fit, in parts by turns where they are too long, nothing left out, inside the card beside the icon; a hidden one sends nothing', () => {
    const T = ['Fahrert\u00fcr offen', 'Outside temperature +3 \u00b0C. Drive carefully.', '\u0412\u043d\u0435\u0448\u043d\u044f\u044f \u0442\u0435\u043c\u043f\u0435\u0440\u0430\u0442\u0443\u0440\u0430 \u043d\u0438\u0436\u0435 +3 \u00b0C. \u041e\u0441\u0442\u043e\u0440\u043e\u0436\u043d\u043e, \u0433\u043e\u043b\u043e\u043b\u0435\u0434\u0438\u0446\u0430 \u043d\u0430 \u0434\u043e\u0440\u043e\u0433\u0435.',
        'Reifendruckkontrolle ausgefallen. Reifendruck pr\u00fcfen und Fahrt mit m\u00e4\u00dfiger Geschwindigkeit bis zum n\u00e4chsten Service Partner fortsetzen.', 'W'.repeat(70)];
    LOOKS7.forEach((mode) => T.forEach((text) => {
        const m = mk({ modeSource: 'manual', manualMode: mode }, CAR);
        m.fit = fitter();
        m.message({ text: text, tone: 'white', kind: 'info' }, true); m.step(0, CAR);
        const B = m._msgBox(), L = m._msgLine(), seen = [];
        for (let i = 0; i < L.parts.length * 2; i++) {
            const sl = m.slots().filter((x) => x.key === 'cc')[0], x = m.info().cc;
            assert.ok(m.fit.size(Array.from(x.text), sl).w <= sl.w && sl.w <= B[2] && x.color[3] === 1, mode + ': whole in its layer: ' + x.text);
            assert.ok(Array.from(x.text).filter((c) => c !== ' ').length <= sl.max && sl.max <= M.MSG_MAX, 'its glyphs');
            const b = m.fit.box(x.text, sl);
            assert.ok(L.icon - M.MSG.icon >= B[0] + 6 && b[0] >= L.icon + M.MSG.icon + 6 && b[2] <= B[0] + B[2] - 6 && b[1] >= B[1] + 4 && b[3] <= B[1] + B[3] - 4, mode + ': inside the card: ' + b.map(Math.round) + ' in ' + B);
            seen.push(x.text);
            for (let k = 0; k < M.MSG.turn; k += 30) m.step(30, CAR);
        }
        const parts = seen.slice(0, L.parts.length);
        assert.deepStrictEqual(seen, parts.concat(parts), 'by turns');
        assert.strictEqual(parts.map((x) => x.replace(/\u2026$/, '')).join(' ').replace(/\s/g, ''), text.replace(/\s/g, ''), mode + ': nothing left out');
        assert.ok(text.length > 60 || parts.length === 1, mode + ': one line: ' + text);
    }));
    // two long ones by turns, 4 s each, as shared/nsk_messages.js gives them: every part of both has its time
    const two = mk({ modeSource: 'manual', manualMode: 'POKER' }, CAR), had = {};
    two.fit = fitter();
    for (let t = 0; t < 90000; t += 50) {
        two.message({ text: T[Math.floor(t / 4000) % 2 ? 2 : 3], tone: 'red', kind: 'warn' }, false); two.step(50, CAR);
        had[two.info().cc.text] = (had[two.info().cc.text] || 0) + 50;
    }
    assert.ok(Object.keys(had).length >= 5 && Object.keys(had).every((k) => had[k] >= 6000), JSON.stringify(had));
    // it comes and goes in a run; nothing of the look jumps in sight
    LOOKS7.forEach((mode) => {
        const car = Object.assign({}, CAR, { route: TURN, cruise: { state: 'on', speed: 120 }, limitSign: 130 }), m = mk({ modeSource: 'manual', manualMode: mode }, car);
        m.fit = fitter();
        const at = () => { const inf = m.info(), o = {}; m.slots().forEach((sl) => { o[sl.key] = [sl.x, sl.y, inf[sl.key].text ? inf[sl.key].color[3] : 0]; }); return o; };
        let was = at(), a = 0;
        m.message(ENGINE, false);
        for (let i = 0; i < 8; i++) {
            m.step(33, car);
            const now = at(), e = m.uniforms('msg').u_ms[0];
            assert.ok(e >= a && e - a < 0.5, mode + ': ' + a + ' -> ' + e);
            Object.keys(now).forEach((k) => { if (k !== 'cc' && (now[k][0] !== was[k][0] || now[k][1] !== was[k][1])) assert.ok(now[k][2] < 0.4 && was[k][2] < 0.4, mode + ' ' + k + ' jumps: ' + was[k] + ' -> ' + now[k]); });
            a = e; was = now;
        }
        assert.strictEqual(a, 1, mode);
        m.message(null, false);
        for (let i = 0; i < 8; i++) m.step(33, car);
        assert.deepStrictEqual([m.uniforms('msg').u_ms, m.info().cc.color[3], m.cc], [[0, m.uniforms('msg').u_ms[1], m.uniforms('msg').u_ms[2], 0], 0, null], mode + ': gone');
    });
});

run('model.test.js').then((n) => process.exit(n ? 1 : 0));
