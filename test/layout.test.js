'use strict';
// Nothing sits on anything else (0.4.0): in every mode and every design (0.7.0: three looks), at the end of a mode change, every
// reading (the speed, its unit, the gear block, the temperature rows, the mode tray, the limit line, the info block's text) is
// clear of every other reading, of the lines the looks' own layers draw (scales, bands, bars; once the ribbons), of BMW's zones and of the hood, each measured
// for the widest thing it can show. The text layers are measured with the font's own advances, as cluster-render lays them out.
const assert = require('assert');
const { test, run } = require('./harness');
const M = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');
const tf = require('../shared/nsk_textfont');
const tfm = require('../shared/nsk_textfont_m');      // 0.6.0: the scales' numerals and M's readings
const V = require('../shared/visible');
const { Fitter } = require('../shared/nsk_fit');

const GAP = 3;                                   // px between two things, at least
// pairs drawn on purpose one on the other: the unit on the speed shelf; NO DATA replaces the unit
const ALLOWED = [['shelf', 'kmh'], ['shelf', 'nodata'], ['kmh', 'nodata'], ['nodata', 'text mUnit'],      // M: NO DATA replaces its unit too
    ['assistSign', 'text slV'],                                                                               // 0.9.0: the sign's number on the sign
    ['nodata', 'text mSpeed'],                 // M (Dec 5 2026): NO DATA, in its unit's place, shows only with the speed's two dashes, never a number
    ['drvBox', 'text drv'],                    // ID8 SPORT (Dec 6 2026): the drive mode's name in its box
    ['tyreLineL0', 'tyreLeadL0'], ['tyreLineL1', 'tyreLeadL1'], ['tyreLineR0', 'tyreLeadR0'], ['tyreLineR1', 'tyreLeadR1'],      // 0.20.0: each tyre's line and its end to the wheel, one stroke
    // 0.18.0, POKER: the drive mode in its box; each card's word, number and unit on it; the widget's other pages on the wide card
    ['pkBox', 'text drv']]
    .concat([['mOilL', 'mOilV', 'unit0'], ['wr5', 'bstV', 'val0'], ['mCoolL', 'mCoolV', 'lbl2']].reduce((a, ks, j) => a.concat(ks.map((k) => ['pkCard' + j, 'text ' + k])), []))
    .concat(['lbl2', 'val0', 'ln2a', 'ln2b', 'unit0'].map((k) => ['pkWide', 'text ' + k])).concat([['pkWide', 'consBar']])
    // 0.25.0, WHITE: the gear on its silver plate
    .concat([['wdPlate', 'text mGear']])
    // 0.24.0, a message's card over what it covers whole or by a hair of its glow: POKER's two separators, the light under ID8 SPORT's plate, the limit's line
    .concat(['pkSep1', 'pkSep2', 'plateFoot', 'limit'].map((k) => ['msgCard', k]));
const CAR = { rpm: 3000, speed: 95, coolant: 60, oil: 60, stage: 'D', gear: 4, program: 'S', driveMode: null, dayNight: 1 };
// the widest strings the info block can show
const WORST = { lbl1: 'TYRES \u00b7 KPA', tFL: '2.4', tFR: '240', tRL: '35', tRR: '2.5', lbl2: 'NOW PLAYING', ln2a: null, ln2b: null,
    bottom: { lbl0: '', val0: '', unit0: '', sub0: '\u00d8 23.5 l/100km' } };      // (0.17.3: no range: BMW's strip shows it; M's: PAGE_WORST.m)

// M's own text layers (0.6.0): the widest each can show
const WORST_M = { mGear: M.sq('8'), mSpeed: M.sq('388'), mUnit: 'km/h', mCoolL: 'COOLANT', mCoolV: '215 \u00b0C', mOilL: 'OIL', mOilV: '215 \u00b0C',
    drv: 'COMFORT PLUS  \u00b7  S', bstL: 'BOOST', bstV: '254 kPa',      // 0.7.0: the drive label, the boost (SPORT's in kPa until Dec 7 2026)
    wrm: null };                                                          // 0.8.0: the warm-up line: the widest of WRM below
// M (0.21.0): the coolant's number over its unit in the right arc, the fuel's in the left one (wr0, wr1; their words wr2, wr3 as they are), the oil's
// and the boost's numbers with their units over their bars (mOilV, wr4), each a dash without a value; the right wing's header (by the page), the rev
// counters' unit or READY / OFF, the gear's number left of D
const WORST_MS = { mOilV: ['215 \u00b0C', '-40 \u00b0C', '\u2014 \u00b0C'], wr4: ['2.0 bar', '-0.8 bar', '\u2014 bar'], mCoolV: ['215', '-40', '\u2014'], mCoolL: ['\u00b0C'], wr0: ['83', '\u2014'], bstL: ['1/min x 1000', 'READY', 'OFF'], bstV: [M.sq('8')], mGear: [M.sq('D')],
    mOilL: (pg) => ({ tyres: ['TYRES \u00b7 KPA', 'TYRES \u00b7 BAR', 'TYRES \u00b7 PSI'], media: ['NOW PLAYING'], cons: ['CONSUMPTION'] }[pg] || ['TRIP']) };
