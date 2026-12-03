'use strict';
/**
 * nsk_model.js - the pure model of Neskuchno: what to draw for a set of car signals. No I/O, no timers, no clock of its
 * own: the engine (nsk_engine.js) and the offline preview (tools/make_preview.js) both call it, so the previews are
 * rendered from the same numbers the car would get.
 *
 *   const m = new NskModel(atlasMeta, config);
 *   m.step(dtMs, input);                      // input: the car's signals, null = not valid (see below)
 *   m.uniforms('dial_l')  ->  { u_k0: [..], ... }       // per layer, what the shader declares
 *   m.rect('dial_l')      ->  [x, y, w, h]
 *
 * input = { rpm, speed, coolant, oil (numbers or null), stage ('P'|'R'|'N'|'D'|null), gear (-1..9|null), program
 *           ('D'|'S'|'M'), driveMode (raw wire number / name or null), dayNight (1 day, 2 night, or null), boost, torque, gearbox (0.8.0),
 *           and the info block's }
 *
 * The look is a port of the APEX web prototype (src/engine/geometry.ts, track.ts, src/theme/tokens.ts): a gauge is a ribbon,
 * a centre line of 71 points (one per 100 rpm; here 16 knots of a spline) with a dark channel, a lit part, three tapered
 * metal plates, ticks and numerals. Three looks since 0.7.0 (comfort, sport, m) differ in the line and a table of
 * style numbers; changing the mode morphs knots (with a stagger along the line), style numbers, colours and layout.
 *
 * Rules that matter for safety (docs/SAFETY.md):
 *   - the speed numeral is the car's speed rounded to a whole km/h. No scaling, offset or smoothing. Only the needle /
 *     bar (rpm) is smoothed, and with a time constant of 60 ms.
 *   - a signal that is null (missing or stale, judged by nsk_signals.js) is shown as dashes / a dim, empty track. The
 *     model never keeps a last value to show it as live.
 *   - the predicted redline is computed only from a valid oil temperature; without it only the nominal ceiling is shown.
 *   - nothing the model draws sits in a factory zone (shared/visible.js, checked by test/layout.test.js; the dial shader
 *     also cuts its paint out of the zone windows).
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */
const { Warmup } = require('./nsk_warmup');       // 0.8.0: the warm-up and turbo cool-down line (pure, like this model)

// 0.7.0 (the owner, Dec 3 2026): three looks only. COMFORT for the car's Comfort, Individual, Eco Pro and Adaptive, SPORT for Sport and Sport+,
// M by hand; MOTORSPORT, STEALTH and INDIVIDUAL (with its accents) are gone. The car's own drive mode is shown on every look (drive label).
const MODES = ['COMFORT', 'SPORT', 'M'];
const isNum = (v) => typeof v === 'number' && isFinite(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------------------------------------ colours (tokens.ts)
const hex = (h) => { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mixC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const scaleC = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const WHITE = [1, 1, 1];

// accent, accent2, accent3, zoneA..C, bg0, bg1, plate, plateHi, ink, inkDim, label, sync (ambient pull), dim (lit factor)
const THEMES = {
    // COMFORT since 0.4.0 (the owner's pick, Dec 2 2026): the look of BMW's M cars' cluster (F95 X5 M, iDrive 7): black, thin white scales, white numerals,
    // red needles, a red end of the rev scale, shift lights at the top. Colours only; no BMW logo or M stripes are drawn.
    COMFORT: { accent: '#ff3b30', accent2: '#ffffff', accent3: '#ff8a3d', zoneA: '#f2f2f2', zoneB: '#ff3b2f', zoneC: '#e3241b', bg0: '#0d0d10', bg1: '#000000', plate: '#17171b', plateHi: '#2a2a30', ink: '#f4f4f4', inkDim: '#a9a9ae', label: '#8d8d93', sync: 0, dim: 1 },
    // SPORT since 0.4.0: MOTORSPORT's layout (the arch, the big gear, the speed bar) in harder colours: a black-red floor, electric blue, violet, red
    SPORT: { accent: '#ff1f2d', accent2: '#ffffff', accent3: '#ff5a1f', zoneA: '#1f7bff', zoneB: '#7a2cff', zoneC: '#ff1f2d', bg0: '#1a0609', bg1: '#030102', plate: '#1c0d12', plateHi: '#3a1621', ink: '#ffffff', inkDim: '#c7b3b8', label: '#b07f88', sync: 0, dim: 1 },
    // M since 0.5.0 (the owner's pick, Dec 2 2026): the M cars' own layout (F90 M5, F92 M8): black, two rev counters with a white rim and a red fill,
    // a big gear over the speed. The rim is the ribbons' plate colour (light here); the info block's cards keep a dark colour of their own (card)
    M: { accent: '#ff2a1f', accent2: '#ffffff', accent3: '#ff8a1a', zoneA: '#c0211a', zoneB: '#ff3b24', zoneC: '#ff1a12', bg0: '#0b0b0e', bg1: '#000000', plate: '#3a3a40', plateHi: '#d6d7dc', card: '#1b1b20', ink: '#ffffff', inkDim: '#b4b4ba', label: '#8e8e95', sync: 0, dim: 1 },
};
const AMBIENT = hex('#7fb2ff');   // the prototype's default ambient colour; the accents are pulled towards it by `sync`

/** resolveTheme of the prototype, day state (night is the shader's brightness plus the background factor): colours as 0..1 triples. */
function theme(mode, cfg) {
    const T = THEMES[mode];
    const c = {};
    Object.keys(T).forEach((k) => { c[k] = typeof T[k] === 'string' ? hex(T[k]) : T[k]; });
    const sync = T.sync;
    if (sync > 0) {
        c.accent = mixC(c.accent, AMBIENT, sync);
        c.accent3 = mixC(c.accent3, mixC(AMBIENT, WHITE, 0.45), sync);
        if (mode === 'COMFORT') { c.zoneA = c.accent.slice(); c.zoneB = c.accent3.slice(); }
        if (mode === 'SPORT') c.zoneA = mixC(c.zoneA, AMBIENT, sync * 0.5);
    }
    const dim = T.dim;
    ['accent', 'accent2', 'accent3', 'zoneA', 'zoneB', 'zoneC', 'ink', 'inkDim', 'label'].forEach((k) => { c[k] = scaleC(c[k], dim); });
    c.ambient = AMBIENT.slice();
    c.spot = mode === 'COMFORT' || mode === 'M' ? 0.25 : mode === 'SPORT' ? 1.6 : 1;
    const D = designOf(cfg);
    if (D.labelLift) { c.label = mixC(c.label, c.ink, D.labelLift); c.inkDim = mixC(c.inkDim, c.ink, D.labelLift * 0.7); }
    if (D.plate !== 1) c.plateHi = scaleC(c.plateHi, D.plate);
    c.card = T.card ? scaleC(c.card, D.plate) : c.plateHi.slice();       // the info block's cards: the plates' colour unless the theme has its own
    return c;
}

// ------------------------------------------------------------------------------------------------ geometry (geometry.ts)
// A centre line is a function of idx (0..70, one step per 100 rpm) returning a point on the 1920x720 panel. The shader gets
// 12 knots of it (idx = k * 70 / 11; 0.2.0 had 16, 0.2.1 has fewer to make the shader cheaper) and draws a Catmull-Rom spline through them.
const NK = 12;
const KS = 70 / (NK - 1);
const CENTER = [960, 372];
const sgnPow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const rad = (d) => d * Math.PI / 180;

function superArc(cx, cy, rx, ry, n, a0, a1, skew, mirror) {
    return (idx) => {
        const t = idx / 70, a = rad(mix(a0, a1, t));
        let x = cx + rx * sgnPow(Math.sin(a), 2 / n);
        const y = cy - ry * sgnPow(Math.cos(a), 2 / n);
        x += (mirror ? 1 : -1) * (cy - y) * skew;
        return [x, y];
    };
}
/** Points evenly spaced by arc length along a polyline. */
function polyFn(v) {
    const seg = []; let total = 0;
    for (let i = 1; i < v.length; i++) { const d = Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]); seg.push(d); total += d; }
    return (idx) => {
        let d = clamp(idx / 70, 0, 1) * total, k = 0;
        while (k < seg.length - 1 && d > seg[k]) { d -= seg[k]; k++; }
        const f = seg[k] > 0 ? d / seg[k] : 0;
        return [mix(v[k][0], v[k + 1][0], f), mix(v[k][1], v[k + 1][1], f)];
    };
}
const knotsOf = (fn) => { const k = []; for (let i = 0; i < NK; i++) k.push(fn(i * KS)); return k; };
/** The same line with its steps spread evenly along its length (0.6.0): a superellipse's angle crowds the steps in its corners and spreads them
 *  on its sides (the owner: 80 to 120 far apart, 160 to 240 crowded), so the ticks and numerals of a scale drawn on it were not proportional. */
const even = (fn) => { const pts = []; for (let i = 0; i <= 280; i++) pts.push(fn(i / 4)); return polyFn(pts); };
const flat = (k) => { const o = []; k.forEach((p) => { o.push(p[0], p[1]); }); return o; };

// COMFORT (0.4.0): two C-shaped scales like an M car's cluster: the speedometer on the left (0 at its lower end, the top end reaching towards
// the middle) and the rev counter on the right, its mirror image
// 0.7.0 (the owner: too much room above, below and at the sides): 13 % larger, reaching nearer the panel's edges and BMW's strip
const MCL_L = () => superArc(474, 360, 348, 255, 3.2, 192, 386, 0.05, false);
const MCL_R = () => superArc(1446, 360, 348, 255, 3.2, 168, -26, 0.05, true);
// MOTORSPORT's arch and speed bar; SPORT has them too (0.4.0)
const MOTOR_ARCH = () => (idx) => { const t = idx / 70; return [300 + t * 1320, 112 + MOTOR_DY + 20 * Math.sin(Math.PI * t)]; };
const MOTOR_BAR = () => polyFn([[1800, 620], [1800, 304]]);      // shortened: the top of the prototype's bar is in the right-edge lamps' place
const MOTOR_DY = 80;   // the arch of MOTORSPORT sits 80 px lower than in the prototype: its plates would be in the top cowl
// M (0.5.0, 0.6.0): the M cars' two rev counters, mirror images either side of the middle, measured on a photo of an F92 M8 cluster (the
// owner's design package), in panel px of the left one: its white rim, the outer and the inner edge of its glass band. Each is a branch of a
// hyperbola, x = a + b d + c (sqrt(d^2 + r^2) - r), d = y - e: nearly straight below, bending in towards the middle above and never the other
// way (a curve through hand-picked points wobbled: 0.5.0's first try), fitted within 0.9, 0.9 and 0.4 px rms. The band runs from y 546 (0 rpm)
// up to 45 (the M8's 8000, here rpmMax) and is 42 px wide at its top, 65 at its bend and 46 at its foot: a boomerang. The M8 spaces its
// thousands evenly along the rim, and so does M_F. Since 0.6.0 the mside layer draws all of it (shaders/mside.glsl); the ribbons only carry
// the morph into M and out of it (their line is the middle of the band), fading as the mside layer comes up.
// 0.7.0 (the owner): all of M sits M_DY lower than measured, about 1 cm on the panel (6.6 px a mm): the top was too high under the hood.
const M_DY = 66;
const M_SIDE = {
    rim: [484.705, -0.221, 0.671, 72.434, 251.059 + M_DY], out: [495.472, -0.2, 0.607, 60.254, 255.149 + M_DY], inn: [560.19, -0.175, 0.504, 63.171, 253.643 + M_DY],
    yT: 45 + M_DY, yB: 546 + M_DY,
    // the side screens: the top-outer corner (x, y), the top edge's slope (rising towards the middle), the bottom; the inner side follows the rim
    screen: { x: 120, y: 152 + M_DY, slope: -0.2, bottom: 560 + M_DY },
    num: { cap: 34, gap: 26, top: 8, w: 72 },   // the rev counters' numerals (text layers): cap height, px from the band's inner edge (an even top, 8: top, clear of the cowl), slot width
    // the left screen's two bars (coolant 70..130 degC, oil 50..150 degC, the M8's scales; red from COOLANT_HOT / OIL_HOT): left x, y, width
    bars: [{ x: 172, y: 240 + M_DY, w: 268, lo: 70, hi: 130 }, { x: 172, y: 356 + M_DY, w: 268, lo: 50, hi: 150 }],
};
const hyp = (k, y) => { const d = y - k[4]; return k[0] + k[1] * d + k[2] * (Math.sqrt(d * d + k[3] * k[3]) - k[3]); };
const hypSlope = (k, y) => { const d = y - k[4]; return k[1] + k[2] * d / Math.sqrt(d * d + k[3] * k[3]); };
/** The rpm fraction along the rim, f = k0 + k1 y + k2 q + k3 d / q with the rim's own d = y - e and q = sqrt(d^2 + r^2): least squares over 200
 *  steps of the rim's length (the shader's u_kf). The rim's terms fit its length within 0.6 px; a cubic in y missed by 2.4 (8 % between two ticks). */
