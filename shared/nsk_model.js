'use strict';
/**
 * nsk_model.js - the pure model of Neskuchno: what to draw for a set of car signals. No I/O, no timers, no clock of its
 * own: the engine (nsk_engine.js) and the offline preview (tools/make_preview.js) both call it, so the previews are
 * rendered from the same numbers the car would get.
 *
 *   const m = new NskModel(atlasMeta, config);
 *   m.step(dtMs, input);                      // input: the car's signals, null = not valid (see below)
 *   m.uniforms('dial_l')  ->  { u_g0: [..], ... }       // per layer, what the shader declares
 *   m.rect('dial_l')      ->  [x, y, w, h]
 *
 * input = { rpm, speed, coolant, oil (numbers or null), stage ('P'|'R'|'N'|'D'|null), gear (-1..9|null), program
 *           ('D'|'S'|'M'), driveMode (raw wire number / name or null), dayNight (1 day, 2 night, or null) }
 *
 * Rules that matter for safety (docs/SAFETY.md):
 *   - the speed numeral is the car's speed rounded to a whole km/h. No scaling, offset or smoothing. Only the needle /
 *     bar (rpm) is smoothed, and with a time constant of 60 ms.
 *   - a signal that is null (missing or stale, judged by nsk_signals.js) is shown as dashes / a dim, empty track. The
 *     model never keeps a last value to show it as live.
 *   - the predicted redline is computed only from a valid oil temperature; without it only the nominal ceiling is shown.
 *   - nothing the model draws sits in a factory zone (shared/visible.js, checked by test/layout.test.js).
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */

const MODES = ['COMFORT', 'SPORT', 'MOTORSPORT', 'EFFICIENCY', 'STEALTH', 'INDIVIDUAL'];
const DEG = Math.PI / 180;
const isNum = (v) => typeof v === 'number' && isFinite(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------------------------------------ look tables
// Angles in degrees, clockwise from 12 o'clock; sweep < 0 = counter-clockwise. Everything in px on the 1920x720 panel.
// tach / aux: a metal band along a superellipse arc (c centre, r radii, n exponent), up to two recessed tracks in it.
// lay: where the text-like elements sit. See docs/DESIGN.md for the drawing of each mode.
const PAL = {
    COMFORT: {
        acc: [0.36, 0.68, 1.0], acc2: [0.82, 0.90, 1.0], hot: [0.95, 0.24, 0.20], band: [0.43, 0.45, 0.49], brushed: 0.12,
        unlit: [0.030, 0.036, 0.048], tick: 0.95, floor0: [0.030, 0.042, 0.062], floor1: [0.010, 0.015, 0.025], vig: 0.55,
        grain: 0.10, glow: [0.30, 0.55, 0.95], glowK: 0.20, glowTrack: 0.9, numTop: [0.98, 0.99, 1.0], numBot: [0.70, 0.75, 0.84], numHalo: 0.30,
        label: [0.60, 0.66, 0.76], gear: [0.96, 0.98, 1.0], hair: 1.0, ribbon: 1.0,
    },
    SPORT: {
        acc: [1.0, 0.40, 0.18], acc2: [1.0, 0.72, 0.40], hot: [0.96, 0.10, 0.10], band: [0.40, 0.37, 0.37], brushed: 0.14,
        unlit: [0.040, 0.030, 0.032], tick: 1.0, floor0: [0.060, 0.030, 0.034], floor1: [0.020, 0.010, 0.014], vig: 0.62,
        grain: 0.12, glow: [0.95, 0.30, 0.12], glowK: 0.24, glowTrack: 1.0, numTop: [1.0, 0.97, 0.94], numBot: [0.86, 0.72, 0.66], numHalo: 0.34,
        label: [0.78, 0.62, 0.58], gear: [1.0, 0.96, 0.92], hair: 1.0, ribbon: 1.0,
    },
    MOTORSPORT: {
        acc: [0.24, 0.52, 1.0], acc2: [0.80, 0.18, 0.28], hot: [0.96, 0.10, 0.16], band: [0.31, 0.34, 0.41], brushed: 0.14,
        unlit: [0.026, 0.032, 0.050], tick: 1.0, floor0: [0.024, 0.034, 0.070], floor1: [0.008, 0.012, 0.028], vig: 0.62,
        grain: 0.12, glow: [0.20, 0.45, 1.0], glowK: 0.26, glowTrack: 1.0, numTop: [1.0, 1.0, 1.0], numBot: [0.70, 0.78, 0.96], numHalo: 0.36,
        label: [0.62, 0.70, 0.92], gear: [1.0, 1.0, 1.0], hair: 1.0, ribbon: 1.0,
    },
    EFFICIENCY: {
        acc: [0.12, 0.84, 0.70], acc2: [0.60, 0.96, 0.86], hot: [0.96, 0.62, 0.14], band: [0.30, 0.38, 0.38], brushed: 0.10,
        unlit: [0.022, 0.040, 0.040], tick: 0.85, floor0: [0.016, 0.044, 0.048], floor1: [0.006, 0.016, 0.020], vig: 0.55,
        grain: 0.09, glow: [0.10, 0.75, 0.65], glowK: 0.22, glowTrack: 0.9, numTop: [0.94, 1.0, 0.98], numBot: [0.62, 0.84, 0.80], numHalo: 0.28,
        label: [0.52, 0.72, 0.70], gear: [0.92, 1.0, 0.98], hair: 1.0, ribbon: 1.0,
    },
    STEALTH: {
        acc: [0.80, 0.50, 0.13], acc2: [0.80, 0.50, 0.13], hot: [0.80, 0.22, 0.10], band: [0.20, 0.20, 0.20], brushed: 0.0,
        unlit: [0.17, 0.105, 0.045], tick: 0.0, floor0: [0.003, 0.003, 0.004], floor1: [0.001, 0.001, 0.002], vig: 0.0,
        grain: 0.0, glow: [0.6, 0.35, 0.08], glowK: 0.0, glowTrack: 0.0, numTop: [0.66, 0.42, 0.12], numBot: [0.52, 0.32, 0.09], numHalo: 0.0,
        label: [0.42, 0.28, 0.10], gear: [0.62, 0.40, 0.12], hair: 0.0, ribbon: 0.0,
    },
};

const GEOM = {
    COMFORT: {
        tach: { c: [380, 362], r: [222, 222], n: 2, a0: 135, sweep: 270, band: 46, skew: 0, wave: [0, 1.6], segs: 0, trk: [22, 12], K: 7, numCap: 24, numOff: -42, numW: 0.2 },
        aux: { c: [1540, 358], r: [206, 206], n: 2, a0: -135, sweep: -270, band: 34, skew: 0, wave: [0, 1.6], segs: 0, trk: [14, 10], trk2: [-10, 10], K: 0, numCap: 0, numOff: 0, numW: 0 },
    },
    SPORT: {
        tach: { c: [392, 372], r: [204, 204], n: 4.4, a0: 135, sweep: 270, band: 40, skew: -0.14, wave: [0, 1.6], segs: 34, trk: [18, 13], K: 7, numCap: 22, numOff: -38, numW: 0.5 },
        aux: { c: [1546, 372], r: [180, 186], n: 4.4, a0: -135, sweep: -270, band: 30, skew: 0.07, wave: [0, 1.6], segs: 26, trk: [12, 9], trk2: [-10, 9], K: 0, numCap: 0, numOff: 0, numW: 0 },
    },
    MOTORSPORT: {
        tach: { c: [960, 664], r: [850, 494], n: 2.7, a0: -46, sweep: 92, band: 30, skew: 0, wave: [0, 1.6], segs: 46, trk: [10, 12], K: 7, numCap: 24, numOff: -44, numW: 0.5 },
        aux: { c: [1792, 506], r: [60, 60], n: 2, a0: -135, sweep: -270, band: 30, skew: 0, wave: [0, 1.6], segs: 0, trk: [11, 9], trk2: [-11, 9], K: 0, numCap: 0, numOff: 0, numW: 0 },
    },
    EFFICIENCY: {
        tach: { c: [380, 362], r: [226, 226], n: 2, a0: 150, sweep: 250, band: 30, skew: 0, wave: [34, 1.44], segs: 0, trk: [0, 6], K: 7, numCap: 21, numOff: -30, numW: 0 },
        aux: { c: [1536, 362], r: [210, 210], n: 2, a0: -150, sweep: -250, band: 26, skew: 0, wave: [-20, 1.44], segs: 0, trk: [9, 5], trk2: [-9, 5], K: 0, numCap: 0, numOff: 0, numW: 0 },
    },
    STEALTH: {
        tach: { c: [380, 362], r: [232, 232], n: 2, a0: 135, sweep: 270, band: 0, skew: 0, wave: [0, 1.6], segs: 0, trk: [0, 1.8], K: 0, numCap: 0, numOff: 0, numW: 0 },
        aux: { c: [1540, 358], r: [206, 206], n: 2, a0: -135, sweep: -270, band: 0, skew: 0, wave: [0, 1.6], segs: 0, trk: [5, 1.4], trk2: [-5, 1.4], K: 0, numCap: 0, numOff: 0, numW: 0 },
    },
};

// element positions per mode (centre x, y; sizes in px; weight w = outline px added to the glyphs)
const LAY = {
    COMFORT: {
        speed: { x: 960, y: 340, h: 200, w: 0.0 }, unit: { x: 960, y: 476, s: 0.80, a: 0.85 }, shelf: { x: 960, y: 514, hw: 190, a: 1.0 },
        gear: { x: 380, y: 372, cap: 120, w: 0.6, plate: 0, ph: 0 }, sel: { x: 380, y: 268, cap: 32 },
        mode: { x: 960, y: 190, s: 0.62, a: 0.9 }, chev: { x: 380, y: 212, size: 28 }, rpm: { x: 380, y: 478, s: 0.62, a: 0.75 },
        cool: { x: 1300, y: 318, cap: 40, w: 0.2 }, oil: { x: 1300, y: 408, cap: 40, w: 0.2 },
    },
    SPORT: {
        speed: { x: 960, y: 344, h: 206, w: 1.6 }, unit: { x: 960, y: 482, s: 0.80, a: 0.9 }, shelf: { x: 960, y: 520, hw: 200, a: 1.0 },
        gear: { x: 392, y: 380, cap: 142, w: 1.8, plate: 0.0, ph: 0 }, sel: { x: 392, y: 270, cap: 32 },
        mode: { x: 960, y: 190, s: 0.62, a: 0.95 }, chev: { x: 392, y: 224, size: 32 }, rpm: { x: 392, y: 488, s: 0.62, a: 0.8 },
        cool: { x: 1300, y: 318, cap: 40, w: 0.8 }, oil: { x: 1300, y: 408, cap: 40, w: 0.8 },
    },
    MOTORSPORT: {
        speed: { x: 960, y: 380, h: 200, w: 2.4 }, unit: { x: 960, y: 520, s: 0.80, a: 0.9 }, shelf: { x: 960, y: 556, hw: 200, a: 1.0 },
        gear: { x: 584, y: 442, cap: 200, w: 2.2, plate: 0.0, ph: 0 }, sel: { x: 584, y: 310, cap: 36 },
        mode: { x: 960, y: 256, s: 0.62, a: 0.95 }, chev: { x: 584, y: 262, size: 34 }, rpm: { x: 584, y: 592, s: 0.62, a: 0.8 },
        cool: { x: 1790, y: 318, cap: 32, w: 1.0 }, oil: { x: 1790, y: 402, cap: 32, w: 1.0 },
    },
    EFFICIENCY: {
        speed: { x: 960, y: 340, h: 200, w: -0.8 }, unit: { x: 960, y: 476, s: 0.80, a: 0.8 }, shelf: { x: 960, y: 514, hw: 160, a: 0.8 },
        gear: { x: 380, y: 372, cap: 112, w: -0.4, plate: 0, ph: 0 }, sel: { x: 380, y: 276, cap: 30 },
        mode: { x: 960, y: 190, s: 0.62, a: 0.9 }, chev: { x: 380, y: 238, size: 26 }, rpm: { x: 380, y: 474, s: 0.62, a: 0.7 },
        cool: { x: 1300, y: 318, cap: 40, w: 0.0 }, oil: { x: 1300, y: 408, cap: 40, w: 0.0 },
    },
    STEALTH: {
        speed: { x: 960, y: 340, h: 180, w: -1.0 }, unit: { x: 960, y: 462, s: 0.70, a: 0.5 }, shelf: { x: 960, y: 500, hw: 120, a: 0.0 },
        gear: { x: 380, y: 372, cap: 84, w: -0.6, plate: 0, ph: 0 }, sel: { x: 380, y: 300, cap: 26 },
        mode: { x: 960, y: 190, s: 0.56, a: 0.6 }, chev: { x: 380, y: 232, size: 22 }, rpm: { x: 380, y: 450, s: 0.55, a: 0.0 },
        cool: { x: 1300, y: 318, cap: 34, w: -0.4 }, oil: { x: 1300, y: 408, cap: 34, w: -0.4 },
    },
};

const ACCENTS = {
    blue: [0.36, 0.68, 1.0], red: [0.95, 0.22, 0.24], orange: [1.0, 0.50, 0.14], amber: [1.0, 0.70, 0.16], green: [0.30, 0.86, 0.46],
    teal: [0.12, 0.84, 0.70], violet: [0.66, 0.46, 1.0], white: [0.92, 0.94, 0.98],
};

function look(mode, cfg) {
    let base = mode;
    let pal = PAL[mode];
    if (mode === 'INDIVIDUAL') {
        base = GEOM[cfg.indBase] ? cfg.indBase : 'COMFORT';
        pal = JSON.parse(JSON.stringify(PAL[base]));
        const a = ACCENTS[cfg.indAccent] || ACCENTS.violet;
        pal.acc = a.slice(); pal.glow = a.map((v) => v * 0.9); pal.acc2 = a.map((v) => mix(v, 1, 0.55));
    }
    return { mode: mode, base: base, pal: pal, tach: GEOM[base].tach, aux: GEOM[base].aux, lay: LAY[base] };
}

// ------------------------------------------------------------------------------------------------ small helpers
/** A tree of numbers / arrays / objects blended: discrete keys (segs, K) switch at the middle of the morph. */
const DISCRETE = { segs: 1, K: 1 };
function lerpTree(a, b, t, key) {
    if (typeof a === 'number' && typeof b === 'number') {
        if (DISCRETE[key]) return t < 0.5 ? a : b;
        return mix(a, b, t);
    }
    if (Array.isArray(a)) return a.map((v, i) => lerpTree(v, b[i], t, key));
    if (a && typeof a === 'object') {
        const o = {};
        Object.keys(a).forEach((k) => { o[k] = lerpTree(a[k], b[k], t, k); });
        return o;
    }
    return b;
}
function stagger(t, lo, hi) { return ease(clamp((t - lo) / (hi - lo), 0, 1)); }

const GLYPH = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, P: 10, R: 11, N: 12, D: 13, M: 14, S: 15, E: 16, '-': 17 };
const DIGIT_H = 145;               // digit height in texels in the atlas (Inter Display digits at 200 px)
const EM_PER_CAP = 200 / DIGIT_H;  // em size (texels) per texel of digit height