const INFO_KEYS = M.INFO_SLOTS.map((sl) => sl.key);
// ID8 SPORT (Dec 6 2026): each reading the widest of what it can show
// 0.14.0: the tyres a page of the widget in the plate (PAGE_WORST.id8m.tyres); always: the power and the torque where the widget was (M's
// temperature keys: each word, each number at its widest, a dash); the range by the fuel gauge (wr4) from 0.14.0 to 0.17.2
const WORST_IS = { mCoolL: ['POWER \u00b7 hp'], mOilL: ['TORQUE \u00b7 Nm'], mCoolV: ['888', '999', '\u2014'].map(M.sq), mOilV: ['888', '999', '\u2014'].map(M.sq) };      // (more than 999: a dash)
// 0.9.4, the BC button's pages: the keys each page owns and their widest strings (null: a song, its whole rect; a list: each measured).
// 0.9.12 (the widgets on the right): every page of ID8 and ID8 SPORT, their first ones too (0.21.0: M's too)
const TEMPS = ['-40\u00b0C', '288\u00b0F', '\u2014\u00b0F'], PRES = ['2.4', '240', '35', '\u2014'];
const isPres = (u) => ({ bar: ['2.4', '3.0'], kPa: ['240', '388'], psi: ['35', '58'] })[u].map((x) => M.sq(x) + ' ' + M.iu(u)).concat(['\u2014']);      // 0.20.0, ID8 SPORT's: in the car's unit, after the number
const TRIP_LONG = ['99:59 h  \u00b7  \u00d8 288 km/h', '99:59 h  \u00b7  \u00d8 288 mph'];
// 0.22.0 (M), 0.23.0 (every look): the consumption now: its number, its unit, the average under it
const NOW = ['88.8', '99.9', '\u2014'], NOW_UNIT = ['l/100 km', 'km/l', 'mpg', 'gal/h', 'l/h'], NOW_AVG = ['\u00d8 88.8 l/100 km', '\u00d8 88.8 mpg', '\u00d8 88.8 km/l'];
const PAGE_WORST = {
    info: {             // (0.17.0: val0 and unit0 the route card's: the trip's units in wr0..wr3, the tyres' front temperatures in lbl0 and lbl2; 0.17.3: no range page)
        keys: INFO_KEYS_ALL().concat(['wr0', 'wr1', 'wr2', 'wr3']),
        trip: { lbl0: 'TRIP', lbl1: 'TIME', lbl2: '\u00d8 SPEED', tFL: '99999', tFR: '99:59', tRL: '288', wr0: ['km', 'mi'], wr1: 'h', wr2: ['km/h', 'mph'] },
        cons: { lbl2: 'CONSUMPTION', ln2a: NOW, lbl1: NOW_UNIT, ln2b: NOW_AVG },
        tyres: { lbl1: 'TYRES \u00b7 KPA', tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, lbl0: TEMPS, lbl2: TEMPS, ln2a: TEMPS, ln2b: TEMPS },
        media: { lbl2: 'NOW PLAYING', ln2a: null, ln2b: null },
        off: {},
    },
    m: {
        keys: INFO_KEYS_ALL(),          // 0.22.0: one page at a time (their headers: WORST_MS.mOilL)
        trip: { lbl0: ['99:59 h', '\u2014 h'], val0: ['99999 km', '\u2014 km'], lbl1: ['\u00d8 288 km/h', '\u00d8 188 mph'] },
        media: { ln2a: null, ln2b: null },
        cons: { val0: NOW, lbl1: NOW_UNIT, lbl2: NOW_AVG },
        tyres: { tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, lbl0: TEMPS, val0: TEMPS, lbl1: TEMPS, lbl2: TEMPS },
    },
    id8m: {             // 0.14.0: the widget in the plate (the power and the torque: WORST_IS; 0.17.3: no range page); 0.20.0: the tyres round the car
        // the first page: each pressure with its unit after it (wr0..wr3), its temperature under its line
        keys: ['val0', 'lbl1', 'ln2a', 'ln2b', 'tFL', 'tFR', 'tRL', 'tRR', 'wr0', 'wr1', 'wr2', 'wr3', 'wr4', 'wr5', 'wr6', 'bstV'],
        trip: { lbl1: 'TRIP', val0: '99999 km', ln2a: TRIP_LONG },
        cons: { lbl1: 'CONSUMPTION', val0: NOW, ln2a: NOW_UNIT, ln2b: NOW_AVG },
        media: { lbl1: 'NOW PLAYING', ln2a: null, ln2b: null },
        tyres: { wr0: isPres, wr1: isPres, wr2: isPres, wr3: isPres, wr4: TEMPS, wr5: TEMPS, wr6: TEMPS, bstV: TEMPS },
    },
    curve: {            // 0.10.0, CURVE's widget in the middle: now playing (no label, as the owner's picture; nothing playing: its name and a dash) first
        keys: INFO_KEYS_ALL(),
        media: { ln2a: [null, 'NOW PLAYING'], ln2b: [null, '\u2014'] },
        trip: { lbl2: 'TRIP', val0: '99999 km', ln2a: TRIP_LONG },
        cons: { lbl2: 'CONSUMPTION', val0: NOW, unit0: NOW_UNIT, ln2b: NOW_AVG },
        tyres: { lbl2: 'TYRES \u00b7 KPA', tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, val0: TEMPS, unit0: TEMPS, ln2a: TEMPS, ln2b: TEMPS },
    },
    amber: {            // 0.12.0, AMBER's widget (0.12.2: in the right dial over the gear): the tyres round the four wheels, each temperature under its pressure, first; now playing; the trip
        keys: INFO_KEYS_ALL(),
        tyres: { lbl2: ['TYRES \u00b7 BAR', 'TYRES \u00b7 KPA', 'TYRES \u00b7 PSI'], tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, val0: TEMPS, unit0: TEMPS, ln2a: TEMPS, ln2b: TEMPS },
        media: { lbl2: 'NOW PLAYING', ln2a: null, ln2b: null },
        trip: { lbl2: 'TRIP', val0: '99999 km', ln2a: TRIP_LONG },
        cons: { lbl2: 'CONSUMPTION', val0: NOW, unit0: NOW_UNIT, ln2b: NOW_AVG },
    },
};
// 0.15.0, HORIZON's widget on the right: now playing first, the tyres round the four wheels (AMBER's pages, its own place); 0.17.3: the trip
// card on the left on every page (no route): TRIP and its time, the trip's length (its unit: WORST_HZ), the average speed (the average
// consumption too until 0.22.0)
const HZ_TRIP = { lbl0: ['TRIP  \u00b7  99:59 h', 'TRIP  \u00b7  \u2014 h'], lbl1: ['99999', '\u2014'],
    sub0: ['\u00d8 288 km/h', '\u00d8 288 mph', '\u00d8 \u2014 km/h'] };