const M_F = (() => {
    const S = M_SIDE, N = 200, L = [0], R = S.rim;
    let len = 0, px = hyp(R, S.yB), py = S.yB;
    for (let i = 1; i <= N; i++) { const y = mix(S.yB, S.yT, i / N), x = hyp(R, y); len += Math.hypot(x - px, y - py); L.push(len); px = x; py = y; }
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
    for (let i = 0; i <= N; i++) {
        const y = mix(S.yB, S.yT, i / N), d = y - R[4], q = Math.sqrt(d * d + R[3] * R[3]), w = [1, y / 100, q / 100, d / q], f = L[i] / len;
        for (let r = 0; r < 4; r++) { b[r] += w[r] * f; for (let c = 0; c < 4; c++) A[r][c] += w[r] * w[c]; }
    }
    for (let i = 0; i < 4; i++) {                       // Gauss-Jordan on the 4x4 normal equations (y and q in hundreds of px: well conditioned)
        for (let r = 0; r < 4; r++) {
            if (r === i) continue;
            const k = A[r][i] / A[i][i];
            for (let c = 0; c < 4; c++) A[r][c] -= k * A[i][c];
            b[r] -= k * b[i];
        }
    }
    const k = b.map((v, i) => v / A[i][i]);
    return [k[0], k[1] / 100, k[2] / 100, k[3]];
})();
const mFrac = (y) => { const d = y - M_SIDE.rim[4], q = Math.sqrt(d * d + M_SIDE.rim[3] * M_SIDE.rim[3]); return M_F[0] + M_F[1] * y + M_F[2] * q + M_F[3] * d / q; };
/** The y of an rpm fraction on the M rev counters (bisection on M_F). */
function mY(f) {
    let lo = M_SIDE.yT - 20, hi = M_SIDE.yB + 20;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (mFrac(m) > f) lo = m; else hi = m; }
    return (lo + hi) / 2;
}
function mStick(mirror) {
    const pts = [];
    for (let i = 0; i <= 120; i++) {
        const y = mY(i / 120), x = (hyp(M_SIDE.out, y) + hyp(M_SIDE.inn, y)) / 2;
        pts.push(mirror ? [1920 - x, y] : [x, y]);
    }
    return polyFn(pts);
}
// The M look's text layers in the M font (shared/nsk_textfont_m.js, 0.6.0): its line height and the cap height and top of its two sets (atlas px;
// test/model.test.js checks them against the baked font). sq(): a string in the squared numerals (U+E000 + the ASCII code).
const MFONT = { line: 88, sq: { cap: 40.25, capTop: 23.75 }, tx: { cap: 38.5, capTop: 25.5 } };
// the mside layer's rectangle: both screens and rev counters with room for the anti-aliasing (nothing below y 568)
const M_RECT = [100, 36 + M_DY, 1720, 532];
const sq = (str) => String(str).replace(/[0-9PRNDSM-]/g, (c) => String.fromCharCode(0xE000 + c.charCodeAt(0)));
/** A text slot in the M font whose cap (of the squared set or the words) is `cap` px high with its middle at cy: x is the slot's left. */
const SLM = (key, x, cy, w, cap, align, set, tone) => {
    const m = MFONT[set], s = cap / m.cap, h = Math.round(MFONT.line * s);
    return Object.assign(SL(key, Math.round(x), Math.round(cy - (m.capTop + m.cap / 2) * s), w, h, align, 0, set === 'sq' ? 4 : 16, tone), { font: 'm' });
};
const TACH_KNOTS = {
    comfort: () => knotsOf(even(MCL_L())),
    sport: () => knotsOf(MOTOR_ARCH()),
    m: () => knotsOf(mStick(false)),
};
const AUX_KNOTS = {
    comfort: () => knotsOf(even(MCL_R())),
    sport: () => knotsOf(MOTOR_BAR()),
    m: () => knotsOf(mStick(true)),
};

const STYLE_KEYS = ['w', 'fillF', 'gap', 'slant', 'unlit', 'chan', 'tick', 'tickLen', 'num', 'numSize', 'numOff', 'band', 'taper', 'bandOut', 'lit',
    'halo', 'glow', 'plates', 'rim'];      // the last four come from the design (DESIGNS), not from the tables below
const sk = (o) => STYLE_KEYS.map((k) => (o[k] === undefined ? 0 : o[k]));
const TACH_STYLE = {
    // COMFORT: the speedometer (the left scale; its numerals are text layers, 0..280 km/h) - a thin white scale, ticks inside, lit to the speed
    comfort: sk({ band: 0, bandOut: 1, numOff: -46, taper: 0, w: 7, fillF: 1, gap: 0, slant: 0, unlit: 0.32, chan: 0, tick: 0.85, tickLen: 13, num: 0, numSize: 26, lit: 1 }),
    sport: sk({ band: 0.85, bandOut: 0.3, numOff: -50, taper: 0, w: 48, fillF: 1, gap: 0.2, slant: 11, unlit: 0.18, chan: 0.6, tick: 0, tickLen: 0, num: 0.95, numSize: 24, lit: 1.1 }),   // MOTORSPORT's arch, a little heavier
    // M: a dark channel in a light rim, thick outside and thin inside as on the M8 (the plates, kept narrow), lit red from 0 to the rpm, short ticks inside; numerals: text layers
    m: sk({ band: 0.1, bandOut: 0.8, numOff: 0, taper: 0, w: 54, fillF: 1, gap: 0, slant: 0, unlit: 0.05, chan: 1, tick: 0.85, tickLen: 9, num: 0, numSize: 30, lit: 1 }),
};
const AUX_STYLE = {
    // COMFORT: the rev counter (the right scale) - the same, its numerals 0..7 as text layers, the red end
    comfort: sk({ band: 0, bandOut: 1, numOff: -44, taper: 0, w: 7, fillF: 1, gap: 0, slant: 0, unlit: 0.32, chan: 0, tick: 0.85, tickLen: 13, num: 0, numSize: 30, lit: 1 }),   // numerals: text layers
    sport: sk({ band: 0.85, bandOut: 0.5, numOff: -42, taper: 0, w: 38, fillF: 1, gap: 0.2, slant: 0, unlit: 0.18, chan: 0.6, tick: 0, tickLen: 0, num: 0, numSize: 20, lit: 1.1 }),   // MOTORSPORT's speed bar
    m: sk({ band: 0.1, bandOut: 0.8, numOff: 0, taper: 0, w: 54, fillF: 1, gap: 0, slant: 0, unlit: 0.05, chan: 1, tick: 0.85, tickLen: 9, num: 0, numSize: 30, lit: 1 }),   // the second rev counter
};
// colour-zone boundaries of the tach as a fraction of the red-zone start: A to B, B to C
const ZONES = { comfort: [0.72, 0.98], sport: [0.5, 0.84], m: [0.8, 0.97] };
// stagger of the morph along the line, per destination mode (the prototype's PERSONALITY; the duration is MORPH_MS for all)
const STAGGER = { COMFORT: 0.6, SPORT: 0.35, M: 0.5 };
const SI = {}; STYLE_KEYS.forEach((k, i) => { SI[k] = i; });

// ------------------------------------------------------------------------------------------------ layout (px on the panel)
// speed: numeral centre x, y, cap height h, Archivo weight wg and width wd (the numeral is drawn from a wght 330 / wdth 74 atlas and
// adjusted); the shelf with the speed bar hangs 22 px under it. gear / sel / rpm: the gear block. cool / oil: the temperature rows.
// The prototype's mode tray (y 55..98) is in the top cowl: here it sits just under it (tray.y = wordmark, mode label 22 px lower).
const ROWS = { x: 1236, cool: 300, oil: 400, h: 44, w: 150 };
// label sprite scales (atlas labels are baked at 28 pt): 0.3.0 made them about a quarter larger, they were too small on the car
const LBL = { rpm: 0.45, lim: 0.42, temp: 0.42, kmh: 0.52 };
/**
 * The designs (0.4.0 candidates; the setting `design`). Each is a set of numbers over the same geometry, so every mode has every design:
 *   plates   2 or 3 stacked plates on the ribbons; halo: a soft shadow around the outer plate (0..1); glow: a glow around the lit part
 *   rim      brightness of the hairlines; wScale: the ribbons' width; numWg: Archivo weight added to the speed and gear numerals
 *   numInk   brightness of the ribbons' own numerals (0..1 of the ink); lbl: label size; labelLift: labels and dim ink pulled towards the ink (contrast); plate: plate brightness; floor: the floor's
 *            brightness; spot: the accent glow behind the speed; numGlow: a glow around the speed numeral; info: the info block's layout
 *            ('bottom': three plates under the speed; 'bowl': the range in the right-hand bowl as in the APEX prototype, two cards below)
 */
const DESIGNS = {
    classic: { numInk: 0.7, plates: 2, halo: 0, glow: 0, rim: 1, wScale: 1, numWg: 0, lbl: 1, labelLift: 0, plate: 1, floor: 1, spot: 1, numGlow: 0, info: 'bottom' },
    apex: { numInk: 0.75, plates: 3, halo: 0.7, glow: 0, rim: 1.1, wScale: 1, numWg: 0, lbl: 1.08, labelLift: 0.12, plate: 1.08, floor: 1, spot: 1.2, numGlow: 0, info: 'bowl' },
    bold: { numInk: 1, plates: 2, halo: 0.35, glow: 0.3, rim: 1.25, wScale: 1.3, numWg: 300, lbl: 1.45, labelLift: 0.55, plate: 1.2, floor: 0.62, spot: 0.8, numGlow: 0, info: 'bottom' },
    neon: { numInk: 0.85, plates: 2, halo: 0.45, glow: 1, rim: 1.7, wScale: 1.05, numWg: 30, lbl: 1.2, labelLift: 0.25, plate: 0.7, floor: 0.45, spot: 2.4, numGlow: 0.7, info: 'bottom' },
};
const designOf = (cfg) => DESIGNS[cfg && cfg.design] || DESIGNS.neon;
const LAY = {
    // COMFORT (0.4.0), as an M car's cluster: the speed big in the left bowl, the gear big in the right bowl, shift lights at the top
    // centre (the chevrons are off), the temperatures in the middle, no rpm number (the rev counter has its numerals)
    COMFORT: {
        speed: { x: 452, y: 345, h: 118, wg: 540, wd: 98 }, shelf: { a: 0 }, tray: { y: 190, a: 1 }, shift: { x: 960, y: 156, w: 360, h: 15, a: 1, n: 12, line: 0 },
        gear: { x: 1468, y: 345, h: 146, wg: 540, wd: 92, a: 1 }, sel: { x: 1590, y: 292, h: 22, a: 1 }, rpm: { x: 1468, y: 470, h: 26, a: 0 }, chev: { x: 1468, y: 230, s: 26, a: 0 },
        cool: { x: 886, y: 290, h: ROWS.h, a: 1 }, oil: { x: 886, y: 384, h: ROWS.h, a: 1 }, lim: { x: 1468, y: 458, h: 13 }, unit: { x: 0, y: 0, a: 0 },
    },
    // SPORT (0.4.0): MOTORSPORT's layout (no tray: the arch runs where it would be)
    SPORT: {
        speed: { x: 960, y: 347, h: 130, wg: 500, wd: 66 }, shelf: { a: 1 }, tray: { y: 148, a: 0 }, shift: { x: 960, y: 150, w: 340, h: 14, a: 0, n: 12, line: 0 },   // no tray: the arch runs where it would be
        gear: { x: 330, y: 478, h: 200, wg: 500, wd: 66, a: 1 }, sel: { x: 466, y: 414, h: 22, a: 1 }, rpm: { x: 330, y: 276, h: 40, a: 1 }, chev: { x: 466, y: 478, s: 34, a: 1 },
        cool: { x: ROWS.x, y: ROWS.cool + 34, h: ROWS.h, a: 1 }, oil: { x: ROWS.x, y: ROWS.oil + 34, h: ROWS.h, a: 1 }, lim: { x: 330, y: 616, h: 13 }, unit: { x: 0, y: 0, a: 0 },   // 34 px lower: clear of the arch numerals
    },
    // M (0.5.0), as the M cars' cluster: the gear big in the middle, a hairline under it (the shift layer as one long segment), the speed under
    // that with its unit on the right, the temperatures on the left (the M cars' coolant / boost panel; no boost signal here), the info block on
    // the right (where the M cars show their drive settings), the limit chip low on the left (where they have the LIMIT button). No tray, no rpm number.
    // 0.6.0: as on the M8's photo (gear 100 px high at y 277, the hairline at 348, the speed 58 px at 421). The gear, the speed, its unit and the
    // temperatures are the M font's text layers there (slots(): mGear, mSpeed, mUnit, the left screen's rows); the shaders' own fade out (look.ms).
    // A service without text layers keeps the shaders' (cool / oil: the temperature rows of 0.5.0), so the speed is never missing.
    M: {
        speed: { x: 960, y: 421 + M_DY, h: 58, wg: 560, wd: 86 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 348 + M_DY, w: 500, h: 3, a: 0.9, n: 1, line: 1 },
        gear: { x: 960, y: 277 + M_DY, h: 100, wg: 560, wd: 94, a: 1 }, sel: { x: 1068, y: 240 + M_DY, h: 22, a: 1 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: 196, y: 232 + M_DY, h: ROWS.h, a: 1 }, oil: { x: 196, y: 342 + M_DY, h: ROWS.h, a: 1 }, lim: { x: 300, y: 488 + M_DY, h: 13 }, unit: { x: 1172, y: 404 + M_DY, a: 1 },   // unit: NO DATA, right of the speed (clear of a three-digit one)
    },
};
// The info block (0.3.0): what BMW's own media / trip widget showed (the KOMBI takes that widget off screen while the panel is up,
// so no window can show it). Three columns under the speed, the same place in every mode, clear of every ribbon and of BMW's bottom
// strip: range and consumption, the four tyre pressures, now playing (or the trip when nothing plays). The plates are an effect
// layer ('info'); the words and numbers are cluster-render text layers (shared/nsk_textfont.js), laid out by the service.
const INFO = { x: 600, y: 468, w: 720, h: 168, col: 228, gap: 18, plateTop: 4, plateH: 160 };
const ic = (k) => INFO.x + k * (INFO.col + INFO.gap);
const SL = (key, x, y, w, h, align, spacing, max, tone) => ({ key: key, x: x, y: y, w: w, h: h, align: align, spacing: spacing, max: max, tone: tone });
/**
 * The info block's layouts. Every layout has the same twelve text layers (the keys), so a change of design only moves them. Each: the
 * text layers (rectangle in panel px, alignment, letter spacing px, the most glyphs, which colour of the palette), the cards of the
 * plates layer (x, y, w, h; h 0: none), the car outline (x, y, scale, alpha), the ring (x, y, r, alpha), a hairline (x, y, w, alpha),
 * and the plates layer's rectangle.
 *   bottom  three plates under the speed: range (fuel on the right of its label), tyres, now playing / trip (0.3.0)
 *   bowl    the APEX prototype's right-hand bowl: REMAINING RANGE, a big number, KM, fuel and consumption; two cards under the speed:
 *           the tyres round a car outline, now playing / the trip after a ring
 */