/** Glyph indices and x offsets for a short string, centred on 0: { g: [i, i, i] (-1 = none), o: [x, x, x] } at cap height capH px. */
function layoutText(str, capH, meta) {
    const pxEm = capH * EM_PER_CAP;
    const chars = String(str).split('').slice(0, 3);
    const adv = chars.map((c) => {
        const m = meta.glyphs[c];
        return (m ? m.adv : 0.6) * pxEm;
    });
    const total = adv.reduce((a, b) => a + b, 0);
    const g = [-1, -1, -1], o = [0, 0, 0];
    let x = -total / 2;
    chars.forEach((c, i) => {
        g[i] = GLYPH[c] === undefined ? -1 : GLYPH[c];
        o[i] = x + adv[i] / 2;
        x += adv[i];
    });
    return { g: g, o: o, width: total };
}

// ------------------------------------------------------------------------------------------------ drive mode mapping
// FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience, names or wire numbers (cauliflowermossgrape live_data):
// 1 Sport, 2 Sport plus, 3 Sport individual, 4 Comfort, 5 Comfort plus, 6 Comfort individual, 7 Eco pro, 8 Eco pro plus,
// 9 Eco pro individual, 10 Adaptive; names SPORT_DYNAMIC, SPORT_EXPERT, ECO_PRO_EFFICIENT.
const DRIVE_MODES = {
    1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'MOTORSPORT', SPORT_EXPERT: 'MOTORSPORT', 3: 'INDIVIDUAL',
    4: 'COMFORT', 5: 'COMFORT', 6: 'INDIVIDUAL', 7: 'EFFICIENCY', ECO_PRO_EFFICIENT: 'EFFICIENCY', 8: 'EFFICIENCY', 9: 'INDIVIDUAL', 10: 'COMFORT',
};
/** The Neskuchno mode for a drive-mode value from the car, or null when it is not one we know (then the manual mode is used). */
function modeFromDrive(raw) {
    if (raw === null || raw === undefined) return null;
    const m = DRIVE_MODES[raw];
    return m || null;
}

