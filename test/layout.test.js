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

const GAP = 3;                                   // px between two things, at least
// pairs drawn on purpose one on the other: the unit on the speed shelf; NO DATA replaces the unit
const ALLOWED = [['shelf', 'kmh'], ['shelf', 'nodata'], ['kmh', 'nodata'], ['nodata', 'text mUnit'],      // M: NO DATA replaces its unit too
    ['assistSign', 'text slV'],                                                                               // 0.9.0: the sign's number on the sign
    ['rpmPlate', 'text lbl0'],                                                                                // WHITE RING: x1000 r/min in its plate
    ['nodata', 'text mSpeed'],                 // M (Dec 5 2026): NO DATA, in its unit's place, shows only with the speed's two dashes, never a number
    ['drvBox', 'text drv'],                    // ID8 SPORT (Dec 6 2026): the drive mode's name in its box (0.10.2: the tyres' leaders went)
    // 0.16.0, POKER: the gear's rank and letter on its card; the hand's pressures, temperatures and wheels on its cards; the turn's arrow on the
    // deck's top card; the cruise control's set speed in its chip's ivory middle
    ['pkGearCard', 'text mGear'], ['pkGearCard', 'text bstV'], ['pkDeck', 'routeArrow'], ['assistChip', 'text ccV']]
    .concat(['tFL', 'tFR', 'tRL', 'tRR', 'sn0', 'sn1', 'sn2', 'sn3', 'sn4', 'sn5', 'sn6', 'sn7'].map((k) => ['pkHand', 'text ' + k]));
const CAR = { rpm: 3000, speed: 95, coolant: 60, oil: 60, stage: 'D', gear: 4, program: 'S', driveMode: null, dayNight: 1 };
// the widest strings the info block can show
const WORST = { lbl1: 'TYRES \u00b7 KPA', tFL: '2.4', tFR: '240', tRL: '35', tRR: '2.5', lbl2: 'NOW PLAYING', ln2a: null, ln2b: null,
    bottom: { lbl0: 'RANGE', val0: '4094 km', unit0: '255 l', sub0: '\u00d8 23.5 l/100km' },
    // M (Dec 5 2026): the averages over their bars in the right wing, the tyres round the car in the left one (0.10.2: the unit in the label)
    side: { lbl0: '\u00d8 l/100 km', val0: '88.8', unit0: '', sub0: '', lbl1: 'TYRES \u00b7 KPA', tFL: '240', tFR: '240', tRL: '240', tRR: '240',
        lbl2: '\u00d8 km/h', ln2a: '288', ln2b: '' } };

// M's own text layers (0.6.0): the widest each can show
const WORST_M = { mGear: M.sq('8'), mSpeed: M.sq('388'), mUnit: 'km/h', mCoolL: 'COOLANT', mCoolV: '215 \u00b0C', mOilL: 'OIL', mOilV: '215 \u00b0C',
    drv: 'COMFORT PLUS  \u00b7  S', bstL: 'BOOST', bstV: '254 kPa',      // 0.7.0: the drive label, the boost (SPORT's in kPa until Dec 7 2026)
    wrm: null };                                                          // 0.8.0: the warm-up line: the widest of WRM below
// WHITE RING (Dec 5 2026): the temperatures without a space, the boost in bar without its unit
const WORST_RING = { mCoolV: '215\u00b0C', mOilV: '215\u00b0C', bstV: '-0.8', mCoolL: 'H', mOilL: 'C' };      // (0.17.0: the temperatures' dial's H and C in the M font)
// M (Dec 5 2026): the temperatures' number over its unit, the rev counters' unit, the gear's number left of D; the tyres' temperatures
const WORST_MS = { mCoolV: '215', mCoolL: '\u00b0F', mOilV: '215', mOilL: '\u00b0F', bstL: '1/min x 1000', bstV: M.sq('8'), mGear: M.sq('D'),
    wr0: '288\u00b0F', wr1: '288\u00b0F', wr2: '288\u00b0F', wr3: '288\u00b0F' };