PAGE_WORST.hz = { keys: INFO_KEYS_ALL(), media: Object.assign({}, HZ_TRIP, PAGE_WORST.amber.media), cons: Object.assign({}, HZ_TRIP, PAGE_WORST.amber.cons), tyres: Object.assign({}, HZ_TRIP, PAGE_WORST.amber.tyres) };
function INFO_KEYS_ALL() { return M.INFO_SLOTS.map((sl) => sl.key); }
// 0.9.10, the route card: the widest words, distances (as the car may write them) and units; the street (null) at its whole rect
const R_SAY = ['ROUNDABOUT \u00b7 EXIT 12', 'FOLLOW THE ROUTE', 'KEEP STRAIGHT', 'DESTINATION', 'SHARP RIGHT'];
const R_DIST = ['1 500', '12.5', '999', '0.25'];
const R_UNIT = ['km', 'mi', 'm', 'yd', 'ft'];
const R_BOTH = ['1 500 ft', '12.5 km', '999 yd', '0.25 mi'];
// 0.17.0 (the owner: "in every look the navigation's arrows static, not in the widgets"): every look's card in its own place, over every page of
// its widget (the page's strings and the card's at once), in keys no page uses: the card's widest strings by key, measured first. The unit in
// the look's numerals' set where it has every letter (as the model writes it): AMBER's Montserrat, HORIZON's and CURVE's light set
const inSet = (f) => R_UNIT.map((u) => (/[ -~]/.test(f(u)) ? u : f(u)));
const R_WORST = {
    info: { val0: R_SAY, wr4: R_DIST, wr5: R_UNIT, unit0: null },
    m: { unit0: R_SAY, wr6: R_BOTH.concat(['1 500 km']).map((x) => M.sq(x.split(' ').slice(0, -1).join(' ')) + ' ' + x.split(' ').pop()), sub0: null },     // (the distance in the speed's squared numerals)
    id8m: { lbl0: R_SAY, lbl2: R_DIST, unit0: R_UNIT, sub0: null },
    curve: { lbl0: R_SAY, lbl1: R_DIST, bstV: inSet(M.lt), sub0: null },
    amber: { lbl0: R_SAY, lbl1: R_DIST, bstV: inSet(M.mt), sub0: null },
    hz: { lbl0: R_SAY, lbl1: R_DIST, wr4: inSet(M.lt), sub0: null },
    pk: { lbl0: R_SAY, lbl1: R_DIST, wr4: R_UNIT, sub0: null },
    wd: { lbl0: R_SAY, lbl1: R_DIST, bstV: inSet(M.lt), sub0: null },
};
// 0.15.0, HORIZON's own (the gear's letter as it is: its number follows it, the test below), its number, the speed, the row's numbers at their widest (a dash without them), the drive mode's
// widest names with S or M, the rev counter's unit or READY / OFF
const WORST_HZ = { bstV: [M.lt('8')], mSpeed: [M.lt('288')], mUnit: ['KM/H'],
    drv: ['COMFORT PLUS  \u00b7  S', 'ECO PRO PLUS  \u00b7  M', 'SPORT PLUS  \u00b7  M', 'INDIVIDUAL  \u00b7  M', '\u2014'], bstL: ['RPM x 1000', 'READY', 'OFF'],
    mCoolV: ['215', '-40', '888'].map(M.lt).concat(['\u2014']), mOilV: ['215', '-40', '888'].map(M.lt).concat(['\u2014']), wr1: ['999', '888'].map(M.lt).concat(['\u2014']),
    wr3: ['999', '888'].map(M.lt).concat(['\u2014']), wr4: [M.lt('km')] };      // (0.17.3: the trip card's unit)
// 0.18.0, POKER's widget between the dials: the gauges' units, now playing, the trip (AMBER's pages' strings); the tyres in its row always
const PK_TYRES = { tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES };
PAGE_WORST.pk = { keys: INFO_KEYS_ALL(), gauges: Object.assign({ unit0: '\u00b0C', val0: 'bar', lbl2: '\u00b0C' }, PK_TYRES),
    media: Object.assign({}, PK_TYRES, PAGE_WORST.amber.media), trip: Object.assign({}, PK_TYRES, PAGE_WORST.amber.trip),
    cons: Object.assign({}, PK_TYRES, PAGE_WORST.amber.cons) };