const INFO_LAYOUTS = {
    bottom: {
        slots: [
            SL('lbl0', ic(0) + 18, 480, 192, 22, 'left', 3, 24, 'label'), SL('val0', ic(0) + 16, 504, 196, 64, 'left', 0, 16, 'ink'),
            SL('unit0', ic(0) + 120, 480, 92, 22, 'right', 1, 16, 'label'), SL('sub0', ic(0) + 18, 580, 194, 28, 'left', 0, 40, 'inkDim'),
            SL('lbl1', ic(1) + 18, 480, 192, 22, 'left', 3, 24, 'label'),
            SL('tFL', ic(1) + 14, 512, 84, 46, 'right', 0, 8, 'ink'), SL('tFR', ic(1) + 130, 512, 84, 46, 'left', 0, 8, 'ink'),
            SL('tRL', ic(1) + 14, 568, 84, 46, 'right', 0, 8, 'ink'), SL('tRR', ic(1) + 130, 568, 84, 46, 'left', 0, 8, 'ink'),
            SL('lbl2', ic(2) + 18, 480, 192, 22, 'left', 3, 24, 'label'), SL('ln2a', ic(2) + 16, 512, 198, 40, 'left', 0, 64, 'ink'),
            SL('ln2b', ic(2) + 18, 566, 196, 30, 'left', 0, 64, 'inkDim'),
        ],
        cards: [[ic(0), INFO.y + 4, INFO.col, INFO.plateH], [ic(1), INFO.y + 4, INFO.col, INFO.plateH], [ic(2), INFO.y + 4, INFO.col, INFO.plateH]],
        car: [ic(1) + 114, INFO.y + 95, 1, 1], ring: [0, 0, 1, 0], line: [0, 0, 1, 0],
        rect: [INFO.x - 4, INFO.y - 4, INFO.w + 8, INFO.h + 8],
    },
    bowl: {
        slots: [
            SL('lbl0', 1400, 210, 240, 20, 'center', 3, 24, 'label'), SL('val0', 1396, 226, 248, 120, 'center', 0, 16, 'ink'),
            SL('unit0', 1400, 346, 240, 22, 'center', 4, 16, 'label'), SL('sub0', 1396, 388, 248, 26, 'center', 0, 40, 'inkDim'),
            SL('lbl1', 668, 486, 200, 20, 'left', 3, 24, 'label'),
            SL('tFL', 668, 512, 100, 44, 'right', 0, 8, 'ink'), SL('tFR', 826, 512, 100, 44, 'left', 0, 8, 'ink'),
            SL('tRL', 668, 568, 100, 44, 'right', 0, 8, 'ink'), SL('tRR', 826, 568, 100, 44, 'left', 0, 8, 'ink'),
            SL('lbl2', 978, 486, 270, 20, 'left', 3, 24, 'label'), SL('ln2a', 1050, 514, 210, 40, 'left', 0, 64, 'ink'),
            SL('ln2b', 1052, 568, 208, 30, 'left', 0, 64, 'inkDim'),
        ],
        cards: [[652, 476, 290, 156], [962, 476, 306, 156], [0, 0, 0, 0]],
        car: [797, 562, 1, 1], ring: [1010, 564, 22, 1], line: [1440, 380, 160, 0.35],
        rect: [644, 202, 1004, 438],
        // the bowl's widget (lbl0, val0, unit0, sub0 and the hairline) moves down where a look's ribbon runs low over the bowl
        bowlDy: { comfort: 0, sport: 84, m: 0 }, bowlDx: {},
        bottomFor: ['comfort'],         // COMFORT (an M car's cluster) has the gear in its right bowl: the bottom layout there
        bowlKeys: ['lbl0', 'val0', 'unit0', 'sub0'],
    },
    // side (M, 0.5.0): the M cars' two side screens. The right one, where they show their drive settings, carries the info block's three sections
    // under each other (range, tyres round the car outline, now playing / trip); the left one has the temperatures (the M cars' coolant / boost
    // screen). Since 0.6.0 the screens are the mside layer's (no cards here); this layer draws only the car outline. Every design uses it in M:
    // the middle of M has the two rev counters' feet where the other layouts put their cards.
    side: {
        slots: [
            SL('lbl0', 1508, 156 + M_DY, 150, 22, 'left', 3, 24, 'label'), SL('val0', 1506, 180 + M_DY, 244, 56, 'left', 0, 16, 'ink'),
            SL('unit0', 1660, 156 + M_DY, 88, 22, 'right', 1, 16, 'label'), SL('sub0', 1508, 240 + M_DY, 240, 28, 'left', 0, 40, 'inkDim'),
            SL('lbl1', 1508, 296 + M_DY, 240, 22, 'left', 3, 24, 'label'),
            SL('tFL', 1526, 326 + M_DY, 84, 46, 'right', 0, 8, 'ink'), SL('tFR', 1642, 326 + M_DY, 84, 46, 'left', 0, 8, 'ink'),
            SL('tRL', 1526, 382 + M_DY, 84, 46, 'right', 0, 8, 'ink'), SL('tRR', 1642, 382 + M_DY, 84, 46, 'left', 0, 8, 'ink'),
            SL('lbl2', 1508, 446 + M_DY, 240, 22, 'left', 3, 24, 'label'), SL('ln2a', 1506, 476 + M_DY, 244, 40, 'left', 0, 64, 'ink'),
            SL('ln2b', 1508, 526 + M_DY, 240, 30, 'left', 0, 64, 'inkDim'),
        ],
        cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
        car: [1626, 377 + M_DY, 1, 1], ring: [0, 0, 1, 0], line: [0, 0, 1, 0],
        rect: [1604, 338 + M_DY, 44, 78],
    },
};
// a look that has an info layout of its own, whatever the design
const LOOK_INFO = { m: 'side' };
const INFO_SLOTS = INFO_LAYOUTS.bottom.slots;
// the scales' numerals in COMFORT (an M car's cluster), at every major tick, as text layers on the inner side of each scale: the
// speedometer's (left, 0, 40 ... 280 km/h: speedMax / 7 apart, so 120 has one; keys sn0..sn7) and the rev counter's (right, 0..7, keys rn0..rn7; those at or
// past the ceiling in the accent)
const SCALE = { n: 8, off: 52, w: 76, h: 38 };
// per look: how far in from the scale's centre line (off), the text layer's size (w, h; the numeral's size follows h), and whether every
// thousand gets a numeral (odd) or, as on the M cars' rev counters, only the even ones and the last (M: 0 2 4 6 7)
const SCALE_LOOK = { comfort: { off: 60, w: 66, h: 34, odd: true }, m: { off: 74, w: 76, h: 72, odd: false } };   // 0.6.0: COMFORT's in the squared numerals, a little smaller and further in
const SCALE_KEYS = [];
for (let k = 0; k < SCALE.n; k++) SCALE_KEYS.push('sn' + k);
for (let k = 0; k < SCALE.n; k++) SCALE_KEYS.push('rn' + k);
// M's own text layers (0.6.0), in the M font: the gear and the speed in the squared numerals, the speed's unit, the left screen's two rows (word
// left, value right, over their bars). In M the scales' keys carry the rev counters' numerals (0 2 4 6 and the top) and the bars' labels (1, 3, 5).
const M_SLOTS = [
    SLM('mGear', 810, 277 + M_DY, 300, 100, 'center', 'sq', 'ink'), SLM('mSpeed', 810, 421 + M_DY, 300, 58, 'center', 'sq', 'ink'),
    SLM('mUnit', 1100, 404 + M_DY, 90, 17, 'left', 'tx', 'inkDim'),
    SLM('mCoolL', 172, 208 + M_DY, 150, 15, 'left', 'tx', 'label'), SLM('mCoolV', 300, 206 + M_DY, 140, 22, 'right', 'tx', 'ink'),
    SLM('mOilL', 172, 324 + M_DY, 150, 15, 'left', 'tx', 'label'), SLM('mOilV', 300, 322 + M_DY, 140, 22, 'right', 'tx', 'ink'),
];
const M_KEYS = M_SLOTS.map((sl) => sl.key);
// 0.7.0: on every look the car's own drive mode (as the car names it, with the gearbox's sport / manual programme: 'SPORT PLUS · S'), where the
// look has room for it; on SPORT the boost bar's word and value beside its foot. The same keys in every look (their places differ).
// 0.8.0: the warm-up / turbo cool-down line (wrm) under the LIMIT chip (COMFORT: under the temperatures, the chip is under the gear)
const X_AT = {
    comfort: { drv: [960, 211], wrm: [960, 448] },              // the tray's mode line (the look's name was drawn there)
    sport: { drv: [330, 352], wrm: [330, 634] },                // between the rpm number and the big gear; the line at the foot, under the chip
    m: { drv: [960, 196 + M_DY], wrm: [300, 514 + M_DY] },      // over the gear, where the M cars have their badge; the line in the left screen
};
const BOOST = { max: 2.0, x: 1746, label: 566, value: 598 };       // the bar's top in bar; the word and the value end at x, their middles at y
function xSlots(key) {
    const at = X_AT[key] || X_AT.comfort, d = at.drv, w = at.wrm;
    return [
        SLM('drv', d[0] - 230, d[1], 460, 15, 'center', 'tx', 'accent'),
        SLM('bstL', BOOST.x - 150, BOOST.label, 150, 14, 'right', 'tx', 'label'),
        SLM('bstV', BOOST.x - 180, BOOST.value, 180, 24, 'right', 'tx', 'ink'),
        SLM('wrm', w[0] - 200, w[1], 400, 13, 'center', 'tx', 'accent3'),
    ];
}
const X_KEYS = ['drv', 'bstL', 'bstV', 'wrm'];
/** The info layout of a design, for a look (its key: comfort, sport, m), with the bowl's widget moved for that look. */
function infoLayout(cfg, key) {
    let IL = INFO_LAYOUTS[LOOK_INFO[key] || designOf(cfg).info] || INFO_LAYOUTS.bottom;
    if (IL.bottomFor && IL.bottomFor.indexOf(key) >= 0) IL = INFO_LAYOUTS.bottom;
    const dy = IL.bowlDy ? IL.bowlDy[key] || 0 : 0, dx = IL.bowlDx ? IL.bowlDx[key] || 0 : 0;
    if (!dy && !dx) return IL;
    const o = Object.assign({}, IL);
    o.slots = IL.slots.map((sl) => (IL.bowlKeys.indexOf(sl.key) >= 0 ? Object.assign({}, sl, { x: sl.x + dx, y: sl.y + dy }) : sl));
    o.line = [IL.line[0] + dx, IL.line[1] + dy, IL.line[2], IL.line[3]];
    return o;                                    // the rect already reaches down to the cards, below anything the widget moves to
}
const DASH = '\u2014';
/** Where the speed's unit (and NO DATA) goes: under the numeral (x, y given), or the layout's own place (M: on its right), blended by unit.a. */
const unitAt = (lay, x, y) => [mix(x, lay.unit.x, lay.unit.a), mix(y, lay.unit.y, lay.unit.a)];