const INFO_KEYS = M.INFO_SLOTS.map((sl) => sl.key);
// ID8 SPORT (Dec 6 2026): the tyres' pressures, the label over the car (0.10.2: the unit in it; unit0, sub0, lbl2 empty), the temperatures;
// each the widest of what it can show
// 0.14.0: the tyres a page of the widget in the plate (PAGE_WORST.id8m.tyres); always: the range by the fuel gauge (wr4), the power and the
// torque where the widget was (M's temperature keys: each word, each number at its widest, a dash)
const WORST_IS = { wr4: ['9999 km', '\u2014 km'], mCoolL: ['POWER \u00b7 hp'], mOilL: ['TORQUE \u00b7 Nm'], mCoolV: ['888', '999', '\u2014'].map(M.sq), mOilV: ['888', '999', '\u2014'].map(M.sq) };      // (more than 999: a dash)
// 0.9.4, the BC button's pages: the keys each page owns and their widest strings (null: a song, its whole rect; a list: each measured).
// 0.9.12 (the widgets on the right): every page of ID8, ID8 SPORT and WHITE RING, their first ones too (M's first: WORST.side)
const TEMPS = ['-40\u00b0C', '288\u00b0F', '\u2014\u00b0F'], PRES = ['2.4', '240', '35', '\u2014'];
const TRIP_LONG = '99:59 h  \u00b7  \u00d8 288 km/h', CONS_LONG = ['\u00d8 88.8 l/100km', '\u00d8 88.8 mpg', '\u00d8 88.8 km/l'];
const PAGE_WORST = {
    info: {             // (0.17.0: val0 and unit0 the route card's: the range in ln2a and ln2b, the trip's units in wr0..wr3, the tyres' front temperatures in lbl0 and lbl2)
        keys: INFO_KEYS_ALL().concat(['wr0', 'wr1', 'wr2', 'wr3']),
        range: { lbl0: 'RANGE', ln2a: '4094 km', ln2b: '255 l', sub0: CONS_LONG.concat(['\u00d8 \u2014']) },
        trip: { lbl0: 'TRIP', lbl1: 'TIME', lbl2: '\u00d8 SPEED', sub0: '\u00d8 CONS.', tFL: '99999', tFR: '99:59', tRL: '288', tRR: '88.8',
            wr0: ['km', 'mi'], wr1: 'h', wr2: ['km/h', 'mph'], wr3: ['l/100km', 'mpg', 'km/l'] },
        tyres: { lbl1: 'TYRES \u00b7 KPA', tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, lbl0: TEMPS, lbl2: TEMPS, ln2a: TEMPS, ln2b: TEMPS },
        media: { lbl2: 'NOW PLAYING', ln2a: null, ln2b: null },
        off: {},
    },
    m: {
        keys: ['lbl0', 'val0', 'lbl2', 'ln2a', 'ln2b'],
        trip: { lbl0: 'TRIP', val0: '99999 km', lbl2: 'TIME', ln2a: '99:59 h' },
        media: { lbl0: 'NOW PLAYING', ln2a: null, ln2b: null },
    },
    id8m: {             // 0.14.0: the widget in the plate, the tyres round the car its last page (the range, the power and the torque: WORST_IS)
        keys: ['val0', 'lbl1', 'ln2a', 'ln2b', 'tFL', 'tFR', 'tRL', 'tRR', 'wr0', 'wr1', 'wr2', 'wr3'],
        trip: { lbl1: 'TRIP', val0: '99999 km', ln2a: TRIP_LONG, ln2b: CONS_LONG },
        range: { lbl1: 'RANGE', val0: '4094 km', ln2a: 'FUEL  255 l', ln2b: CONS_LONG },
        media: { lbl1: 'NOW PLAYING', ln2a: null, ln2b: null },
        tyres: { lbl1: ['TYRES \u00b7 BAR', 'TYRES \u00b7 KPA', 'TYRES \u00b7 PSI'], tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, wr0: TEMPS, wr1: TEMPS, wr2: TEMPS, wr3: TEMPS },
    },
    ring: {             // the right dial (fuel, the range, E / F, the rev counter's plate and the temperatures as they are)
        keys: ['unit0', 'sub0', 'tFL', 'tFR', 'lbl2', 'bstL', 'bstV'],
        boost: { tFL: '-1.0', tFR: '0', unit0: '1.0', lbl2: 'PRESS BAR', bstL: 'BOOST', bstV: ['-0.8', '\u2014'] },
        trip: { tFL: 'TRIP KM', bstV: '99999', sub0: TRIP_LONG, lbl2: CONS_LONG },
        tyres: { lbl2: 'TYRES \u00b7 KPA', tFL: PRES, tFR: PRES, unit0: PRES, sub0: PRES },
        media: { lbl2: 'NOW PLAYING', sub0: null, unit0: null },
    },
    curve: {            // 0.10.0, CURVE's widget in the middle: now playing (no label, as the owner's picture; nothing playing: its name and a dash) first
        keys: INFO_KEYS_ALL(),
        media: { ln2a: [null, 'NOW PLAYING'], ln2b: [null, '\u2014'] },
        trip: { lbl2: 'TRIP', val0: '99999 km', ln2a: TRIP_LONG, ln2b: CONS_LONG },
        range: { lbl2: 'RANGE', val0: ['4094 km', '\u2014 km'], ln2a: 'FUEL  255 l', ln2b: CONS_LONG.concat(['\u00d8 \u2014']) },
        tyres: { lbl2: 'TYRES \u00b7 KPA', tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, val0: TEMPS, unit0: TEMPS, ln2a: TEMPS, ln2b: TEMPS },
    },
    lens: {             // 0.11.0, LENS's widget (0.12.2: in the right dial over the gear): the tyres round the four wheels, each temperature under its pressure, first; now playing; the trip
        keys: INFO_KEYS_ALL(),
        tyres: { lbl2: ['TYRES \u00b7 BAR', 'TYRES \u00b7 KPA', 'TYRES \u00b7 PSI'], tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES, val0: TEMPS, unit0: TEMPS, ln2a: TEMPS, ln2b: TEMPS },
        media: { lbl2: 'NOW PLAYING', ln2a: null, ln2b: null },
        trip: { lbl2: 'TRIP', val0: '99999 km', ln2a: TRIP_LONG, ln2b: CONS_LONG },
    },
};
PAGE_WORST.amber = PAGE_WORST.lens;     // 0.12.0: AMBER's widget is LENS's (its own pages, the same places)
// 0.15.0, HORIZON's widget on the right: now playing first, the trip, the tyres round the four wheels (LENS's pages, its own place)
PAGE_WORST.hz = { keys: INFO_KEYS_ALL(), media: PAGE_WORST.lens.media, trip: PAGE_WORST.lens.trip, tyres: PAGE_WORST.lens.tyres };
function INFO_KEYS_ALL() { return M.INFO_SLOTS.map((sl) => sl.key); }
// 0.9.10, the route card: the widest words, distances (as the car may write them) and units; the street (null) at its whole rect
const R_SAY = ['ROUNDABOUT \u00b7 EXIT 12', 'FOLLOW THE ROUTE', 'KEEP STRAIGHT', 'DESTINATION', 'SHARP RIGHT'];
const R_DIST = ['1 500', '12.5', '999', '0.25'];
const R_UNIT = ['km', 'mi', 'm', 'yd', 'ft'];
const R_BOTH = ['1 500 ft', '12.5 km', '999 yd', '0.25 mi'];
// 0.17.0 (the owner: "in every look the navigation's arrows static, not in the widgets"): every look's card in its own place, over every page of
// its widget (the page's strings and the card's at once), in keys no page uses: the card's widest strings by key, measured first. The unit in
// the look's numerals' set where it has every letter (as the model writes it): LENS's and AMBER's Montserrat, HORIZON's and CURVE's light set
const inSet = (f) => R_UNIT.map((u) => (/[ -~]/.test(f(u)) ? u : f(u)));
const R_WORST = {
    info: { val0: R_SAY, wr4: R_DIST, wr5: R_UNIT, unit0: null },
    m: { unit0: R_SAY, wr6: R_BOTH.concat(['1 500 km']).map((x) => M.sq(x.split(' ').slice(0, -1).join(' ')) + ' ' + x.split(' ').pop()), sub0: null },     // (the distance in the speed's squared numerals)
    id8m: { lbl0: R_SAY, lbl2: R_DIST, unit0: R_UNIT, sub0: null },
    ring: { ln2a: R_SAY, slV: R_BOTH, ln2b: null },
    curve: { lbl0: R_SAY, lbl1: R_DIST, bstV: inSet(M.lt), sub0: null },
    lens: { lbl0: R_SAY, lbl1: R_DIST, bstV: inSet(M.mt), sub0: null },
    hz: { lbl0: R_SAY, lbl1: R_DIST, wr4: inSet(M.lt), sub0: null },
    pk: { lbl0: R_SAY, lbl1: R_DIST, wr4: R_UNIT, sub0: null },
};
R_WORST.amber = R_WORST.lens;
// 0.15.0, HORIZON's own (the gear's letter as it is: its number follows it, the test below), its number, the speed, the row's numbers at their widest (a dash without them), the drive mode's
// widest names with S or M, the rev counter's unit or READY / OFF
const WORST_HZ = { bstV: [M.lt('8')], mSpeed: [M.lt('288')], mUnit: ['KM/H'],
    drv: ['COMFORT PLUS  \u00b7  S', 'ECO PRO PLUS  \u00b7  M', 'SPORT PLUS  \u00b7  M', 'INDIVIDUAL  \u00b7  M', '\u2014'], bstL: ['RPM x 1000', 'READY', 'OFF'],
    mCoolV: ['215', '-40', '888'].map(M.lt).concat(['\u2014']), mOilV: ['215', '-40', '888'].map(M.lt).concat(['\u2014']), wr1: ['999', '888'].map(M.lt).concat(['\u2014']),
    wr3: ['999', '888'].map(M.lt).concat(['\u2014']) };