// 0.18.0, POKER's own: the gear, the speed, km/h, x1000 rpm or READY / OFF, the drive mode's widest names, the cards' words and numbers at their
// widest (a dash without them), the tyres' unit
const WORST_PK = { mGear: ['M8', 'S8', 'D', 'P'].map(M.mt), mSpeed: [M.mt('288')], mUnit: [M.mt('km/h')], bstL: ['x1000 rpm', 'READY', 'OFF'].map(M.mt),
    drv: ['INDIVIDUAL', 'COMFORT+', 'ECO PRO+', 'SPORT+', 'ADAPTIVE'].map(M.mt).concat(['\u2014']), mOilL: [M.mt('Oil Temp')], mCoolL: [M.mt('Coolant')], wr5: [M.mt('Boost')],
    mOilV: ['215', '-40', '188'].map(M.mt).concat(['\u2014']), mCoolV: ['215', '-40', '188'].map(M.mt).concat(['\u2014']), bstV: ['-0.8', '2.0', '1.8'].map(M.mt).concat(['\u2014']),
    wr6: ['bar', 'psi', 'kPa'].map(M.mt) };
// 0.25.0, WHITE's widget between the dials: the car with its tyres first, the trip, now playing, the consumption (AMBER's pages' strings)
PAGE_WORST.wd = { keys: INFO_KEYS_ALL(), tyres: PAGE_WORST.amber.tyres, trip: PAGE_WORST.amber.trip, media: PAGE_WORST.amber.media, cons: PAGE_WORST.amber.cons };
// its own: the gear on the plate, the speed, km/h, RPM x 1000 or READY / OFF, the drive mode's widest names, the corners' coolant and oil, the small
// gauges' words (the scales' numerals as they are)
const WORST_WD = { mGear: ['M8', 'S8', 'D', 'N', 'P'].map(M.sq), mSpeed: ['288', '--'].map(M.sq), mUnit: [M.it('km/h')], bstL: ['RPM x 1000', 'READY', 'OFF'].map(M.it),
    drv: ['COMFORT PLUS', 'ECO PRO PLUS', 'SPORT PLUS', 'INDIVIDUAL', 'ADAPTIVE'].map(M.it).concat(['\u2014']), mCoolL: [M.mt('120')], mOilL: [M.mt('1/2')],
    mCoolV: ['215', '-40', '188'].map((x) => M.mt(x + ' \u00b0C')).concat(['\u2014' + M.mt(' \u00b0C')]), mOilV: ['215', '-40', '188'].map((x) => M.mt(x + ' \u00b0C')).concat(['\u2014' + M.mt(' \u00b0C')]) };
const LONG = 'Jumping Gypsy \u00c9pique and the Rhapsody of the Jingle Boys (Remastered Song 2021)';      // a title with tall letters and tails in both its lines
const R_CAR = { route: { active: true, turn: { kind: 'turn', angle: 90, other: 0, side: 'right', say: 'TURN RIGHT', dist: '350', unit: 'm', metres: 350, road: 'Street' } } };
// the assistants (0.9.0): the widest set speed and sign
const WORST_A = { ccV: '210', slV: '130' };
// the warm-up / turbo cool-down line's strings (0.8.0): the widest is measured
const WRM = ['WARM-UP  \u00b7  GEARBOX TO 60 \u00b0C', 'WARM-UP  \u00b7  OIL TO 83 \u00b0C', 'WARM-UP  \u00b7  20 MIN LEFT', 'TURBO COOL-DOWN  \u00b7  3:00', 'TURBO COOLED', 'READY'];

const unsq = (t) => (t === null ? t : String(t).replace(/[\ue000-\ue07f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000)));     // the squared numerals, read back
const table = (f) => { const t = {}; f.glyphs.split(' ').forEach((g) => { const c = g.split(':'); t[Number(c[0])] = c[1].split(',').map(Number); }); return t; };
const GL = table(tf), GLM = table(tfm);
let CUT = [];                                    // 0.9.12: strings wider than their text layer (the service cuts them): a song's (null) may be
/** The ink box of a text layer's string, laid out as the service does (the font scaled to the rect's height, aligned in it, cut at its edges). */
function textBox(sl, text) {
    if (text === null) return [sl.x, sl.y + sl.h * 0.12, sl.x + sl.w, sl.y + sl.h * 0.92];       // a song: the whole rect (cut at its edges)
    const F = sl.font === 'm' ? tfm : tf, T = sl.font === 'm' ? GLM : GL;
    const s = sl.h / F.line;
    const g = Array.from(text).map((c) => T[c.charCodeAt(0)] || T[32]);
    const w = g.reduce((a, x) => a + x[6] * s, 0) + sl.spacing * (g.length - 1);
    if (w > sl.w + 0.5) CUT.push('text ' + sl.key + ' ' + JSON.stringify(text) + ' is ' + Math.round(w) + ' px wide in ' + Math.round(sl.w));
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
        M.MODES.forEach((mode) => {
            out.push({ design: design, mode: mode, base: mode });
            const g = M.PAGE_GROUP[mode === 'HORIZON' ? 'hz' : mode === 'POKER' ? 'pk' : mode === 'WHITE' ? 'wd' : mode.toLowerCase()];     // (CURVE: 'curve')
            M.PAGES[g].slice(1).forEach((pg) => out.push({ design: design, mode: mode, base: mode, page: g + ':' + pg }));      // 0.9.4: every page
            if (mode === 'ID8M') ['kPa', 'psi'].forEach((u) => out.push({ design: design, mode: mode, base: mode, unit: u }));      // 0.20.0: its pressures with each unit (bar: the others)
            [false, true].forEach((rt) => out.push({ design: design, mode: mode, base: mode, page: g + ':media', long: true, route: rt }));      // 0.23.0: a title in two lines, in every look
            out.push({ design: design, mode: mode, base: mode, route: true });            // 0.9.10: the route card (0.17.0: in its own place, over every page)
            M.PAGES[g].slice(1).forEach((pg) => out.push({ design: design, mode: mode, base: mode, page: g + ':' + pg, route: true }));
            // 0.24.0: a message of BMW's on its card: what makes room for it stands clear in its other place, over every page, with a route and without one
            M.PAGES[g].forEach((pg, j) => [false, true].forEach((rt) => out.push({ design: design, mode: mode, base: mode, page: j ? g + ':' + pg : undefined, route: rt, card: true })));
        });
    });
    return out;
}