/** The oil-temperature based redline: cold = lerp(4000, ceil, smooth((oil-35)/50)); hot = ceil - 1300 * clamp((oil-112)/33);
 *  the lower of the two, rounded to 50 rpm. Returns { rpm, reason: 'none' | 'cold' | 'hot' }. oil null -> the ceiling, 'none'. */
function predictRedline(oil, ceil) {
    if (!isNum(oil)) return { rpm: ceil, reason: 'none' };
    const cold = mix(4000, ceil, sstep(0, 1, (oil - 35) / 50));
    const hot = ceil - 1300 * clamp((oil - 112) / 33, 0, 1);
    const v = Math.min(cold, hot, ceil);
    const rounded = Math.round(v / 50) * 50;
    const reason = rounded >= ceil - 25 ? 'none' : (cold <= hot ? 'cold' : 'hot');
    return { rpm: clamp(rounded, 0, ceil), reason: reason };
}

// ------------------------------------------------------------------------------------------------ the model
const DEFAULTS = {
    rpmMax: 7000, ceiling: 6500, shiftBefore: 400, speedMax: 260, brightness: 100, dayNight: 'auto', nightLevel: 0.62,
    modeSource: 'auto', manualMode: 'COMFORT', indBase: 'COMFORT', indAccent: 'violet', nightStealth: false, predictive: true,
};
const MORPH_MS = 1100;
const STARTUP_MS = 2600;
const FACTORY = { // factory zone constants the layers rely on (shared/visible.js has the full set)
    bottom: 652,
};