const LOOK_KEY = { COMFORT: 'comfort', SPORT: 'sport', M: 'm' };
const BASE_OF = { comfort: 'COMFORT', sport: 'SPORT', m: 'M' };

/** The look of a mode: knots, styles, colours, layout. */
function look(mode, cfg) {
    const base = LOOK_KEY[mode] ? mode : 'COMFORT';
    const key = LOOK_KEY[base];
    const D = designOf(cfg);
    const styled = (st) => {
        const o = st.slice();
        o[SI.w] *= D.wScale; o[SI.halo] = D.halo; o[SI.glow] = D.glow; o[SI.plates] = o[SI.band] > 0.02 ? D.plates : 2; o[SI.rim] = D.rim;
        return o;
    };
    const lay = JSON.parse(JSON.stringify(LAY[base]));
    lay.speed.wg += D.numWg; lay.gear.wg += D.numWg;
    return {
        mode: mode, base: base, key: key, th: theme(mode, cfg), design: cfg && DESIGNS[cfg.design] ? cfg.design : 'neon',
        tach: { k: flat(TACH_KNOTS[key]()), st: styled(TACH_STYLE[key]) },
        aux: { k: flat(AUX_KNOTS[key]()), st: styled(AUX_STYLE[key]) },
        lay: lay, zones: ZONES[key].slice(), stagger: STAGGER[mode],
        swap: key === 'comfort',        // the speedometer on the left, the rev counter on the right (an M car's cluster)
        twin: key === 'm',              // both ribbons are rev counters (the M cars' own layout); no speedometer scale
        speedScale: key === 'comfort' || key === 'm',  // the scales' numerals as text layers
        ms: key === 'm' ? 1 : 0,        // 0.6.0: the mside layer (M's rev counters, screens, text layers) instead of the ribbons, the readings' numerals and the temperature rows
        auxBoost: key === 'sport',      // 0.7.0: SPORT's right bar is the sport display's boost, not the speed (the big numeral has the speed)
    };
}

// ------------------------------------------------------------------------------------------------ small helpers
/** A tree of numbers / arrays / objects blended. */
function lerpTree(a, b, t) {
    if (typeof a === 'number' && typeof b === 'number') return mix(a, b, t);
    if (Array.isArray(a)) return a.map((v, i) => lerpTree(v, b[i], t));
    if (a && typeof a === 'object') {
        const o = {};
        Object.keys(a).forEach((k) => { o[k] = lerpTree(a[k], b[k], t); });
        return o;
    }
    return b;
}
function stagger(t, lo, hi) { return ease(clamp((t - lo) / (hi - lo), 0, 1)); }

/** The shape between two looks (or a snapshot of one mid-morph): knots move with a stagger along the line (the prototype's MorphArray). */
function blendLook(f, o, t) {
    const st = o.stagger;
    const knots = (a, b) => a.map((v, i) => {
        const idx = Math.floor(i / 2) / (NK - 1);
        const local = clamp(t * (1 + st) - idx * st, 0, 1);
        return mix(v, b[i], ease(local));
    });
    const tS = ease(clamp(t / 0.9, 0, 1));
    return {
        mode: o.mode, base: o.base, key: o.key, design: o.design, swap: o.swap, twin: o.twin, speedScale: o.speedScale,
        ms: mix(f.ms, o.ms, stagger(t, 0.15, 0.85)), auxBoost: o.auxBoost,
        th: lerpTree(f.th, o.th, stagger(t, 0.05, 0.85)),
        tach: { k: knots(f.tach.k, o.tach.k), st: lerpTree(f.tach.st, o.tach.st, tS) },
        aux: { k: knots(f.aux.k, o.aux.k), st: lerpTree(f.aux.st, o.aux.st, tS) },
        lay: lerpTree(f.lay, o.lay, stagger(t, 0.2, 1.0)),
        zones: lerpTree(f.zones, o.zones, tS), stagger: o.stagger,
    };
}

const GLYPH = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, P: 10, R: 11, N: 12, D: 13, M: 14, S: 15, E: 16, '-': 17 };
/** px of em per px of digit height (atlas: glyphPt px em for a digitH px digit). */
const emPerCap = (meta) => (meta.glyphPt || 211.37) / (meta.digitH || 145);

/** Glyph indices and x offsets for a short string (up to `max` glyphs), centred on 0, at cap height capH px. gapAt: extra thin gap (px) after glyph 0 (1 000). */
function layoutN(str, capH, meta, max, gapAfter0) {
    const pxEm = capH * emPerCap(meta);
    const chars = String(str).split('').slice(0, max);
    const adv = chars.map((c) => { const m = meta.glyphs[c]; return (m ? m.adv : 0.6) * pxEm; });
    if (gapAfter0 && adv.length > 1) adv[0] += gapAfter0 * pxEm;
    const total = adv.reduce((a, b) => a + b, 0);
    const g = [], o = [];
    let x = -total / 2;
    for (let i = 0; i < max; i++) { g.push(-1); o.push(0); }
    chars.forEach((c, i) => {
        g[i] = GLYPH[c] === undefined ? -1 : GLYPH[c];
        o[i] = x + adv[i] / 2;
        x += adv[i];
    });
    return { g: g, o: o, width: total };
}
/** up to three glyphs, proportional advances */
function layoutText(str, capH, meta) { return layoutN(str, capH, meta, 3, 0); }
/** Fixed-pitch digits (Archivo's digits are near tabular): the offsets depend only on how many glyphs there are, so a changing value
 *  sends only its glyph indices to the shader. gapAfter0: thin extra gap after the first glyph of a four-digit number (1 000). */
function layoutTab(str, capH, meta, max, gapAfter0) {
    const pxEm = capH * emPerCap(meta);
    const chars = String(str).split('').slice(0, max);
    const n = chars.length;
    const pitch = 0.46 * pxEm;
    const gap = n === 4 ? gapAfter0 * pxEm : 0;
    const g = [], o = [];
    for (let i = 0; i < max; i++) { g.push(-1); o.push(0); }
    chars.forEach((c, i) => {
        g[i] = GLYPH[c] === undefined ? -1 : GLYPH[c];
        o[i] = (i - (n - 1) / 2) * pitch + (i === 0 ? -gap / 2 : gap / 2);
    });
    return { g: g, o: o, width: n * pitch + gap };
}
/** the temperature readouts: up to three glyphs, fixed pitch */
function layoutTemp(str, capH, meta) { return layoutTab(str, capH, meta, 3, 0); }
/** the numeric rpm: up to four glyphs, fixed pitch, with a thin gap after the thousands */
function layoutNum(str, capH, meta) { return layoutTab(str, capH, meta, 4, 0.2); }
/** the speed: digits in fixed slots (150 px at the prototype's cap height 199), like the prototype's text cells */
function layoutSlots(str, capH, xs) {
    const chars = String(str).split('').slice(0, 3);
    const pitch = 150 * capH / 199 * Math.max(1, (xs || 1) * 0.92);      // wider numerals (a larger width axis) get wider slots, so they never touch
    const g = [-1, -1, -1], o = [0, 0, 0];
    chars.forEach((c, i) => { g[i] = GLYPH[c] === undefined ? -1 : GLYPH[c]; o[i] = (i - (chars.length - 1) / 2) * pitch; });
    return { g: g, o: o, width: chars.length * pitch };
}
/** weight (px added to the glyph outline on each side) and x scale for an Archivo wght / wdth, from the wght 330 / wdth 74 the atlas was baked at */
function numStyle(wg, wd, capH) {
    const em = capH / 0.686;
    return { w: ((wg - 330) * 0.145 + (wd - 74) * 0.04) / 1000 * em / 2, xs: wd / 74 };
}

// ------------------------------------------------------------------------------------------------ drive mode mapping
// FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience, names or wire numbers (cauliflowermossgrape live_data):
// 1 Sport, 2 Sport plus, 3 Sport individual, 4 Comfort, 5 Comfort plus, 6 Comfort individual, 7 Eco pro, 8 Eco pro plus,
// 9 Eco pro individual, 10 Adaptive; names SPORT_DYNAMIC, SPORT_EXPERT, ECO_PRO_EFFICIENT. Since 0.7.0 (the owner): Sport and Sport+ give SPORT,
// everything else (Comfort, every Individual, Eco Pro, Adaptive) COMFORT; M is never chosen by the car, only by hand. The name the car's own
// mode has is shown on every look (DRIVE_NAMES, the drive label).
const DRIVE_MODES = {
    1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'SPORT', SPORT_EXPERT: 'SPORT', 3: 'COMFORT',
    4: 'COMFORT', 5: 'COMFORT', 6: 'COMFORT', 7: 'COMFORT', ECO_PRO_EFFICIENT: 'COMFORT', 8: 'COMFORT', 9: 'COMFORT', 10: 'COMFORT',
};
const DRIVE_NAMES = {
    1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'SPORT PLUS', SPORT_EXPERT: 'SPORT PLUS', 3: 'INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT PLUS',
    6: 'INDIVIDUAL', 7: 'ECO PRO', ECO_PRO_EFFICIENT: 'ECO PRO', 8: 'ECO PRO PLUS', 9: 'INDIVIDUAL', 10: 'ADAPTIVE',
};
/** The name of the car's drive mode as the car calls it, null when it is not one we know. */
function driveName(raw) { return raw === null || raw === undefined ? null : DRIVE_NAMES[raw] || null; }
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
/** The oil temperature (whole degC) from which the predicted redline is the ceiling, so the LIMIT chip's 'cold' is gone (0.8.0): where the warm-up
 *  line's warm-up ends and the oil bar's warm mark sits. 82 at a 6500 ceiling. */
function oilReadyAt(ceil) {
    let lo = -60, hi = 120;                  // -60: never cold (a ceiling at or under 4000 rpm)
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (predictRedline(m, ceil).reason === 'cold') lo = m; else hi = m; }
    return Math.ceil(hi - 1e-6);
}

// ------------------------------------------------------------------------------------------------ the model
const DEFAULTS = {
    rpmMax: 7000, ceiling: 6500, shiftBefore: 400, speedMax: 280, brightness: 100, dayNight: 'auto', nightLevel: 0.62,     // 0.6.0: 280 (was 350): a numeral every 40, 120 among them
    modeSource: 'auto', manualMode: 'COMFORT', predictive: true, info: true,
    warmup: true,                   // 0.8.0: the warm-up / turbo cool-down line and the oil bar's warm mark
    design: 'neon',                 // the owner's pick since 0.6.0 (Bold before, Dec 2 2026); the others stay in the settings
};
const MORPH_MS = 1100;
const STARTUP_MS = 2600;
const FACTORY = { bottom: 652 };      // factory zone constant the layers rely on (shared/visible.js has the full set)
const COOLANT_RANGE = [40, 130], OIL_RANGE = [40, 150], COOLANT_HOT = 115, OIL_HOT = 125;
const rect4 = (x0, y0, x1, y1) => { const a = Math.max(0, Math.floor(x0)), b = Math.max(0, Math.floor(y0)), c = Math.min(1920, Math.ceil(x1)), d = Math.min(FACTORY.bottom, Math.ceil(y1)); return [a, b, c - a, d - b]; };
const pack = (x, y) => Math.round(clamp(x, 0, 2047) * 2) * 4096 + Math.round(clamp(y, 0, 2047) * 2);