function problems(c) {
    const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: c.mode, design: c.design, bcPage: c.page || '' });
    if (c.long || c.card) m.fit = new Fitter({ j: tf, m: tfm });
    CUT = [];
    // CURVE (0.10.0): the speed's unit follows the number: at the widest speed the car shows (three digits); AMBER (0.12.0): \u00b0C after the
    // coolant too, at its widest (km after the range until 0.17.3)
    const car = Object.assign({ pUnit: c.unit || 'bar' }, CAR, c.mode === 'CURVE' ? { speed: 288 } : c.mode === 'AMBER' ? { speed: 288, coolant: 150 } : {}, c.route ? R_CAR : {}, c.long ? { title: LONG, artist: 'Gyroskop Quartett' } : {});
    for (let i = 0; i < 90; i++) m.step(33, car);
    if (c.card) { m.message({ text: 'Outside temperature +3 \u00b0C. Drive carefully.', tone: 'yellow', kind: 'warn' }, true); m.step(33, car); }
    const lb = m.layoutBoxes();
    const grp = M.PAGE_GROUP[m.to.key], pg = m._page(m.to.key);
    assert.strictEqual(pg, c.page ? c.page.split(':')[1] : M.PAGES[grp][0], c.design + ' ' + c.mode + ' ' + c.page);      // (0.17.0: the route card is no page)
    if (c.route) (c.card && ['m', 'id8'].indexOf(m.to.key) >= 0 ? ['routeArrow'] : ['routeArrow', 'routeBar']).forEach((id) => assert.ok(lb.boxes.some((b) => b.id === id), c.design + ' ' + c.mode + ': a box for ' + id));
    const PW = PAGE_WORST[grp] && PAGE_WORST[grp][pg] ? PAGE_WORST[grp] : null;          // 0.9.4: a page's own keys at their widest
    const RW = c.route ? R_WORST[grp] : null;                                           // 0.17.0: the route card's keys at their widest
    const items = lb.boxes.slice();
    const mm = m.to.key === 'm';
    const worst = Object.assign({}, WORST, WORST.bottom);
    const inf = m.info();
    m.slots().forEach((sl) => {
        if (sl.key === 'cc') return;          // 0.24.0: the message's words are their card's (below; measured in the test of the card)
        // the info block for its widest strings; the scales' numerals as they are
        const mk = M.M_KEYS.indexOf(sl.key) >= 0 || M.X_KEYS.indexOf(sl.key) >= 0;
        if (RW && RW[sl.key] !== undefined) {
            const bs = (Array.isArray(RW[sl.key]) ? RW[sl.key] : [RW[sl.key]]).map((x) => textBox(sl, x));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (PW && PW.keys.indexOf(sl.key) >= 0) {
            if (c.long && ['ln2a', M.SONG2[grp], 'ln2b'].indexOf(sl.key) >= 0) {      // the song's lines: each as wide as its layer, as high as its letters
                assert.ok(inf[sl.key].text, c.mode + ': two lines and the artist, ' + sl.key);
                const b = textBox(sl, inf[sl.key].text);
                items.push({ id: 'text ' + sl.key, layer: 'text', box: [sl.x, b[1], sl.x + sl.w, b[3]] });
                return;
            }
            const w0 = PW[pg][sl.key], w = typeof w0 === 'function' ? w0(car.pUnit) : w0;
            if (w === undefined) return;
            const bs = (Array.isArray(w) ? w : [w]).map((x) => textBox(sl, x));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (M.A_KEYS.indexOf(sl.key) >= 0) {       // may show at any time: their widest
            items.push({ id: 'text ' + sl.key, layer: 'text', box: textBox(sl, WORST_A[sl.key]) });
            return;
        }
        if (sl.key === 'bstL' && m.to.key === 'id8') {      // 0.9.11: ID8's OFF / READY under its gear, may show at any time: the wider word
            items.push({ id: 'text bstL', layer: 'text', box: textBox(sl, 'READY') });
            return;
        }
        if (m.to.key === 'curve' && ['bstL', 'mGear', 'mSpeed', 'mUnit', 'drv'].indexOf(sl.key) >= 0) {
            // CURVE (0.10.0): the rev counter's unit or READY / OFF; the gear's widest (M8 in M); the speed and its unit, the drive mode as they are
            // (the unit follows the number, the drive box fits the name: every name is measured in the test below)
            const ws = sl.key === 'bstL' ? ['READY', 'OFF'].map(M.lt) : sl.key === 'mGear' ? ['M8', 'S8', 'D'].map(M.lt) : [inf[sl.key].text];     // in the light set
            const bs = ws.map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (m.to.key === 'amber' && ['bstL', 'mGear', 'mSpeed', 'mUnit', 'drv', 'mOilV', 'mOilL', 'mCoolV', 'mCoolL'].indexOf(sl.key) >= 0) {
            // AMBER (0.12.0): the rev counter's unit or READY / OFF; the gear's widest (M8 in M); the drive mode's widest name (CURVE's short
            // names); the speed and the coolant at their widest (the car above), their units after them, as they are (the range too until 0.17.3)
            // (0.12.1: in the look's own set, Montserrat)
            const F = M[M.LN.fS];
            const ws = sl.key === 'bstL' ? ['1/min x 1000', 'READY', 'OFF'].map(M[M.LN.fN]) : sl.key === 'mGear' ? ['M8', 'S8', 'D'].map(F)
                : sl.key === 'drv' ? ['INDIVIDUAL', 'COMFORT+', '\u2014'].map(F) : [inf[sl.key].text];
            const bs = ws.map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (m.to.key === 'hz' && (WORST_HZ[sl.key] || sl.key === 'mGear')) {          // 0.15.0, HORIZON: its own at their widest (the gear's letter as shown)
            const bs = (sl.key === 'mGear' ? [inf.mGear.text] : WORST_HZ[sl.key]).map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (m.to.key === 'pk' && WORST_PK[sl.key]) {            // 0.18.0, POKER: its own at their widest (the cards' only on their page)
            if (inf[sl.key].text === '') return;
            const bs = WORST_PK[sl.key].map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (m.to.key === 'wd' && WORST_WD[sl.key]) {            // 0.25.0, WHITE: its own at their widest
            const bs = WORST_WD[sl.key].map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (sl.key === 'wrm') {                     // always there to be shown: its widest string
            const bs = WRM.map((w) => textBox(sl, w));
            items.push({ id: 'text wrm', layer: 'text', box: bs.reduce((a, b) => (b[2] - b[0] > a[2] - a[0] ? b : a)) });
            return;
        }
        if (m.to.key === 'id8m' && (INFO_KEYS.indexOf(sl.key) >= 0 || M.WR_KEYS.indexOf(sl.key) >= 0 || /^m(Cool|Oil)/.test(sl.key))) {      // ID8 SPORT: the range, the power, the torque at their widest
            if (!WORST_IS[sl.key]) return;                                                                         // the other keys are empty here
            const bs = WORST_IS[sl.key].map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (mm && WORST_MS[sl.key]) {               // M's own at their widest
            const w = WORST_MS[sl.key], bs = (typeof w === 'function' ? w(pg) : w).map((x) => textBox(sl, x));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        const wg = sl.key === 'mGear' && m.to.key === 'id8m' ? M.sq('D8') : sl.key === 'bstL' && m.to.key === 'id8m' ? M.it('RPM x 1000') : sl.key === 'mUnit' && m.to.key === 'id8m' ? M.it('km/h') : WORST_M[sl.key];      // 0.9.0: ID8 SPORT shows D and the gear
        const wm = m.to.nums === 'tx' ? unsq(wg) : wg;      // 0.9.0: ID8 shows the plain numerals
        const text = M.SCALE_KEYS.indexOf(sl.key) >= 0 || M.WR_KEYS.indexOf(sl.key) >= 0 ? inf[sl.key].text : mk ? (inf[sl.key].color[3] > 0 ? wm : '') : worst[sl.key];
        if (text === '') return;
        items.push({ id: 'text ' + sl.key, layer: 'text', box: textBox(sl, text) });
    });
    if (c.card) {
        // the card, over everything: a word that it reaches goes whole while it shows; what has another place has to be clear of it there, at its widest
        const q = m._msgBox(), card = [q[0], q[1], q[0] + q[2], q[1] + q[3]], R = M.MSG_ROOM[m.to.key] || {}, gone = c.route && R.route ? R.route.gone || [] : [];
        const under = (b) => b[0] < card[2] + 2 && b[2] > card[0] - 2 && b[1] < card[3] && b[3] > card[1] - 2;
        const stays = (k) => !!m._roomOf(k) || (R.assist && M.A_KEYS.indexOf(k) >= 0);
        for (let i = items.length - 1; i >= 0; i--) {
            const k = items[i].id.replace(/^text /, '');
            if (items[i].layer === 'text' && (k === 'cc' || gone.indexOf(k) >= 0 || (under(items[i].box) && !stays(k)))) items.splice(i, 1);
        }
        items.push({ id: 'msgCard', layer: 'msg', box: card });
    }
    const name = c.design + ' ' + c.mode + (c.card ? ' card' : '') + (c.page ? ' ' + c.page : '') + (c.route ? ' route' : '') + (c.unit ? ' ' + c.unit : '') + (c.long ? ' long' : '');
    const bad = CUT.map((x) => name + ': ' + x);
    for (let i = 0; i < items.length; i++) {
        const a = items[i];
        for (let j = i + 1; j < items.length; j++) {
            const b = items[j];
            if (ALLOWED.some((p) => (p[0] === a.id && p[1] === b.id) || (p[1] === a.id && p[0] === b.id))) continue;
            if (meet(a.box, b.box)) bad.push(name + ': ' + a.id + ' ' + JSON.stringify(a.box) + ' meets ' + b.id + ' ' + JSON.stringify(b.box));
        }
        lb.ribbons.forEach((r) => {
            if (a.layer === r.name || a.id === 'msgCard') return;               // a ribbon's own numerals sit on it by design; the card lies over the scales' feet
            let best = 1e9, side = 0;
            r.path.forEach((p) => {
                const d = distBox(a.box, p[0], p[1]);
                if (d < best) { best = d; const cx = (a.box[0] + a.box[2]) / 2 - p[0], cy = (a.box[1] + a.box[3]) / 2 - p[1]; side = cx * p[2] + cy * p[3]; }
            });
            const need = (side >= 0 ? r.outer : r.inner) + GAP;
            if (best < need) bad.push(name + ': ' + a.id + ' ' + JSON.stringify(a.box) + ' is ' + best.toFixed(1) + ' px from ' + r.name + ' (needs ' + need.toFixed(1) + ' on its ' + (side >= 0 ? 'outer' : 'inner') + ' side)');
        });
        Object.keys(V.ZONES).forEach((z) => { const q = V.ZONES[z]; if (meet(a.box, [q[0] + GAP, q[1] + GAP, q[2] - GAP, q[3] - GAP])) bad.push(name + ': ' + a.id + ' in the zone ' + z); });
        // 0.23.1: nothing where BMW's cluster lights its lamps (AUTO H, PARK, the lane departure's ...): the texts are not masked there, the layers are
        const X = [a.box[0], a.box[2]], Y = [a.box[1], a.box[3], Math.min(Math.max(355, a.box[1]), a.box[3])];
        if (X.some((x) => Y.some((y) => V.lampAt(x, y)))) bad.push(name + ': ' + a.id + ' ' + JSON.stringify(a.box) + ' where BMW has its lamps');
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

test('HORIZON (0.15.0): the gear\'s number follows its letter (D, S, M), 4 to 9 px after its ink, clear of the speed and of the widget', () => {
    const bad = [];
    ['D', 'S', 'M'].forEach((prog) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'HORIZON' });
        const car = Object.assign({}, CAR, { speed: 288, stage: 'D', gear: 8, program: prog });
        for (let i = 0; i < 90; i++) m.step(33, car);
        const inf = m.info(), sl = m.slots(), at = (k) => sl.filter((x) => x.key === k)[0];
        CUT = [];
        const g = textBox(at('mGear'), inf.mGear.text), n = textBox(at('bstV'), inf.bstV.text), s = textBox(at('mSpeed'), inf.mSpeed.text);
        if (!(n[0] - g[2] >= 4 && n[0] - g[2] <= 9) || g[0] < s[2] + GAP || n[2] > 1375 - GAP || CUT.length) bad.push(prog + ': ' + JSON.stringify([s, g, n].map((b) => b.map(Math.round))) + ' ' + CUT.join(' '));
    });
    assert.ok(bad.length === 0, bad.join('\n'));
});

test('POKER (0.18.0): both dials whole in what the driver sees: the chips\' outer edges clear of the hood, the slanted corners and BMW\'s strip; every drive mode\'s name inside its box', () => {
    const P = M.PK, bad = [];
    [P.dl, P.dr].forEach((c, j) => {
        for (let d = 0; d < 360; d++) {
            const a = d * Math.PI / 180, x = c[0] + P.R * Math.sin(a), y = c[1] - P.R * Math.cos(a);
            if (y < V.visibleFromY(x) + 6 || y > 640) bad.push(['the speedometer', 'the rev counter'][j] + ' at ' + d + ' degrees: ' + [x, y].map(Math.round));
        }
    });
    [1, 2, 3, 4, 5, 7, 8, 10, null].forEach((dm) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'POKER' });
        for (let i = 0; i < 90; i++) m.step(33, Object.assign({}, CAR, { driveMode: dm }));
        const sl = m.slots().filter((x) => x.key === 'drv')[0], B = P.box;
        CUT = [];
        const b = textBox(sl, m.info().drv.text), side = (x, y) => Math.abs(x - B[0]) + Math.abs(y - B[1]) - B[3];      // the box's slanted sides at 45 degrees
        if (b[1] < B[1] - B[2] + 6 || b[3] > B[1] + B[2] - 6 || side(b[0], b[1]) > -8 || side(b[2], b[3]) > -8 || CUT.length) bad.push(dm + ': ' + JSON.stringify(b.map(Math.round)) + ' ' + CUT.join(' '));
    });
    assert.ok(bad.length === 0, bad.slice(0, 12).join('\n') + (bad.length > 12 ? '\n... ' + bad.length : ''));
});

test('WHITE (0.25.0): both dials whole in what the driver sees: the rims clear of the hood, the slanted corners, BMW\'s lamps and strip; every drive mode\'s name inside the disc, over the hub', () => {
    const W = M.WD, bad = [];
    [W.dl, W.dr].forEach((c, j) => {
        for (let d = 0; d < 360; d++) {
            const a = d * Math.PI / 180, x = c[0] + (W.R + 1) * Math.sin(a), y = c[1] - (W.R + 1) * Math.cos(a);
            if (y < V.visibleFromY(x) + 6 || y > 650 || V.lampAt(x, y)) bad.push(['the speedometer', 'the rev counter'][j] + ' at ' + d + ' degrees: ' + [x, y].map(Math.round));
        }
    });
    [1, 2, 3, 4, 5, 7, 8, 10, null].forEach((dm) => ['D', 'S'].forEach((prog) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'WHITE' });
        for (let i = 0; i < 90; i++) m.step(33, Object.assign({}, CAR, { driveMode: dm, program: prog }));
        const sl = m.slots().filter((x) => x.key === 'drv')[0];
        CUT = [];
        const b = textBox(sl, m.info().drv.text), far = Math.max.apply(null, [[0, 1], [2, 1], [0, 3], [2, 3]].map((q) => Math.hypot(b[q[0]] - W.dr[0], b[q[1]] - W.dr[1])));
        if (far > W.disc - 8 || b[3] > W.dr[1] - W.hub - 8 || CUT.length) bad.push(dm + ' ' + prog + ': ' + JSON.stringify(b.map(Math.round)) + ' ' + Math.round(far) + ' ' + CUT.join(' '));
    }));
    assert.ok(bad.length === 0, bad.slice(0, 12).join('\n') + (bad.length > 12 ? '\n... ' + bad.length : ''));
});

test('ID8 SPORT (Dec 6 2026): every drive mode\'s name, with S or M after it or not, fits inside its leaning box, measured with the font', () => {
    const bad = [];
    [1, 2, 3, 4, 5, 7, 8, 10, null].forEach((dm) => ['D', 'S'].forEach((prog) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'ID8M' });
        for (let i = 0; i < 90; i++) m.step(33, Object.assign({}, CAR, { driveMode: dm, program: prog }));
        const sl = m.slots().filter((x) => x.key === 'drv')[0], t = m.info().drv.text, u = m.uniforms('isport');
        const b = textBox(sl, t), cx = u.u_ia[3], cy = u.u_ic[2], half = u.u_ia[2], k = u.u_pd[2];
        const lean = Math.max(Math.abs(b[1] - cy), Math.abs(b[3] - cy)) * k;      // the box's sides lean: at the ink's top and foot they are this far in
        if (!(half > 0 && b[0] >= cx - half + lean + 3 && b[2] <= cx + half - lean - 3 && b[1] >= cy - 13.5 && b[3] <= cy + 13.5)) bad.push(JSON.stringify(t) + ' ' + JSON.stringify(b.map((v) => Math.round(v))) + ' in ' + [cx - half, cx + half].map(Math.round));
    }));
    assert.ok(bad.length === 0, bad.join('\n  '));
});