// 0.16.0, POKER's widget top right (now playing, the trip: LENS's pages' strings), its hand of the four tyres always (the pressures, the label)
PAGE_WORST.pk = { keys: INFO_KEYS_ALL(), media: Object.assign({ tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES }, PAGE_WORST.lens.media),
    trip: Object.assign({ tFL: PRES, tFR: PRES, tRL: PRES, tRR: PRES }, PAGE_WORST.lens.trip) };
// 0.16.0, POKER's own: the gear's rank and letter, the speed, the drive mode's widest names, the rev counter's unit or READY / OFF, the stacks'
// numbers and words, the hand's temperatures and its label (the drive mode's name as it is: its suits follow it, the test below)
const WORST_PK = { mGear: ['8', 'P', 'N', '-'], bstV: ['D', 'S', 'M'], mSpeed: [M.mt('288')], mUnit: ['KM/H'],
    bstL: ['RPM x 1000', 'READY', 'OFF'],
    mCoolL: ['COOLANT'], mOilL: ['OIL'], wr0: ['FUEL'], mCoolV: ['215\u00b0', '-40\u00b0', '\u2014\u00b0'], mOilV: ['215\u00b0', '-40\u00b0', '\u2014\u00b0'],
    wr1: ['9999 km', '\u2014 km'], wr5: ['TYRES \u00b7 BAR', 'TYRES \u00b7 KPA', 'TYRES \u00b7 PSI'], sn0: TEMPS, sn1: TEMPS, sn2: TEMPS, sn3: TEMPS };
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
const PK_IN = 10;                                // 0.17.2: POKER's cards, chips and words at least this far inside its betting line
const meet = (a, b) => a[0] < b[2] + GAP && b[0] < a[2] + GAP && a[1] < b[3] + GAP && b[1] < a[3] + GAP;
/** Distance from a box to a point. */
function distBox(b, x, y) { const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]); return Math.hypot(dx, dy); }