/** How far from the centre line the shader can paint for a style: the outer plate, the ticks (inside the channel), the numerals (their offset plus half a glyph), and 6 px
 *  of room for the anti-aliasing. (0.2.0 had the shadows too, 64 px of reach.) */
function reachOf(st) {
    return 6 + Math.max(st[SI.w] / 2 + 88 * st[SI.band] * st[SI.bandOut] + 34 * st[SI.halo], st[SI.w] / 2 + 4 + st[SI.tickLen], st[SI.num] > 0.02 ? Math.abs(st[SI.numOff]) + 16 : 0,
        st[SI.w] / 2 + 30 * st[SI.glow]);
}
/** Extent of one shape (knots plus the paint's reach) as [x0, y0, x1, y1]. */
function extent(g) {
    return grow(knotBox([g.k]), reachOf(g.st));
}
function knotBox(list) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    list.forEach((k) => { for (let i = 0; i < k.length; i += 2) { x0 = Math.min(x0, k[i]); x1 = Math.max(x1, k[i]); y0 = Math.min(y0, k[i + 1]); y1 = Math.max(y1, k[i + 1]); } });
    return [x0, y0, x1, y1];
}
const grow = (b, d) => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
/** Extent of a morph between two shapes: every knot moves between its two places (so it stays inside the box of both sets), and the style numbers are blended,
 *  which can reach further than either end (a product of two blended numbers), so the reach is the largest over the blend. */
function morphExtent(a, b) {
    let reach = 0;
    for (let i = 0; i <= 20; i++) reach = Math.max(reach, reachOf(lerpTree(a.st, b.st, i / 20)));
    return grow(knotBox([a.k, b.k]), reach + 1);
}
const unionOf = (a, b) => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b);

class NskModel {
    constructor(meta, config) {
        this.meta = meta;
        this.cfg = Object.assign({}, DEFAULTS, config || {});
        this.clock = 0;
        this.mode = 'COMFORT';
        this.look = look('COMFORT', this.cfg);
        this.from = null;               // the shape a morph started from (a snapshot of whatever was on screen)
        this.textLayers = true;         // the service draws text layers (the engine sets it from the hello; the previews have them)
        this.to = this.look;
        this.morphT = 1;
        this.rpmDisp = 0;
        this.in = { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null,
            boost: null, torque: null, gearbox: null, tyres: null, pUnit: null, range: null, fuel: null, cons: null, consUnit: null, avgSpeed: null, speedUnit: null, tripKm: null, tripMin: null,
            title: null, artist: null };
        this.dayLevel = 1;
        this.shiftPhase = 0;
        this.giving = false;            // a BMW pop-up is showing: every layer of ours turns transparent (the engine decides, giveWay())
        this.vis = 1;                   // 1 - how far we have given way (0.12 s each way)
        this.startup = { on: false, t: 0, sweep: false };
        this.reveal = 0;
        this.view = {};
        this.warm = new Warmup();
        this.warmState = { phase: 'none', text: '', tone: 'ink' };
        this._pickMode(true);
    }

    /** The oil temperature the warm-up ends at, for the ceiling set (cached). */
    oilReady() {
        if (!this._oilReady || this._oilReady[0] !== this.cfg.ceiling) this._oilReady = [this.cfg.ceiling, oilReadyAt(this.cfg.ceiling)];
        return this._oilReady[1];
    }
    _warmOn() { return this.cfg.warmup !== false; }

    configure(config) {
        const before = this.cfg.design;
        this.cfg = Object.assign({}, this.cfg, config || {});
        this._pickMode(this.cfg.design !== before);        // a new design is a new look at once (no morph)
    }

    /** The mode to show now: the car's drive mode (modeSource auto, when we know it), else manual. */
    chosenMode() {
        const c = this.cfg;
        let m = c.manualMode;
        if (c.modeSource === 'auto') {
            const d = modeFromDrive(this.in.driveMode);
            if (d) m = d;
        }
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
        if (first) { this.mode = m; this.look = l; this.to = l; this.from = null; this.morphT = 1; this.view = {}; return; }
        const changed = m !== this.mode;
        if (changed) {
            this.from = this._frame();      // from wherever the blend is now
            this.from.ext = this._ext;
            this.to = l;
            this.mode = m;
            this.morphT = 0;
        }
    }

    /** A pop-up of BMW's own is showing (true) or gone (false): the layers turn transparent while it shows, the slot stays ours. */
    giveWay(on) { this.giving = !!on; }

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
        if (this.morphT < 1) {
            this.morphT = Math.min(1, this.morphT + dt / MORPH_MS);
            if (this.morphT >= 1) { this.look = this.to; this.from = null; }
        }
        const target = this._night() ? this.cfg.nightLevel : 1;
        this.dayLevel += (target - this.dayLevel) * (1 - Math.exp(-dt / 700));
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
        this.vis = clamp(this.vis + (this.giving ? -1 : 1) * dt / 120, 0, 1);
        const ws = this.warm.step(dt, this.in, this.oilReady());          // tracked even with the line off, so turning it on shows the truth
        this.warmState = this._warmOn() ? ws : { phase: 'none', text: '', tone: 'ink' };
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

    /** The blended shape for this frame (the destination once the morph is over). */
    _frame() {
        let f;
        if (!this.from || this.morphT >= 1) f = this.to;
        else f = blendLook(this.from, this.to, this.morphT);
        // the rectangle of the dials: the union of where the shape was and where it goes, so it does not change during a morph
        const own = { t: extent(f.tach), a: extent(f.aux) };
        if (this.from && this.morphT < 1) {
            const fe = this.from.ext || own;
            const te = { t: morphExtent(this.from.tach, this.to.tach), a: morphExtent(this.from.aux, this.to.aux) };
            this._ext = { t: unionOf(fe.t, te.t), a: unionOf(fe.a, te.a) };
        } else this._ext = own;
        return f;
    }

    _view() {
        const c = this.cfg, i = this.in;
        const L = this._frame();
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
    /** The layer rectangles. Every layer stops at y 652 (the bottom strip is never painted). */
    rect(layer) {
        const e = this._ext || { t: extent(this.to.tach), a: extent(this.to.aux) };
        switch (layer) {
        case 'bg': return [0, 0, 1920, FACTORY.bottom];
        case 'dial_l': return this._settledMs(1) ? [0, 0, 1, 1] : rect4.apply(null, e.t);      // in M the mside layer draws the rev counters
        case 'dial_r': return this._settledMs(1) ? [0, 0, 1, 1] : rect4.apply(null, e.a);
        case 'mside': return this._settledMs(0) ? [0, 0, 1, 1] : M_RECT.slice();
        case 'read': return this._layerRect('read', 16);           // the numeral's weight, shadow and glow, the labels' soft edges
        case 'gear': return this._layerRect('gear', 12);
        case 'temps': return this._layerRect('temps', 10);
        case 'shift': return this._layerRect('shift', 18);         // the lit segments' glow
        case 'info': return infoLayout(this.cfg, this.to.key).rect.slice();          // 4 px of room round the cards: nothing on the rect's own edge
        default: return [0, 0, 1920, FACTORY.bottom];
        }
    }

    /** The look has settled (no morph) with ms = v: then the ribbons (in M, v 1) or the mside layer (elsewhere, v 0) draw nothing and get a 1 px rectangle. */
    _settledMs(v) { return (!this.from || this.morphT >= 1) && this.to.ms === v; }

    /** How much the M font's text layers stand in for the shaders' readings: the look's ms, 0 without text layers (a service whose hello has no
     *  `text`: then M keeps the shaders' gear, speed and temperature rows). */
    _mt(L) { return this.textLayers ? L.ms : 0; }

    /** The side the normal points to: the one away from the middle of the cluster (like the prototype), from the knots. */
    _orient(k) {
        let dot = 0;
        const n = k.length / 2;
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
            const tx = k[b * 2] - k[a * 2], ty = k[b * 2 + 1] - k[a * 2 + 1];
            const l = Math.hypot(tx, ty) || 1;
            dot += (ty / l) * (k[i * 2] - CENTER[0]) + (-tx / l) * (k[i * 2 + 1] - CENTER[1]);
        }
        return dot < 0 ? -1 : 1;
    }

