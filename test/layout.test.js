'use strict';
// Nothing sits on anything else (0.4.0): in every mode and every design (0.7.0: three looks), at the end of a mode change, every
// reading (the speed, its unit, the gear block, the temperature rows, the mode tray, the limit line, the info block's text) is
// clear of every other reading, of both ribbons (their plates, ticks and numerals), of BMW's zones and of the hood, each measured
// for the widest thing it can show. The text layers are measured with the font's own advances, as cluster-render lays them out.
const assert = require('assert');
const { test, run } = require('./harness');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');
const tf = require('../shared/nsk_textfont');
const tfm = require('../shared/nsk_textfont_m');      // 0.6.0: the scales' numerals and M's readings
const V = require('../shared/visible');

const GAP = 3;                                   // px between two things, at least
// pairs drawn on purpose one on the other: the unit on the speed shelf; NO DATA replaces the unit
const ALLOWED = [['shelf', 'kmh'], ['shelf', 'nodata'], ['kmh', 'nodata'], ['nodata', 'text mUnit']];      // M: NO DATA replaces its unit too
const CAR = { rpm: 3000, speed: 95, coolant: 60, oil: 60, stage: 'D', gear: 4, program: 'S', driveMode: null, dayNight: 1 };
// the widest strings the info block can show
const WORST = { lbl1: 'TYRES \u00b7 KPA', tFL: '2.4', tFR: '240', tRL: '35', tRR: '2.5', lbl2: 'NOW PLAYING', ln2a: null, ln2b: null,
    bottom: { lbl0: 'RANGE', val0: '4094 km', unit0: '255 l', sub0: '\u00d8 23.5 l/100km' },
    bowl: { lbl0: 'REMAINING RANGE', val0: '4094', unit0: 'KM', sub0: '255 L   \u00b7   \u00d8 23.5 l/100km' } };

// M's own text layers (0.6.0): the widest each can show
const WORST_M = { mGear: M.sq('8'), mSpeed: M.sq('388'), mUnit: 'km/h', mCoolL: 'COOLANT', mCoolV: '215 \u00b0C', mOilL: 'OIL', mOilV: '215 \u00b0C',
    drv: 'COMFORT PLUS  \u00b7  S', bstL: 'BOOST', bstV: '254 kPa',      // 0.7.0: the drive label, SPORT's boost
    wrm: null };                                                          // 0.8.0: the warm-up line: the widest of WRM below
// the warm-up / turbo cool-down line's strings (0.8.0): the widest is measured
const WRM = ['WARM-UP  \u00b7  GEARBOX TO 60 \u00b0C', 'WARM-UP  \u00b7  OIL TO 83 \u00b0C', 'WARM-UP  \u00b7  20 MIN LEFT', 'TURBO COOL-DOWN  \u00b7  3:00', 'TURBO COOLED', 'READY'];

const table = (f) => { const t = {}; f.glyphs.split(' ').forEach((g) => { const c = g.split(':'); t[Number(c[0])] = c[1].split(',').map(Number); }); return t; };
const GL = table(tf), GLM = table(tfm);
/** The ink box of a text layer's string, laid out as the service does (the font scaled to the rect's height, aligned in it, cut at its edges). */
function textBox(sl, text) {
    if (text === null) return [sl.x, sl.y + sl.h * 0.12, sl.x + sl.w, sl.y + sl.h * 0.92];       // a song: the whole rect (cut at its edges)
    const F = sl.font === 'm' ? tfm : tf, T = sl.font === 'm' ? GLM : GL;
    const s = sl.h / F.line;
    const g = Array.from(text).map((c) => T[c.charCodeAt(0)] || T[32]);
    const w = g.reduce((a, x) => a + x[6] * s, 0) + sl.spacing * (g.length - 1);
    const x0 = sl.align === 'left' ? sl.x : sl.align === 'center' ? sl.x + (sl.w - w) / 2 : sl.x + sl.w - w;
    let top = 1e9, bot = -1e9;
    g.forEach((x) => { if (x[3] > 0) { top = Math.min(top, x[5] * s); bot = Math.max(bot, (x[5] + x[3]) * s); } });
    const pad = (F.sdf + 1) * s;                   // the glyph boxes carry the field's margin: the ink is inside it
    return [Math.max(x0, sl.x), sl.y + top + pad, Math.min(x0 + w, sl.x + sl.w), sl.y + bot - pad];
}
const meet = (a, b) => a[0] < b[2] + GAP && b[0] < a[2] + GAP && a[1] < b[3] + GAP && b[1] < a[3] + GAP;
/** Distance from a box to a point. */
function distBox(b, x, y) { const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]); return Math.hypot(dx, dy); }