class NskModel {
    constructor(meta, config) {
        this.meta = meta;
        this.cfg = Object.assign({}, DEFAULTS, config || {});
        this.clock = 0;
        this.mode = 'COMFORT';
        this.look = look('COMFORT', this.cfg);
        this.from = null;               // the look a morph started from
        this.to = this.look;
        this.morphT = 1;
        this.rpmDisp = 0;
        this.in = { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null };
        this.dayLevel = 1;
        this.shiftPhase = 0;
        this.startup = { on: false, t: 0, sweep: false };
        this.reveal = 0;
        this.revealTarget = 1;
        this.view = {};
        this._pickMode(true);
    }

    configure(config) {
        this.cfg = Object.assign({}, this.cfg, config || {});
        this._pickMode(false);
    }

    /** The mode to show now: the car's drive mode (modeSource auto, when we know it), STEALTH at night if asked, else manual. */
    chosenMode() {
        const c = this.cfg;
        let m = c.manualMode;
        if (c.modeSource === 'auto') {
            const d = modeFromDrive(this.in.driveMode);
            if (d) m = d;
        }
        if (c.nightStealth && c.modeSource === 'auto' && this._night()) m = 'STEALTH';
        return MODES.indexOf(m) >= 0 ? m : 'COMFORT';
    }

    _night() {
        const c = this.cfg;
        if (c.dayNight === 'night') return true;
        if (c.dayNight === 'day') return false;
        return this.in.dayNight === 2;
    }

    _pickMode(first) {
        const m = this.chosenMode();
        const l = look(m, this.cfg);
        if (first) { this.mode = m; this.look = l; this.to = l; this.from = null; this.morphT = 1; return; }
        if (m !== this.mode || (m === 'INDIVIDUAL' && JSON.stringify(l.pal.acc) !== JSON.stringify(this.to.pal.acc))
            || (m === 'INDIVIDUAL' && l.tach !== this.to.tach)) {
            this.from = this.look;      // from wherever the blend is now
            this.to = l;
            this.mode = m;
            this.morphT = 0;
        }
    }

    /** Begin the start-up animation. sweep: also sweep the needle (only ever at a standstill, decided by the engine). */
    startupStart(sweep) {
        this.startup = { on: true, t: 0, sweep: !!sweep };
        this.reveal = 0;
    }
    startupActive() { return this.startup.on; }

    /** Advance by dt ms with the latest signals. */
    step(dtMs, input) {
        const dt = clamp(dtMs, 0, 250);
        this.clock = (this.clock + dt / 1000) % 600;
        this.in = Object.assign({}, this.in, input || {});
        this._pickMode(false);
        // morph
        if (this.morphT < 1) {
            this.morphT = Math.min(1, this.morphT + dt / MORPH_MS);
            if (this.morphT >= 1) { this.look = this.to; this.from = null; }
        }
        // day / night
        const target = this._night() ? this.cfg.nightLevel : 1;
        this.dayLevel += (target - this.dayLevel) * (1 - Math.exp(-dt / 700));
        // start-up
        if (this.startup.on) {
            this.startup.t += dt / STARTUP_MS;
            this.reveal = clamp(this.startup.t / 0.42, 0, 1);
            if (this.startup.t >= 1) { this.startup.on = false; this.reveal = 1; }
        } else {
            this.reveal = Math.min(1, this.reveal + dt / 500);
        }
        // needle: exponential approach, 60 ms (the only smoothing in the model)
        const rpmShown = this._rpmTarget();
        const a = 1 - Math.exp(-dt / 60);
        this.rpmDisp += (rpmShown - this.rpmDisp) * (this.startup.on && this.startup.sweep ? 1 : a);
        this.rpmDisp = clamp(this.rpmDisp, 0, this.cfg.rpmMax);
        this.shiftPhase = (this.shiftPhase + dt / 1000 * 6) % 1;
        this.view = this._view();
    }