    /** Uniforms for one layer (only the names its shader declares are sent by the engine). */
    uniforms(layer) {
        const V = this.view;
        if (!V || !V.L) return {};
        const L = V.L, th = L.th, lay = L.lay;
        const u = {};
        u.u_box = this.rect(layer);
        // u_t.x is not used by any shader; it is sent as 0 so it never costs a message (the shift pulse runs on the CPU)
        u.u_t = [0, this.reveal, clamp(this.dayLevel * (this.cfg.brightness / 100), 0.2, 1), this.vis];      // w: 0 while giving way to a BMW pop-up
        const nl = this.cfg.nightLevel;
        const kNight = nl < 0.999 ? clamp((1 - this.dayLevel) / (1 - nl), 0, 1) : 0;
        const D = designOf(this.cfg);
        const bgF = mix(1.35, 0.5 / Math.max(nl, 0.2), kNight);      // the prototype: floor x1.35 by day, x0.5 at night (the shader brightness is the rest)
        const c4 = (c, a) => [c[0], c[1], c[2], a];
        if (layer === 'bg') {
            u.u_c0 = c4(scaleC(th.bg0, bgF * D.floor), 0.12);
            u.u_c1 = c4(scaleC(th.bg1, bgF * D.floor), 0.62);
            u.u_c2 = c4(th.accent, clamp(0.16 * th.spot * D.spot, 0, 0.6));
            u.u_c3 = c4(th.ambient, 0.85);
            const sc = this.startup.on ? clamp(this.startup.t / 0.5, 0, 1) : 1;
            u.u_w = [sc * 2100 - 90, this.startup.on && sc < 1 ? 0.26 * (1 - sc * 0.5) : 0, mix(0.6, 0.3, kNight), 0];
        } else if (layer === 'mside') {
            // M's rev counters and side screens (0.6.0): the measured edges, the rpm along the rim, the screens, the left screen's two bars
            const S = M_SIDE, maxR = this.cfg.rpmMax;
            u.u_kr = S.rim.slice(0, 4); u.u_kb = S.out.slice(0, 4); u.u_ki = S.inn.slice(0, 4);
            u.u_ke = [S.rim[4], S.out[4], S.inn[4], S.yB];
            u.u_kf = M_F.slice();
            u.u_ky = [S.yT, Math.round(maxR / 1000), L.ms, L.ms];
            const sweep = this.startup.on && this.startup.sweep;
            u.u_st = [V.rpmOk || sweep ? clamp(V.rpm / maxR, 0, 1) : -1, clamp(this.cfg.ceiling / maxR, 0, 1), clamp(V.redl.rpm / maxR, 0, 1), V.shift >= 1 ? 1 : 0];
            u.u_sc = [S.screen.x, S.screen.y, S.screen.slope, S.screen.bottom];
            const bar = (b, v, ok) => [b.x, b.y, b.w, ok ? clamp((v - b.lo) / (b.hi - b.lo), 0, 1) : -1];
            u.u_b0 = bar(S.bars[0], this.in.coolant, V.coolOk);
            u.u_b1 = bar(S.bars[1], this.in.oil, V.oilOk);
            const hot = (b, t) => clamp((t - b.lo) / (b.hi - b.lo), 0, 1);
            const wm = this._warmOn() ? hot(S.bars[1], this.oilReady()) : -1;                  // 0.8.0: the oil bar's warm mark (-1: none)
            u.u_bz = [hot(S.bars[0], COOLANT_HOT), hot(S.bars[1], OIL_HOT), this._mt(L), wm];     // the bars only with their words (text layers)
            u.u_c0 = c4(th.ink, 1);
            u.u_c1 = c4(th.accent, 1);
            u.u_c2 = c4(th.accent3, 1);
            u.u_c3 = c4([0.62, 0.63, 0.66], 1);                 // the band's glass: a neutral grey, as on the M8
            u.u_c4 = c4(scaleC(th.card, 0.75), 1);              // the screens: a little lighter than the floor, as on the M8
        } else if (layer === 'dial_l' || layer === 'dial_r') {
            u.u_t[3] *= 1 - L.ms;                               // the ribbons give way to the mside layer in M
            const aux = layer === 'dial_r';
            const g = aux ? L.aux : L.tach;
            const st = g.st;
            const maxR = this.cfg.rpmMax;
            const lit = st[SI.lit];
            for (let k = 0; k < NK / 4; k++) u['u_k' + k] = [pack(g.k[k * 8], g.k[k * 8 + 1]), pack(g.k[k * 8 + 2], g.k[k * 8 + 3]), pack(g.k[k * 8 + 4], g.k[k * 8 + 5]), pack(g.k[k * 8 + 6], g.k[k * 8 + 7])];
            u.u_cA = c4(scaleC(th.zoneA, lit), st[SI.w] / 2);
            u.u_cB = c4(scaleC(th.zoneB, lit), st[SI.fillF]);
            u.u_cC = c4(scaleC(th.zoneC, lit), st[SI.gap]);
            u.u_cI = c4(th.ink, st[SI.slant]);
            u.u_cP = c4(scaleC(th.plateHi, bgF), st[SI.unlit]);
            u.u_s0 = [st[SI.chan], st[SI.tick], st[SI.tickLen], st[SI.num] * D.numInk];
            u.u_s1 = [st[SI.numSize] * 0.686, st[SI.numOff], st[SI.band], st[SI.taper]];
            u.u_s2 = [st[SI.bandOut], this._sharp(g), this._orient(g.k), 0];
            u.u_s3 = [st[SI.halo] * 0.5, st[SI.glow] * 0.6, st[SI.plates], st[SI.rim]];     // the shader's scales: halo 0..0.5, glow 0..0.6
            const idxOf = (x) => clamp(x, 0, 1) * 70;
            const sweep = this.startup.on && this.startup.sweep;
            if (L.twin || aux === !!L.swap) {            // a rev counter (in M both are)
                const fill = V.rpmOk || sweep ? clamp(V.rpm / maxR, 0, 1) : 0;
                const red = this.cfg.ceiling / maxR * 70;
                const pred = V.redl.rpm / maxR * 70;
                u.u_d0 = [idxOf(fill), 0, red, red];
                u.u_d1 = [pred, V.shift, L.zones[0] * red, L.zones[1] * red];
            } else if (aux && L.auxBoost) {
                // SPORT's right bar (0.7.0): the sport display's boost, 0..BOOST.max bar, blue to violet past 1 bar and red past 1.6; empty without it
                const fill = sweep ? clamp(V.rpm / maxR, 0, 1) : isNum(this.in.boost) ? clamp(this.in.boost / BOOST.max, 0, 1) : 0;
                u.u_d0 = [idxOf(fill), 0, 70, 70];
                u.u_d1 = [70, 0, 70 * 1.0 / BOOST.max, 70 * 1.6 / BOOST.max];
            } else {
                // the speedometer (0.3.0 the right ribbon; in SPORT the left one): 0..speedMax km/h along the line, lit in colour A up to the
                // car's speed (no red zone, no limit, no shift flash). The fill is the car's own value, not smoothed; the start-up sweep moves it with the tach's.
                const fill = sweep ? clamp(V.rpm / maxR, 0, 1) : V.speedOk ? clamp(this.in.speed / this.cfg.speedMax, 0, 1) : 0;
                u.u_d0 = [idxOf(fill), 0, 70, 70];
                u.u_d1 = [70, 0, 70, 70];
            }
        } else if (layer === 'read') {
            const sp = lay.speed;
            const txt = V.speedInt === null ? '--' : String(V.speedInt);
            const ns = numStyle(sp.wg, sp.wd, sp.h);
            const ly = layoutSlots(txt, sp.h, ns.xs);
            const sc = sp.h / 199;
            u.u_ls = [sp.x, sp.y, sp.h, V.speedOk ? ns.w : ns.w - 3.0];
            u.u_sd = [ly.g[0], ly.g[1], ly.g[2], V.speedOk ? 1 : 0];
            u.u_so = [ly.o[0], ly.o[1], ly.o[2], ns.xs];
            const frac = V.speedOk ? clamp(this.in.speed / this.cfg.speedMax, 0, 1) : 0;
            const top = sp.y + sp.h / 2 + 22 * sc + Math.max(ns.w, 0);      // a heavier numeral pushes the shelf down
            const unitMin = lay.shelf.a > 0.01 ? 0 : 0.8;
            const ky = lay.shelf.a > 0.01 ? top + 25 * sc + 4 * (D.lbl - 1) : sp.y + sp.h / 2 + 10 * sc + Math.max(ns.w, 0) + 6 + 17 * LBL.kmh * D.lbl * Math.max(sc, unitMin);
            u.u_rb = [sp.x, top, sc, frac];
            const un = unitAt(lay, sp.x, ky);                                  // M: on the right of the numeral
            u.u_ul = [un[0], un[1], LBL.kmh * D.lbl * Math.max(sc, unitMin), 1];   // without the shelf the unit sits closer, and not smaller than unitMin
            u.u_nv = [1 - this._mt(L)];                         // the numeral and its unit: in M the M font's text layers (NO DATA stays)
            const ms = this.meta.sprites[this.mode] || this.meta.sprites.COMFORT;
            u.u_ml = this.textLayers ? [0, 0, 0, 0] : [ms.x, ms.y, ms.w, ms.h];        // 0.7.0: the drive label (a text layer) says the car's mode there
            u.u_mp = [960, lay.tray.y + 21, 0.61 * Math.min(D.lbl, 1.2), lay.tray.a];
            u.u_tw = [960, lay.tray.y, 0.46, lay.tray.a];
            u.u_c0 = c4(th.ink, 0.55);
            u.u_c1 = c4(th.inkDim, lay.shelf.a);
            u.u_c2 = c4(th.accent, 1);
            u.u_c3 = c4(th.label, 0.8);
            u.u_c4 = c4(scaleC(th.plateHi, bgF), D.numGlow);              // alpha: a glow around the numeral (the neon design)
        } else if (layer === 'gear') {
            const i = this.in;
            const g = lay.gear;
            let gl = -1, sl = null;
            if (V.gearOk) {
                if (i.stage === 'P') gl = GLYPH.P; else if (i.stage === 'R') gl = GLYPH.R; else if (i.stage === 'N') gl = GLYPH.N;
                else if (i.stage === 'D') {
                    gl = isNum(i.gear) && i.gear >= 1 && i.gear <= 9 ? i.gear : GLYPH.D;
                    sl = i.program === 'M' ? 'SEL_M' : i.program === 'S' ? 'SEL_S' : 'SEL_D';
                }
            } else gl = GLYPH['-'];
            const ns = numStyle(g.wg, g.wd, g.h);
            if (this._mt(L) > 0.5) gl = -1;                     // in M the M font's text layer draws the gear (from half way into M; the gear layer has no alpha left for it)
            u.u_gd = [gl, g.x, g.y, g.h];
            u.u_gw = [V.gearOk ? ns.w : ns.w - 1.5, V.gearOk ? 1 : 0, sl ? lay.sel.a : 0, ns.xs];
            const sp = sl ? this.meta.sprites[sl] : this.meta.sprites.SEL_D;
            u.u_sr = [sp.x, sp.y, sp.w, sp.h];
            u.u_sp = [lay.sel.x, lay.sel.y, lay.sel.h / 19.6, lay.sel.a];
            u.u_ch = [lay.chev.x, lay.chev.y, lay.chev.s, V.shift * lay.chev.a];
            const r = lay.rpm;
            const rt = V.rpmOk ? String(clamp(Math.round(this.in.rpm / 10) * 10, 0, 9990)) : '----';
            const ry = layoutNum(rt, r.h, this.meta);
            u.u_rg = ry.g;
            u.u_ro = ry.o;
            u.u_rp = [r.x, r.y, r.h, V.rpmOk ? r.a : r.a * 0.5];
            u.u_rl = [r.x, r.y + r.h / 2 + 13 + 4 * (D.lbl - 1), LBL.rpm * D.lbl, r.a * 0.9];
            // the predicted limit chip: why the redline is lower than the ceiling, and where it is
            const showLim = V.redl.reason !== 'none' && V.rpmOk;
            const lt = layoutNum(String(Math.round(V.redl.rpm / 50) * 50), lay.lim.h, this.meta);
            u.u_lg = lt.g;
            const cs = this.meta.sprites[V.redl.reason === 'hot' ? 'HOTOIL' : 'COLDOIL'];
            const ls = LBL.lim, lh = lay.lim.h, lw = this.meta.sprites.LIMIT.w * ls, cw = cs.w * ls;
            // one line, centred on lim.x: LIMIT, the four digits (0.7 digit heights apart), the reason; 7 px between the pieces
            const pw = 0.7 * lh, total = lw + 7 + 4 * pw + 7 + cw;
            u.u_lp = [lay.lim.x - total / 2 + lw + 7 + 2 * pw, lay.lim.y, lh, showLim ? 1 : 0];
            u.u_lr = [cs.x, cs.y, cs.w, cs.h];
            u.u_c0 = c4(th.ink, V.tint);
            // the alphas carry the palette's zoneB (the limit chip and the shift chevrons) as r, g, b
            u.u_c1 = c4(th.accent, th.zoneB[0]);
            u.u_c2 = c4(th.label, th.zoneB[1]);
            u.u_c3 = c4(th.zoneC, th.zoneB[2]);
        } else if (layer === 'shift') {
            // shift lights (SPORT): lit from both ends towards the middle as the rpm nears the shift point, all flashing at the limit
            const sb = lay.shift, i = this.in;
            // in M the same layer is one long unlit segment: the hairline between the gear and the speed (line 1), never lit
            const shiftAt = V.redl.rpm - this.cfg.shiftBefore;
            const fwd = V.rpmOk && isNum(i.gear) && i.gear >= 1 && i.stage === 'D';
            const still = 1 - clamp(sb.line, 0, 1);
            const lit = fwd ? clamp((i.rpm - (shiftAt - 1800)) / 1800, 0, 1) * still : 0;
            const flash = fwd && i.rpm >= V.redl.rpm - 150 && still > 0.5 ? (this.shiftPhase < 0.5 ? 1 : 0) : 0;
            u.u_sb = [sb.x, sb.y, sb.w, sb.h];
            u.u_sl = [lit, flash, sb.a, Math.max(1, Math.round(sb.n))];
            u.u_c0 = c4(th.accent3, 1);
            u.u_c1 = c4(th.accent, 1);
            u.u_c2 = c4(mixC(scaleC(th.plateHi, 0.9), th.ink, 1 - still), 1);
        } else if (layer === 'info') {
            // the info block's cards, the car outline, the ring and the hairline of its layout, in the plates' colour
            const IL = infoLayout(this.cfg, this.to.key);
            const neon = D.rim > 1.5;
            u.u_c0 = c4(scaleC(th.card, bgF), 0.55 * mix(0.45, 1, th.spot) * (neon ? 0.8 : 1));       // fainter with a weak spot
            u.u_c1 = c4(th.accent, 0.9);
            u.u_r0 = IL.cards[0].slice(); u.u_r1 = IL.cards[1].slice(); u.u_r2 = IL.cards[2].slice();
            u.u_ik = IL.car.slice(); u.u_io = IL.ring.slice(); u.u_il = IL.line.slice();
            u.u_i1 = [10, this._infoShown() ? 1 : 0, D.rim, 0];
        } else if (layer === 'temps') {
            const keep = 1 - this._mt(L);                       // in M (with text layers) the left screen's rows instead
            const a = Object.assign({}, lay.cool, { a: lay.cool.a * keep }), b = Object.assign({}, lay.oil, { a: lay.oil.a * keep });
            const ta = layoutTemp(V.coolOk ? String(clamp(Math.round(this.in.coolant), -40, 215)) : '--', a.h, this.meta);
            const tb = layoutTemp(V.oilOk ? String(clamp(Math.round(this.in.oil), -40, 215)) : '--', b.h, this.meta);
            const nsA = numStyle(300, 80, a.h);
            u.u_ta = [a.x + ta.width / 2, a.y, a.h, V.coolOk ? nsA.w : nsA.w - 1.2];
            u.u_tb = [b.x + tb.width / 2, b.y, b.h, V.oilOk ? nsA.w : nsA.w - 1.2];
            u.u_da = [ta.g[0], ta.g[1], ta.g[2], V.coolOk ? 1 : 0];
            u.u_db = [tb.g[0], tb.g[1], tb.g[2], V.oilOk ? 1 : 0];
            u.u_oa = [ta.o[0], ta.o[1], ta.o[2], ta.width / 2 + 16];
            u.u_ob = [tb.o[0], tb.o[1], tb.o[2], tb.width / 2 + 16];
            const sa = this.meta.sprites.COOLANT, sb = this.meta.sprites.OIL, ss = LBL.temp * D.lbl;
            u.u_la = [a.x + sa.w * ss / 2, a.y - a.h / 2 - 17 - 5 * (D.lbl - 1), ss, a.a];
            u.u_lb = [b.x + sb.w * ss / 2, b.y - b.h / 2 - 17 - 5 * (D.lbl - 1), ss, b.a];
            const fa = V.coolOk ? clamp((this.in.coolant - COOLANT_RANGE[0]) / (COOLANT_RANGE[1] - COOLANT_RANGE[0]), 0, 1) : 0;
            const fb = V.oilOk ? clamp((this.in.oil - OIL_RANGE[0]) / (OIL_RANGE[1] - OIL_RANGE[0]), 0, 1) : 0;
            u.u_ba = [a.x, a.y + a.h / 2 + 12, ROWS.w, fa];
            u.u_bb = [b.x, b.y + b.h / 2 + 12, ROWS.w, fb];
            u.u_wm = [clamp((this.oilReady() - OIL_RANGE[0]) / (OIL_RANGE[1] - OIL_RANGE[0]), 0, 1), this._warmOn() ? 0.85 : 0, 0, 0];     // 0.8.0: the oil bar's warm mark
            u.u_c0 = c4(th.zoneA, a.a);
            u.u_c1 = c4(th.zoneB, b.a);
            u.u_c2 = c4(th.ink, 1);
            u.u_c3 = c4(th.label, 0.85);
        }
        return u;
    }