test('CURVE (0.10.0): every drive mode\'s name fits its box at the right chevron\'s foot (the box grows for a long name), clear of the scale\'s 0', () => {
    const bad = [];
    [1, 2, 3, 4, 5, 6, 7, 8, 10, null].forEach((dm) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'CURVE' });
        for (let i = 0; i < 90; i++) m.step(33, Object.assign({}, CAR, { driveMode: dm }));
        CUT = [];
        const sl = m.slots().filter((x) => x.key === 'drv')[0], t = m.info().drv.text, u = m.uniforms('curve');
        const b = textBox(sl, t), top = u.u_gr[2], bot = u.u_gb[3] - 3;      // the box: from just under the scale's 0 to the chevron's foot
        if (!t || CUT.length || b[1] < top + 3 || b[3] > bot - 3) bad.push(JSON.stringify(t) + ' ' + JSON.stringify(b.map((v) => Math.round(v))) + ' in y ' + [top, bot].map(Math.round) + ' ' + CUT.join(' '));
        const box = m.layoutBoxes().boxes.filter((x) => x.id === 'drvBox')[0];
        if (!box || b[0] < box.box[0] || b[2] > box.box[2]) bad.push(JSON.stringify(t) + ': outside drvBox ' + JSON.stringify(box && box.box));
    });
    assert.ok(bad.length === 0, bad.join('\n  '));
});