    _rpmTarget() {
        const s = this.startup;
        if (s.on && s.sweep) {
            // 0 -> 92 % -> 0 between 38 % and 92 % of the animation: a sweep that leaves the rpm needle on the real value
            const k = clamp((s.t - 0.38) / 0.54, 0, 1);
            const up = k < 0.5 ? ease(k * 2) : ease(2 - k * 2);
            return up * this.cfg.rpmMax * 0.92;
        }
        return isNum(this.in.rpm) ? clamp(this.in.rpm, 0, this.cfg.rpmMax) : 0;
    }

    /** The blended look for this frame. */
    _blend() {
        if (!this.from || this.morphT >= 1) return this.to;
        const t = this.morphT;
        const f = this.from, o = this.to;
        const out = { mode: o.mode };
        out.tach = lerpTree(f.tach, o.tach, stagger(t, 0.0, 0.78));
        out.aux = lerpTree(f.aux, o.aux, stagger(t, 0.14, 0.92));
        out.lay = lerpTree(f.lay, o.lay, stagger(t, 0.20, 1.0));
        out.pal = lerpTree(f.pal, o.pal, stagger(t, 0.05, 0.85));
        out.fade = 1;
        // MOTORSPORT's arch and temperature column sit where the other modes keep the gear bracket's surroundings: moving between
        // them would sweep paint through BMW's gear bracket (test/zones.test.js caught it). So these three layers do not travel:
        // the old geometry dissolves where it is, the new one appears where it belongs. Every drawn state is zone-clean.
        if (f.base === 'MOTORSPORT' || o.base === 'MOTORSPORT') {
            const src = t < 0.5 ? f : o;
            out.tach = src.tach;
            out.aux = src.aux;
            out.lay = Object.assign({}, out.lay, { cool: src.lay.cool, oil: src.lay.oil });
            out.fade = sstep(0, 0.75, Math.abs(2 * t - 1));
        }
        return out;
    }

    _view() {
        const c = this.cfg, i = this.in;
        const L = this._blend();
        const rpmOk = isNum(i.rpm);
        const speedOk = isNum(i.speed);
        const redl = c.predictive ? predictRedline(i.oil, c.ceiling) : { rpm: c.ceiling, reason: 'none' };
        const rpm = this.rpmDisp;
        const gearOk = i.stage !== null && i.stage !== undefined;
        // shift cue: near the (predicted) redline, in a forward gear, with a valid rpm
        const shiftAt = redl.rpm - c.shiftBefore;
        let shift = 0;
        if (rpmOk && isNum(i.gear) && i.gear >= 1 && i.stage === 'D' && i.rpm >= shiftAt) {
            shift = i.rpm >= redl.rpm - 150 ? (this.shiftPhase < 0.5 ? 1 : 0.25) : 0.8;
        }
        const tint = rpmOk ? sstep(redl.rpm - 700, redl.rpm, i.rpm) : 0;
        return {
            L: L, redl: redl, rpm: rpm, rpmOk: rpmOk, speedOk: speedOk, gearOk: gearOk, shift: shift, tint: tint,
            speedInt: speedOk ? clamp(Math.round(i.speed), 0, 399) : null,
            coolOk: isNum(i.coolant), oilOk: isNum(i.oil),
        };
    }

    // -------------------------------------------------------------------------------------------- layers
    /** The layer rectangles. bg stops at y 652 (the bottom strip is never painted). */
    rect(layer) {
        const L = this.view.L || this.to;
        const box = (g) => this._bbox(g);
        switch (layer) {
        case 'bg': return [0, 0, 1920, FACTORY.bottom];
        case 'dial_l': return this._rectOf(this.from ? [this.from.tach, this.to.tach] : [L.tach]);
        case 'dial_r': return this._rectOf(this.from ? [this.from.aux, this.to.aux] : [L.aux]);
        case 'read': return [560, 150, 800, 440];
        case 'gear': return [100, 130, 600, 500];
        case 'temps': return [1180, 250, 740, 250];
        default: return box(L.tach);
        }
    }