    _infoShown() { return this.cfg.info !== false; }

    /** The text layers: the info block's in the current design's layout (the same twelve keys in every layout), then the speedometer's
     *  numerals (text only in SPORT; placed along the left scale of the look shown). */
    slots() { return infoLayout(this.cfg, this.to.key).slots.concat(this._scaleSlots(this.to), M_SLOTS, xSlots(this.to.key)); }

    _scaleSlots(L) {
        if (L._scale) return L._scale;
        if (L.key === 'm') { L._scale = this._mScaleSlots(); return L._scale; }
        const rib = this._ribbonsOf(L);
        const out = SCALE_KEYS.map((key, n) => {
            const k = n % SCALE.n, path = rib[n < SCALE.n ? 0 : 1].path;
            const want = k * 70 / (SCALE.n - 1);
            let j = 0; while (j < path.length - 2 && path[j + 1][4] < want) j++;
            const a = path[j], b = path[j + 1], f = clamp((want - a[4]) / Math.max(b[4] - a[4], 1e-6), 0, 1);
            const g = SCALE_LOOK[L.key] || SCALE_LOOK.comfort;
            const x = mix(a[0], b[0], f) - mix(a[2], b[2], f) * g.off, y = mix(a[1], b[1], f) - mix(a[3], b[3], f) * g.off;
            return Object.assign(SL(key, Math.round(x - g.w / 2), Math.round(y - g.h / 2), g.w, g.h, 'center', 0, 4, 'ink'), { font: 'm' });
        });
        L._scale = out;
        return out;
    }

    /** M's scale keys (0.6.0): the rev counters' numerals at their thousands, beside the band's inner edge (left of the left one, mirrored on the
     *  right), and at the odd keys (1, 3, 5) the labels of the left screen's bars (coolant: sn, oil: rn) under the bars' start, middle and end. */
    _mScaleSlots() {
        const S = M_SIDE, N = S.num, maxR = this.cfg.rpmMax;
        return SCALE_KEYS.map((key, n) => {
            const k = n % SCALE.n, right = n >= SCALE.n;
            if (k % 2 === 1 && k < SCALE.n - 1) {
                const b = S.bars[right ? 1 : 0], j = (k - 1) / 2;
                return SLM(key, b.x + j * (b.w / 2 - 40), b.y + 24, 80, 15, ['left', 'center', 'right'][j], 'tx', 'inkDim');
            }
            const fk = clamp(k * 1000 / maxR, 0, 1), y = mY(fk), x = hyp(S.inn, y) + (fk >= 1 ? N.top : N.gap);
            return SLM(key, right ? 1920 - x - N.w : x, y, N.w, N.cap, right ? 'right' : 'left', 'sq', 'ink');
        });
    }

    /**
     * The info block's strings and colours, one per INFO_SLOTS entry: { key: { text, color: [r, g, b, a] } }. Nothing valid gives a dash,
     * never a last value. Colours follow the palette, the brightness and the start-up reveal (quantised, so they change rarely).
     */
    info() {
        const V = this.view, i = this.in;
        const out = {};
        if (!V || !V.L) return out;
        const th = V.L.th;
        const shown = this._infoShown();
        const lvl = clamp(this.dayLevel * (this.cfg.brightness / 100), 0.2, 1);
        const q = (x) => Math.round(x * 20) / 20;
        const tone = (k) => { const c = th[k] || th.ink; return [q(c[0] * lvl), q(c[1] * lvl), q(c[2] * lvl), shown ? q(this.reveal * this.vis) : 0]; };
        const num = (v, d) => (isNum(v) ? v.toFixed(d) : null);
        const t = {};
        const bowl = !!infoLayout(this.cfg, this.to.key).bowlKeys;
        const cons = isNum(i.cons) ? '\u00d8 ' + num(i.cons, 1) + (i.consUnit ? ' ' + i.consUnit : '') : '\u00d8 ' + DASH;
        const fuel = isNum(i.fuel) ? Math.round(i.fuel) + (bowl ? ' L' : ' l') : '';
        if (bowl) {
            // the APEX prototype's bowl: REMAINING RANGE, the number, KM, then fuel and consumption
            t.lbl0 = 'REMAINING RANGE';
            t.val0 = isNum(i.range) ? String(Math.round(i.range)) : DASH;
            t.unit0 = 'KM';
            t.sub0 = (fuel ? fuel + '   \u00b7   ' : '') + cons;
        } else {
            // column 0: range (fuel on the right of its label), average consumption
            t.lbl0 = 'RANGE';
            t.val0 = isNum(i.range) ? Math.round(i.range) + ' km' : DASH;
            t.unit0 = fuel;
            t.sub0 = cons;
        }
        // column 1: tyre pressures in the car's unit (bar with a decimal, psi and kPa whole)
        const pu = i.pUnit;
        t.lbl1 = 'TYRES' + (pu ? ' \u00b7 ' + pu.toUpperCase() : '');
        const tyres = i.tyres || {};
        ['FL', 'FR', 'RL', 'RR'].forEach((c) => {
            const v = tyres[c];
            t['t' + c] = isNum(v) ? (pu === 'bar' || (!pu && v < 10) ? v.toFixed(1) : String(Math.round(v))) : DASH;
        });
        // column 2: now playing, else the trip
        const title = typeof i.title === 'string' ? i.title : '';
        if (title) {
            t.lbl2 = 'NOW PLAYING';
            t.ln2a = title;
            t.ln2b = typeof i.artist === 'string' && i.artist ? i.artist : '';
        } else {
            t.lbl2 = 'TRIP';
            const km = isNum(i.tripKm) ? Math.round(i.tripKm) + ' km' : DASH;
            const tm = isNum(i.tripMin) ? Math.floor(i.tripMin / 60) + ':' + ('0' + Math.round(i.tripMin % 60)).slice(-2) : DASH;
            t.ln2a = km + '  \u00b7  ' + tm;
            t.ln2b = '\u00d8 ' + (isNum(i.avgSpeed) ? Math.round(i.avgSpeed) + ' ' + (i.speedUnit || 'km/h') : DASH);
        }
        // the scales' numerals: COMFORT only (swap looks), once the look has settled (they do not travel with a morph)
        const scaleOn = !!this.to.speedScale && (!this.from || this.morphT >= 1);
        const sa = q(this.reveal * this.vis);
        const red = this.cfg.ceiling / 1000;
        const twin = !!this.to.twin, sg = SCALE_LOOK[this.to.key] || SCALE_LOOK.comfort;
        const mScale = this.to.key === 'm', maxK = Math.floor(this.cfg.rpmMax / 1000);
        SCALE_KEYS.forEach((key, n) => {
            const k = n % SCALE.n, rev = n >= SCALE.n || twin;           // a rev counter's numeral (M: both scales)
            if (mScale && k % 2 === 1 && k < SCALE.n - 1) {               // M: the left screen's bar labels
                const b = M_SIDE.bars[n >= SCALE.n ? 1 : 0], j = (k - 1) / 2;
                t[key] = !scaleOn ? '' : String(Math.round(mix(b.lo, b.hi, j / 2)));
                return;
            }
            const on = mScale ? k <= maxK && k % 2 === 0 : true;          // M: the even thousands (an odd top, 7, would crowd the 6)
            t[key] = !scaleOn || !on ? '' : sq(!rev ? String(Math.round(k * this.cfg.speedMax / (SCALE.n - 1))) : sg.odd || k % 2 === 0 || k === SCALE.n - 1 ? String(k) : '');
        });
        // M's own text layers (0.6.0): the gear and the speed as the shaders would show them (a dash / dashes without data), the temperatures
        const g = V.gearOk ? (i.stage === 'D' ? (isNum(i.gear) && i.gear >= 1 && i.gear <= 9 ? String(i.gear) : 'D') : i.stage === 'P' || i.stage === 'R' || i.stage === 'N' ? i.stage : '-') : '-';
        t.mGear = sq(g);
        t.mSpeed = sq(V.speedInt === null ? '--' : String(V.speedInt));
        t.mUnit = V.speedOk ? 'km/h' : '';                                // NO DATA (the read layer's) instead
        t.mCoolL = 'COOLANT'; t.mOilL = 'OIL';
        t.mCoolV = (V.coolOk ? String(Math.round(i.coolant)) : DASH) + ' \u00b0C';
        t.mOilV = (V.oilOk ? String(Math.round(i.oil)) : DASH) + ' \u00b0C';
        if (!this._mt(V.L)) M_KEYS.forEach((key) => { t[key] = ''; });      // nothing to send while they cannot be seen
        // the drive label (0.7.0): the car's drive mode by its own name, and the gearbox's programme in D (S sport, M manual); a dash without it
        const settled = !this.from || this.morphT >= 1;
        const prog = i.stage === 'D' && (i.program === 'S' || i.program === 'M') ? '  \u00b7  ' + i.program : '';
        t.drv = settled ? (driveName(i.driveMode) || DASH) + prog : '';
        // the warm-up / turbo cool-down line (0.8.0): its text and its colour come from the warm-up's state; nothing during a morph
        const W = this.warmState;
        t.wrm = settled ? W.text : '';
        const boostOn = settled && this.to.auxBoost;
        t.bstL = boostOn ? 'BOOST' : '';
        t.bstV = !boostOn ? '' : isNum(i.boost) ? (pu === 'psi' ? Math.round(i.boost * 14.5038) + ' psi' : pu === 'kPa' ? Math.round(i.boost * 100) + ' kPa' : i.boost.toFixed(1) + ' bar')
            : DASH + (pu === 'psi' ? ' psi' : pu === 'kPa' ? ' kPa' : ' bar');
        const ma = q(this.reveal * this.vis * this._mt(V.L));
        this.slots().forEach((sl) => {
            const n = SCALE_KEYS.indexOf(sl.key);
            const c = n >= 0 && !mScale && (n >= SCALE.n || twin) && n % SCALE.n >= red ? tone('accent') : tone(sl.key === 'wrm' ? W.tone : sl.tone);     // COMFORT: the rev counter's numerals at the ceiling and past it
            if (n >= 0) c[3] = scaleOn ? sa : 0;
            if (M_KEYS.indexOf(sl.key) >= 0) c[3] = ma;                  // whatever the info block's setting: these are readings
            if (X_KEYS.indexOf(sl.key) >= 0) c[3] = t[sl.key] ? sa : 0;
            out[sl.key] = { text: t[sl.key], color: c };
        });
        return out;
    }

    /**
     * Where everything is drawn in this frame, for the layout test (test/layout.test.js) and the layer rectangles: the boxes
     * [x0, y0, x1, y1] (panel px) of what the reading layers draw, each for the widest thing it can show (a three-digit speed, a
     * four-digit rpm, three-digit temperatures, the limit line, NO DATA), and each ribbon's centre line (points with their
     * outward normal) with how far its paint reaches on its inner and outer side. Text layers are measured by the test (it has
     * the font's advances); their slots are in slots().
     */
    layoutBoxes() {
        const V = this.view;
        if (!V || !V.L) return { boxes: [], ribbons: [] };
        const L = V.L;
        const ribbons = this._ribbonsOf(L);
        const boxes = this._boxesOf(L).filter((b) => !b.hidden);
        ribbons.forEach((r) => r.numerals.forEach((n, k) => boxes.push({ id: r.name + ' numeral ' + k, layer: r.name, box: n })));
        return { boxes: boxes, ribbons: ribbons };
    }