function cases() {
    const out = [];
    Object.keys(M.DESIGNS).forEach((design) => {
        M.MODES.forEach((mode) => {
            out.push({ design: design, mode: mode, base: mode });
            const g = M.PAGE_GROUP[mode === 'RING' ? 'ring' : mode === 'HORIZON' ? 'hz' : mode === 'POKER' ? 'pk' : mode.toLowerCase()];     // (CURVE: 'curve')
            M.PAGES[g].slice(1).forEach((pg) => out.push({ design: design, mode: mode, base: mode, page: g + ':' + pg }));      // 0.9.4: every page
            out.push({ design: design, mode: mode, base: mode, route: true });            // 0.9.10: the route card (0.17.0: in its own place, over every page)
            M.PAGES[g].slice(1).forEach((pg) => out.push({ design: design, mode: mode, base: mode, page: g + ':' + pg, route: true }));
        });
    });
    return out;
}

function problems(c) {
    const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: c.mode, design: c.design, bcPage: c.page || '' });
    CUT = [];
    // CURVE (0.10.0): the speed's unit follows the number: at the widest speed the car shows (three digits); LENS (0.11.0): km after the
    // range and \u00b0C after the coolant too, at their widest
    const car = Object.assign({}, CAR, c.mode === 'CURVE' ? { speed: 288 } : c.mode === 'LENS' || c.mode === 'AMBER' ? { speed: 288, range: 9999, coolant: 150 } : {}, c.route ? R_CAR : {});
    for (let i = 0; i < 90; i++) m.step(33, car);
    const lb = m.layoutBoxes();
    const grp = M.PAGE_GROUP[m.to.key], pg = m._page(m.to.key);
    assert.strictEqual(pg, c.page ? c.page.split(':')[1] : M.PAGES[grp][0], c.design + ' ' + c.mode + ' ' + c.page);      // (0.17.0: the route card is no page)
    if (c.route) ['routeArrow', 'routeBar'].forEach((id) => assert.ok(lb.boxes.some((b) => b.id === id), c.design + ' ' + c.mode + ': a box for ' + id));
    const PW = PAGE_WORST[grp] && PAGE_WORST[grp][pg] ? PAGE_WORST[grp] : null;          // 0.9.4: a page's own keys at their widest
    const RW = c.route ? R_WORST[grp] : null;                                           // 0.17.0: the route card's keys at their widest
    const items = lb.boxes.slice();
    const mm = m.to.key === 'm';
    const worst = Object.assign({}, WORST, WORST[mm ? 'side' : 'bottom']);
    const inf = m.info();
    m.slots().forEach((sl) => {
        // the info block for its widest strings; the scales' numerals as they are
        const mk = M.M_KEYS.indexOf(sl.key) >= 0 || M.X_KEYS.indexOf(sl.key) >= 0;
        if (RW && RW[sl.key] !== undefined) {
            const bs = (Array.isArray(RW[sl.key]) ? RW[sl.key] : [RW[sl.key]]).map((x) => textBox(sl, x));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (PW && PW.keys.indexOf(sl.key) >= 0) {
            const w = PW[pg][sl.key];
            if (w === undefined) return;
            const bs = (Array.isArray(w) ? w : [w]).map((x) => textBox(sl, x));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (M.A_KEYS.indexOf(sl.key) >= 0) {       // may show at any time: their widest (WHITE RING has no sign since Dec 6 2026: its number is never shown)
            if (sl.key === 'slV' && !M.ASSIST_AT[m.to.key].sl) return;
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
        if ((m.to.key === 'lens' || m.to.key === 'amber') && ['bstL', 'mGear', 'mSpeed', 'mUnit', 'drv', 'mOilV', 'mOilL', 'mCoolV', 'mCoolL'].indexOf(sl.key) >= 0) {
            // LENS (0.11.0; AMBER 0.12.0): the rev counter's unit or READY / OFF; the gear's widest (M8 in M); the drive mode's widest name (CURVE's short
            // names); the speed, the range and the coolant at their widest (the car above), their units after them, as they are
            // (0.12.1: in the look's own set: LENS Montserrat, AMBER's speed, gear, km/h and drive mode Saira Expanded)
            const G = m.to.key === 'amber' ? M.LNA : M.LN, F = M[G.fS];
            const ws = sl.key === 'bstL' ? ['1/min x 1000', 'READY', 'OFF'].map(M[G.fN]) : sl.key === 'mGear' ? ['M8', 'S8', 'D'].map(F)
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
        if (m.to.key === 'pk' && (WORST_PK[sl.key] || sl.key === 'drv')) {            // 0.16.0, POKER: its own at their widest (the drive mode as shown)
            const bs = (sl.key === 'drv' ? [inf.drv.text] : WORST_PK[sl.key]).map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (sl.key === 'wrm') {                     // always there to be shown: its widest string
            const bs = WRM.map((w) => textBox(sl, w));
            items.push({ id: 'text wrm', layer: 'text', box: bs.reduce((a, b) => (b[2] - b[0] > a[2] - a[0] ? b : a)) });
            return;
        }
        const ring = m.to.key === 'ring';
        if (ring && INFO_KEYS.indexOf(sl.key) >= 0) {        // WHITE RING's words: as they are, fuel's share at its widest
            const t = sl.key === 'val0' ? '100%' : sl.key === 'tRL' ? '9999 km' : inf[sl.key].text;      // 0.9.12: the range under it
            if (t) items.push({ id: 'text ' + sl.key, layer: 'text', box: textBox(sl, t) });
            return;
        }
        if (m.to.key === 'id8m' && (INFO_KEYS.indexOf(sl.key) >= 0 || M.WR_KEYS.indexOf(sl.key) >= 0 || /^m(Cool|Oil)/.test(sl.key))) {      // ID8 SPORT: the range, the power, the torque at their widest
            if (!WORST_IS[sl.key]) return;                                                                         // the other keys are empty here
            const bs = WORST_IS[sl.key].map((w) => textBox(sl, w));
            items.push({ id: 'text ' + sl.key, layer: 'text', box: bs.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) });
            return;
        }
        if (mm && M.WR_KEYS.indexOf(sl.key) >= 0 && WORST_MS[sl.key]) {      // M's tyre temperatures: their widest
            items.push({ id: 'text ' + sl.key, layer: 'text', box: textBox(sl, WORST_MS[sl.key]) });
            return;
        }
        const wg = sl.key === 'mGear' && (m.to.key === 'id8m' || ring) ? M.sq('D8') : sl.key === 'bstL' && m.to.key === 'id8m' ? 'RPM x 1000' : ring && WORST_RING[sl.key] ? WORST_RING[sl.key] : mm && WORST_MS[sl.key] ? WORST_MS[sl.key] : WORST_M[sl.key];      // 0.9.0: ID8 SPORT and WHITE RING show D and the gear
        const wm = m.to.nums === 'tx' ? unsq(wg) : wg;      // 0.9.0: ID8 and WHITE RING show the plain numerals
        const text = M.SCALE_KEYS.indexOf(sl.key) >= 0 || M.WR_KEYS.indexOf(sl.key) >= 0 ? inf[sl.key].text : mk ? (inf[sl.key].color[3] > 0 ? wm : '') : worst[sl.key];
        if (text === '') return;
        items.push({ id: 'text ' + sl.key, layer: 'text', box: textBox(sl, text) });
    });
    const name = c.design + ' ' + c.mode + (c.page ? ' ' + c.page : '') + (c.route ? ' route' : '');
    const bad = CUT.map((x) => name + ': ' + x);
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
        if (m.to.key === 'pk') {             // 0.17.2, POKER: inside the betting line, nothing on it (its dots run on unbroken)
            const b = a.box, d = Math.max.apply(null, [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map((q) => M.pkLine(2, q[0], q[1])));
            if (d > -PK_IN) bad.push(name + ': ' + a.id + ' ' + JSON.stringify(b.map(Math.round)) + ' is ' + (-d).toFixed(1) + ' px inside the betting line (needs ' + PK_IN + ')');
        }
    }
    if (m.to.key === 'pk') lb.ribbons.forEach((r) => r.path.forEach((q) => {      // the ring of chips too
        const d = M.pkLine(2, q[0], q[1]) + r.outer;
        if (d > -PK_IN) bad.push(name + ': the ring ' + r.name + ' at ' + q.slice(0, 2).map(Math.round) + ' is ' + (-d).toFixed(1) + ' px inside the betting line (needs ' + PK_IN + ')');
    }));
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

test('POKER (0.16.0): the drive mode\'s two suits follow its name, clear of it, of the ring\'s 0 and 7 and of the sign\'s and the cruise control\'s chips, in every drive mode', () => {
    const bad = [];
    [1, 2, 3, 4, 5, 7, 8, 10, null].forEach((dm) => {
        const m = new M.NskModel(atlas.meta, { modeSource: 'manual', manualMode: 'POKER' });
        for (let i = 0; i < 90; i++) m.step(33, Object.assign({}, CAR, { driveMode: dm, cruise: { state: 'on', speed: 210 }, limitSign: 130 }));
        const inf = m.info(), sl = m.slots(), at = (k) => sl.filter((x) => x.key === k)[0], lb = m.layoutBoxes().boxes, box = (id) => lb.filter((b) => b.id === id)[0];
        CUT = [];
        const d = textBox(at('drv'), inf.drv.text), s0 = box('pkSuit0'), s1 = box('pkSuit1');
        if (!s0 || !s1) { bad.push(dm + ': no suits'); return; }
        const others = [d, textBox(at('rn0'), inf.rn0.text), textBox(at('rn7'), inf.rn7.text), box('assistSign').box, box('assistChip').box];
        [s0, s1].forEach((sb) => others.forEach((o) => { if (meet(sb.box, o)) bad.push(dm + ' ' + JSON.stringify(inf.drv.text) + ': ' + sb.id + ' ' + JSON.stringify(sb.box) + ' meets ' + JSON.stringify(o.map(Math.round))); }));
        if (m.uniforms('assist').u_pk[3] >= 170 || CUT.length) bad.push(dm + ': the suits at their limit, or ' + CUT.join(' '));
    });
    assert.ok(bad.length === 0, bad.join('\n'));
});

test('POKER (0.17.2): the table whole in what the driver sees: its rail\'s two lines and its betting line clear of the hood, the slanted corners and BMW\'s strip', () => {
    const P = M.PK, bad = [];
    [0, 1, 2].forEach((k) => {
        const d = [0, P.in, P.bet][k], h = [P.rail[0] - d, P.rail[1] - d], r = h[1], s = h[0] - r;
        for (let i = 0; i <= 720; i++) {                                    // round the line: the two half circles and the straight top and bottom
            const t = i / 720 * 2 * Math.PI, sx = Math.sin(t) >= 0 ? 1 : -1, x = P.table[0] + sx * s + r * Math.sin(t), y = P.table[1] - r * Math.cos(t);
            [[x, y], [P.table[0] + (i / 360 - 1) * s, P.table[1] - r], [P.table[0] + (i / 360 - 1) * s, P.table[1] + r]].forEach((q) => {
                if (Math.abs(M.pkLine(k, q[0], q[1])) > 0.01) bad.push('line ' + k + ': the helper ' + M.pkLine(k, q[0], q[1]).toFixed(2) + ' at ' + q.map(Math.round));
                if (q[1] < V.visibleFromY(q[0]) + 10) bad.push('line ' + k + ' at ' + q.map(Math.round) + ': ' + (q[1] - V.visibleFromY(q[0])).toFixed(1) + ' px under what the driver sees (needs 10)');
                if (q[1] > 652 - 10) bad.push('line ' + k + ' at ' + q.map(Math.round) + ': on BMW\'s strip');
            });
        }
    });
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
        const b = textBox(sl, t), top = u.u_gr.z, bot = u.u_gb.w - 3;      // the box: from just under the scale's 0 to the chevron's foot
        if (!t || CUT.length || b[1] < top + 3 || b[3] > bot - 3) bad.push(JSON.stringify(t) + ' ' + JSON.stringify(b.map((v) => Math.round(v))) + ' in y ' + [top, bot].map(Math.round) + ' ' + CUT.join(' '));
        const box = m.layoutBoxes().boxes.filter((x) => x.id === 'drvBox')[0];
        if (!box || b[0] < box.box[0] || b[2] > box.box[2]) bad.push(JSON.stringify(t) + ': outside drvBox ' + JSON.stringify(box && box.box));
    });
    assert.ok(bad.length === 0, bad.join('\n  '));
});

if (require.main === module) run('layout.test.js').then((n) => process.exit(n ? 1 : 0));
module.exports = { problems: problems, cases: cases };