    _bbox(g) {
        // the band's outer extent: sample the curve (the same superellipse the shader uses)
        const pts = [];
        const n = 96;
        const pad = g.band + 40 + (g.numCap ? 0 : 0) + Math.abs(g.wave[0]) + 24;
        for (let k = 0; k <= n; k++) {
            const a = (g.a0 + g.sweep * k / n) * DEG;
            const e = Math.pow(Math.pow(Math.abs(Math.sin(a)) / g.r[0] + 1e-5, g.n) + Math.pow(Math.abs(Math.cos(a)) / g.r[1] + 1e-5, g.n), -1 / g.n) + g.wave[0] * Math.sin(Math.abs(g.sweep) * DEG * k / n * g.wave[1]);
            const qx = e * Math.sin(a), qy = -e * Math.cos(a);
            pts.push([g.c[0] + qx - g.skew * qy, g.c[1] + qy]);
        }
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const x0 = Math.max(0, Math.floor(Math.min.apply(null, xs) - pad)), x1 = Math.min(1920, Math.ceil(Math.max.apply(null, xs) + pad));
        const y0 = Math.max(0, Math.floor(Math.min.apply(null, ys) - pad)), y1 = Math.min(FACTORY.bottom, Math.ceil(Math.max.apply(null, ys) + pad));
        return [x0, y0, x1 - x0, y1 - y0];
    }

    _rectOf(gs) {
        const rs = gs.map((g) => this._bbox(g));
        const x0 = Math.min.apply(null, rs.map((r) => r[0])), y0 = Math.min.apply(null, rs.map((r) => r[1]));
        const x1 = Math.max.apply(null, rs.map((r) => r[0] + r[2])), y1 = Math.max.apply(null, rs.map((r) => r[1] + r[3]));
        return [x0, y0, x1 - x0, y1 - y0];
    }