    /** The boxes of what the reading layers draw in a look's layout (see layoutBoxes); kept on the look, which never changes. A box `hidden`: its
     *  layer draws it with alpha 0 in this look (M's text layers stand in), so it counts for the layer's rectangle but not for the layout. */
    _boxesOf(L) {
        const key = this.cfg.design + (this.textLayers ? ' text' : '');
        if (L._boxes && L._boxesFor === key) return L._boxes;
        const lay = L.lay, D = designOf(this.cfg), meta = this.meta, mt = this._mt(L) >= 1;
        const em = (meta.glyphPt || 211.37) / (meta.digitH || 145);
        const adv = (ch) => (meta.glyphs[ch] ? meta.glyphs[ch].adv : 0.5) * em;          // glyph width per px of digit height
        const B = [];
        const add = (id, layer, b, hidden) => { B.push({ id: id, layer: layer, box: b.map((v) => Math.round(v * 10) / 10), hidden: !!hidden }); };
        const lbl = (name, x, y, sc) => { const sp = meta.sprites[name]; const hw = (sp.w - 16) * sc / 2, hh = 11 * sc; return [x - hw, y - hh, x + hw, y + hh]; };
        // the speed (read layer)
        const sp = lay.speed, ns = numStyle(sp.wg, sp.wd, sp.h), sc = sp.h / 199;
        const sl = layoutSlots('888', sp.h, ns.xs);   // as uniforms('read') lays the digits out
        const half = Math.max(Math.abs(sl.o[0]), Math.abs(sl.o[2])) + adv('8') * sp.h * ns.xs / 2 + Math.max(ns.w, 0);
        add('speed', 'read', [sp.x - half, sp.y - sp.h / 2 - Math.max(ns.w, 0), sp.x + half, sp.y + sp.h / 2 + 10 * sc + Math.max(ns.w, 0)], mt);
        const top = sp.y + sp.h / 2 + 22 * sc + Math.max(ns.w, 0);
        if (lay.shelf.a > 0.01) add('shelf', 'read', [sp.x - 246 * sc, top, sp.x + 246 * sc, top + 30 * sc]);
        const unitMin = lay.shelf.a > 0.01 ? 0 : 0.8;
        const ky = lay.shelf.a > 0.01 ? top + 25 * sc + 4 * (D.lbl - 1) : sp.y + sp.h / 2 + 10 * sc + Math.max(ns.w, 0) + 6 + 17 * LBL.kmh * D.lbl * Math.max(sc, unitMin);
        const un = unitAt(lay, sp.x, ky);
        add('kmh', 'read', lbl('KMH', un[0], un[1], LBL.kmh * D.lbl * Math.max(sc, unitMin)), mt);
        add('nodata', 'read', lbl('NODATA', un[0], un[1], LBL.kmh * D.lbl * Math.max(sc, unitMin) * 1.5));
        if (lay.tray.a > 0.01) {
            add('wordmark', 'read', lbl('NSK', 960, lay.tray.y, 0.46));
            add('mode', 'read', lbl(meta.sprites[L.mode] ? L.mode : 'COMFORT', 960, lay.tray.y + 21, 0.61 * Math.min(D.lbl, 1.2)), this.textLayers);   // the drive label instead (0.7.0)
        }
        if (lay.shift.a > 0.01) add('shift', 'shift', [lay.shift.x - lay.shift.w / 2, lay.shift.y - lay.shift.h / 2, lay.shift.x + lay.shift.w / 2, lay.shift.y + lay.shift.h / 2]);
        // the gear block (gear layer)
        const g = lay.gear, gs = numStyle(g.wg, g.wd, g.h);
        const gw = Math.max(adv('D'), adv('N'), adv('8')) * g.h * gs.xs / 2 + Math.max(gs.w, 0);
        add('gear', 'gear', [g.x - gw, g.y - g.h / 2 - Math.max(gs.w, 0), g.x + gw, g.y + g.h / 2 + 6 * g.h / 200 + Math.max(gs.w, 0)], mt);
        if (lay.sel.a > 0.01) add('sel', 'gear', lbl('SEL_D', lay.sel.x, lay.sel.y, lay.sel.h / 19.6));
        const r = lay.rpm;
        if (r.a > 0.01) {
            const ry = layoutNum('9990', r.h, meta);
            add('rpm', 'gear', [r.x - ry.width / 2 - adv('8') * r.h / 4, r.y - r.h / 2, r.x + ry.width / 2 + adv('8') * r.h / 4, r.y + r.h / 2]);
            add('rpmLabel', 'gear', lbl('RPM', r.x, r.y + r.h / 2 + 13 + 4 * (D.lbl - 1), LBL.rpm * D.lbl));
        }
        if (lay.chev.a > 0.01) { const c = lay.chev; add('chevrons', 'gear', [c.x - 1.16 * c.s, c.y - 0.66 * c.s, c.x + 1.16 * c.s, c.y + 0.78 * c.s]); }
        const lh = lay.lim.h, ls = LBL.lim, cs = meta.sprites.COLDOIL, pw = 0.7 * lh;
        const lt = meta.sprites.LIMIT.w * ls + 7 + 4 * pw + 7 + cs.w * ls;
        add('limit', 'gear', [lay.lim.x - lt / 2, lay.lim.y - Math.max(lh / 2, 11 * ls) - 1, lay.lim.x + lt / 2, lay.lim.y + Math.max(lh / 2, 11 * ls) + 1]);
        // the temperature rows (temps layer)
        [['coolant', lay.cool, 'COOLANT'], ['oil', lay.oil, 'OIL']].forEach((x) => {
            const a = x[1];
            if (a.a < 0.01) return;
            const tw = layoutTemp('215', a.h, meta).width, ss = LBL.temp * D.lbl;
            const ly = a.y - a.h / 2 - 17 - 5 * (D.lbl - 1);
            add(x[0] + 'Label', 'temps', lbl(x[2], a.x + meta.sprites[x[2]].w * ss / 2, ly, ss), mt);
            add(x[0], 'temps', [a.x, a.y - a.h / 2, a.x + Math.max(ROWS.w, tw + 16 + 24), a.y + a.h / 2 + (x[0] === 'oil' ? 17 : 14)], mt);     // the oil bar's warm mark reaches 4 px past it
        });
        // M's left screen: its two bars (the mside layer's), with their start marks and slanted ends; only with their words (text layers)
        if (L.ms >= 1) M_SIDE.bars.forEach((b, j) => add(['coolantBar', 'oilBar'][j], 'mside', [b.x - 9, b.y - 9, b.x + b.w + 3, b.y + 4], !mt));
        L._boxes = B; L._boxesFor = key;
        return B;
    }

    /** Each ribbon's centre line as the shader draws it (points: x, y, the outward normal, idx) and how far its paint reaches on each side. In M the
     *  mside layer's two rev counters instead (0.6.0): the middle of the rim and the inner edge, reaching to the rim outside and the edge inside. */
    _ribbonsOf(L) {
        if (L.ms >= 1) return this._mRibbons();
        return [['dial_l', L.tach], ['dial_r', L.aux]].map((x) => {
            const gg = x[1], st = gg.st, k = gg.k, sharp = this._sharp(gg), side = this._orient(k);
            const pts = [];
            const q = []; for (let i = 0; i < NK; i++) q.push([k[2 * i], k[2 * i + 1]]);
            const ext = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]];
            const Q = [ext(q[0], q[1])].concat(q, [ext(q[NK - 1], q[NK - 2])]);
            for (let i = 0; i < NK - 1; i++) {
                const sa = Q[i + 1], sb = Q[i + 2], sm = Q[i], sn = Q[i + 3];
                const ab = [sb[0] - sa[0], sb[1] - sa[1]];
                const m = [mix((sb[0] - sm[0]) * 0.5, ab[0], sharp), mix((sb[1] - sm[1]) * 0.5, ab[1], sharp)];
                const n = [mix((sn[0] - sa[0]) * 0.5, ab[0], sharp), mix((sn[1] - sa[1]) * 0.5, ab[1], sharp)];
                for (let j = 0; j < 8; j++) {
                    const t = j / 8, t2 = t * t, t3 = t2 * t;
                    const h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2];
                    const dh = [6 * t2 - 6 * t, 3 * t2 - 4 * t + 1, 6 * t - 6 * t2, 3 * t2 - 2 * t];
                    const P = [0, 1].map((c) => sa[c] * h[0] + m[c] * h[1] + sb[c] * h[2] + n[c] * h[3]);
                    const T = [0, 1].map((c) => sa[c] * dh[0] + m[c] * dh[1] + sb[c] * dh[2] + n[c] * dh[3]);
                    const tl = Math.hypot(T[0], T[1]) || 1;
                    pts.push([P[0], P[1], side * T[1] / tl, -side * T[0] / tl, (i + t) * 70 / (NK - 1)]);
                }
            }
            pts.push([q[NK - 1][0], q[NK - 1][1], pts[pts.length - 1][2], pts[pts.length - 1][3], 70]);
            const hw = st[SI.w] / 2, cap = st[SI.numSize] * 0.686, num = st[SI.num] > 0.02;
            const inner = hw + Math.max(26 * st[SI.band], st[SI.tick] > 0.02 ? 4 + st[SI.tickLen] : 0);
            const outer = hw + 88 * st[SI.band] * st[SI.bandOut] + 34 * st[SI.halo] * 0.5;
            // the numerals 0..7 the shader draws at every 10th step, upright, numOff px along the normal (+ outwards): one box each
            const numerals = [];
            const em = (this.meta.glyphPt || 211.37) / (this.meta.digitH || 145);
            if (num) {
                for (let n = 0; n <= 7; n++) {
                    const p = pts.reduce((a, b) => (Math.abs(b[4] - n * 10) < Math.abs(a[4] - n * 10) ? b : a));
                    const cx = p[0] + p[2] * st[SI.numOff], cy = p[1] + p[3] * st[SI.numOff];
                    const hwN = (this.meta.glyphs[String(n)] ? this.meta.glyphs[String(n)].adv : 0.45) * em * cap / 2;
                    numerals.push([cx - hwN, cy - cap / 2, cx + hwN, cy + cap / 2]);
                }
            }
            return { name: x[0], path: pts, inner: inner, outer: outer, numerals: numerals };
        });
    }

    /** M's rev counters for the layout (0.6.0): a path along the band's inner edge (its outward normal towards the screen), reaching 1.5 px inwards
     *  (the edge's bright line) and outwards over the band, the gap and the rim (its widest) */
    _mRibbons() {
        if (this._mRib) return this._mRib;
        const S = M_SIDE, pts = [];
        let outer = 0;
        for (let i = 0; i <= 70; i++) {
            const y = mY(i / 70), xr = hyp(S.rim, y), xi = hyp(S.inn, y), sl = hypSlope(S.inn, y), c = 1 / Math.sqrt(1 + sl * sl);
            pts.push([xi, y, -c, sl * c, i]);
            outer = Math.max(outer, (xi - xr) * c + 2);
        }
        const mirror = pts.map((p) => [1920 - p[0], p[1], -p[2], p[3], p[4]]);
        this._mRib = [{ name: 'mside_l', path: pts, inner: 1.5, outer: outer, numerals: [] }, { name: 'mside_r', path: mirror, inner: 1.5, outer: outer, numerals: [] }];
        return this._mRib;
    }

    /** A reading layer's rectangle: round everything it can draw in the layout shown and, while the look changes, the one it comes from. */
    _layerRect(layer, pad) {
        const looks = [this.to];
        if (this.from && this.morphT < 1) looks.push(this.from);
        let u = null;
        looks.forEach((L) => this._boxesOf(L).forEach((b) => { if (b.layer === layer) u = unionOf(u, b.box); }));
        if (!u) { const sb = this.to.lay.shift; u = [sb.x - sb.w / 2, sb.y - sb.h / 2, sb.x + sb.w / 2, sb.y + sb.h / 2]; }
        return rect4(u[0] - pad, u[1] - pad, u[2] + pad, u[3] + pad);
    }

    /** corner sharpness of a track: 1 for the polyline looks, 0 for the smooth ones, blended with the style while morphing */
    _sharp(g) {
        const gap = g.st[SI.gap];
        return clamp(gap * 3.3, 0, 1);      // sport 0.3 -> 1, motor 0.22 -> 0.73 (its line is nearly straight), the rest 0
    }
}

module.exports = {
    NskModel, MODES, DEFAULTS, MORPH_MS, STARTUP_MS, LAY, THEMES, STYLE_KEYS, TACH_STYLE, AUX_STYLE, ZONES, NK, INFO, INFO_SLOTS, INFO_LAYOUTS, DESIGNS,
    SCALE, SCALE_KEYS, M_KEYS, X_KEYS, BOOST, M_SIDE, M_F, MFONT, sq, mY,
    modeFromDrive, driveName, predictRedline, oilReadyAt, layoutText, layoutTab, layoutTemp, layoutNum, layoutSlots, numStyle, lerpTree, look, GLYPH, blendLook,
};