function cases() {
    const out = [];
    Object.keys(M.DESIGNS).forEach((design) => {
        M.MODES.forEach((mode) => out.push({ design: design, mode: mode, base: mode }));
    });
    return out;
}

function problems(c) {
    const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: c.mode, design: c.design });
    for (let i = 0; i < 90; i++) m.step(33, CAR);
    const lb = m.layoutBoxes();
    const items = lb.boxes.slice();
    const worst = Object.assign({}, WORST, WORST[m.slots().some((sl) => sl.key === 'lbl0' && sl.align === 'center') ? 'bowl' : 'bottom']);
    const inf = m.info();
    m.slots().forEach((sl) => {
        // the info block for its widest strings; the speedometer's numerals as they are (SPORT only)
        const mk = M.M_KEYS.indexOf(sl.key) >= 0 || M.X_KEYS.indexOf(sl.key) >= 0;
        if (sl.key === 'wrm') {                     // always there to be shown: its widest string
            const bs = WRM.map((w) => textBox(sl, w));
            items.push({ id: 'text wrm', layer: 'text', box: bs.reduce((a, b) => (b[2] - b[0] > a[2] - a[0] ? b : a)) });
            return;
        }
        const text = M.SCALE_KEYS.indexOf(sl.key) >= 0 ? inf[sl.key].text : mk ? (inf[sl.key].color[3] > 0 ? WORST_M[sl.key] : '') : worst[sl.key];
        if (text === '') return;
        items.push({ id: 'text ' + sl.key, layer: 'text', box: textBox(sl, text) });
    });
    const bad = [];
    const name = c.design + ' ' + c.mode;
    for (let i = 0; i < items.length; i++) {
        const a = items[i];
        for (let j = i + 1; j < items.length; j++) {
            const b = items[j];
            if (ALLOWED.some((p) => (p[0] === a.id && p[1] === b.id) || (p[1] === a.id && p[0] === b.id))) continue;
            if (meet(a.box, b.box)) bad.push(name + ': ' + a.id + ' ' + JSON.stringify(a.box) + ' meets ' + b.id + ' ' + JSON.stringify(b.box));
        }
        lb.ribbons.forEach((r) => {
            if (a.layer === r.name) return;                                     // a ribbon's own numerals sit on it by design
            let best = 1e9, side = 0;
            r.path.forEach((p) => {
                const d = distBox(a.box, p[0], p[1]);
                if (d < best) { best = d; const cx = (a.box[0] + a.box[2]) / 2 - p[0], cy = (a.box[1] + a.box[3]) / 2 - p[1]; side = cx * p[2] + cy * p[3]; }
            });
            const need = (side >= 0 ? r.outer : r.inner) + GAP;
            if (best < need) bad.push(name + ': ' + a.id + ' ' + JSON.stringify(a.box) + ' is ' + best.toFixed(1) + ' px from ' + r.name + ' (needs ' + need.toFixed(1) + ' on its ' + (side >= 0 ? 'outer' : 'inner') + ' side)');
        });
        Object.keys(V.ZONES).forEach((z) => { const q = V.ZONES[z]; if (meet(a.box, [q[0] + GAP, q[1] + GAP, q[2] - GAP, q[3] - GAP])) bad.push(name + ': ' + a.id + ' in the zone ' + z); });
        if (a.box[3] > 652) bad.push(name + ': ' + a.id + ' reaches BMW\'s bottom strip');
        if (a.box[1] < Math.max(V.visibleFromY(a.box[0]), V.visibleFromY(a.box[2])) + 8) bad.push(name + ': ' + a.id + ' is under the hood or the bezel');
    }
    return bad;
}

test('nothing sits on anything else: every reading clear of the others, of the ribbons, of BMW\'s zones and of the hood, in every mode and design', () => {
    const all = [];
    cases().forEach((c) => { all.push.apply(all, problems(c)); });
    assert.ok(all.length === 0, all.length + ' overlaps:\n  ' + all.join('\n  '));
});

if (require.main === module) run('layout.test.js').then((n) => process.exit(n ? 1 : 0));
module.exports = { problems: problems, cases: cases };