    /** Uniforms for one layer (only the names its shader declares are sent by the engine). */
    uniforms(layer) {
        const V = this.view;
        if (!V || !V.L) return {};
        const P = V.L.pal;
        const lay = V.L.lay;
        const u = {};
        const rect = this.rect(layer);
        u.u_box = rect;
        // u_t.x is not used by any shader (it was a clock): it is sent as 0 so it never costs a message (the shift pulse runs on the CPU)
        const swapped = layer === 'dial_l' || layer === 'dial_r' || layer === 'temps';
        u.u_t = [0, this.reveal, clamp(this.dayLevel * (this.cfg.brightness / 100), 0.2, 1), swapped && isNum(V.L.fade) ? V.L.fade : 1];
        const rgba = (c, a) => [c[0], c[1], c[2], a];
        if (layer === 'bg') {
            u.u_c0 = rgba(P.floor0, P.vig);
            u.u_c1 = rgba(P.floor1, P.grain);
            u.u_c2 = rgba(P.glow, P.glowK);
            u.u_h = [lay.speed.x, lay.speed.y, 430, P.hair];
            const sc = this.startup.on ? clamp(this.startup.t / 0.5, 0, 1) : 1;
            u.u_w = [sc * 2100 - 90, this.startup.on && sc < 1 ? 0.26 * (1 - sc * 0.5) : 0, 0, 0];
        } else if (layer === 'dial_l' || layer === 'dial_r') {
            const aux = layer === 'dial_r';
            const g = aux ? V.L.aux : V.L.tach;
            const maxR = this.cfg.rpmMax;
            u.u_g0 = [g.c[0], g.c[1], g.r[0], g.r[1]];
            u.u_g1 = [g.n, g.a0 * DEG, g.sweep * DEG, g.band];
            u.u_g2 = [g.skew, g.wave[0], g.wave[1], g.segs];
            const hot = P.hot;
            u.u_c0 = rgba(P.acc, P.glowTrack * 0.9);
            u.u_c1 = rgba(hot, 0);
            u.u_c2 = rgba(P.band, P.brushed);
            u.u_c3 = rgba(P.unlit, P.tick);
            u.u_c4 = rgba(P.acc2, 0);
            if (!aux) {
                const fill = V.rpmOk || (this.startup.on && this.startup.sweep) ? clamp(V.rpm / maxR, 0, 1) : 0;
                const ceilT = this.cfg.ceiling / maxR;
                const predT = V.redl.rpm / maxR;
                u.u_k0 = [g.trk[0], g.trk[1], fill, V.rpmOk || this.startup.on ? 1 : 0];
                u.u_k1 = [0, 0, 0, 0];
                u.u_m = [predT, ceilT, V.shift, V.tint];
                u.u_z = [2, 0, 0, 0];
                u.u_n = [g.K, g.numCap, g.numOff, g.numW];
            } else {
                // coolant 40..130 C on the outer track, oil 40..150 C on the inner one
                const fc = V.coolOk ? clamp((this.in.coolant - 40) / 90, 0, 1) : 0;
                const fo = V.oilOk ? clamp((this.in.oil - 40) / 110, 0, 1) : 0;
                u.u_k0 = [g.trk[0], g.trk[1], fc, V.coolOk ? 1 : 0];
                u.u_k1 = [g.trk2[0], g.trk2[1], fo, V.oilOk ? 1 : 0];
                u.u_m = [2, (115 - 40) / 90, 0, 0];
                u.u_z = [(125 - 40) / 110, 0, 0, 0];
                u.u_n = [0, 0, 0, 0];
            }
        } else if (layer === 'read') {
            const sp = lay.speed;
            const txt = V.speedInt === null ? '--' : String(V.speedInt);
            const ly = layoutText(txt, sp.h, this.meta);
            u.u_ls = [sp.x, sp.y, sp.h, V.speedOk ? sp.w : sp.w - 3.0];
            u.u_sd = [ly.g[0], ly.g[1], ly.g[2], V.speedOk ? 1 : 0];
            u.u_so = [ly.o[0], ly.o[1], ly.o[2], 0];
            const frac = V.speedOk ? clamp(this.in.speed / this.cfg.speedMax, 0, 1) : 0;
            u.u_rb = [lay.shelf.x, lay.shelf.y, lay.shelf.hw, frac];
            u.u_ul = [lay.unit.x, lay.unit.y, lay.unit.s, lay.unit.a];
            const ms = this.meta.sprites[this.mode] || this.meta.sprites.COMFORT;
            u.u_ml = [ms.x, ms.y, ms.w, ms.h];
            u.u_mp = [lay.mode.x, lay.mode.y, lay.mode.s, lay.mode.a];
            u.u_c0 = rgba(P.numTop, P.numHalo);
            u.u_c1 = rgba(P.numBot, 0);
            u.u_c2 = rgba(P.acc, lay.shelf.a * P.ribbon);
            u.u_c3 = rgba(P.label, 0);
        } else if (layer === 'gear') {
            const g = lay.gear;
            const i = this.in;
            let gl = -1, sl = -1;
            if (V.gearOk) {
                if (i.stage === 'P') gl = GLYPH.P; else if (i.stage === 'R') gl = GLYPH.R; else if (i.stage === 'N') gl = GLYPH.N;
                else if (i.stage === 'D') {
                    gl = isNum(i.gear) && i.gear >= 1 && i.gear <= 9 ? i.gear : GLYPH.D;
                    sl = i.program === 'M' ? GLYPH.M : i.program === 'S' ? GLYPH.S : GLYPH.D;
                }
            } else gl = GLYPH['-'];
            u.u_gd = [gl, g.x, g.y, g.cap];
            u.u_sl = [sl, lay.sel.x, lay.sel.y, lay.sel.cap];
            u.u_ch = [lay.chev.x, lay.chev.y, lay.chev.size, V.shift];
            u.u_gw = [g.w, V.gearOk ? 1 : 0, g.plate, g.ph];
            u.u_rp = [lay.rpm.x, lay.rpm.y, lay.rpm.s, lay.rpm.a];
            u.u_c0 = rgba(P.gear, P.numHalo);
            u.u_c1 = rgba(P.acc, 0);
            u.u_c2 = rgba(P.label, 0);
            u.u_c3 = rgba(V.shift > 0.9 ? P.hot : [1.0, 0.72, 0.18], 0);
        } else if (layer === 'temps') {
            const a = lay.cool, b = lay.oil;
            const ta = layoutText(V.coolOk ? String(clamp(Math.round(this.in.coolant), -40, 215)) : '--', a.cap, this.meta);
            const tb = layoutText(V.oilOk ? String(clamp(Math.round(this.in.oil), -40, 215)) : '--', b.cap, this.meta);
            u.u_ta = [a.x, a.y, a.cap, V.coolOk ? a.w : a.w - 1.2];
            u.u_tb = [b.x, b.y, b.cap, V.oilOk ? b.w : b.w - 1.2];
            u.u_da = [ta.g[0], ta.g[1], ta.g[2], V.coolOk ? 1 : 0];
            u.u_db = [tb.g[0], tb.g[1], tb.g[2], V.oilOk ? 1 : 0];
            u.u_oa = [ta.o[0], ta.o[1], ta.o[2], ta.width / 2 + 18];
            u.u_ob = [tb.o[0], tb.o[1], tb.o[2], tb.width / 2 + 18];
            u.u_c0 = rgba(P.acc, 1.0);
            u.u_c1 = rgba(P.acc2, 0);
            u.u_c2 = rgba(P.numTop, P.hair > 0 ? 0.85 : 0.5);
            u.u_c3 = rgba(P.label, 0);
        }
        return u;
    }
}

module.exports = {
    NskModel, MODES, DEFAULTS, MORPH_MS, STARTUP_MS, GEOM, LAY, PAL, ACCENTS,
    modeFromDrive, predictRedline, layoutText, lerpTree, look, GLYPH,
};