test('room to read (0.19.1): AMBER\'s widget stands off the gear under it on every page, HORIZON\'s row\'s words off their numbers', () => {
    const bad = [], at = (m, k) => m.slots().filter((x) => x.key === k)[0];
    const settled = (mode, page) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: mode, bcPage: page || '' });
        for (let i = 0; i < 90; i++) m.step(33, CAR);
        return m;
    };
    CUT = [];
    M.PAGES.amber.forEach((pg) => {
        const m = settled('AMBER', 'amber:' + pg), W = PAGE_WORST.amber[pg], g = textBox(at(m, 'mGear'), M.mt('S8'));
        Object.keys(W).forEach((k) => [].concat(W[k]).forEach((x) => { const b = textBox(at(m, k), x); if (g[1] - b[3] < 12) bad.push('AMBER ' + pg + ': ' + k + ' ' + (g[1] - b[3]).toFixed(1) + ' px over the gear'); }));
    });
    const h = settled('HORIZON');
    // 0.22.0, M's song in two lines: the lines and the artist off one another, off the note and between the wing's two hairlines
    const m2 = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'M', bcPage: 'm:media' });
    m2.fit = new Fitter({ j: tf, m: tfm });
    for (let i = 0; i < 90; i++) m2.step(33, Object.assign({}, CAR, { title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Gyroskop Quartett' }));
    const L = ['ln2a', 'val0', 'ln2b'].map((k) => ({ k: k, t: m2.info()[k].text })), box = L.map((x) => textBox(at(m2, x.k), x.t));
    assert.deepStrictEqual(L.map((x) => x.t !== ''), [true, true, true], 'two lines and the artist: ' + L.map((x) => x.t).join(' / '));
    box.forEach((b, j) => {
        if (j && b[1] - box[j - 1][3] < 3) bad.push('M: ' + L[j].k + ' ' + (b[1] - box[j - 1][3]).toFixed(1) + ' px under ' + L[j - 1].k);
        if (b[1] < 300 || b[3] > 448 || b[0] < 1524 || b[2] > 1790) bad.push('M: ' + L[j].k + ' out of the wing ' + b.map((v) => v.toFixed(0)));
    });
    [['mCoolL', 'mCoolV'], ['mOilL', 'mOilV'], ['wr0', 'wr1'], ['wr2', 'wr3']].forEach((p) => {
        const w = textBox(at(h, p[0]), h.info()[p[0]].text), n = textBox(at(h, p[1]), M.lt('888'));
        if (n[1] - w[3] < 10) bad.push('HORIZON: ' + p[0] + ' ' + (n[1] - w[3]).toFixed(1) + ' px over ' + p[1]);
    });
    assert.ok(bad.length === 0, bad.join('\n'));
});

if (require.main === module) run('layout.test.js').then((n) => process.exit(n ? 1 : 0));
module.exports = { problems: problems, cases: cases };
