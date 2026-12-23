'use strict';
/**
 * nsk_model.js - the pure model of Neskuchno: what to draw for a set of car signals. No I/O, no timers, no clock of its
 * own: the engine (nsk_engine.js) and the offline preview (tools/make_preview.js) both call it, so the previews are
 * rendered from the same numbers the car would get.
 *
 *   const m = new NskModel(atlasMeta, config);
 *   m.step(dtMs, input);                      // input: the car's signals, null = not valid (see below)
 *   m.uniforms('mside')   ->  { u_st: [..], ... }       // per layer, what the shader declares
 *   m.rect('mside')       ->  [x, y, w, h]
 *
 * input = { rpm, speed, coolant, oil (numbers or null), stage ('P'|'R'|'N'|'D'|null), gear (-1..9|null), program
 *           ('D'|'S'|'M'), driveMode (raw wire number / name or null), dayNight (1 day, 2 night, or null), boost, torque, gearbox (0.8.0),
 *           and the info block's }
 *
 * The look began as a port of the APEX web prototype (src/engine/geometry.ts, track.ts, src/theme/tokens.ts): a gauge was a ribbon, a
 * spline centre line with a dark channel, a lit part, tapered metal plates, ticks and numerals (layers dial_l and dial_r, shaders/dial.glsl).
 * Since SPORT went (Dec 7 2026) every look draws with layers of its own (M: mside and mgauge; ID8: hexa; ID8 SPORT: isport and isrev; WHITE
 * RING: rings and wring), so the ribbons, which no look drew any more, were taken out (0.9.6). Changing the mode fades one look's layers
 * into the other's and blends colours and layout.
 *
 * Rules that matter for safety (docs/SAFETY.md):
 *   - the speed numeral is the car's speed rounded to a whole km/h. No scaling, offset or smoothing. Only the needle /
 *     bar (rpm) is smoothed, and with a time constant of 60 ms.
 *   - a signal that is null (missing or stale, judged by nsk_signals.js) is shown as dashes / a dim, empty track. The
 *     model never keeps a last value to show it as live.
 *   - the predicted redline is computed only from a valid oil temperature; without it only the nominal ceiling is shown.
 *   - nothing the model draws sits in a factory zone (shared/visible.js, checked by test/layout.test.js and tools/zone_check.py).
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */
const { Warmup } = require('./nsk_warmup');       // 0.8.0: the warm-up and turbo cool-down line (pure, like this model)

// 0.7.0 (the owner, Dec 3 2026): three looks only. COMFORT for the car's Comfort, Individual, Eco Pro and Adaptive, SPORT for Sport and Sport+,
// M by hand; MOTORSPORT, STEALTH and INDIVIDUAL (with its accents) are gone. The car's own drive mode is shown on every look (drive label).
// 0.9.0 (the owner, Dec 5 2026: "all the designs"): four more looks by hand, each drawn by a layer of its own as M is: ID8 (the curved-display
// clusters' chevrons, layer hexa), ID8 SPORT (the mode ID8M: an arrow of tiles with the car, a slanted rev bar, layer isport), WHITE RING and
// FIVE DIAL (round dials, layer rings). M is the iDrive 7 M cars' own already.
// Dec 6 2026 (the owner: "remove the 5 dial theme"): FIVE DIAL is gone; a saved choice of it shows M. The rings layer is WHITE RING's alone.
// They need the service's text layers (their numerals and readings are text): without them the mode shows M.
// Dec 5 2026 (the owner: "remove the comfort theme"): COMFORT is gone. The car's Comfort, Individual, Eco Pro and Adaptive show ID8M (the
// owner's pick; M without text layers); M (an M car's cluster) is the default, a saved choice that is gone, and the four looks without text layers.
// Dec 7 2026 (the owner: "remove the SPORT cluster"): SPORT is gone; a saved choice of it shows M, and so do the car's Sport and Sport+ in
// AUTO (M is the M cars' own look). Its arch, its speed bar, its boost bar and the design's bowl layout (SPORT's alone) went with it.
// 0.10.0 (the owner, Dec 9 2026: "add a new cluster 1:1 as in this picture"): CURVE, BMW's curved-display cluster after the owner's picture, by
// hand (layer curve); its numerals and readings are text layers too.
// 0.11.0 (the owner, Dec 9 2026: a picture of a lens-shaped cluster, "a new look after it"): LENS, by hand; its dials share the shift layer
// with M's rail, its road the isport layer with ID8 SPORT's plate (64 of 64 layers); its numerals and readings are text layers too.
// 0.12.0 (the owner, Dec 9 2026: a second picture of the lens-shaped cluster, warm, "a separate new look"): AMBER, by hand; LENS's machinery
// (the same two layers) with its own outline, scales, bezel and amber light.
// 0.15.0 (the owner, Dec 10 2026, chose it from three new concepts: "HORIZON"): HORIZON, by hand; the rpm as dawn on a horizon, drawn in the
// rings layer with WHITE RING's dials (each part skipped while its alpha is 0); its numerals and readings are text layers too.
// 0.16.0 (the owner, Dec 10 2026: "make the poker theme a look of its own, but let's improve it"): POKER, by hand; 0.18.0 (Dec 12 2026) redrawn
// after the owner's picture: two dials ringed with casino chips, the drive mode in a red box between them over three cards (the oil, the boost,
// the coolant), the road with the car under them (the bg, mgauge, hexa, assist, temps, isport and info layers' parts, each skipped while its
// alpha is 0); its numerals and readings are text layers.
const MODES = ['M', 'ID8', 'ID8M', 'RING', 'CURVE', 'LENS', 'AMBER', 'HORIZON', 'POKER'];
const HOME = 'M';
const NEEDS_TEXT = ['ID8', 'ID8M', 'RING', 'CURVE', 'LENS', 'AMBER', 'HORIZON', 'POKER'];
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
    // M since 0.5.0 (the owner's pick, Dec 2 2026): the M cars' own layout (F90 M5, F92 M8): black, two rev counters with a white rim and a red fill,
    // a big gear over the speed. The rim is plateHi (light here); the info block's cards keep a dark colour of their own (card)
    M: { accent: '#f40806', accent2: '#ffffff', accent3: '#f4a805', zoneA: '#c0211a', zoneB: '#ff3b24', zoneC: '#ff1a12', bg0: '#0b0b0e', bg1: '#000000', plate: '#3a3a40', plateHi: '#d6d7dc', card: '#1b1b20', ink: '#f8f8f8', inkDim: '#a2a5ad', label: '#8b8f97', sync: 0, dim: 1 },
    // 0.9.0. ID8: the curved display's road view: dark blue-grey glass wedges, a cool white light strip warming at its foot, a silver edge
    ID8: { accent: '#ff3b30', accent2: '#ffffff', accent3: '#ffb050', zoneA: '#eef5ff', zoneB: '#ffc27a', zoneC: '#ff3b30', bg0: '#0a0e14', bg1: '#000000', plate: '#1b2533', plateHi: '#2c3a4e', card: '#121a26', ink: '#f3f7fc', inkDim: '#a8b4c2', label: '#7d8999', sync: 0, dim: 1 },
    // ID8 SPORT (the mode ID8M; Dec 6 2026 after the owner's picture): the plate's deep blue, its light blue edges (zoneA), the red rev bar (accent); its car
    // was blue (zoneC) until the owner asked for the same car in every look (Dec 6 2026: shaders/car.glsl's grey)
    ID8M: { accent: '#ff1a1f', accent2: '#ffffff', accent3: '#ff8a1a', zoneA: '#4f9ff0', zoneB: '#ff1f2d', zoneC: '#0a70dc', bg0: '#02040a', bg1: '#000000', plate: '#02182d', plateHi: '#1f3d80', card: '#0c1430', ink: '#ffffff', inkDim: '#aab6d2', label: '#7b88a8', sync: 0, dim: 1 },
    // WHITE RING (Dec 5 2026, after the owner's detailed picture): black dials, the rev counter's white ring, white scales, pure red marks
    RING: { accent: '#f50f14', accent2: '#ffffff', accent3: '#f5ae12', zoneA: '#f0f0f2', zoneB: '#f50f14', zoneC: '#e3241b', bg0: '#0a0a0c', bg1: '#000000', plate: '#000000', plateHi: '#2c2c33', card: '#000000', ink: '#ffffff', inkDim: '#c8c8cc', label: '#8a8a91', sync: 0, dim: 1 },
    // CURVE (0.10.0, after the owner's picture): the night-blue ground, white numerals and readings, the song's title in the picture's amber (accent3),
    // the drive mode's name in its box's blue (zoneC)
    CURVE: { accent: '#ff3b30', accent2: '#ffffff', accent3: '#f0b77a', zoneA: '#eef3f8', zoneB: '#ffc27a', zoneC: '#3f86ff', bg0: '#060a10', bg1: '#000000', plate: '#17202b', plateHi: '#2a3442', card: '#0f1620', ink: '#f4f6f8', inkDim: '#c3c9d0', label: '#8b95a1', sync: 0, dim: 1 },
    // LENS (0.11.0, after the owner's picture): black, white numerals and readings, grey words (the drive mode, km/h), the rpm's red end
    LENS: { accent: '#ff2a26', accent2: '#ffffff', accent3: '#f2b46c', zoneA: '#eef3f8', zoneB: '#ffc27a', zoneC: '#c3c9d2', bg0: '#04060a', bg1: '#000000', plate: '#151b24', plateHi: '#283240', card: '#0e141c', ink: '#f6f7f9', inkDim: '#a4abb5', label: '#848c97', sync: 0, dim: 1 },
    // AMBER (0.12.0, after the owner's second picture): LENS's black and white, its light amber (shaders/shift.glsl: u_lc.w), a warmer grey for the words
    AMBER: { accent: '#ff2420', accent2: '#ffffff', accent3: '#ffa860', zoneA: '#fff1e2', zoneB: '#ffb46a', zoneC: '#cfc8c2', bg0: '#070607', bg1: '#000000', plate: '#1b1816', plateHi: '#33302c', card: '#13110f', ink: '#f8f7f5', inkDim: '#b2aca6', label: '#8f8983', sync: 0, dim: 1 },
    // HORIZON (0.15.0): a night-blue sky over a black floor (the rings layer draws both), white numerals, the words blue (zoneC) or grey (label)
    HORIZON: { accent: '#ff5a4f', accent2: '#ffffff', accent3: '#f2b46c', zoneA: '#dfe8f5', zoneB: '#7cc8ff', zoneC: '#5fb6ff', bg0: '#071226', bg1: '#010102', plate: '#14223a', plateHi: '#1d2a40', card: '#14223a', ink: '#f4f8ff', inkDim: '#9fb4d4', label: '#6f7f99', sync: 0, dim: 1 },
    // POKER (0.18.0, after the owner's picture): white numerals and readings, grey words (label) and units (inkDim), the red of its bands (accent)
    POKER: { accent: '#ff2d20', accent2: '#ffffff', accent3: '#f2b46c', zoneA: '#ffffff', zoneB: '#ff2d20', zoneC: '#c9a27a', bg0: '#0b0b0c', bg1: '#000000', plate: '#a8a8ad', plateHi: '#3a3a3e', card: '#101012', ink: '#ffffff', inkDim: '#a9a9ae', label: '#d2d2d6', sync: 0, dim: 1 },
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
    }
    const dim = T.dim;
    ['accent', 'accent2', 'accent3', 'zoneA', 'zoneB', 'zoneC', 'ink', 'inkDim', 'label'].forEach((k) => { c[k] = scaleC(c[k], dim); });
    c.ambient = AMBIENT.slice();
    c.spot = mode === 'ID8' ? 0.6 : mode === 'M' || mode === 'ID8M' || mode === 'CURVE' || mode === 'LENS' || mode === 'AMBER' || mode === 'HORIZON' || mode === 'POKER' ? 0 : 0.25;     // M (Dec 5 2026), ID8 SPORT (Dec 6), CURVE: no glow behind the speed
    const D = designOf(cfg);
    if (D.labelLift) { c.label = mixC(c.label, c.ink, D.labelLift); c.inkDim = mixC(c.inkDim, c.ink, D.labelLift * 0.7); }
    if (D.plate !== 1) c.plateHi = scaleC(c.plateHi, D.plate);
    c.card = T.card ? scaleC(c.card, D.plate) : c.plateHi.slice();       // the info block's cards: the plates' colour unless the theme has its own
    return c;
}

// ------------------------------------------------------------------------------------------------ geometry
const rad = (d) => d * Math.PI / 180;


// M (0.5.0, 0.6.0; redrawn Dec 5 2026 after the owner's ID7 Sport picture): two rev counters, mirror images either side of the middle, in panel
// px of the left one: the middle line of its white rim (6.1 px wide; the band's outer edge 3.06 px in from it) and the band's inner edge (its
// bright line). Each is a branch of a hyperbola, x = a + b d + c (sqrt(d^2 + r^2) - r), d = y - e: nearly straight below, bending in towards the
// middle above and never the other way, fitted to the picture within 0.6 and 0.7 px rms. The picture was scaled 1.11 into the panel and its
// height then pressed 0.935 about the top so that 8000 sits at y 118, not 82 (0.7.0, the owner: the top was too high under the hood). The band
// runs from y 612 (0 rpm) up to 118 (the scale's top, mMax) and is 43 px wide at its top, 88 at its bend (y 323) and 59 at its foot: a
// boomerang. The thousands sit evenly along the rim (M_F). The mside layer draws all of it (shaders/mside.glsl).
const M_SIDE = {
    rim: [493.669, -0.16594, 0.67006, 63.858, 325.28], inn: [577.733, -0.12592, 0.49995, 59.207, 318.37],
    yT: 118, yB: 612,
    top: 100, cut: 614,         // the band's top cap (its middle; it rises 0.11 px a px towards the inner side) and the cut under 0 rpm
    rimW: 3.06,                 // the band's outer edge, px in from the rim's middle line (half the rim)
    innMax: 680,                // the inner edge stands upright at the top (x 680 at most)
    num: { cap: 28 },           // the rev counters' numerals (text layers), squared, as in the picture
};
const COWL_X = 730;             // the top cowl's left edge (shared/visible.js ZONES.cowl): the top numeral stops 3 px short of it
// the scale's top: the even thousand at or over rpmMax (7000: 8000, as in the picture)
const mMax = (cfg) => 2000 * Math.ceil(Math.max(cfg.rpmMax, 2000) / 2000);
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
/** The rim's length from 0 rpm to the scale's top (px): the band's strands are spaced along it. */
const M_LEN = (() => {
    let len = 0, px = hyp(M_SIDE.rim, M_SIDE.yB), py = M_SIDE.yB;
    for (let i = 1; i <= 200; i++) { const y = mix(M_SIDE.yB, M_SIDE.yT, i / 200), x = hyp(M_SIDE.rim, y); len += Math.hypot(x - px, y - py); px = x; py = y; }
    return len;
})();
const mFrac = (y) => { const d = y - M_SIDE.rim[4], q = Math.sqrt(d * d + M_SIDE.rim[3] * M_SIDE.rim[3]); return M_F[0] + M_F[1] * y + M_F[2] * q + M_F[3] * d / q; };
/** The y of an rpm fraction on the M rev counters (bisection on M_F). */
function mY(f) {
    let lo = M_SIDE.yT - 20, hi = M_SIDE.yB + 20;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (mFrac(m) > f) lo = m; else hi = m; }
    return (lo + hi) / 2;
}
// The M look's text layers in the M font (shared/nsk_textfont_m.js, 0.6.0): its line height and the cap height and top of its two sets (atlas px;
// test/model.test.js checks them against the baked font). sq(): a string in the squared numerals (U+E000 + the ASCII code).
const MFONT = { line: 88, sq: { cap: 40.25, capTop: 23.75 }, tx: { cap: 38.5, capTop: 25.5 }, lt: { cap: 41, capTop: 23 }, mt: { cap: 39.25, capTop: 24.75 }, ax: { cap: 38.5, capTop: 25.5 } };
// the mside layer's rectangle: both rev counters with their dark housing, the red zone's glow and the foot under the band (to y 646)
const M_RECT = [458, 80, 1004, 566];
// M's gauges (layer mgauge, shaders/mgauge.glsl; Dec 5 2026, after the ID7 Sport picture). The coolant's arc in the bottom left corner and the
// oil's, its mirror image, in the bottom right: the rim's outer edge is a superellipse |X / A|^n + |Y / B|^n = 1 round (cx, cy), turned ph
// radians (fitted to the picture within 0.5 px rms); a value runs along its angle psi = atan(Y / B, X / A) from psi0 (the cold end, at the
// bottom) to psi1 (the hot end, at the top). The car seen from above in the left wing (the tyres' words round it are text layers), and on the
// right the average consumption's and the average speed's bars (x of their left end, the middle of the fill's y, width; the range shown).
const MG = {
    c: [121.53, 526.90], A: 105.11, B: 85.23, n: 2.6211, ph: 0.935, psi: [0.5236, 2.7925],
    cool: [50, 130], oil: [50, 150],
    car: [318.8, 368.7],
    bars: [{ x: 1503.2, y: 286.2, w: 217.8, max: 20 }, { x: 1503.2, y: 405.4, w: 217.8, max: 100 }],
};
const MG_RECT = [0, 270, 1920, 382];          // the corner arcs (y 440 to 652, the glass line to x 9), the car, the bars; the middle is cut off in the shader
const MG_BLUE = [0.01, 0.54, 0.89];           // the cold end's blue, as in the picture
/** The consumption bar's top in the car's unit (l/100 km and km/l: 20; mpg: 60); its scale reads 0, half of it and all of it. */
const mConsMax = (unit) => (unit === 'mpg' ? 60 : 20);
/** A point on the left corner arc's rim (its outer edge) at the arc's angle psi, and the outward normal there. */
function mgAt(psi) {
    const ux = Math.cos(psi), uy = Math.sin(psi), n = MG.n, S = Math.pow(Math.pow(Math.abs(ux), n) + Math.pow(Math.abs(uy), n), 1 / n);
    const X = ux / S * MG.A, Y = uy / S * MG.B, c = Math.cos(MG.ph), s = Math.sin(MG.ph);
    const gx = Math.pow(Math.abs(X / MG.A), n - 1) * Math.sign(X) / MG.A, gy = Math.pow(Math.abs(Y / MG.B), n - 1) * Math.sign(Y) / MG.B;
    const nx = gx * c - gy * s, ny = gx * s + gy * c, l = Math.hypot(nx, ny);
    return [MG.c[0] + X * c - Y * s, MG.c[1] + X * s + Y * c, nx / l, ny / l];
}
// 0.19.1: each set keeps what it wrote (the same few hundred strings come every frame; they were a third of a frame's work)
const kept = (f) => { const m = new Map(); return (str) => { const k = String(str); let r = m.get(k); if (r === undefined) { if (m.size > 600) m.clear(); r = f(k); m.set(k, r); } return r; }; };
const sq = kept((str) => str.replace(/[0-9PRNDSM-]/g, (c) => String.fromCharCode(0xE000 + c.charCodeAt(0))));
// 0.10.0: CURVE's light numerals and words (Inter Light in the M font at U+E080 + the ASCII code): only what CURVE writes, the digits,
// - . /, km/h, 1/min x 1000, the gears, READY and OFF (test/model.test.js checks the font has them)
const lt = kept((str) => str.replace(/[ \-./0-9ADEFMNOPRSYhikmnx]/g, (c) => String.fromCharCode(0xE080 + c.charCodeAt(0))));
// 0.12.1: LENS's and AMBER's type, after their pictures: Montserrat (wght 400) at U+E100 + the ASCII code (mt: LENS's numerals, speed, gear
// and words; AMBER's scale numerals and row) and Saira Expanded (wdth 125, wght 400, 1.13 times as wide) at U+E180 + it (ax: AMBER's speed,
// gear, km/h, drive mode and rev counter's unit); the degree sign at base + 0x7F. Only what they write (test/model.test.js checks the font has them)
const puaSet = (base) => (str) => String(str).replace(/[ +\-./0-9ACDEFILMNOPRSTUVYhikmnx\u00b0]/g, (c) => String.fromCharCode(base + (c === '\u00b0' ? 0x7F : c.charCodeAt(0))));
const ax = puaSet(0xE180);
const mt = kept((str) => str.replace(/[ +\-./0-9A-Za-z\u00b0]/g, (c) => String.fromCharCode(0xE100 + (c === '\u00b0' ? 0x7F : c.charCodeAt(0)))));      // 0.18.0: every letter
/** A set of the M font by its name: the function that writes a string in it. */
const FSET = { tx: String, sq: sq, lt: lt, mt: mt, ax: ax };
/** A text slot in the M font whose cap (of the squared set or the words) is `cap` px high with its middle at cy: x is the slot's left. */
const SLM = (key, x, cy, w, cap, align, set, tone) => {
    const m = MFONT[set], s = cap / m.cap, h = Math.round(MFONT.line * s);
    return Object.assign(SL(key, Math.round(x), Math.round(cy - (m.capTop + m.cap / 2) * s), w, h, align, 0, set === 'sq' ? 4 : 16, tone), { font: 'm' });
};
// 0.9.0: ID8 (layer hexa, shaders/hexa.glsl). The left scale (the speed) is a chevron: from its bottom point B up to the vertex V
// (towards the panel's edge) and on to its top point T, both edges at the same slant (42.5 degrees from the vertical) and the vertex at a
// numeral (3 of the 7 steps below it, so the numerals either side of it stay apart); the right scale (the rpm) is its mirror image; a
// glass wedge inside each chevron, out to `inner`. Dec 6 2026 (the owner: "small, make it as big as the screen"): 1.15 times as tall
// (y 105..605, was 141..580), the vertex 45 px nearer the panel's edge, the wedges to x 540 (the info block's cards are larger too).
// 0.13.0 (the owner, Dec 10 2026: "widen ID8 to the edges, the numerals inside if need be, the tachometer and the speedometer from the
// middle to the edges"): both chevrons 110 px further out (the vertex at x 40), their wedges to x 470 (the rows inside them end at 450), the
// numerals inside, level with their ticks (OWN_SCALE.id8), the bars and the widget with them. Then (the owner: "the 0 and 280, the 0 and 7
// went past the edges: make the scales larger up and down too?"): the scale from y 90 to 620 (was 105..605: its ends' numerals stood at the
// glass's ends, half out of it), the glass and the edge's line `ext` px further up and down past its end ticks (y 60..650), so those numerals
// sit inside; the glass's top the most the hood leaves seen on the right (y 60 at x 1577), its bottom over BMW's strip (y 660)
const HX_DX = 110;
const HX = { T: [316, 90], V: [150 - HX_DX, 391], B: [250, 620], inner: 470, fv: 3 / 7, ext: 30 };
const HX_RECT = [HX.V[0] - 10, HX.T[1] - HX.ext - 4, 1920 - 2 * (HX.V[0] - 10), HX.B[1] - HX.T[1] + 2 * HX.ext + 8];
/** A point of the left chevron at a fraction f of its scale (0 at B), with the inward normal there (at the vertex: the bisector, scaled so an
 *  offset d along it is d from both edges). */
function hxAt(f) {
    const up = f > HX.fv + 1e-9, P = up ? HX.T : HX.B, V = HX.V;
    const L = Math.hypot(P[0] - V[0], P[1] - V[1]), ex = (P[0] - V[0]) / L, ey = (P[1] - V[1]) / L;
    const s = up ? (f - HX.fv) / (1 - HX.fv) * L : (1 - f / HX.fv) * L;
    if (Math.abs(f - HX.fv) < 1e-9) return [V[0], V[1], 1 / Math.abs(ey), 0];
    return [V[0] + ex * s, V[1] + ey * s, up ? -ey : ey, up ? ex : -ex];
}
// WHITE RING (layer rings, shaders/rings.glsl): dials [x, y, radius, kind, role]: kind 1 a white-band dial with a needle, 3 a screen
// (kind 2, FIVE DIAL's needle dial, went with it Dec 6 2026); role speed / rpm / temps / info / tyres / fuel / boost. WHITE RING (0.9.0; Dec 5 2026 measured from the owner's
// detailed picture, scaled 1.222 into the panel): fuel, the speedometer (digits and a red mark, no needle), the rev counter with the white
// ring, boost, temperatures, each overlapping the next a little (the middle one in front, then the two medium ones); their scales are the
// wring layer's (shaders/wring.glsl). Slot 1 is always the speed, slot 2 the rpm (the shader puts slot 2 in front). The scales sweep RG_SWEEP
// degrees either side of the top, clockwise from the bottom left.
// Dec 6 2026 (the owner: "the small ones are small, make them larger"): fuel and the temperatures 1.13 times as large, the speedometer and
// boost 1.12 (was fuel [253, 518, 131], the speedometer [523, 385, 192], boost [1399, 384, 191], the temperatures [1672, 511, 129]), as large as
// they go with each dial's scale clear of the dial in front of it and nothing past y 649; every word and number in a dial grows with it (rgSlot).
// Dec 7 2026 (the owner: "make WHITE RING larger"): the rev counter 1.08 times as large (was [960, 380, 250]), the speedometer and boost 1.079
// (were [496, 395, 215] and [1424, 395, 215]) and 41 px higher, their tops level with the rev counter's; fuel and the temperatures as large as
// they were, 29 px further out (were [156, 495, 148] and [1764, 495, 148]): fuel's left bezel past the panel's edge, the temperatures' arcs
// (their hot ends) still on it. The five already spanned the panel, so this is about as large as they go in a row without cutting a scale off.
const RG = {
    ring: [[127, 498, 148, 3, 'fuel'], [461, 336, 232, 3, 'speed'], [960, 376, 270, 1, 'rpm'], [1459, 336, 232, 3, 'boost'], [1793, 498, 148, 3, 'temps']],
};
const RG_SWEEP = 135;
/** A place on WHITE RING's dial k at fractions fx, fy of its radius from its middle. */
const rgAtF = (k, fx, fy) => { const d = RG.ring[k]; return [d[0] + fx * d[2], d[1] + fy * d[2]]; };
/** A text slot in WHITE RING's dial k, its middle at fractions fx, fy of the radius, its width fw and cap fc too (font: 'j' Jost, else the M font). */
const rgSlot = (key, k, fx, fy, fw, fc, tone, font) => {
    const p = rgAtF(k, fx, fy), R = RG.ring[k][2];
    return font === 'j' ? SLJ(key, p[0], p[1], fw * R, fc * R, 'center', tone) : SLM(key, p[0] - fw * R / 2, p[1], fw * R, fc * R, 'center', 'tx', tone);
};
// ID8 SPORT (0.9.0, the look ID8M; redrawn Dec 6 2026 after the owner's picture "ID8 Sport", measured on it: panel px = (picture px - frame) x
// 1.116), in Neskuchno's own drawing. Layer isport (shaders/isport.glsl): a six-sided plate (its left point L, its corners, its right point R)
// cut by two gaps that lean as the rev bar (lean: px left per px down; g1, g2: each gap's x at the plate's top), the black band under the gear
// (band: its top and bottom), the car seen from above (car: its middle) with the tyres' lines round it, a red stripe left of the first gap
// (stripe: its x at the top), the drive mode's box at the bottom left (box: its middle). Layer isrev (shaders/isrev.glsl): the rev bar (rev:
// its outer line's x at the foot, the foot's y, the top's y; the scale's 0 and top y; ticks, numerals and the stripe at fixed offsets right of
// the outer line), the hairline right of it, the coolant and fuel gauges (gauge: each one's left edge x at the foot, the foot's y, the top's y).
// Dec 7 2026 (the owner: "make ID8 SPORT larger"): the plate and everything on it (the car, its tyres, the gear, the speed, the pages) 1.12
// times as large round IS_O, the foot of the plate's right end: its bottom and the rev bar beside it stay, its top rises from y 157 to 106
// (its edge under the cowl: no reading there) and its left point goes from x 174 to 47. The numbers in isPx / isPy / isK are the picture's.
// The drive box, the speed limit sign and the cruise and lane marks (as large as they were) moved under the plate's bottom left corner.
const IS_K = 1.12, IS_O = [1228.9, 582];
const isPx = (x) => IS_O[0] + (x - IS_O[0]) * IS_K, isPy = (y) => IS_O[1] + (y - IS_O[1]) * IS_K, isK = (a) => a.map((v) => v * IS_K);
const IS = {
    L: [isPx(174), isPy(404)], R: [isPx(1303), isPy(338)], top: isPy(157), bot: isPy(582), tl: isPx(326), bl: isPx(332), tr: isPx(1197), br: isPx(1166),
    lean: 0.563, g1: isPx(906), g2: isPx(1283), band: [isPy(259), isPy(410)], car: [330, isPy(361)], stripe: isPx(772), box: [116, 615], dcap: 12.5,
    rev: [1161, 626, 123], scale: [606, 150], num: 215, hair: [266, 1614, 1833],       // 0.9.12: the hairline 27 px higher (just under the lamps' zone), over the widget (was 293, from 1582)
    gauge: [[1542.7, 608.8, 432.7], [1707.9, 608.8, 432.7]], gw: 22, cool: [50, 100, 160],
    // the tyres' text, from the car's middle: the pressures' inner ends (left side: their right end, right side: their left end), the
    // pressures' and the temperatures' middles (front, rear: 9 px over and 15 px under the wheel's middle), the label's middle over the car.
    // 0.10.2 (the owner: the TPMS widget laconic): no lines, leaders or rings, no unit after each pressure (one label: TYRES · BAR)
    tyre: { px: isK([-92, 92]), py: isK([-60, 62]), ty: isK([-36, 86]), ly: -140 * IS_K },
};
const IS_GEAR = [isPx(997), isPy(342)];      // the gear's middle (D6) on the black band
// 0.14.0 (the owner: "move the widgets to the middle, where the tyres are; in their place the power and torque", "the range by the fuel gauge"):
// the widget in the plate's left part (its pages: the trip, the range, now playing, the tyres round the car, the route card), its lines centred
// on one upright axis (x: the car's middle, moved for it from the picture's x 407 to 330, where the trip's longest line fits between the plate's
// left edges and the red stripe): its title's middle y (the tyres' page: over the front wheels, ty), its big line's, its two small lines', the
// page dots' (under the car)
const IS_WC = { x: IS.car[0], title: 232, ty: IS.car[1] + IS.tyre.ly, val: 290, a: 350, b: 386, dots: 500 };
/** The widest line centred on the widget's axis at a height y, clear of the plate's left edges (24 px) and of the red stripe's glow (46 px). */
const isWcW = (y) => {
    const e = (y < IS.L[1] ? IS.L[0] + (IS.L[1] - y) / (IS.L[1] - IS.top) * (IS.tl - IS.L[0]) : IS.L[0] + (y - IS.L[1]) / (IS.bot - IS.L[1]) * (IS.bl - IS.L[0])) + 24;
    const s = IS.stripe - (y - IS.top) * IS.lean - 46;
    return Math.floor(2 * Math.min(IS_WC.x - e, s - IS_WC.x));
};
// the power and the torque where the widget was (BMW's G05 shows them as a widget in its rev counter, "torque and power"): two rows right of the
// rev bar under the hairline, each its word (its unit after it) and its number on one foot (foot: their feet's y), a bar under them (bar: its
// middle y; isrev draws it) from the widget's leaning edge to the hairline's right end, lit to the share of the most (hp: the xDrive40i's 340 PS;
// nm: its 450 Nm); the numbers held 250 ms (a few a second, as BMW's own display), the bars live
const IS_PW = { foot: [318, 390], bar: [333, 405], cap: 28, lcap: 12, hp: 340, nm: 450, hold: 250 };
/** The engine's power in PS (metric horsepower) from its torque (Nm) and speed (rpm): P = T x n / 7023.5 (9549 for kW); none without either. */
const psOf = (torque, rpm) => (isNum(torque) && isNum(rpm) ? torque * rpm / 7023.5 : null);
const IS_RECT = [4, 98, 1316, 544];          // the plate (x 47..1312, y 106..582, its glow), the drive box (from x 12), to y 642
const IR_RECT = [1140, 104, 700, 546];       // the rev bar, its lines and their glow, the gauges (to x 1840, y 650)
/** The rev bar's outer line's x at a height y. */
const isX = (y) => IS.rev[0] + (IS.rev[1] - y) * IS.lean;
/** The rev bar's scale at a fraction f (0 at the foot's 0): the outer line's x and the y there. */
const isAt = (f) => { const y = mix(IS.scale[0], IS.scale[1], f); return [isX(y), y]; };
/** A gauge's left edge at a height y (j: 0 coolant, 1 fuel). */
const isGx = (j, y) => IS.gauge[j][0] + (IS.gauge[j][1] - y) * IS.lean;
/** A gauge's label at a fraction f of its scale: its right end and middle y. */
const isLabel = (j, f) => { const y = mix(IS.gauge[j][1] - 6, IS.gauge[j][2] + 6, f); return [isGx(j, y) - 22, y]; };
// the gauges' labels (the scale keys sn1..sn6): the coolant's 160, 100, 50 degC, the fuel's 1/1, 1/2, 0 (at their place on the scale)
// the coolant gauge as in the picture: 50 at its foot, 100 half way up, 160 at its top (two straight pieces); a share of it, -1 without the value
const isCoolF = (v, ok) => (ok && isNum(v) ? clamp(v <= IS.cool[1] ? 0.5 * (v - IS.cool[0]) / (IS.cool[1] - IS.cool[0]) : 0.5 + 0.5 * (v - IS.cool[1]) / (IS.cool[2] - IS.cool[1]), 0, 1) : -1);
/** A gauge's fill in its seven segments: whole ones (nearest, at least one above the scale's foot), as the picture lights them; -1 stays. */
const isSeg = (f) => (f < 0 ? -1 : f > 0 ? Math.max(1, Math.round(f * 7)) / 7 : 0);
const IS_LABELS = [[0, 1, '160'], [0, 0.5, '100'], [0, 0, '50'], [1, 1, '1/1'], [1, 0.5, '1/2'], [1, 0, '0']];
/** What an ID8 SPORT scale key shows: rn0..rn7 and sn7 the rev bar's thousands (each one up to 8, else the even ones; k: the thousand or null),
 *  sn1..sn6 a gauge's label (lab: its right end and middle, text), sn0 nothing. */
function isKey(key, cfg) {
    const n = SCALE_KEYS.indexOf(key), top = mMax(cfg) / 1000, step = top <= 8 ? 1 : 2;
    if (n >= 1 && n <= 6) { const g = IS_LABELS[n - 1]; return { k: null, lab: isLabel(g[0], g[1]), text: g[2] }; }
    const j = n >= SCALE.n ? n - SCALE.n : n === SCALE.n - 1 ? SCALE.n : -1, v = j * step;
    return { k: j >= 0 && v <= top ? v : null, lab: null };
}
/** ID8 SPORT's drive box: about how wide a drive label is in the M font's words at the box's cap (letters about 0.9 of the cap, spaces and
 *  the dot 0.4; test/layout.test.js checks every label against the font), and the box's half width round it. */
const isTextW = (str) => Array.from(str).reduce((a, c) => a + (/[A-Z0-9]/.test(c) ? 0.9 : 0.4), 0) * IS.dcap;
const isBoxHalf = (str) => isTextW(str) / 2 + 15;
// 0.10.0, CURVE (the owner, Dec 9 2026: "add a new cluster 1:1 as in this picture"): BMW's own curved-display cluster, after the picture the
// owner sent (780 x 438 px: the 1920 x 720 panel letterboxed at 16:9; its bottom row, BMW's range, clock and outside temperature, is the panel's
// bottom strip, which BMW draws and Neskuchno never paints), measured on it: panel px = picture px x CV_S, y from the letterbox's top (cvX,
// cvY). Layer curve (shaders/curve.glsl) draws both chevrons (the right one the left's mirror image), the lattice between them and the song's
// cover. Each chevron's three edges (the outer silver edge, the inner line between the scale's band and the glass panel, the panel's right
// edge) have the same two slants (CV_KU above the vertex, CV_KL below it: px across per px down) and are given by a point of each arm (picture
// px). The scales' knots are the numerals' heights: the speed's 0, 30 ... 180, 220 on the left (as the picture), the rpm's 0, a quarter ... the
// scale's top on the right (where the picture has ePower's 0 .. 100 %: this car has an engine), the drive mode's box under its 0; the light
// runs straight between two knots. The numerals sit on the glass, each as far from the inner line as the picture's (num.dl: their left end,
// num.dr on the right: their right end; px across at the numeral's middle; the 0 kept clear of the bottom line). The speed starts about 30 px
// right of the picture's place (there its foot touches the glass's edge), its unit after it. Numerals, speed, gear and units in a light round
// grotesque as the picture's (Inter Light, lt()). The drive mode's name is written across the box (the picture writes it along the band; a
// text layer is not turned): the box is as wide as the band, or as the name needs (CV_DRV_EM). The glass is lit under a fixed cut through its edge's vertex along the upper arm (the
// picture lights it so at 98 km/h on the left and at half the scale on the right: the cut does not follow the value; the band does).
// Not drawn: the picture's song progress bar and time (the car does not send them).
// 0.10.2 (the owner, Dec 9 2026: "the cluster itself larger, in proportion to the larger numerals"; asked how much: "+7 %, all of it seen"): the
// chevrons CV_K times the picture's size round CV_A (panel px), the most the panel shows: the hood over the right chevron's top corner (5 px
// left) and BMW's strip under the bottom line (y 642); the numerals, the speed and the gear keep their size. Every place on the chevrons
// follows (cvX, cvY); the curve layer draws them at the picture's size and scales them itself (shaders/curve.glsl CA, CK: the same numbers),
// so its uniforms go back to the picture's size (cvBy, cvBx).
// 0.13.0 (the owner, Dec 10 2026: "widen CURVE to the edges too, the tachometer and the speedometer from the middle to the edges"): the point
// they scale round 560 px further right (x 10 to 570): every place on the left chevron 39.2 px further left (560 x (1 - CV_K)), the right one's
// further right (its mirror); the top 3 px lower (CV_TOP), so its outer corners stay in what the panel shows (hood and corners: visible.js);
// the speed and the gear, the warm-up line, the LIMIT chip and the marks under the speed with them (CV_DX); the cover in the middle stays.
const CV_K = 1.07, CV_A = [570, 245], CV_DX = (CV_A[0] - 10) * (CV_K - 1), CV_TOP = 3;
const CV_S = 1920 / 780, cvX = (x) => CV_A[0] + (x * CV_S - CV_A[0]) * CV_K, cvY = (y) => CV_A[1] + ((y - 72.75) * CV_S - CV_A[1]) * CV_K;
const cvBx = (x) => CV_A[0] + (x - CV_A[0]) / CV_K, cvBy = (y) => CV_A[1] + (y - CV_A[1]) / CV_K;
const CV_KU = -0.972, CV_KL = 0.675;
/** A chevron edge's vertex (panel px) from a point of its upper arm and one of its lower arm (picture px). */
const cvVertex = (u, l) => { const y = (l[0] - u[0] + CV_KU * u[1] - CV_KL * l[1]) / (CV_KU - CV_KL); return [cvX(u[0] + CV_KU * (y - u[1])), cvY(y)]; };
const CV = {
    outer: cvVertex([110, 110], [116, 320]), inner: cvVertex([152, 110], [148, 320]), edge: cvVertex([212.6, 110], [228.8, 320]),
    top: cvY(108.6) + CV_TOP, bot: cvY(323),
    speed: [0, 30, 60, 90, 120, 150, 180, 220], sy: [316.5, 288.5, 256.5, 225, 194.5, 166, 139, 116.5].map(cvY),
    ry: [270, 234, 197.5, 157.5, 116.5].map(cvY),
    num: { cap: 29, dl: [21.5, 20.5, 22.5, 32, 35, 31, 31, 30], dr: [34, 29, 42, 34, 27], w: 86 },     // the numerals: cap, inner ends, the slot's width
    cover: [845, 198, 230],                     // the song's cover: its left, top, size (the picture's square under the cowl)
    speed0: Math.round(448 - CV_DX), gearR: 1920 - cvX(181), mid: cvY(203.5), scap: 130, gcap: 120, ucap: 25, ncap: 20,      // the speed's left end, the gear's right end, both their middles, caps; the unit's
    box: 20, dcap: 11.5,                        // the drive box: from this far under the rpm scale's 0 to the bottom line; its name's cap
    wrm: [Math.round(1310 + CV_DX), 412], lim: [Math.round(1310 + CV_DX), 446],         // the warm-up line and the LIMIT chip under the gear
};
const CV_RECT = [0, 60, 1920, 592];            // the chevrons (y 77..642) and their flare, the haze to y 652
const CV_NU = 1 / Math.sqrt(1 + CV_KU * CV_KU), CV_NL = 1 / Math.sqrt(1 + CV_KL * CV_KL);      // across an arm per px across the panel
/** x of a CURVE edge (its vertex v) at a height y, on the left chevron. */
const cvAt = (v, y) => Math.max(v[0] + CV_KU * (y - v[1]), v[0] + CV_KL * (y - v[1]));
/** The y of a speed on the left scale (its knots, straight between them; over 220 the top). */
const cvSpeedY = (v) => {
    const s = CV.speed, x = clamp(v, 0, s[s.length - 1]);
    let i = 1;
    while (i < s.length - 1 && x > s[i]) i++;
    return mix(CV.sy[i - 1], CV.sy[i], (x - s[i - 1]) / (s[i] - s[i - 1]));
};
/** The y of an rpm on the right scale (top: the scale's top). */
const cvRpmY = (v, top) => { const f = clamp(v / top, 0, 1) * 4, i = Math.min(3, Math.floor(f)); return mix(CV.ry[i], CV.ry[i + 1], f - i); };
// the drive mode's name in the box: the car's name, PLUS as + (test/layout.test.js checks the widths against the M font's words, per px of cap)
const CV_SHORT = { 'SPORT PLUS': 'SPORT+', 'COMFORT PLUS': 'COMFORT+', 'ECO PRO PLUS': 'ECO PRO+' };
const CV_DRV_EM = { 'SPORT': 4.73, 'SPORT+': 5.51, 'COMFORT': 6.89, 'COMFORT+': 7.67, 'ECO PRO': 6.08, 'ECO PRO+': 6.86, 'INDIVIDUAL': 8.06, 'ADAPTIVE': 7.02, '—': 1.28 };
const CV_BAND = cvAt(CV.inner, CV.bot) - cvAt(CV.outer, CV.bot);       // the band's width across, the same at every height under both vertices
/** The drive box for a name: its middle (x on the right chevron) and its width across: the band's, or the name's and room either side. */
const cvBox = (name) => {
    const y = (CV.ry[0] + CV.box + CV.bot) / 2, w = Math.max(CV_BAND, (CV_DRV_EM[name] || 8.06) * CV.dcap + 30);
    return [1920 - cvAt(CV.outer, y) - w / 2, y, w];
};
// the M font's light digits' advances (shared/nsk_textfont_m.js; test/model.test.js checks them): CURVE's speed unit follows the number
const LT_ADV = { '0': 33, '1': 19, '2': 31, '3': 32, '4': 34, '5': 31, '6': 32, '7': 29, '8': 32, '9': 32, '-': 23,
    D: 38, S: 33, M: 48, P: 33, R: 34, N: 40 };       // 0.15.0: HORIZON's gear letters (its number follows the letter)
// 0.12.1: the digits' advances in LENS's and AMBER's sets (atlas px; test/model.test.js holds them to the font)
const MT_ADV = { '0': 37, '1': 20, '2': 32, '3': 32, '4': 37, '5': 32, '6': 34, '7': 33, '8': 36, '9': 34, '-': 22,
    // 0.18.0: POKER's words in the same set (every letter since 0.18.0)
    ' ': 15, '+': 32, '.': 12, '/': 19, '\u00b0': 24, A: 40, B: 42, C: 40, D: 46, E: 38, F: 36, G: 43, H: 46, I: 17, J: 28, K: 40, L: 33, M: 54, N: 46,
    O: 47, P: 40, Q: 47, R: 40, S: 34, T: 32, U: 44, V: 39, W: 62, X: 37, Y: 36, Z: 36, a: 33, b: 38, c: 32, d: 38, e: 34, f: 19, g: 38, h: 38, i: 15,
    j: 15, k: 34, l: 15, m: 60, n: 38, o: 35, p: 38, q: 38, r: 22, s: 27, t: 23, u: 38, v: 30, w: 49, x: 30, y: 30, z: 28 };
const AX_ADV = { '0': 51, '1': 28, '2': 46, '3': 46, '4': 48, '5': 47, '6': 50, '7': 43, '8': 52, '9': 50, '-': 25 };
// 0.16.0: the word set's capitals (Saira 500), for POKER's drive mode's suits either side of its name
const TX_ADV = { A: 38, B: 38, C: 32, D: 38, E: 34, F: 32, G: 38, H: 41, I: 16, J: 21, K: 38, L: 30, M: 50, N: 41, O: 40, P: 36, Q: 40, R: 38, S: 35, T: 33,
    U: 40, V: 37, W: 56, X: 38, Y: 34, Z: 34, ' ': 14, '+': 30, '-': 21 };
const ADV = { lt: LT_ADV, mt: MT_ADV, ax: AX_ADV, tx: TX_ADV };
const cvSpeedW = (str) => Array.from(str).reduce((a, c) => a + (LT_ADV[c] || 34), 0) * CV.scap / MFONT.lt.cap;
/** A CURVE numeral's middle height (the k-th knot's, kept clear of the top and bottom lines; 0.10.1: the larger numerals' top ones too). */
const cvNy = (k, right) => clamp(right ? CV.ry[k] : CV.sy[k], CV.top + 9 + CV.num.cap / 2, CV.bot - 7 - CV.num.cap / 2);
/** A CURVE numeral's inner end's x (the k-th knot; right: the rpm scale's, mirrored). */
const cvNx = (k, right) => (right ? cvAt(CV.inner, CV.ry[k]) + CV.num.dr[k] : cvAt(CV.inner, CV.sy[k]) + CV.num.dl[k]);
// 0.11.0, LENS (the owner, Dec 9 2026: a picture of a lens-shaped BMW cluster, "a new look after it"): two dials that are one glass outline,
// the speed 0 .. 260 on the left, the rpm 0 .. 7 on the right with its red end, the speed and km/h in the left one, the gear and the drive
// mode in the right one, the road at night between them with a car from behind, the fuel and the coolant under them, the tyres (or the
// widget's other pages) and the assistants between those. Drawn in Neskuchno's own way (no BMW logo, no photo of a car). 64 of 64 layers:
// the dials share the shift layer with M's rail (shaders/shift.glsl), the road and the car the isport layer with ID8 SPORT's plate; the
// numerals and readings are text layers. The picture is this panel's size: its px are the panel's, pressed to LN.ky of its height about
// y LN.ay (the outline's top), so the row under the dials clears BMW's strip (lnY). The left dial's outline about LN.c is a Fourier series of
// the angle (a: 0 to the left, + up; LN.c0, LN.cs, LN.sn: fitted to the picture within 2.6 px; shaders/shift.glsl has the same numbers in
// its uniforms and LC, LW, KY, AY, LL as constants: test/model.test.js checks them); the right dial is its mirror image. The scales run along
// the outline; the knots (the speed's 0, 20, 40, 60, 100 ... 260 at u 0..8) at the picture's long ticks (0.12.1, ka), the rpm on knots of
// its own, a 1000 rpm each (rk). The numerals where the picture has them.
// 0.12.1 (the owner, with AMBER's 1:1: "fix LENS too"): LENS 1:1 as its picture, as AMBER: the picture's lines where the picture has them,
// not pressed (0.11.0 pressed the whole by 3 %, so the glass ended 17 px short at the bottom: the row under it is now as low as BMW's strip
// lets it, as AMBER's). The glass line traced in both lobes and fitted in the outline's px (lnQ: the shader's press undone), convex (no
// hollow) and joined to the bottom's line by a 25 px fillet (fil: lnRo), the line drawn within 4.6 px of the picture's (1.0 rms); the
// bottom's line at the picture's y 603.4, the box under the road from its 601.7, the notch to its 125; the knots at the picture's long ticks (its scales are uneven: 0.11.0's were LN.L px of the outline apart, the rpm linear on the speed's knots); the
// numerals, the speed, the gear, km/h, the drive mode and 1/min x 1000 at the picture's places and sizes, in Montserrat (fN, fS: the
// picture's round grotesque; its words a little tighter, sps).
/** A y of the picture on the panel, back to the outline's px (the inverse of lnY, with LN.ay 52 and LN.ky 0.97): the LENS family's places
 *  are their pictures' own (0.12.1). */
const lnQ = (y) => 52 + (y - 52) / 0.97;
const LN = {
    id: 'lens', c: [430, 328], ay: 52, ky: 0.97, w: 360 / 260, L: 126,          // (L: px per knot, the shader's LL: its ticks' pattern and AMBER's light)
    c0: 344.134, cs: [4.11, 18.52, 11.561, 0.834, 2.855, 1.754], sn: [-54.079, 27.904, -9.666, 0.483, 1.691],      // (0.12.1: the picture's, convex; cut by the bottom's line)
    fil: 25,                                 // the corner's fillet where the glass line meets the bottom's (px, the shader's smooth minimum)
    ka: [-53.9, -32.3, -11.4, 8.15, 27.25, 50, 75.3, 100.35, 120.5],      // the knots (degrees): the picture's long ticks, 0 .. 260 (0.12.1)
    rk: [-52.25, -34.6, -21.95, -5.5, 11.55, 30.8, 52.45, 77.55],          // the rpm's, 0 .. 7 (0.12.1)
    // (the rpm's 4 14 px lower than the picture's, which reaches into BMW's lamps' zone: no readings there; the 220, the 260 and the rpm's 7
    // 5, 13 and 3 px lower, clear of the lit band, which reaches them at a high speed or rpm)
    speed: [0, 20, 40, 60, 100, 140, 180, 220, 260], rpmTop: 7000, rpmU: 7,
    // the numerals' middles (the picture's px; rnums mirrored to the left dial), their caps
    nums: [[273, 541.5], [205.5, 466], [145, 377], [137, 277.5], [196.5, 204.5], [280, 143], [374.5, 108.5], [478.5, 99.5], [578, 107]].map((p) => [p[0], lnQ(p[1])]),
    rnums: [[1675.5, 542], [1734, 485.5], [1776, 432.5], [1813, 350], [1789, 281], [1722.5, 193], [1640, 135], [1542, 106.5]].map((p) => [1920 - p[0], lnQ(p[1])]),
    ncap: 23.5, rncap: 24.5, nw: 70,
    mid: lnQ(337), scap: 90, ucap: 20.5, speedX: 428.5, gearX: 1507.5, dcap: 19.5, unitY: lnQ(413), drvY: lnQ(412), wrmY: 440,     // the speed and the gear (their middles' y in the picture), km/h's cap and middle; the drive mode's
    sps: [0, -1.8, -2.4, -0.9],              // the letter spacing (px) of the speed, km/h, the drive mode, 1/min x 1000 (0.12.1: as the picture's words' widths)
    row: 628, rcap: 22, rucap: 15, bar: 649, // the row under the dials: its numbers' middle, cap, their units' cap (km on the baseline, °C at the top), the bars' middle (0.12.1: 8 px lower, to y 652)
    fuel: [157, 432], cool: [1736, 1875], ul: [1615, lnQ(544.5), 14.5],          // the bars' ends (their text starts at the left one), 1/min x 1000's right end
    wg: [1507.5, 150],                       // 0.12.2: the widget's column (its middle on the gear's) and its label's middle
    lamps: [1770, 170, 1920, 265],           // shared/visible.js's zone of BMW's lamps (test/model.test.js checks it)
    icons: [[103, 630], [1677, 630]],        // the fuel's pump and the coolant's thermometer (shaders/shift.glsl draws them there)
    ticks: [2, 2], warm: 0,                  // ticks per knot on the left and per 1000 rpm on the right; white light (AMBER: amber)
    fN: 'mt', fS: 'mt',                      // 0.12.1: the sets of the M font: the scales' numerals and the row (fN); the speed, gear, km/h, drive mode, unit (fS)
    notch: [73.8, 581], bot: 620.5, box: [618.7, 78, 193, 312.5],      // the notch's depth and start (y 53.5 down, 145 px wide), the bottom's line, the box's top, depth, its side's x from the middle (0.12.1: the picture's)
};
// 0.12.0, AMBER (the owner, Dec 9 2026: a second picture of the lens-shaped cluster, warm, and "a separate new look"): 0.12.0 and 0.12.1 drew
// the second picture's own outline, knots, ticks, bezel, notch, box, places and type. 0.13.0 (the owner, Dec 10 2026: "remove AMBER, make a
// copy of LENS but with AMBER's colours"): LENS's shapes, geometry, places, scales and type, AMBER's light and colours only (warm: the glass
// lit amber near the value, its glow and flare, the cream beam, the deeper red end, the warm sky over the hills, the cream bars and icons,
// the warm tick light). Its own BC pages (amber:) still, the picker's place.
const LNA = Object.assign({}, LN, { id: 'amber', warm: 1 });
const LN_G = { lens: LN, amber: LNA };
/** The LENS family's geometry of a look key (LENS, AMBER), or null. */
const lnG = (k) => LN_G[k] || null;
const lnY = (y) => LN.ay + (y - LN.ay) * LN.ky;
/** A dial's outline (G: LN or LNA): its radius about LN.c at an angle a (rad). */
const lnR = (a, G) => G.c0 + G.cs.reduce((r, c, k) => r + c * Math.cos((k + 1) * LN.w * a), 0) + G.sn.reduce((r, c, k) => r + c * Math.sin((k + 1) * LN.w * a), 0);
/** The outline as the shader draws it (0.12.1): the series and the bottom's line (G.bot) joined by a smooth minimum (LN.fil px), the
 *  radius at the angle a (outline px) where that field is 0. The series itself is convex and runs under the line past the corner. */
const lnRo = (a, G) => {
    const t = (r) => { const tl = G.bot - LN.c[1] + Math.sin(a) * r, tr = lnR(a, G) - r, h = clamp(0.5 + 0.5 * (tl - tr) / LN.fil, 0, 1); return mix(tl, tr, h) - LN.fil * h * (1 - h); };
    let lo = 100, hi = 500;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (t(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
};
/** A point `inset` px inside the left dial's outline at the angle a, on the panel. */
const lnPt = (a, inset, G) => { const r = lnRo(a, G) - (inset || 0); return [LN.c[0] - Math.cos(a) * r, lnY(LN.c[1] - Math.sin(a) * r)]; };
/** The knots (rad): the left dial's at the picture's long ticks, the right dial's a 1000 rpm each (0.12.1; the 8th past the scale's end). */
[LN, LNA].forEach((G) => { G.K = G.ka.map(rad); G.RK = G.rk.concat([G.rk[7] + 20]).map(rad); });
/** The angle of a place u (knots) on the scale (right: the rpm's, on the right dial's knots). */
const lnA = (u, G, right) => { const g = G || LN, K = right ? g.RK : g.K, i = clamp(Math.floor(u), 0, 7); return mix(K[i], K[i + 1], u - i); };
/** The place of a speed on the left scale (km/h -> knots): a knot per step of G.speed (LENS: 20 to 60, then 40; AMBER: 30 to 180, then 40). */
const lnSpeedU = (v, G) => {
    const S = (G || LN).speed, x = clamp(v, 0, S[8]);
    let i = 0; while (i < 7 && x > S[i + 1]) i++;
    return i + (x - S[i]) / (S[i + 1] - S[i]);
};
/** The place of an rpm on the right scale. */
const lnRpmU = (v, G) => (G || LN).rpmU * clamp(v / LN.rpmTop, 0, 1);
/** The middle of the rpm's numeral k (0..7) on the panel: where the look's picture has it (0.12.1, LENS's too; 0.11.0 put LENS's 56 px inside
 *  the outline). */
const lnRpmNum = (k, G) => { const g = G || LN; return [1920 - g.rnums[k][0], lnY(g.rnums[k][1])]; };
const LN_RECT = [0, 14, 1920, 646];             // the dials (the flare's glow over the outline's top: AMBER's rpm and speed reach the top, 0.12.0: from y 14, 28 before), the row under them (y 14..660: AMBER's bars to 655, 0.12.1)
const LN_ROAD = [400, 180, 1120, 410];          // the horizon, the road and the car between the dials (the isport layer's part of LENS; the horizon since 0.12.1)
/** A plain string's width in a set of the M font (lt, mt, ax: their digits'; others as a wide digit) at a cap of `cap` px (0.12.1). */
const fW = (set, str, cap) => Array.from(String(str)).reduce((a, c) => a + (ADV[set][c] || 34), 0) * cap / MFONT[set].cap;
const RG_RECT = [0, 96, 1920, 556];           // the dials with their shadow rings (to y 652; Dec 7 2026: larger, the small ones to the panel's edges)
// WHITE RING's scales (layer wring): the speedometer to 260 km/h (a numeral every 20, at 0.635 of the radius, 133 degrees either side of the top),
// the rev counter to 8000 rpm (its numerals on the white ring), boost from -2 to 2 bar (numerals at -1, 0 and 1), fuel as a share of the tank
// (the car sends litres; the G05 xDrive40i's tank holds 83 l), the coolant 70..130 and the oil 50..150 degC; amber 500 rpm before the ceiling
// (or from a lower predicted limit), red from it
const WR = { speedMax: 260, rpmMax: 8000, boost: [-2, 2], tank: 83, amber: 500, cool: [70, 130], oil: [50, 150], sweep: 133 };
const WR_RECT = [0, 108, 1920, 532];
const WR_GREEN = [0.59, 0.96, 0.04], WR_BLUE = [0.22, 0.62, 0.95];      // the picture's lime green (the set speed, the cruise and lane marks) and blue
/** A point on one of WHITE RING's dials at radius r (fraction of its radius) and a fraction f of a scale sweeping sw degrees either side of the top. */
const wrAt = (d, r, f, sw) => { const a = rad((f * 2 - 1) * sw); return [d[0] + d[2] * r * Math.sin(a), d[1] - d[2] * r * Math.cos(a)]; };
// its numerals: the speedometer's 0..260 (sn0..sn7, then wr0..wr5), the rev counter's 0..8 (rn0..rn7, then wr6)
const WR_KEYS = ['wr0', 'wr1', 'wr2', 'wr3', 'wr4', 'wr5', 'wr6'];
const wrNum = (key) => {
    const s = SCALE_KEYS.indexOf(key), w = WR_KEYS.indexOf(key);
    if (w === 6 || s >= 8) return { rpm: true, k: w === 6 ? 8 : s - 8 };
    return { rpm: false, k: w >= 0 ? w + 8 : s };
};
function wrSlots(keys) {
    return keys.map((key) => {
        const n = wrNum(key), d = RG.ring[n.rpm ? 2 : 1];
        const q = n.rpm ? wrAt(d, 0.6, n.k / 8, RG_SWEEP) : wrAt(d, 0.635, n.k / 13, WR.sweep);
        return n.rpm ? SLM(key, q[0] - 0.088 * d[2], q[1], 0.176 * d[2], 0.104 * d[2], 'center', 'tx', 'bg0') : SLM(key, q[0] - 0.1146 * d[2], q[1], 0.229 * d[2], 0.0573 * d[2], 'center', 'tx', 'ink');      // Dec 6 2026: with the dial's size
    });
}
// the coolant and oil bars of each own-layer look: x of the bar's left end, y, width, the range shown (M has arcs since Dec 5 2026: MG)
// Dec 6 2026: longer, and their words larger; 0.13.0: with the wedge, right of the numerals inside it, the coolant's row lower (between
// the 160 and the 120, not beside the 160), a numeral's step over the oil's
const HX_BARS = [{ x: 222, y: 372, w: 228, lo: 70, hi: 130 }, { x: 222, y: 444, w: 228, lo: 50, hi: 150 }];
const LOOK_BARS = {
    id8: HX_BARS,        // ID8 SPORT (Dec 6 2026): the coolant and fuel gauges of the isrev layer instead
};

// ------------------------------------------------------------------------------------------------ layout (px on the panel)
// speed: numeral centre x, y, cap height h, Archivo weight wg and width wd (the numeral is drawn from a wght 330 / wdth 74 atlas and
// adjusted); the shelf with the speed bar hangs 22 px under it. gear / sel / rpm: the gear block. cool / oil: the temperature rows.
// The prototype's mode tray (y 55..98) is in the top cowl: here it sits just under it (tray.y = wordmark, mode label 22 px lower).
const ROWS = { x: 1236, cool: 300, oil: 400, h: 44, w: 150 };
// label sprite scales (atlas labels are baked at 28 pt): 0.3.0 made them about a quarter larger, they were too small on the car
const LBL = { rpm: 0.45, lim: 0.42, temp: 0.42, kmh: 0.52 };
const LIM_PITCH = 0.76;       // the LIMIT line's digits, one from the next (digit heights; shaders/gear.glsl's pw: test/model.test.js holds them together). Until 0.19.1 0.7 with the digits drawn 1.3 times as wide: they ran into one another
/**
 * The designs (0.4.0 candidates; the setting `design`). Each is a set of numbers over the same geometry, so every mode has every design:
 *   rim      brightness of the info block's hairlines; numWg: Archivo weight added to the speed and gear numerals
 *   lbl      label size; labelLift: labels and dim ink pulled towards the ink (contrast); plate: plate brightness; floor: the floor's
 *            brightness; spot: the accent glow behind the speed; numGlow: a glow around the speed numeral (the info block's layout
 *            was the design's until SPORT went, Dec 7 2026: every look has its own, LOOK_INFO). The ribbons' own numbers (plates,
 *            halo, glow, wScale, numInk) went with the ribbons (0.9.6).
 */
const DESIGNS = {
    classic: { rim: 1, numWg: 0, lbl: 1, labelLift: 0, plate: 1, floor: 1, spot: 1, numGlow: 0 },
    apex: { rim: 1.1, numWg: 0, lbl: 1.08, labelLift: 0.12, plate: 1.08, floor: 1, spot: 1.2, numGlow: 0 },
    bold: { rim: 1.25, numWg: 300, lbl: 1.45, labelLift: 0.55, plate: 1.2, floor: 0.62, spot: 0.8, numGlow: 0 },
    neon: { rim: 1.7, numWg: 30, lbl: 1.2, labelLift: 0.25, plate: 0.7, floor: 0.45, spot: 2.4, numGlow: 0.7 },
};
const designOf = (cfg) => DESIGNS[cfg && cfg.design] || DESIGNS.neon;
// 0.9.12: ID8's gear right of the speed, its letters' foot on the speed's (the middle of its cap): the widget took the right wedge
const ID8_GEAR = [1222, 313];
// 0.15.0, HORIZON: the rpm as dawn on a horizon. The horizon's line y = HZ.y + HZ.bend ((x - 960) / HZ.half)² runs HZ.half either side of the
// middle (shaders/rings.glsl draws it: test/model.test.js holds the shader's numbers to these); the rpm 0..7 runs out from the middle both ways,
// a thousand every HZ.half / 7 px, the light spreading with it (the red ends from the predicted limit); the speed big over the middle (the
// sun), km/h over it; the gear right of it (its number after the letter, smaller), the drive mode under it; the route card on the left, the
// widget on the right (as BMW's G05 keeps it); under the horizon the row: the coolant, the oil (left), the power, the torque (right), each a word
// with its unit, a number and a bar. speed: its middle and cap; gear: the letter's left end, middle, cap; drv: the drive mode's left end, middle, cap.
// 0.17.2 (the owner: "good on the whole, but too much free space"): everything larger (the speed 180 px, the gear, the widget wk times, the
// row and the scale's numerals), the row spread out; the left a range card while no route runs. 0.17.3 (the owner: "our data and the
// factory cluster's are shown twice: remove them"; BMW's strip shows the range): the left a trip card instead (the route card's keys and
// places: TRIP and its time, the trip's length, km, the average speed and consumption; the route layer a road for the arrow, no bar), the
// widget on the right now playing and the tyres.
const HZ = { y: 468, bend: 16, half: 860, rpmMax: 7000, nDy: 35, ncap: 22, speed: [960, 342, 180], unitY: 222, ucap: 16, gear: [1200, 316, 82], gcap: 44,
    drv: [1202, 400, 15], rpmY: 522, lim: 562, wrm: 592, wg: [1560, 228], wk: 1.2, dots: [1560, 436],
    row: { x: [150, 420, 1290, 1560], w: 210, label: 565, lcap: 13, val: 604, vcap: 34, bar: 633.5, bh: 1.5, lo: [70, 50, 0, 0], hi: [130, 150, 340, 450] } };
const hzY = (x) => HZ.y + HZ.bend * Math.pow((x - 960) / HZ.half, 2);
const HZ_RECT = [0, 312, 1920, 340];      // the rings layer's in HORIZON: the dawn's glow (150 px over the line's middle) down to the row's bars
/** HORIZON's layout: the read and gear layers' numerals give way to its text layers (their places for NO DATA, the LIMIT chip). */
const hzLay = () => ({
    speed: { x: HZ.speed[0], y: HZ.speed[1], h: HZ.speed[2], wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
    gear: { x: HZ.gear[0] + 30, y: HZ.gear[1], h: HZ.gear[2], wg: 540, wd: 90, a: 1 }, sel: { x: 1300, y: 260, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
    cool: { x: 262, y: 330, h: ROWS.h, a: 0 }, oil: { x: 262, y: 420, h: ROWS.h, a: 0 }, lim: { x: 960, y: HZ.lim, h: 13 }, unit: { x: 960, y: HZ.unitY, a: 1 },
});
/** The LENS family's layout (G: LN or LNA). */
const lnLay = (G) => ({
    speed: { x: G.speedX, y: lnY(G.mid), h: G.scap, wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
    gear: { x: G.gearX, y: lnY(G.mid), h: G.scap, wg: 540, wd: 90, a: 1 }, sel: { x: 1300, y: 260, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
    cool: { x: 262, y: 330, h: ROWS.h, a: 0 }, oil: { x: 262, y: 420, h: ROWS.h, a: 0 }, lim: { x: G.gearX, y: G.wrmY + 28, h: 13 }, unit: { x: G.speedX, y: lnY(G.unitY), a: 1 },
});
// 0.18.0, POKER redrawn after the owner's picture (Dec 12 2026, "Переделать POKER по ней"; a card table from 0.16.0 to 0.17.3): two round dials
// ringed with casino chips, the speedometer on the left (dl), the rev counter on the right (dr), each R px round: a near-black face, a band of
// eight chips (ivory, a club on each, `chipR` from the middle, `chip` their half length, half height and corner) over a dark red band, lit red up
// to the speed (the speedometer) or graphite, red from the predicted limit (the rev counter), a bronze ring inside it, the ticks inside that, an
// inner disc and a needle (a glare at the value); the numerals inside the ticks (`nR` their outer limit, `ncap`), the speed big in the left disc
// with km/h under it, the gear (D, S4, M4, P, R, N) in the right one with x1000 rpm (or READY / OFF) under it. The speedometer's scale: 0..140
// every 20 km/h 25 degrees apart, then 170..260 every 30 km/h 25 degrees apart, from -170 degrees (clockwise from the top) over 275 (sp); the
// rev counter's 0..7000 from -130 over 260 (rp). Between the dials the drive mode in a red six-sided box (box: its middle, half height, the
// half width of its middle line), red lines either side, the widget under it (`cards`: three dark cards, the oil, the boost and the coolant,
// each with its icon, its word, its number, its unit and a bar of five segments; on its other pages one wide card, now playing or the trip),
// the route card over the box; the road with the car under the cards over a red horizon; the row under the dials: the fuel's pump and bar on
// the left (no number: BMW's strip has the range), the speed limit sign and the lane keeping, the tyres' four wheels with their pressures on the
// right. The layers: mgauge the dials' faces and bands, hexa their ticks and needles, assist the chips, the box, the row's separators and
// icons, temps the cards and the bars, bg the glow, the horizon and the road, isport the car, info the wheels and the page dots
// (test/model.test.js holds the shaders' numbers to these). Not drawn: the picture's clock, outside temperature, range and M badges (BMW's
// strip, the cowl, BMW's marks), its 5G and battery marks.
const PK = { dl: [371, 334], dr: [1549, 334], R: 262, band: [213, 259], ring: 207, disc: 126, ticks: [186, 202], chipR: 237.5, chip: [52, 24.5, 7],
    nR: 182, ncap: 20, sp: { a0: -170, span: 275, step: 12.5 }, rp: { a0: -130, span: 260, max: 7000, step: 500 / 7000 * 260 },
    speed: [371, 353, 67], unit: [371, 418, 16], gear: [1549, 348, 70], rpmU: [1549, 418, 15], lim: 262, wrm: 290, cc: [345, 274, 18],
    box: [960, 277, 27.5, 140], dcap: 20, dsp: 2, lines: [279, 157, 275],
    cards: { x: [763, 960, 1157], y: 396, hw: 93, hh: 53, wide: 293, r: 13, icon: [-49, -26], lab: [-9, -29, 13], val: [43, 4, 25], unit: [49, 10, 13],
        bar: [-74, 35, 148], lo: [50, 0, 50], hi: [130, 2, 120] },
    row: 615, pump: [189, 615], fuel: [222, 545], sep: [576, 675, 1176], sl: [631, 615, 21], lk: [742, 615, 15],
    tyres: { car: [1227, 615, 0.34], x: [1291, 1354], y: [601, 629], cap: 16, unit: [1395, 615, 13] },
    road: { car: [960, 588, 0.57], horizon: 530 }, dots: [960, 466] };
/** 0.18.0: POKER's speed on its scale, 0..1 (0..140 km/h 1.25 degrees each, then 0.833 degrees each to 260). */
const pkSpeedU = (v) => clamp(v <= 140 ? v * 1.25 / 275 : (175 + (v - 140) * 25 / 30) / 275, 0, 1);
const PK_SPEED = [0, 20, 40, 60, 80, 100, 120, 140, 170, 200, 230, 260];
/** 0.18.0: the middle of a dial's numeral (j 0: the speedometer's k-th, 1: the rev counter's k-th), its box clear of the ticks (`PK.nR`). */
const pkAt = (j, k) => {
    const c = j ? PK.dr : PK.dl, a = rad(j ? PK.rp.a0 + PK.rp.span * k / 7 : PK.sp.a0 + 25 * k), sn = Math.sin(a), cs = Math.cos(a);
    const hw = fW('mt', String(j ? k : PK_SPEED[k]), PK.ncap) / 2, r = PK.nR - 2 - hw * Math.abs(sn) - PK.ncap / 2 * Math.abs(cs);
    return [c[0] + r * sn, c[1] - r * cs];
};
const PK_DIAL = [100, 63, 1720, 542];       // the mgauge layer's in POKER: both dials' faces and bands
const PK_TICK = [150, 113, 1620, 442];      // the hexa layer's: their ticks and needles
const PK_CHIP = [95, 58, 1730, 584];        // the assist layer's: the chips with their shadows, the box, the row's icons and separators
const PK_CAR = [870, 526, 180, 126];        // the isport layer's: the car
/** POKER's layout: the read and gear layers' numerals give way to its text layers (their places for NO DATA, the LIMIT chip in the rev counter). */
const pkLay = () => ({
    speed: { x: PK.speed[0], y: PK.speed[1], h: PK.speed[2], wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
    gear: { x: PK.gear[0], y: PK.gear[1], h: PK.gear[2], wg: 540, wd: 90, a: 1 }, sel: { x: 1300, y: 260, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
    cool: { x: 1440, y: 540, h: ROWS.h, a: 0 }, oil: { x: 1560, y: 540, h: ROWS.h, a: 0 }, lim: { x: PK.dr[0], y: PK.lim, h: 13 }, unit: { x: PK.unit[0], y: PK.unit[1], a: 1 },
});
const LAY = {
    // M (0.5.0), as the M cars' cluster: the gear big in the middle, a line under it (the shift layer as one long segment), the speed under that
    // with its unit on the right. No tray, no rpm number.
    // Dec 5 2026, after the ID7 Sport picture: the gear (97 px) at y 340 with the rail under it at 415, the speed (68 px) at 481, NO DATA right of it
    // where its unit is; the LIMIT chip and the warm-up line on the right, under the bars. The gear, the speed, its unit and the temperatures are
    // the M font's text layers (slots(): mGear, mSpeed, mUnit, the corner arcs' readings); the shaders' own fade out (look.ms). A service without
    // text layers keeps the shaders' gear and speed, and the temperature rows of 0.5.0 on the left (cool / oil), so the speed is never missing.
    M: {
        speed: { x: 960, y: 481, h: 67, wg: 560, wd: 94 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 415.4, w: 491.3, h: 9.3, a: 1, n: 1, line: 1 },
        gear: { x: 960, y: 340, h: 96, wg: 560, wd: 94, a: 1 }, sel: { x: 1068, y: 300, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: 196, y: 300, h: ROWS.h, a: 1 }, oil: { x: 196, y: 410, h: ROWS.h, a: 1 }, lim: { x: 1616, y: 470, h: 13 }, unit: { x: 1150, y: 467, a: 1 },   // unit: NO DATA, where km/h is
    },
    // 0.9.0, the own-layer looks: their gear, speed and temperatures are text layers (slots: OWN_SLOTS); these places are where the shaders'
    // own would be (they fade out there) and where the gear layer puts the LIMIT chip and the read layer NO DATA (unit)
    // ID8: the speed big in the middle, the temperatures in the left wedge; 0.9.12: the gear right of the speed (the widget took the right
    // wedge), the LIMIT chip under the warm-up line under the speed
    ID8: {
        speed: { x: 960, y: 292, h: 120, wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: ID8_GEAR[0], y: ID8_GEAR[1], h: 80, wg: 540, wd: 90, a: 1 }, sel: { x: 1300, y: 260, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: HX_BARS[0].x, y: HX_BARS[0].y - 22, h: ROWS.h, a: 1 }, oil: { x: HX_BARS[1].x, y: HX_BARS[1].y - 24, h: ROWS.h, a: 1 }, lim: { x: 960, y: 462, h: 13 }, unit: { x: 960, y: 384, a: 1 },
    },
    // ID8 SPORT (the look ID8M; Dec 6 2026 after the owner's picture): the gear (D6) on the plate's black band, the speed under it (its right end fixed) with km/h on its
    // right (NO DATA under it, left of the second gap), the LIMIT chip under the plate's middle; the shaders' temperature rows (hidden: the gauges stand in) by the gauges
    ID8M: {
        speed: { x: isPx(1005), y: isPy(468), h: 52 * IS_K, wg: 560, wd: 86 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: IS_GEAR[0], y: IS_GEAR[1], h: 100 * IS_K, wg: 560, wd: 94, a: 1 }, sel: { x: 1110, y: 300, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: 1420, y: 470, h: ROWS.h, a: 1 }, oil: { x: 1420, y: 540, h: ROWS.h, a: 1 }, lim: { x: 900, y: 606, h: 13 }, unit: { x: isPx(985), y: isPy(512), a: 1 },      // Dec 7 2026: with the plate
    },
    // WHITE RING: the speed big in the speedometer's middle (Dec 6 2026: the owner took the speed limit sign out of it), the gear in the rev
    // counter's black middle over the x1000 r/min plate, the temperatures in the right dial; the LIMIT chip in the speedometer's foot (the rev
    // counter's is white), under the cruise and lane marks. In fractions of each dial's radius (rgAtF), as its text layers (Dec 6 2026)
    RING: {
        speed: { x: rgAtF(1, 0, 0)[0], y: rgAtF(1, 0, 0)[1], h: 0.22 * RG.ring[1][2], wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: 960, y: rgAtF(2, 0, 0.176)[1], h: 0.072 * RG.ring[2][2], wg: 540, wd: 90, a: 1 }, sel: { x: 1020, y: 430, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: rgAtF(4, -0.093, -0.085)[0], y: rgAtF(4, -0.093, -0.085)[1], h: 0.124 * RG.ring[4][2], a: 1 }, oil: { x: rgAtF(4, -0.093, 0.178)[0], y: rgAtF(4, -0.093, 0.178)[1], h: 0.124 * RG.ring[4][2], a: 1 },
        lim: { x: rgAtF(1, 0, 0.6406)[0], y: rgAtF(1, 0, 0.6406)[1], h: 13 }, unit: { x: rgAtF(1, 0, 0.218)[0], y: rgAtF(1, 0, 0.218)[1], a: 1 },
    },
    // CURVE (0.10.0): the speed right of the left chevron, the gear left of the right one (text layers, slots: OWN_SLOTS), NO DATA after the
    // speed's dashes, the LIMIT chip under the warm-up line under the gear; no temperature rows (the picture has none)
    CURVE: {
        speed: { x: CV.speed0 + 145, y: CV.mid, h: CV.scap, wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: CV.gearR - 48, y: CV.mid, h: CV.gcap, wg: 540, wd: 90, a: 1 }, sel: { x: 1300, y: 260, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: 262, y: 330, h: ROWS.h, a: 0 }, oil: { x: 262, y: 420, h: ROWS.h, a: 0 }, lim: { x: CV.lim[0], y: CV.lim[1], h: 13 }, unit: { x: CV.speed0 + 220, y: CV.mid + 28, a: 1 },
    },
    // LENS (0.11.0): the speed in the left dial over km/h (NO DATA there), the gear in the right one over the drive mode, the warm-up line and
    // the LIMIT chip under that; no temperature rows (the coolant is in the row under the dials)
    LENS: lnLay(LN),
    // AMBER (0.12.0): as LENS's, at its picture's places
    AMBER: lnLay(LNA),
    // HORIZON (0.15.0): km/h over the speed (NO DATA there), the LIMIT chip under RPM x 1000, the warm-up line under it
    HORIZON: hzLay(),
    // POKER (0.18.0): km/h under the speed (NO DATA there), the LIMIT chip in the rev counter's disc over the gear, the warm-up line under it
    POKER: pkLay(),
};
// The info block (0.3.0): what BMW's own media / trip widget showed (the KOMBI takes that widget off screen while the panel is up,
// so no window can show it). Three columns under the speed, the same place in every mode, clear of every gauge and of BMW's bottom
// strip: range and consumption, the four tyre pressures, now playing (or the trip when nothing plays). The plates are an effect
// layer ('info'); the words and numbers are cluster-render text layers (shared/nsk_textfont.js), laid out by the service.
const INFO = { x: 600, y: 468, w: 720, h: 168, col: 228, gap: 18, plateTop: 4, plateH: 160 };
const ic = (k) => INFO.x + k * (INFO.col + INFO.gap);
const SL = (key, x, y, w, h, align, spacing, max, tone) => ({ key: key, x: x, y: y, w: w, h: h, align: align, spacing: spacing, max: max, tone: tone });
// the info block's font (Jost, shared/nsk_textfont.js): its line height and the cap height and top of an H (atlas px). SLJ: a slot whose cap is
// `cap` px high with its middle at (cx, cy) (WHITE RING's words)
const JFONT = { line: 49, cap: 24, capTop: 12 };
const SLJ = (key, cx, cy, w, cap, align, tone) => {
    const s = cap / JFONT.cap;
    return SL(key, Math.round(cx - w / 2), Math.round(cy - (JFONT.capTop + JFONT.cap / 2) * s), w, Math.round(JFONT.line * s), align, 0, 16, tone);
};
// 0.17.0 (the owner: "in every look the navigation's arrows static, not in the widgets"), M's route card in the middle under the speed, on the
// road between its lines (narrow at the top, wider down): what to do (unit0), the arrow left of the distance with its unit (wr6, the speed's
// squared numerals: M_WR), the bar under them, the street (sub0); while BC turns the right wing's pages
const M_RC = { slots: [SLJ('unit0', 960, 552, 260, 12, 'center', 'label'), SLJ('sub0', 960, 634, 340, 14, 'center', 'inkDim')],
    dist: [918, 590, 24], arrow: [890, 590, 19], bar: [874, 615, 186] };
// 0.17.0, WHITE RING's route card under the speedometer, between the fuel dial and the rev counter (the speedometer's foot holds the LIMIT chip
// and the warm-up line), in two columns: the arrow left of the distance with its unit (slV, the M font: WHITE RING shows no sign;
// ASSIST_AT.ring.rv), the bar under them; what to do (ln2a) over the street (ln2b) on their right. ln2a and ln2b were the temperatures'
// dial's H and C (mCoolL and mOilL since: OWN_SLOTS.ring)
const RG_RC = { slots: [SLJ('ln2a', 530 + 130, 597, 260, 12, 'left', 'label'), SLJ('ln2b', 530 + 130, 625, 260, 15, 'left', 'inkDim')],
    dist: [350, 604, 26], arrow: [321, 606, 21], bar: [300, 637, 200] };
/**
 * The info block's layouts. Every layout has the same twelve text layers (the keys), so a change of design only moves them. Each: the
 * text layers (rectangle in panel px, alignment, letter spacing px, the most glyphs, which colour of the palette), the cards of the
 * plates layer (x, y, w, h; h 0: none), the car (its middle x, y, scale, alpha; shaders/car.glsl, every look's car since Dec 6 2026), the ring (x, y, r, alpha),
 * the plates layer's rectangle and the page dots' middle (ds: their scale, 1 if none; the APEX design's hairline went in 0.9.12).
 *   bottom  three plates under the speed: range (fuel on the right of its label), tyres, now playing / trip (0.3.0; ID8's, 1.15 times)
 * (the APEX prototype's bowl, a design's layout for SPORT, went with SPORT, Dec 7 2026)
 */
const INFO_LAYOUTS = {
    bottom: {
        slots: [
            SL('lbl0', ic(0) + 18, 480, 192, 22, 'left', 3, 24, 'label'), SL('val0', ic(0) + 16, 504, 196, 64, 'left', 0, 16, 'ink'),
            SL('unit0', ic(0) + 120, 480, 92, 22, 'right', 1, 16, 'label'), SL('sub0', ic(0) + 18, 580, 194, 28, 'left', 0, 40, 'inkDim'),
            SL('lbl1', ic(1) + 18, 480, 192, 22, 'left', 3, 24, 'label'),
            SL('tFL', ic(1) + 4, 512, 84, 46, 'right', 0, 8, 'ink'), SL('tFR', ic(1) + 140, 512, 84, 46, 'left', 0, 8, 'ink'),       // Dec 6 2026: 10 px apart
            SL('tRL', ic(1) + 4, 568, 84, 46, 'right', 0, 8, 'ink'), SL('tRR', ic(1) + 140, 568, 84, 46, 'left', 0, 8, 'ink'),       // more for the car
            SL('lbl2', ic(2) + 18, 480, 192, 22, 'left', 3, 24, 'label'), SL('ln2a', ic(2) + 16, 512, 198, 40, 'left', 0, 64, 'ink'),
            SL('ln2b', ic(2) + 18, 566, 196, 30, 'left', 0, 64, 'inkDim'),
        ],
        cards: [[ic(0), INFO.y + 4, INFO.col, INFO.plateH], [ic(1), INFO.y + 4, INFO.col, INFO.plateH], [ic(2), INFO.y + 4, INFO.col, INFO.plateH]],
        car: [ic(1) + 114, INFO.y + 95, 0.4, 1], ring: [0, 0, 1, 0],         // Dec 6 2026: every look's car (shaders/car.glsl) at 0.4
        rect: [INFO.x - 4, INFO.y - 4, INFO.w + 8, INFO.h + 8],
        dots: [960, 641],                     // 0.9.4: the page dots' middle (under the cards), shown a moment after a BC press
    },
    // side (M; Dec 5 2026, after the ID7 Sport picture): the tyres in the left wing round the car seen from above (the mgauge layer draws it), each
    // pressure beside its wheel, its temperature under it (wr0..wr3), TYRES · BAR over the car (0.10.2, the owner: the TPMS widget laconic: the
    // lines under the pressures and the units stacked beside TYRES went; unit0, sub0 empty); the average consumption and the average speed over their bars (mgauge) in the right wing.
    // No range, no now playing (BMW's bottom strip shows the range); ln2b is not used. No plates, no car outline.
    side: {
        slots: [
            SLJ('lbl0', 1576, 262, 170, 13.5, 'left', 'label'), SLJ('val0', 1660, 258, 120, 21.8, 'right', 'ink'),
            M_RC.slots[0], M_RC.slots[1],                   // 0.17.0: the route card's words and street (empty without a route)
            SLJ('lbl1', 318.8, 258, 170, 12, 'center', 'label'),
            SLJ('tFL', 194, 316, 90, 21.9, 'right', 'ink'), SLJ('tFR', 441, 316, 90, 21.9, 'left', 'ink'),
            SLJ('tRL', 194, 403, 90, 21.9, 'right', 'ink'), SLJ('tRR', 441, 403, 90, 21.9, 'left', 'ink'),
            SLJ('lbl2', 1584, 382, 170, 13.5, 'left', 'label'), SLJ('ln2a', 1668, 377.3, 120, 21.8, 'right', 'ink'),
            SLJ('ln2b', 1620, 560, 40, 10, 'left', 'inkDim'),
        ],
        cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
        car: [0, 0, 1, 0], ring: [0, 0, 1, 0],
        rect: [0, 0, 1, 1], dots: [1611, 238],          // 0.9.4: the right wing's page dots, over its first row
        arrow: M_RC.arrow, bar: M_RC.bar,
    },
    // 0.9.0 WHITE RING (Dec 5 2026, after the owner's detailed picture): no tyres or now playing; the twelve keys carry the dials' own
    // words in Jost (info(): fuel's share and its E / F, boost's -1.0 / 0 / 1.0 and PRESS BAR, the coolant's C / H, x1000 r/min on the rev
    // counter's plate), shown whatever the info block's setting; sub0 stays empty. No plates, no car outline.
    // Dec 6 2026: in fractions of each dial's radius (rgSlot), so they grow with the dials. 0.9.12: the range under fuel's share (tRL; boost's
    // 1.0 went to unit0), the page dots where boost's five dots were, twice the usual size (ds), as large as those
    ring: {
        slots: [
            rgSlot('lbl0', 2, 0, 0.31, 0.52, 0.034, 'ink', 'j'), rgSlot('val0', 0, -0.0763, 0, 1.145, 0.2519, 'ink', 'j'),
            rgSlot('unit0', 3, 0.555, -0.2251, 0.314, 0.0628, 'ink', 'j'), rgSlot('sub0', 3, 0, 0.21, 1.3, 0.072, 'ink', 'j'),
            rgSlot('lbl1', 0, 0.2672, 0.542, 0.229, 0.0916, 'ink', 'j'),
            rgSlot('tFL', 3, -0.555, -0.2251, 0.314, 0.0628, 'ink', 'j'), rgSlot('tFR', 3, 0, -0.6021, 0.209, 0.0628, 'ink', 'j'),
            rgSlot('tRL', 0, -0.0763, 0.36, 0.763, 0.1, 'inkDim', 'j'), rgSlot('tRR', 0, 0.2824, -0.5267, 0.229, 0.0916, 'ink', 'j'),
            rgSlot('lbl2', 3, 0, 0.3508, 0.681, 0.0471, 'ink', 'j'), RG_RC.slots[0], RG_RC.slots[1],
        ],
        cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
        car: [0, 0, 1, 0], ring: [0, 0, 1, 0],
        rect: [0, 0, 1, 1], dots: rgAtF(3, 0, 0.83), ds: 2,
        arrow: RG_RC.arrow, bar: RG_RC.bar,
    },
};
// ID8 SPORT (Dec 6 2026, after the owner's picture): the tyres round the car: each pressure (Jost, its right end fixed), its unit after it on the
// same baseline (lbl0 front left, unit0 front right, sub0 rear left, lbl2 rear right); their temperatures are wr0..wr3 (IS_WR). 0.9.12: the tyres
// stay on the plate on every page, and the widget is on the right (val0, lbl1, ln2a, ln2b): under the hairline (27 px higher for it) over the
// gauges, right of the rev bar's numerals, each line's left end leaning with the rev bar (isW: 25 px clear of the numerals), its right end at
// x 1840. The most glyphs per key as the bottom layout's: a text layer keeps the count it was made with, whichever look that was.
const isW = (y) => isX(y) + 262;
/** A Jost line of ID8 SPORT's widget: its cap's middle at y, its left end dx right of the widget's edge there, to x 1840. */
const isWJ = (key, y, cap, tone, dx) => { const x = isW(y) + (dx || 0), w = Math.round(1850 - x); return SLJ(key, x + w / 2, y, w, cap, 'left', tone); };
/** A Jost line of ID8 SPORT's widget in the plate (0.14.0): centred on its axis, as wide as the plate allows there (w: at most). */
const isWC = (key, y, cap, tone, w) => SLJ(key, IS_WC.x, y, Math.min(w || 1e4, isWcW(y)), cap, 'center', tone);
// 0.17.0 (the owner: "in every look the navigation's arrows static, not in the widgets"), ID8 SPORT's route card in the plate's top band over the
// gear, between the first gap and the plate's right edge, under the cowl (y 128 on), while BC turns the widget in the plate's left part: what to
// do (lbl0), the arrow left of the distance (lbl2) and its unit (unit0), the bar after them, the street (sub0)
const IS_RC = { slots: [SLJ('lbl0', 868 + 160, 146, 320, 12, 'left', 'label'), SLJ('lbl2', 1010 - 60, 177, 120, 24, 'right', 'ink'),
    SLJ('unit0', 1016 + 25, 183, 50, 12, 'left', 'inkDim'), SLJ('sub0', 861 + 170, 209, 340, 12, 'left', 'inkDim')],
    arrow: [886, 177, 18], bar: [1070, 177, 118] };
const isTyreSlots = () => {
    const T = IS.tyre, c = IS.car, wp = Math.round(90 * IS_K);
    const out = ['tFL', 'tFR', 'tRL', 'tRR'].map((key, j) => {
        const r = j % 2, x = c[0] + T.px[r];
        return SLJ(key, r ? x + wp / 2 : x - wp / 2, c[1] + T.py[j >> 1], wp, 21 * IS_K, r ? 'left' : 'right', 'ink');
    });
    // 0.14.0: the widget in the plate: its title over the car (TYRES · BAR on the tyres' page), its big line and two small ones; 0.17.0: lbl0,
    // lbl2, unit0 and sub0 the route card's (IS_RC; parked over the title, empty, until then)
    IS_RC.slots.forEach((sl) => out.push(sl));
    const all = out.concat([isWC('lbl1', IS_WC.title, 13 * IS_K, 'label', 300), isWC('val0', IS_WC.val, 44, 'ink'), isWC('ln2a', IS_WC.a, 21, 'ink'), isWC('ln2b', IS_WC.b, 21, 'inkDim')]);
    return INFO_LAYOUTS.bottom.slots.map((x) => Object.assign({}, all.filter((y) => y.key === x.key)[0], { max: x.max }));          // in the info block's own order, as every look
};
INFO_LAYOUTS.isport = {
    slots: isTyreSlots(),
    cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    car: [IS.car[0], IS.car[1], 1, 0], ring: [0, 0, 1, 0],
    rect: [0, 0, 1, 1], dots: [IS_WC.x, IS_WC.dots],      // the page dots under the widget (0.14.0: in the plate, under the car)
    arrow: IS_RC.arrow, bar: IS_RC.bar,
};
// 0.9.4, the BC button's pages (the owner, Dec 6 2026: "the widgets should change when BC is pressed"; the music added to every list). A short
// press of BC (shared/nsk_bc.js) turns the widget of the look shown to its next page. 0.9.12 (Dec 8 2026, the owner: "do it as the G05 does, the
// widget on the right in every look"): BMW's G05 keeps its BC widgets in the rev counter, on the right, in every drive mode, so every look's
// widget is on the right now (M's already was):
//   info  ID8's card in the right chevron (the gear went beside the speed): the trip / the tyres / now playing / nothing (the range until 0.17.3)
//   m     M's right wing: the averages over their bars / the trip / now playing (the left wing's tyres stay)
//   id8m  ID8 SPORT's right side, under the hairline over the gauges: the trip / now playing (the tyres stay round the car on the plate)
//   ring  WHITE RING's right dial (boost's): boost / the trip / the tyres round the car / now playing (fuel stays in the left dial)
// The pages share the twelve text layers of the info block (WHITE RING: and boost's two; no new layer): a page moves them and sets their strings,
// and the info layer draws its cards, the car, the ring before now playing and, for a moment after a press, the page dots (WHITE RING: always, as
// the boost dial's dots in the owner's picture). Each look keeps its own page; they are kept in the settings (bcPage), not the Show state; a page
// saved before 0.9.12 that a widget has no more is its first. Without the info block or the text layers each widget keeps its first page.
// 0.17.3 (the owner: "our data and the factory cluster's are shown twice: remove them, except the drive modes"): BMW's strip under the panel
// shows the range, so no widget has a range page any more (ID8's first page, ID8 SPORT's and CURVE's third went; a saved one is the first page).
const PAGES = {
    info: ['trip', 'tyres', 'media', 'off'],
    m: ['avg', 'trip', 'media'],
    id8m: ['trip', 'media', 'tyres'],                   // 0.14.0: in the plate, the tyres a page of it (on the plate always until then)
    ring: ['boost', 'trip', 'tyres', 'media'],
    curve: ['media', 'trip', 'tyres'],                  // 0.10.0: CURVE's widget in the middle (now playing first, as the picture)
    lens: ['tyres', 'media', 'trip'],                   // 0.11.0: LENS's widget under the right dial (the tyres first, as the picture; 0.12.2: in it, over the gear)
    amber: ['tyres', 'media', 'trip'],                  // 0.12.0: AMBER's, as LENS's
    hz: ['media', 'tyres'],                             // 0.15.0: HORIZON's widget on the right (now playing first, as its concept; 0.17.3: the trip on the left)
    pk: ['gauges', 'media', 'trip'],                    // 0.18.0: POKER's cards between the dials (the tyres in its row, always shown)
};
const PAGE_GROUP = { id8: 'info', m: 'm', id8m: 'id8m', ring: 'ring', curve: 'curve', lens: 'lens', amber: 'amber', hz: 'hz', pk: 'pk' };
const DOTS = { gap: 12, ms: 2600, fade: 400 };          // the page dots: px apart; shown this long after a press, then fading out
/** The pages saved in the settings ('info:trip m:avg ...') -> { group: page }; anything unknown is the group's first page. */
function parsePages(text) {
    const o = {};
    Object.keys(PAGES).forEach((g) => { o[g] = PAGES[g][0]; });
    String(text || '').split(/[\s,]+/).forEach((x) => { const m = /^(\w+):(\w+)$/.exec(x); if (m && PAGES[m[1]] && PAGES[m[1]].indexOf(m[2]) >= 0) o[m[1]] = m[2]; });
    return o;
}
// the most glyphs each info text layer holds, the same in every look and page: a text layer keeps the count it was made with, whichever look
// was shown at Show (before 0.9.4 a Show in M made now playing's lines 16 glyphs long in SPORT). 0.17.0: val0 24 and unit0 40 (were 16): the
// route card's words (ID8's val0, M's unit0) and its street (ID8's unit0)
const KEY_MAX = { lbl0: 24, val0: 24, unit0: 40, sub0: 40, lbl1: 24, tFL: 8, tFR: 8, tRL: 8, tRR: 8, lbl2: 24, ln2a: 64, ln2b: 64 };
/** A page of a widget: its base layout with these text layers moved (by key) and these cards, car, ring, hairline, rectangle. */
const onPage = (base, o) => Object.assign({}, base, o, { slots: base.slots.map((sl) => (o.slots || []).filter((x) => x.key === sl.key)[0] || sl) });
const NO_CARD = [0, 0, 0, 0];
/** Every info key in the info block's own order (as every layout has them): these slots, the rest from park(key) (empty there). */
const inOrder = (list, park) => INFO_LAYOUTS.bottom.slots.map((x) => list.filter((y) => y.key === x.key)[0] || park(x.key));
// 0.9.12, ID8's widget: one card in the right chevron's glass, as large as one of the bottom block's cards was in ID8 (228 x 160 px, 1.15
// times), clear of the chevron's ticks (its right end 6 px from them at its foot) and under the assistants' marks. Its pages are laid out in
// the card's own px from its top left (wcSL: a slot as SL; wcJ: a Jost slot whose left end, middle or right end is at x, its cap's middle at y).
const WC = { x: 1458, y: 304, s: 1.15, w: 228, h: 160 };      // (0.13.0: 80 px further right, with the chevron, clear of the 4 and the 2)
const WCARD = [WC.x, WC.y, WC.w * WC.s, WC.h * WC.s];
const wcPt = (x, y) => [WC.x + x * WC.s, WC.y + y * WC.s];
const wcSL = (key, x, y, w, h, align, sp, tone) => SL(key, Math.round(WC.x + x * WC.s), Math.round(WC.y + y * WC.s), Math.round(w * WC.s), Math.round(h * WC.s), align, sp * WC.s, 24, tone);
const wcJ = (key, x, y, w, cap, align, tone) => SLJ(key, WC.x + (x + (align === 'left' ? w / 2 : align === 'right' ? -w / 2 : 0)) * WC.s, WC.y + y * WC.s, Math.round(w * WC.s), cap * WC.s, align, tone);
const wcLabel = (key) => wcSL(key, 18, 8, 192, 22, 'left', 3, 'label');            // a card's label, after the accent mark
// 0.17.0 (the owner: "in every look the navigation's arrows static, not in the widgets"), ID8's route card in the middle under the speed (BMW's
// G05 shows the route in the middle between its gauges), under the warm-up line and the LIMIT chip, while BC turns the card on the right
// through its pages: what to do (val0), the arrow left of the distance (wr4, in the speed's set) and its unit (wr5), the bar, the street
// (unit0); LENS's card's places 350 px lower. ID8's pages give the card val0 and unit0: the range's value and fuel moved to ln2a and ln2b, the
// trip's units to wr0..wr3 (the M font, as M's tyre temperatures), the tyres' front temperatures to lbl0 and lbl2.
const ID8_RC = { slots: [SLJ('val0', 960, 500, 460, 15, 'center', 'label'), SLJ('unit0', 960, 616, 400, 16, 'center', 'inkDim')],
    dist: [1076, 546, 34], unit: [1082, 555.5, 15], arrow: [866, 549, 34], bar: [840, 591, 240] };
// the card itself: the route card's places, the other keys parked (each page puts its own). 0.17.3: the range page (the first, the bottom
// block's first card as it was) went with the range (BMW's strip shows it): the trip is the first page, the card's own layout
const ID8_CARD = {
    slots: inOrder(ID8_RC.slots, (key) => wcSL(key, 18, 70, 60, 22, 'left', 0, 'ink')),
    cards: [WCARD, NO_CARD, NO_CARD],
    car: [0, 0, 1, 0], ring: [0, 0, 1, 0],
    rect: [WC.x - 4, WC.y - 4, WCARD[2] + 8, WCARD[3] + 8],
    dots: wcPt(114, 173),                   // the page dots under the card
    arrow: ID8_RC.arrow, bar: ID8_RC.bar,
};
// the trip: four rows, the word on the left, the value and its unit on the right (labels lbl0 lbl1 lbl2 sub0, values tFL tFR tRL tRR, units
// wr0..wr3: ID8_WR; val0 unit0 ln2a ln2b until 0.17.0, as the bottom block's trip page had them)
const WC_ROWS = [27, 63, 99, 135];
INFO_LAYOUTS.id8 = onPage(ID8_CARD, {
    slots: [].concat(
        ['lbl0', 'lbl1', 'lbl2', 'sub0'].map((k, j) => wcSL(k, 18, WC_ROWS[j] - 11, 100, 22, 'left', 2, 'label')),
        ['tFL', 'tFR', 'tRL', 'tRR'].map((k, j) => wcJ(k, 150, WC_ROWS[j], 74, 17, 'right', 'ink'))),
});
const INFO_PAGES_ID8 = {
    trip: INFO_LAYOUTS.id8,
    // the tyres round the car: each pressure beside it, its temperature under it (the front ones in lbl0 and lbl2 since 0.17.0)
    tyres: onPage(ID8_CARD, {
        slots: [wcLabel('lbl1'),
            wcJ('tFL', 85, 70, 64, 19, 'right', 'ink'), wcJ('tFR', 143, 70, 64, 19, 'left', 'ink'),
            wcJ('tRL', 85, 118, 64, 19, 'right', 'ink'), wcJ('tRR', 143, 118, 64, 19, 'left', 'ink'),
            wcJ('lbl0', 85, 90, 64, 10, 'right', 'inkDim'), wcJ('lbl2', 143, 90, 64, 10, 'left', 'inkDim'),
            wcJ('ln2a', 85, 138, 64, 10, 'right', 'inkDim'), wcJ('ln2b', 143, 138, 64, 10, 'left', 'inkDim')],
        car: wcPt(114, 98).concat([0.44 * WC.s, 1]),
    }),
    // now playing: the song, the singer under it (the bottom block's third card)
    media: onPage(ID8_CARD, { slots: [wcLabel('lbl2'), wcSL('ln2a', 16, 40, 198, 40, 'left', 0, 'ink'), wcSL('ln2b', 18, 94, 196, 30, 'left', 0, 'inkDim')] }),
    // nothing: the dots alone, for a moment
    off: onPage(ID8_CARD, { cards: [NO_CARD, NO_CARD, NO_CARD], rect: [0, 0, 1, 1] }),
};
// M's right wing (its bars hidden off the averages): the trip, its time under it; now playing
const M_PAGES = {
    trip: onPage(INFO_LAYOUTS.side, {
        slots: [SLJ('val0', 1611, 304, 240, 30, 'left', 'ink'), SLJ('lbl2', 1576, 368, 170, 13.5, 'left', 'label'), SLJ('ln2a', 1611, 410, 240, 30, 'left', 'ink')],
    }),
    media: onPage(INFO_LAYOUTS.side, { slots: [SLJ('ln2a', 1611, 304, 240, 24, 'left', 'ink'), SLJ('ln2b', 1611, 346, 240, 16.5, 'left', 'inkDim')] }),
};
// ID8 SPORT's widget (0.9.12; 0.14.0 in the plate, centred on the car): the trip (the first page, the base layout's), now playing, the tyres
// (the base layout's: the pressures round the car, which shows on this page only); the range with the fuel until 0.17.3
const IS_PAGES = {
    media: onPage(INFO_LAYOUTS.isport, { slots: [isWC('ln2a', 300, 30, 'ink'), isWC('ln2b', 350, 21, 'inkDim')] }),
    tyres: onPage(INFO_LAYOUTS.isport, { slots: [isWC('lbl1', IS_WC.ty, 13 * IS_K, 'label', 300)] }),
};
// 0.9.12, WHITE RING's widget: the right dial (boost's: off its first page its scale, the turbo, - and + go, and its five dots are the page
// dots), in fractions of its radius; the page's main number in boost's value (bstV, the M font), its words in the freed keys
const rg3 = (key, fx, fy, fw, fc, tone) => rgSlot(key, 3, fx, fy, fw, fc, tone, 'j');
const RG3 = RG.ring[3];
const RING_PAGES = {
    boost: INFO_LAYOUTS.ring,
    // the trip over its length (bstV), its time and the average speed, the average consumption
    trip: onPage(INFO_LAYOUTS.ring, { slots: [rg3('tFL', 0, -0.3, 0.5, 0.062, 'label'), rg3('sub0', 0, 0.21, 1.3, 0.072, 'ink'), rg3('lbl2', 0, 0.36, 1.2, 0.072, 'inkDim')] }),
    // the pressures beside the car's wheels
    tyres: onPage(INFO_LAYOUTS.ring, {
        slots: [rg3('lbl2', 0, -0.42, 1.2, 0.062, 'label'), rg3('tFL', -0.33, -0.086, 0.34, 0.1, 'ink'), rg3('tFR', 0.33, -0.086, 0.34, 0.1, 'ink'),
            rg3('unit0', -0.33, 0.147, 0.34, 0.1, 'ink'), rg3('sub0', 0.33, 0.147, 0.34, 0.1, 'ink')],
        car: rgAtF(3, 0, 0.03).concat([0.62, 1]), rect: [RG3[0] - 30, RG3[1] + 0.03 * RG3[2] - 58, 60, 116],
    }),
    // now playing: the song, the singer, the ring under them
    media: onPage(INFO_LAYOUTS.ring, {
        slots: [rg3('lbl2', 0, -0.3, 1.2, 0.062, 'label'), rg3('sub0', 0, -0.02, 1.5, 0.1, 'ink'), rg3('unit0', 0, 0.17, 1.3, 0.075, 'inkDim')],
        ring: rgAtF(3, 0, 0.44).concat([15, 1]), rect: [RG3[0] - 22, RG3[1] + 0.44 * RG3[2] - 22, 44, 44],
    }),
};
// 0.10.0, CURVE's widget in the middle, as the picture: the song's cover (the curve layer's) with its title in amber and its singer under it, no
// label; its other pages in the same place, each line centred: the trip, the tyres round the car (the range until 0.17.3), the route card
const cvJ = (key, y, w, cap, tone) => SLJ(key, 960, y, w, cap, 'center', tone);
// 0.17.0 (the owner: "in every look the navigation's arrows static, not in the widgets"), CURVE's route card under the widget in the middle, over
// BMW's strip, while BC turns the widget: the arrow, the distance (lbl1) with its unit after it (bstV, the light set: CV_RU), the bar under
// them; what to do (lbl0) over the street (sub0) on their right
const CV_RC = { slots: [SLJ('lbl0', 940 + 130, 588, 260, 12, 'left', 'label'), SLJ('lbl1', 890 - 60, 596, 120, 30, 'right', 'ink'),
    SLJ('sub0', 940 + 130, 616, 260, 15, 'left', 'inkDim')], arrow: [744, 598, 24], bar: [728, 634, 162] };
const CV_RU = [896, 604, 14];          // the unit's left end, middle (on the distance's baseline) and cap
INFO_LAYOUTS.curve = {
    slots: inOrder([cvJ('ln2a', 451, 460, 24, 'accent3'), cvJ('ln2b', 495, 460, 24, 'ink')].concat(CV_RC.slots), (key) => SLJ(key, 960, 320, 40, 10, 'left', 'ink')),
    cards: [NO_CARD, NO_CARD, NO_CARD], car: [0, 0, 1, 0], ring: [0, 0, 1, 0],
    rect: [0, 0, 1, 1], dots: [960, 560],          // the page dots where the picture has the song's progress bar
    arrow: CV_RC.arrow, bar: CV_RC.bar,
};
// (0.10.2: the lines under the speed's unit: the speed starts further right on the larger chevron)
const CV_LINES = [cvJ('lbl2', 246, 300, 15, 'label'), cvJ('val0', 314, 460, 48, 'ink'), cvJ('ln2a', 416, 460, 20, 'ink'), cvJ('ln2b', 454, 460, 20, 'inkDim')];
const CV_PAGES = {
    media: INFO_LAYOUTS.curve,
    trip: onPage(INFO_LAYOUTS.curve, { slots: CV_LINES }),      // the trip, its time and the average speed, the average consumption
    // the pressures beside the car's wheels, their temperatures under them
    tyres: onPage(INFO_LAYOUTS.curve, {
        slots: [cvJ('lbl2', 236, 300, 15, 'label'),
            SLJ('tFL', 842, 300, 120, 26, 'right', 'ink'), SLJ('tFR', 1078, 300, 120, 26, 'left', 'ink'),
            SLJ('tRL', 842, 384, 120, 26, 'right', 'ink'), SLJ('tRR', 1078, 384, 120, 26, 'left', 'ink'),
            SLJ('val0', 842, 330, 120, 13, 'right', 'inkDim'), SLJ('unit0', 1078, 330, 120, 13, 'left', 'inkDim'),
            SLJ('ln2a', 842, 414, 120, 13, 'right', 'inkDim'), SLJ('ln2b', 1078, 414, 120, 13, 'left', 'inkDim')],
        car: [960, 342, 0.9, 1], rect: [912, 250, 96, 184],          // the car at 0.9 (WHITE RING's 0.62 needs 60 x 116)
    }),
};
// 0.11.0, LENS's widget under the right dial, where the picture has its tyre pressure (0.12.1: under the glass's foot and over BMW's strip,
// small). 0.12.2 (the owner: "move the widgets to the right column: now it is at the bottom and very small"; "the navigation's arrows as in
// the other looks"): the widget in the right dial over the gear, as BMW's G05 keeps its widgets, the gear and the mode in the right gauge's
// inner area (docs: the owner's manual), and as large as the other looks' (ID8's card, M's wing): one column centred on the gear (G.wg: its
// middle, its label's middle), between the scale's numerals and the road, over the horizon. Its pages: the tyres round the four wheels (the
// info layer's car), each temperature under its pressure (as every other look's since 0.10.2); now playing; the trip. The page dots over the
// label. The route card is not one of its pages (the owner: "keep the navigation as it was, and static: after the widgets are turned it stays
// in its place at the top"): it stays where 0.11.0 put it, in the middle over the road, while a route runs, whatever page BC turns the widget
// to (its own place): what to do, the arrow left of the distance and its unit, the bar, the street, in the keys no page of the widget uses
// (ROUTE_KEYS; the unit in bstV, the M font's: the twelve info keys are one short of the tyres' nine and the card's four).
const lnWJ = (G, key, dx, dy, w, cap, align, tone) => {       // (0.17.2: G.wk times as large, HORIZON's)
    const k = G.wk || 1;
    return SLJ(key, G.wg[0] + k * (dx + (align === 'left' ? w / 2 : align === 'right' ? -w / 2 : 0)), G.wg[1] + k * dy, k * w, k * cap, align, tone);
};
const LN_WT = { px: 40, pw: 80, pcap: 24, tcap: 12, rows: [40, 92], tdy: 23, car: [77, 0.6] };
// the route card's places, LENS's and AMBER's (0.11.0's): what to do, the distance (its unit after it: LN_RU, bstV's), the street; the arrow, the bar
const LN_RC = { slots: [SLJ('lbl0', 960, 150, 460, 15, 'center', 'label'), SLJ('lbl1', 976, 196, 200, 34, 'right', 'ink'), SLJ('sub0', 960, 266, 400, 16, 'center', 'inkDim')],
    arrow: [866, 199, 34], bar: [840, 241, 240] };
const LN_RU = [1082, 205, 15];          // the unit's left end, its cap's middle and height (0.11.0's unit0: SLJ('unit0', 1112, 205, 60, 15, 'left'))      // the tyres: the pressures' inner ends from the middle, their width, caps, rows; the car's middle (dy) and scale
const lnWidget = (G, RC) => {       // (0.15.0: HORIZON's too: RC its route card, G.ltone its label's colour, G.dots its page dots' place)
    RC = RC || LN_RC;
    const T = LN_WT, k = G.wk || 1, cx = G.wg[0], cy = G.wg[1], cs = T.car[1] * k, cw = Math.ceil(44 * cs + 4), ch = Math.ceil(61 * cs + 4);      // the wheels: 87 x 147 at scale 1 (shaders/car.glsl), 4 px of room
    const tyre = (key, j, temp) => lnWJ(G, key, j % 2 ? T.px : -T.px, T.rows[j >> 1] + (temp ? T.tdy : 0), T.pw, temp ? T.tcap : T.pcap, j % 2 ? 'left' : 'right', temp ? 'inkDim' : 'ink');
    const base = {
        slots: inOrder([lnWJ(G, 'lbl2', 0, 0, 300, 12, 'center', G.ltone || 'label')].concat(['tFL', 'tFR', 'tRL', 'tRR'].map((k, j) => tyre(k, j)),
            ['val0', 'unit0', 'ln2a', 'ln2b'].map((k, j) => tyre(k, j, true)), RC.slots), (key) => SLJ(key, 960, 320, 40, 10, 'left', 'ink')),
        cards: [NO_CARD, NO_CARD, NO_CARD], car: [cx, cy + T.car[0] * k, cs, 1], ring: [0, 0, 1, 0],
        rect: [Math.floor(cx) - cw, Math.floor(cy + T.car[0] * k) - ch, 2 * cw, 2 * ch], dots: G.dots || [cx, cy - 18], arrow: RC.arrow, bar: RC.bar,
    };
    return {
        tyres: base,
        // now playing: the song, its singer under it
        media: onPage(base, { slots: [lnWJ(G, 'ln2a', 0, 48, 340, 24, 'center', 'ink'), lnWJ(G, 'ln2b', 0, 86, 340, 17, 'center', 'inkDim')], car: [0, 0, 1, 0], rect: [0, 0, 1, 1] }),
        // the trip: its length, its time and the average speed, the average consumption
        trip: onPage(base, { slots: [lnWJ(G, 'val0', 0, 40, 300, 30, 'center', 'ink'), lnWJ(G, 'ln2a', 0, 80, 340, 15, 'center', 'inkDim'),
            lnWJ(G, 'ln2b', 0, 106, 340, 15, 'center', 'inkDim')], car: [0, 0, 1, 0], rect: [0, 0, 1, 1] }),
    };
};
const LN_PAGES = lnWidget(LN), LNA_PAGES = lnWidget(LNA);
INFO_LAYOUTS.lens = LN_PAGES.tyres;
INFO_LAYOUTS.amber = LNA_PAGES.tyres;
// 0.15.0, HORIZON's route card, on the left, still (in its own place: the widget on the right keeps its page): what to do (blue), the arrow and the
// distance (its unit after it: HZ_RU, wr4, the light set), the street, the bar under it
// (0.17.2: larger; without a route the range card in its places. 0.17.3: the trip card instead, the card's left end at the row's, x 150)
const HZ_RC = { slots: [SLJ('lbl0', 370, 226, 440, 15, 'left', 'zoneC'), SLJ('lbl1', 351, 298, 230, 54, 'right', 'ink'), SLJ('sub0', 370, 372, 440, 22, 'left', 'inkDim')],
    arrow: [192, 296, 44], bar: [150, 406, 300] };
const HZ_MAP = [168, 220, 408, 180];     // 0.19.0: the map window in the card's place (shared/nsk_map.js's RECT; test/map.test.js holds them together)
const HZ_RU = [474, 312, 24];         // the unit's left end, middle (on the distance's baseline) and cap
// HORIZON's widget on the right, as LENS's (its label blue, its dots under it): now playing, the tyres round the four wheels (the trip on the
// left since 0.17.3)
const HZ_PAGES = lnWidget({ wg: HZ.wg, wk: HZ.wk, ltone: 'zoneC', dots: HZ.dots }, HZ_RC);
INFO_LAYOUTS.hz = HZ_PAGES.media;
// 0.18.0, POKER's route card over the drive mode's box, between the dials, still: the arrow (the route layer's), what to do, the distance (its
// unit after it: PK_RU, wr4), the street, the bar under it (clear of the box's glow)
const PK_RC = { slots: [SLJ('lbl0', 856 + 150, 148, 300, 13, 'left', 'label'), SLJ('lbl1', 958 - 56, 180, 112, 30, 'right', 'ink'), SLJ('sub0', 856 + 150, 214, 300, 14, 'left', 'inkDim')],
    arrow: [806, 188, 32], bar: [856, 236, 240] };
const PK_RU = [966, 188, 15];         // the unit's left end, middle (on the distance's baseline) and cap
/** 0.18.0, POKER's widget between the dials under the box: the gauges (three cards: their units here, the words and numbers the M font's,
 *  slots()), now playing, the trip (one wide card); on every page the tyres' pressures in the row (the info block's setting, as every look's). */
const pkWidget = () => {
    const T = PK.tyres, C = PK.cards;
    const tyres = ['tFL', 'tFR', 'tRL', 'tRR'].map((k, j) => SLJ(k, T.x[j % 2], T.y[j >> 1], 50, T.cap, 'center', 'ink'));
    const unit = (key, j) => SLJ(key, C.x[j] + C.unit[0] + 25, C.y + C.unit[1], 50, C.unit[2], 'left', 'inkDim');      // (left-aligned, the slot 50 px)
    const mid = (key, y, w, cap, tone) => SLJ(key, 960, y, w, cap, 'center', tone);
    const base = {
        slots: inOrder(tyres.concat(PK_RC.slots), (key) => SLJ(key, 960, 320, 40, 10, 'left', 'ink')),
        cards: [NO_CARD, NO_CARD, NO_CARD], car: [T.car[0], T.car[1], T.car[2], 1], ring: [0, 0, 1, 0], rect: [1205, 587, 44, 56], dots: PK.dots, arrow: PK_RC.arrow, bar: PK_RC.bar,
    };
    return {
        gauges: onPage(base, { slots: [unit('unit0', 0), unit('val0', 1), unit('lbl2', 2)] }),
        media: onPage(base, { slots: [mid('lbl2', 364, 300, 11, 'label'), mid('ln2a', 397, 540, 22, 'ink'), mid('ln2b', 431, 540, 15, 'inkDim')] }),
        trip: onPage(base, { slots: [mid('lbl2', 360, 300, 11, 'label'), mid('val0', 387, 300, 25, 'ink'), mid('ln2a', 415, 540, 12, 'inkDim'), mid('ln2b', 435, 540, 12, 'inkDim')] }),
    };
};
const PK_PAGES = pkWidget();
const PK_UNITS = ['unit0', 'val0', 'lbl2'];      // the gauges' units (the oil's, the boost's, the coolant's) on the gauges' page
INFO_LAYOUTS.pk = PK_PAGES.gauges;
const PAGE_LAYOUTS = { m: M_PAGES, id8m: IS_PAGES, ring: RING_PAGES, curve: CV_PAGES, lens: LN_PAGES, amber: LNA_PAGES, hz: HZ_PAGES, pk: PK_PAGES };
// 0.9.10, the route card (the owner, Dec 8 2026: BMW's CarPlay turn box does not show over the panel, and a see-through window onto it would show
// one look's layout through another's): while a route runs and its turns can be read (shared/nsk_route.js), each look shows the next turn in its
// own manner: the arrow (layer route, shaders/route.glsl), what to do in words, the distance as the car writes it with its unit, a bar that
// empties over the last ROUTE_M, the street. Until 0.17.0 it was a page of the widget in most looks (the widget turned to it by itself, BC
// turned it away); 0.12.2 put LENS's and AMBER's in a place of its own, still, and 0.17.0 every look's (the owner: "in every look the
// navigation's arrows static, not in the widgets"): each look's card stays in its place (its info layout's: M_RC, ID8_RC, IS_RC, RG_RC, CV_RC,
// LN_RC, HZ_RC, PK_RC) while a route runs, whatever page BC turns the widget to, and no page uses its keys. The keys each look gives it: the
// words, the distance, its unit (null: with the distance), the street.
const ROUTE_KEYS = { info: ['val0', 'wr4', 'wr5', 'unit0'], m: ['unit0', 'wr6', null, 'sub0'], id8m: ['lbl0', 'lbl2', 'unit0', 'sub0'], ring: ['ln2a', 'slV', null, 'ln2b'],
    curve: ['lbl0', 'lbl1', 'bstV', 'sub0'], lens: ['lbl0', 'lbl1', 'bstV', 'sub0'], amber: ['lbl0', 'lbl1', 'bstV', 'sub0'],
    hz: ['lbl0', 'lbl1', 'wr4', 'sub0'], pk: ['lbl0', 'lbl1', 'wr4', 'sub0'] };
const ROUTE_M = 1000;
const ROUTE_KIND = { turn: 1, uturn: 2, roundabout: 3, fork: 4, flag: 5, follow: 6 };
/** What the route layer draws for a turn (shared/nsk_route.js's): [kind, angle (rad), the other angle (rad; a flag: 1 checkered), side]. */
function routeDraw(t) {
    const k = t ? ROUTE_KIND[t.kind] || 6 : 0, a = t && isNum(t.angle) ? t.angle : 0;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return [k, r3(rad(a)), k === 5 ? (t.checkered === false ? 0 : 1) : r3(rad(t && isNum(t.other) ? t.other : 0)), t && t.side === 'left' ? -1 : 1];
}
// a look that has an info layout of its own, whatever the design (0.9.0: the own-layer looks keep their places in every design)
const LOOK_INFO = { m: 'side', id8: 'id8', id8m: 'isport', ring: 'ring', curve: 'curve', lens: 'lens', amber: 'amber', hz: 'hz', pk: 'pk' };
const INFO_SLOTS = INFO_LAYOUTS.bottom.slots;
const INFO_KEYS = INFO_SLOTS.map((sl) => sl.key);
// the scales' numerals as text layers (M and the own-layer looks; COMFORT's until Dec 5 2026): the speedometer's (keys sn0..sn7: 0, 40 ... 280 km/h,
// speedMax / 7 apart) and the rev counter's (keys rn0..rn7: 0..7; those at or past the ceiling in the accent). Their places are the look's own (SPORT's, along
// its arch, went Dec 7 2026) (M: _mScaleSlots, the own-layer looks: _ownScaleSlots)
const SCALE = { n: 8, off: 52, w: 76, h: 38 };
// 0.9.0, the own-layer looks' numerals: how far from the scale's line (+ inwards; ID8 SPORT: right of the rev bar's ticks), the cap height, the slot width, the set
// (squared numerals or the plain ones); WHITE RING's places are wrSlots()'s
const OWN_SCALE = {
    id8: { dx: 47, cap: 24, w: 90, set: 'tx' }, id8m: { cap: 22, w: 44, set: 'sq', bar: 1 },     // ID8: inside the chevrons, level with their ticks, dx across (0.13.0: the chevrons at the panel's edges; outside until then); ID8 SPORT: right of the rev bar (isNums), the gauges' labels
    ring: { set: 'tx' },
    curve: { set: 'lt' },            // 0.10.0: CURVE's places are cvScaleSlots()'s; its light numerals
    lens: { set: 'mt' },             // 0.11.0: LENS's places are lnScaleSlots()'s (0.12.1: Montserrat, LN.fN; its speed and gear: LN.fS)
    amber: { set: 'mt' },            // 0.12.0: AMBER's likewise
    hz: { set: 'lt' },               // 0.15.0: HORIZON's places are hzScaleSlots()'s; its light numerals
    pk: { set: 'mt' },               // 0.16.0: POKER's places are pkScaleSlots()'s; its numerals in Montserrat
};
const SCALE_KEYS = [];
for (let k = 0; k < SCALE.n; k++) SCALE_KEYS.push('sn' + k);
for (let k = 0; k < SCALE.n; k++) SCALE_KEYS.push('rn' + k);
// M's own text layers (0.6.0), in the M font: the gear and the speed in the squared numerals, the speed's unit, the corner arcs' readings (Dec 5
// 2026: the value over its unit, °C). In M the scales' keys carry the rev counters' numerals (0 2 4 6 and the top) and the bars' scales (1, 3, 5).
// The gear: its letter (D), with the gear's number left of it in bstV (6D, as in the picture), or alone in the middle (P, R, N, D without a gear).
const M_SLOTS = [
    SLM('mGear', 860, 340, 200, 96.6, 'center', 'sq', 'ink'), SLM('mSpeed', 800, 481.2, 320, 67.5, 'center', 'sq', 'ink'),
    SLM('mUnit', 1111, 467, 90, 19, 'left', 'tx', 'inkDim'),
    SLM('mCoolL', 100, 563, 60, 17, 'right', 'tx', 'label'), SLM('mCoolV', 81, 531.6, 80, 20.8, 'right', 'tx', 'ink'),
    SLM('mOilL', 1760, 563, 60, 17, 'left', 'tx', 'label'), SLM('mOilV', 1759, 531.6, 80, 20.8, 'left', 'tx', 'ink'),
];
const M_INFOISH = ['wr0', 'wr1', 'wr2', 'wr3'];
const M_GEAR_PAIR = SLM('mGear', 948, 340, 180, 96.6, 'left', 'sq', 'ink');
// M's wr keys (Dec 5 2026): the tyres' temperatures under their pressures (front left, front right, rear left, rear right; 0.10.2: smaller and
// dim, with their unit) and the corner arcs' words; wr6 the route card's distance with its unit (0.17.0)
const M_WR = [
    SLM('wr0', 172, 343, 66, 15, 'right', 'tx', 'inkDim'), SLM('wr1', 406, 343, 66, 15, 'left', 'tx', 'inkDim'),
    SLM('wr2', 172, 430, 66, 15, 'right', 'tx', 'inkDim'), SLM('wr3', 406, 430, 66, 15, 'left', 'tx', 'inkDim'),
    SLM('wr4', 63, 463, 100, 11, 'center', 'tx', 'label'), SLM('wr5', 1757, 463, 100, 11, 'center', 'tx', 'label'),
    Object.assign(SLM('wr6', M_RC.dist[0], M_RC.dist[1], 200, M_RC.dist[2], 'left', 'sq', 'ink'), { max: 16 }),      // 0.17.0: the route card's distance
];
// ID8 SPORT's wr keys (Dec 6 2026): the tyres' temperatures under their pressures (front left, front right, rear left, rear right; 0.10.2:
// smaller, dim, at the pressures' inner ends; 0.14.0: on the tyres' page); wr4, wr5, wr6 empty (wr4 the range right of the fuel gauge's foot
// from 0.14.0 to 0.17.2: BMW's strip shows the range)
const IS_WR = [0, 1, 2, 3].map((j) => {
    const r = j % 2, x = IS.car[0] + IS.tyre.px[r], w = Math.round(90 * IS_K);
    return SLM('wr' + j, r ? x : x - w, IS.car[1] + IS.tyre.ty[j >> 1], w, 13 * IS_K, r ? 'left' : 'right', 'tx', 'inkDim');
})
    .concat([4, 5, 6].map((j) => SLM('wr' + j, 40, 180, 20, 10, 'left', 'tx', 'ink')));
// 0.17.0, ID8's wr keys: the trip's units (wr0..wr3, where val0, unit0, ln2a and ln2b had them: right of each row's value, the M font's words),
// the route card's distance (wr4, in the speed's set) and its unit (wr5); wr6 not used
const ID8_WR = WC_ROWS.map((y, j) => SLM('wr' + j, WC.x + 156 * WC.s, WC.y + (y + 3) * WC.s, 72, 10.5 * WC.s, 'left', 'tx', 'inkDim'))
    .concat([SLM('wr4', ID8_RC.dist[0] - 200, ID8_RC.dist[1], 200, ID8_RC.dist[2], 'right', 'tx', 'ink'), SLM('wr5', ID8_RC.unit[0], ID8_RC.unit[1], 60, ID8_RC.unit[2], 'left', 'tx', 'inkDim'),
        SLM('wr6', 40, 180, 20, 10, 'left', 'tx', 'ink')]);
// 0.10.0, CURVE's scale keys: the speed's numerals (sn0..sn7: 0, 30 ... 220) on the left glass, their left end CV.num.dx from the inner line; the
// rpm's (rn0..rn4: the scale's quarters) on the right one, mirrored (their right end); rn5..rn7 not used. wr0: km/h after the 220, on its line
const CV_PARK = (key) => SLM(key, 40, 180, 20, 10, 'left', 'tx', 'ink');
const cvScaleSlots = () => SCALE_KEYS.map((key, n) => {
    const k = n % SCALE.n, right = n >= SCALE.n, N = CV.num;
    if (right && k > 4) return CV_PARK(key);
    const y = cvNy(k, right), x = cvNx(k, right);
    return right ? SLM(key, 1920 - x - N.w, y, N.w, N.cap, 'right', 'lt', 'ink') : SLM(key, x, y, N.w, N.cap, 'left', 'lt', 'ink');
});
// km/h after the 220 (its foot on the numeral's), as the picture's: a little smaller
const CV_WR = [SLM('wr0', cvNx(7) + (31 + 31 + 33) / MFONT.lt.cap * CV.num.cap + 8, cvNy(7) + (CV.num.cap - CV.ncap) / 2, 80, CV.ncap, 'left', 'lt', 'inkDim')]
    .concat([1, 2, 3, 4, 5, 6].map((j) => CV_PARK('wr' + j)));
// 0.11.0, LENS's scale keys: the speed's numerals 0 .. 220 (sn0..sn7) and 260 (wr0) where the picture has them; the rpm's 0..7 (rn0..rn7) on
// its scale (0.12.1: where the picture has them, lnRpmNum); wr1..wr6 not used. 0.12.0, AMBER's (G: LNA) where its picture has them, the rpm's
// larger; 0, 1/2 and 1 under the fuel's bar (wr1..wr3, small, grey: the picture's)
const lnNum = (key, q, cap, set) => SLM(key, q[0] - LN.nw / 2, q[1], LN.nw, cap || LN.ncap, 'center', set || 'lt', 'ink');
const lnScaleSlots = (G) => SCALE_KEYS.map((key, n) => (n >= SCALE.n ? lnNum(key, lnRpmNum(n - SCALE.n, G), G.rncap, G.fN) : lnNum(key, [G.nums[n][0], lnY(G.nums[n][1])], G.ncap, G.fN)));
const lnWr = (G) => [lnNum('wr0', [G.nums[8][0], lnY(G.nums[8][1])], G.ncap, G.fN)].concat([1, 2, 3, 4, 5, 6].map((j) => CV_PARK('wr' + j)));
const LN_WR = { lens: lnWr(LN), amber: lnWr(LNA) };
// 0.15.0, HORIZON's scale keys: the rpm's 1..7 under the horizon, mirrored (sn1..sn7 left, rn1..rn7 right; sn0 and rn0 not used: the middle
// is RPM x 1000's); the row's words (its unit after each) and numbers; wr4 the route card's unit
const hzScaleSlots = () => SCALE_KEYS.map((key, n) => {
    const k = n % SCALE.n, x = 960 + (n < SCALE.n ? -1 : 1) * HZ.half * k / 7;
    return k ? SLM(key, x - 22, hzY(x) + HZ.nDy, 44, HZ.ncap, 'center', 'lt', 'inkDim') : CV_PARK(key);
});
const hzLbl = (key, j) => Object.assign(SLM(key, HZ.row.x[j], HZ.row.label, HZ.row.w + 30, HZ.row.lcap, 'left', 'tx', 'label'), { spacing: 3 });
const hzVal = (key, j) => SLM(key, HZ.row.x[j], HZ.row.val, HZ.row.w, HZ.row.vcap, 'left', 'lt', 'ink');
const HZ_WR = [hzLbl('wr0', 2), hzVal('wr1', 2), hzLbl('wr2', 3), hzVal('wr3', 3), SLM('wr4', HZ_RU[0], HZ_RU[1], 60, HZ_RU[2], 'left', 'lt', 'inkDim'), CV_PARK('wr5'), CV_PARK('wr6')];
// 0.18.0, POKER's scale keys: the speedometer's 0..140 (sn0..sn7) and 170..260 (wr0..wr3), the rev counter's 0..7 (rn0..rn7, red from the
// predicted limit), each inside its dial's ticks (pkAt); the route card's unit (wr4), the boost card's word (wr5), the tyres' unit (wr6)
const pkNum = (key, j, k) => { const q = pkAt(j, k); return SLM(key, q[0] - 30, q[1], 60, PK.ncap, 'center', 'mt', 'ink'); };
const pkScaleSlots = () => SCALE_KEYS.map((key, n) => pkNum(key, n >= SCALE.n ? 1 : 0, n % SCALE.n));
/** 0.18.0: a card's word (left) or number (right), the M font's Montserrat (j: the card, 0 the oil, 1 the boost, 2 the coolant). */
const pkCard = (key, j, v) => {
    const C = PK.cards, x = C.x[j], o = v ? C.val : C.lab;
    return v ? SLM(key, x + o[0] - 120, C.y + o[1], 120, o[2], 'right', 'mt', 'ink') : SLM(key, x + o[0], C.y + o[1], 100, o[2], 'left', 'mt', 'label');
};
const PK_WR = [8, 9, 10, 11].map((k, j) => pkNum('wr' + j, 0, k)).concat([SLM('wr4', PK_RU[0], PK_RU[1], 60, PK_RU[2], 'left', 'mt', 'inkDim'),
    pkCard('wr5', 1, false), SLM('wr6', PK.tyres.unit[0], PK.tyres.unit[1], 40, PK.tyres.unit[2], 'left', 'mt', 'inkDim')]);
const M_KEYS = M_SLOTS.map((sl) => sl.key);
// 0.9.0: the same keys in the own-layer looks (their numerals: tx plain, sq squared). The temperature rows: the word left, the value right, over
// the look's bars (LOOK_BARS).
const tempSlots = (b, cap) => [
    SLM('mCoolL', b[0].x, b[0].y - 9 - cap, 150, cap, 'left', 'tx', 'label'), SLM('mCoolV', b[0].x + b[0].w - 140, b[0].y - 11 - cap, 140, cap + 5, 'right', 'tx', 'ink'),
    SLM('mOilL', b[1].x, b[1].y - 9 - cap, 150, cap, 'left', 'tx', 'label'), SLM('mOilV', b[1].x + b[1].w - 140, b[1].y - 11 - cap, 140, cap + 5, 'right', 'tx', 'ink'),
];
/** The LENS family's own readings (G: LN or LNA): the gear and the speed, km/h, the coolant's and the range's numbers and units. */
const lnOwn = (G) => [SLM('mGear', G.gearX - 160, lnY(G.mid), 320, G.scap, 'center', G.fS, 'ink'),
    Object.assign(SLM('mSpeed', G.speedX - 180, lnY(G.mid), 360, G.scap, 'center', G.fS, 'ink'), { spacing: G.sps[0] }),
    Object.assign(SLM('mUnit', G.speedX - 60, lnY(G.unitY), 120, G.ucap, 'center', G.fS, 'inkDim'), { spacing: G.sps[1] }),
    SLM('mCoolL', G.cool[0] + fW(G.fN, '90', G.rcap) + 5, G.row - (G.rcap - G.rucap) / 2, 50, G.rucap, 'left', G.fN, 'inkDim'), SLM('mCoolV', G.cool[0], G.row, 80, G.rcap, 'left', G.fN, 'ink'),
    SLM('mOilL', G.fuel[0] + fW(G.fN, '780', G.rcap) + 7, G.row + (G.rcap - G.rucap) / 2, 50, G.rucap, 'left', G.fN, 'inkDim'), SLM('mOilV', G.fuel[0], G.row, 100, G.rcap, 'left', G.fN, 'ink')];
// 0.14.0, ID8 SPORT's power and torque (IS_PW) in M's temperature keys (no look but M shows temperatures in them): each word (its unit after it,
// the M font's words) at the widget's leaning edge, each number (its squared numerals, as the speed's) right-aligned at the hairline's right end;
// 16 glyphs as the same keys elsewhere (a text layer keeps the count it was made with)
const isPwSlots = () => [['mCoolL', 'mCoolV'], ['mOilL', 'mOilV']].reduce((o, k, j) => {
    const f = IS_PW.foot[j], ly = f - IS_PW.lcap / 2, vy = f - IS_PW.cap / 2;
    return o.concat([SLM(k[0], isW(ly), ly, 170, IS_PW.lcap, 'left', 'tx', 'label'),
        Object.assign(SLM(k[1], IS.hair[2] - 150, vy, 150, IS_PW.cap, 'right', 'sq', 'ink'), { max: 16 })]);
}, []);
const OWN_SLOTS = {
    // ID8 (Dec 6 2026, as big as the screen allows): the gear and the speed about a quarter larger, the temperatures' words a fifth
    // 0.9.12: the gear right of the speed, its foot on the speed's
    id8: [SLM('mGear', ID8_GEAR[0] - 80, ID8_GEAR[1], 160, 74, 'center', 'tx', 'ink'), SLM('mSpeed', 720, 292, 480, 116, 'center', 'tx', 'ink'),
        SLM('mUnit', 900, 384, 120, 20, 'center', 'tx', 'inkDim')].concat(tempSlots(LOOK_BARS.id8, 18)),
    // ID8 SPORT (Dec 6 2026): D6 on the plate's black band, the speed under it, km/h on its right (both clear of the second gap and its line);
    // the temperatures' keys are empty (the gauges)
    // (Dec 7 2026: with the plate, 1.12 times as large; the speed's right end and the unit's left end where the picture's scale to)
    id8m: [SLM('mGear', IS_GEAR[0] - 170 * IS_K, IS_GEAR[1], Math.round(340 * IS_K), 100 * IS_K, 'center', 'sq', 'ink'),
        Object.assign(SLM('mSpeed', isPx(1084) - Math.round(300 * IS_K), isPy(468), Math.round(300 * IS_K), 52 * IS_K, 'right', 'sq', 'ink'), { spacing: 9 }),
        SLM('mUnit', isPx(1118), isPy(477), Math.round(90 * IS_K), 16 * IS_K, 'left', 'tx', 'inkDim')].concat(isPwSlots()),
    // WHITE RING: D5 over the plate, the speed in the speedometer's middle with km/h under it (Dec 6 2026: the sign went, the speed a tenth
    // larger), the coolant over the oil right of the thermometer (no words); in fractions of each dial's radius
    ring: [rgSlot('mGear', 2, 0, 0.176, 0.48, 0.072, 'ink'), rgSlot('mSpeed', 1, 0, 0, 0.95, 0.22, 'ink'),
        rgSlot('mUnit', 1, 0, 0.218, 0.625, 0.047, 'ink'),
        rgSlot('mCoolV', 4, 0.2946, -0.0853, 0.961, 0.124, 'ink'), rgSlot('mOilV', 4, 0.2946, 0.1783, 0.961, 0.124, 'ink'),
        // 0.17.0: the temperatures' dial's H and C (Jost's ln2a and ln2b until then: they are the route card's now), in the M font as its values
        rgSlot('mCoolL', 4, 0.36, -0.40, 0.2326, 0.1085, 'ink'), rgSlot('mOilL', 4, -0.36, -0.40, 0.2326, 0.1085, 'ink')],
    // CURVE (0.10.0): the speed right of the left chevron (left-aligned; its unit after the number, on its baseline: slots() moves it with the
    // number's width), the gear left of the right chevron (right-aligned: D, or S6 / M6); no temperatures (the picture has none)
    curve: [SLM('mGear', CV.gearR - 260, CV.mid, 260, CV.gcap, 'right', 'lt', 'ink'), SLM('mSpeed', CV.speed0, CV.mid, 320, CV.scap, 'left', 'lt', 'ink'),
        SLM('mUnit', CV.speed0 + cvSpeedW('98') + 10, CV.mid + (CV.scap - CV.ucap) / 2, 100, CV.ucap, 'left', 'lt', 'ink')].concat(['mCoolL', 'mCoolV', 'mOilL', 'mOilV'].map(CV_PARK)),
    // LENS (0.11.0): the speed in the left dial over km/h, the gear in the right one (D, or S6 / M6); under the dials the range (the oil's keys:
    // its number, km after it) right of the fuel's pump over its bar, the coolant (its number, °C after it) right of the thermometer over its bar
    // (slots() moves each unit with its number's width)
    lens: lnOwn(LN), amber: lnOwn(LNA),     // 0.12.0: AMBER's at its picture's places
    // HORIZON (0.15.0): the gear's letter right of the speed (its number in bstV after it), the speed in the middle, KM/H over it; the coolant
    // and the oil in the row under the horizon's left half
    hz: [SLM('mGear', HZ.gear[0], HZ.gear[1], 120, HZ.gear[2], 'left', 'lt', 'ink'), SLM('mSpeed', HZ.speed[0] - 250, HZ.speed[1], 500, HZ.speed[2], 'center', 'lt', 'ink'),
        Object.assign(SLM('mUnit', 900, HZ.unitY, 120, HZ.ucap, 'center', 'tx', 'inkDim'), { spacing: 5 }),
        hzLbl('mCoolL', 0), hzVal('mCoolV', 0), hzLbl('mOilL', 1), hzVal('mOilV', 1)],
    // POKER (0.18.0): the gear in the rev counter's disc, the speed in the speedometer's, km/h under it; the oil's and the coolant's cards' words
    // and numbers (the boost's: wr5, bstV)
    pk: [SLM('mGear', PK.gear[0] - 120, PK.gear[1], 240, PK.gear[2], 'center', 'mt', 'ink'), SLM('mSpeed', PK.speed[0] - 120, PK.speed[1], 240, PK.speed[2], 'center', 'mt', 'ink'),
        SLM('mUnit', PK.unit[0] - 60, PK.unit[1], 120, PK.unit[2], 'center', 'mt', 'inkDim'),
        pkCard('mCoolL', 2, false), pkCard('mCoolV', 2, true), pkCard('mOilL', 0, false), pkCard('mOilV', 0, true)],
};
const mSlots = (key) => OWN_SLOTS[key] || M_SLOTS;
// 0.7.0: on every look the car's own drive mode (as the car names it, with the gearbox's sport / manual programme: 'SPORT PLUS · S'), where the
// look has room for it; on WHITE RING the boost dial's word and value (on SPORT, until Dec 7 2026, its boost bar's). The same keys in every look (their places differ).
// 0.8.0: the warm-up / turbo cool-down line (wrm) under the LIMIT chip
/** The LENS family's drive label (G: LN or LNA): the drive mode under the gear (grey, as the picture's COMFORT), the warm-up line under it, the
 *  rev counter's unit (1/min x 1000, or OFF / READY) where the picture has it (ul: its right end, middle, cap). */
const lnDrv = (G) => ({ drv: [G.gearX, lnY(G.drvY)], dcap: G.dcap, dtone: 'inkDim', dw: 300, dset: G.fS, dsp: G.sps[2], usp: G.sps[3], wrm: [G.gearX, G.wrmY], wcap: 13, ul: [G.ul[0], lnY(G.ul[1]), G.ul[2]], uset: G.fN,
    uv: LN_RU, vset: G.fN });      // 0.12.2: bstV the route card's unit (its left end, middle, cap)
const X_AT = {
    m: { drv: [960, 182.4], dcap: 18, dtone: 'ink', wrm: [1616, 500], m: 1 },     // where the picture has the car's badge (no badge of ours); the line under the LIMIT chip
    id8: { drv: [960, 180], dcap: 18, wrm: [960, 425], wcap: 15,        // 0.9.0: over the speed; under it (Dec 6 2026: larger)
        rd: [ID8_GEAR[0], 382, 15] },                                     // 0.9.11: OFF / READY (bstL) under the gear (0.9.12: beside the speed)
    // ID8 SPORT (Dec 6 2026): the drive mode in its box at the bottom left, the line under the plate under the LIMIT chip, RPM x 1000 over the rev bar
    id8m: { drv: IS.box, dcap: IS.dcap, dtone: 'ink', dw: 290, wrm: [900, 632], rl: [1545, 104, 15] },
    // under the plate; in the speedometer's foot under the LIMIT chip; BOOST beside the turbo, its value big (Dec 6 2026: with each dial's size)
    ring: { drv: rgAtF(2, 0, 0.436), dcap: 10, wrm: rgAtF(1, 0, 0.7604), wcap: 0.0469 * RG.ring[1][2],
        bst: rgAtF(3, -0.0262, -0.2801).concat([0.0497 * RG.ring[3][2]], rgAtF(3, 0, 0.0052), [0.199 * RG.ring[3][2]]) },
    // CURVE (0.10.0): the drive mode in its box (slots() sizes the box to the name), the warm-up line under the gear, the rev counter's unit
    // (OFF / READY) left of the right scale's top numeral where the picture has "ePower %" (ul: its right end, middle, cap)
    curve: { drv: cvBox('').slice(0, 2), dcap: CV.dcap, dtone: 'zoneC', dw: CV_BAND - 14, wrm: CV.wrm, wcap: 13, uv: CV_RU, vset: 'lt',     // (uv, 0.17.0: bstV the route card's unit)
        ul: [1920 - cvNx(4, true) - 32 / MFONT.lt.cap * CV.num.cap - 8, cvNy(4, true) + (CV.num.cap - CV.ncap) / 2, CV.ncap] },
    // LENS (0.11.0): the drive mode under the gear (grey, as the picture's COMFORT), the warm-up line under it, the rev counter's unit
    // (1/min x 1000, or OFF / READY) where the picture has it (ul: its right end, middle, cap)
    lens: lnDrv(LN), amber: lnDrv(LNA),
    // HORIZON (0.15.0): the drive mode under the gear, left-aligned with it, blue; RPM x 1000 (or OFF / READY) under the horizon's middle; the
    // gear's number after its letter (uv: left end, middle, cap; slots() moves it with the letter's width); the warm-up line under the LIMIT chip
    hz: { drv: HZ.drv.slice(0, 2), dal: 'left', dcap: HZ.drv[2], dtone: 'zoneC', dw: 260, dsp: 3, wrm: [960, HZ.wrm], wcap: 13,
        rd: [960, HZ.rpmY, 11, 200], usp: 4, uv: [HZ.gear[0] + 80, HZ.gear[1] + (HZ.gear[2] - HZ.gcap) / 2, HZ.gcap], vset: 'lt' },
    // POKER (0.18.0): the drive mode in its box, white; x1000 rpm (or OFF / READY) under the gear; the boost's number on its card (vr: its right
    // end, middle, cap); the warm-up line under the LIMIT chip in the rev counter's disc
    pk: { drv: PK.box.slice(0, 2), dcap: PK.dcap, dset: 'mt', dtone: 'ink', dw: 250, dsp: PK.dsp, wrm: [PK.dr[0], PK.wrm], wcap: 12,
        rd: [PK.rpmU[0], PK.rpmU[1], PK.rpmU[2], 200], rset: 'mt', rtone: 'inkDim',
        vr: [PK.cards.x[1] + PK.cards.val[0], PK.cards.y + PK.cards.val[1], PK.cards.val[2]] },
};
const BOOST = { max: 2.0, x: 1746, label: 566, value: 598 };       // the bar's top in bar; the word and the value end at x, their middles at y
function xSlots(key) {
    const at = X_AT[key] || X_AT.m, d = at.drv, w = at.wrm, b = at.bst;       // bst (WHITE RING): the word's left, middle, cap; the value's middle, cap
    return [
        Object.assign(SLM('drv', at.dal ? d[0] : d[0] - (at.dw || 460) / 2, d[1], at.dw || 460, at.dcap || 15, at.dal || 'center', at.dset || 'tx', at.dtone || 'accent'), at.dsp ? { spacing: at.dsp } : {}),
        // M (Dec 5 2026): bstL is the rev counters' unit at the right one's foot, bstV the gear's number left of its letter (squared, 16 glyphs at most as everywhere)
        at.m ? SLM('bstL', 1354, 613.1, 170, 14.6, 'left', 'tx', 'label') : b ? SLM('bstL', b[0], b[1], 120, b[2], 'left', 'tx', 'ink')
            : at.ul ? Object.assign(SLM('bstL', at.ul[0] - 200, at.ul[1], 200, at.ul[2], 'right', at.uset || 'lt', 'inkDim'), at.usp ? { spacing: at.usp } : {})
            : at.rd ? Object.assign(SLM('bstL', at.rd[0] - (at.rd[3] || 160) / 2, at.rd[1], at.rd[3] || 160, at.rd[2], 'center', at.rset || 'tx', at.rtone || 'label'), at.usp ? { spacing: at.usp } : {})
            : at.rl ? SLM('bstL', at.rl[0] - 80, at.rl[1], 160, at.rl[2], 'center', 'tx', 'ink') : SLM('bstL', BOOST.x - 150, BOOST.label, 150, 14, 'right', 'tx', 'label'),
        at.m ? Object.assign(SLM('bstV', 791, 355.4, 140, 65.4, 'right', 'sq', 'inkDim'), { max: 16 }) : b ? SLM('bstV', b[3] - 130, b[4], 260, b[5], 'center', 'tx', 'ink')       // 0.9.12: wider (the trip, the route's distance)
            : at.uv ? SLM('bstV', at.uv[0], at.uv[1], 60, at.uv[2], 'left', at.vset || 'tx', at.vtone || 'inkDim')
            : at.vr ? SLM('bstV', at.vr[0] - 120, at.vr[1], 120, at.vr[2], 'right', 'mt', 'ink')     // 0.18.0: POKER's boost on its card
            : at.rl || at.ul ? SLM('bstV', 40, 180, 20, 10, 'left', 'tx', 'ink')
            : SLM('bstV', BOOST.x - 180, BOOST.value, 180, 24, 'right', 'tx', 'ink'),
        Object.assign(SLM('wrm', w[0] - 200, w[1], 400, at.wcap || 13, 'center', 'tx', 'accent3'), { max: 32 }),       // 0.19.1: 16 glyphs (the M font's slots' number) cut its end: TURBO COOL-DOWN \u00b7 1:58
    ];
}
const X_KEYS = ['drv', 'bstL', 'bstV', 'wrm'];
// 0.9.0, the driving assistants (the owner: the cruise control and the lane keeping were not shown; the panel covers BMW's speedometer, where the
// set speed's marker is): the cruise control's symbol with its set speed (green while it holds the speed, grey in standby) and the speed limit
// sign, from the car's display data (shared/nsk_signals.js), where each look has room. Layer assist (shaders/assist.glsl) draws the symbol and
// the sign; the numbers are text layers. sl: the sign's middle and radius; cc: the symbol's middle and the number's cap height (the number
// left-aligned after the symbol). The speed limiter's set speed (the same member) gets the symbol with a stop bar, in white.
// lk: the lane keeping's mark (the steering wheel between two lane lines, green or grey as the car's own; its middle and half height), from the
// same display data; while the car warns (a yellow or red wheel) Neskuchno draws none of it: BMW's warning is BMW's. BMW's own assisted driving
// view (the lanes, the steering wheel, the distance) is not redrawn: the engine gives way to it.
const ASSIST_AT = {
    m: { sl: [340, 529, 40], cc: [412, 529, 22], lk: [262, 529, 19] },            // the sign as in the picture, under the tyres; the cruise control right of it, the lanes left
    id8: { sl: [1480, 252, 28], cc: [1548, 252, 28], lk: [1412, 252, 23] },      // the right wedge, over the widget (Dec 6 2026: larger; 0.13.0: 60 px right, clear of the 5)
    id8m: { sl: [264, 618, 30], cc: [340, 614, 22], lk: [448, 614, 18] },         // the sign at the plate's bottom left corner, as in the picture; the others after it (Dec 7 2026: under the larger plate)
    // as in the picture: the set speed over the speed (cv: its middle, cap), the cruise and lane marks under it, lime green; no sign (sl null: the
    // owner, Dec 6 2026, "the speed limit is not needed", so the speed sits in the middle); in fractions of the speedometer's radius
    ring: { sl: null, cc: rgAtF(1, -0.1354, 0.3854).concat([0.1354 * RG.ring[1][2]]), lk: rgAtF(1, 0.1354, 0.3854).concat([0.0677 * RG.ring[1][2]]),
        cv: rgAtF(1, 0, -0.2396).concat([0.0677 * RG.ring[1][2]]), g: WR_GREEN, rv: RG_RC.dist },     // rv (0.17.0): slV the route card's distance
    curve: { sl: [Math.round(534 - CV_DX), 434, 34], cc: [Math.round(600 - CV_DX), 434, 24], lk: [Math.round(704 - CV_DX), 434, 19] },       // 0.10.0: under the speed (the picture's sign is in BMW's bottom strip; 0.13.0: with it)
    lens: { sl: [858, 630, 18], cc: [918, 630, 18], lk: [1072, 630, 15] },      // (0.12.1: under the box's top, LENS's and AMBER's)
    amber: { sl: [858, 630, 18], cc: [918, 630, 18], lk: [1072, 630, 15] },       // 0.12.0: as LENS's; 0.12.1: in its lower box (from y 605)
    hz: { sl: [688, 300, 36], cc: [660, 376, 22], lk: [614, 376, 14], cw: 70 },     // 0.15.0: left of the speed, the sign over the cruise control (cw: its number's width; 0.17.2: further out, the speed larger)
    // 0.18.0: POKER's as the picture's: the sign and the lane keeping in the row under the dials, the cruise control in the speedometer's disc
    // over the speed
    pk: { sl: PK.sl, cc: PK.cc, lk: PK.lk },
};
const CC_GREEN = [0.24, 0.86, 0.36], CC_GREY = [0.62, 0.64, 0.68], CC_LIM = [0.93, 0.94, 0.96], SIGN_INK = [0.06, 0.06, 0.07];
const ccColour = (cc, g) => (cc && cc.state === 'on' ? (cc.lim ? CC_LIM : g || CC_GREEN) : CC_GREY);     // g: a look's own green
const LK_W = 0.95;      // the lane mark's half width, of its half height
const assistAt = (key) => ASSIST_AT[key] || ASSIST_AT.m;
function aSlots(key) {
    const a = assistAt(key), sl = a.sl, cc = a.cc, cv = a.cv;
    return [cv ? SLM('ccV', cv[0] - 55, cv[1], 110, cv[2], 'center', 'tx', 'ink') : SLM('ccV', cc[0] + cc[2] * 0.9, cc[1], a.cw || 110, cc[2], 'left', 'tx', 'ink'),
        sl ? SLM('slV', sl[0] - sl[2], sl[1], sl[2] * 2, sl[2] * (a.sc || 0.58), 'center', 'tx', 'ink')
            : a.rv ? SLM('slV', a.rv[0], a.rv[1], 160, a.rv[2], 'left', 'tx', 'ink') : SLM('slV', 40, 180, 20, 10, 'left', 'tx', 'ink')];      // no sign: empty (0.17.0, WHITE RING: the route's distance)
}
const A_KEYS = ['ccV', 'slV'];
/** The info layout of a look (its key: m, id8 ...) and the page its widget shows (0.9.4; null or the first page: the look's own layout). */
function infoLayout(cfg, key, page) {
    const g = PAGE_GROUP[key];
    if (g && page && page !== PAGES[g][0]) return g === 'info' ? INFO_PAGES_ID8[page] : PAGE_LAYOUTS[g][page];
    return INFO_LAYOUTS[LOOK_INFO[key]] || INFO_LAYOUTS.id8;
}
const DASH = '\u2014';
/** Where the speed's unit (and NO DATA) goes: under the numeral (x, y given), or the layout's own place (M: on its right), blended by unit.a. */
const unitAt = (lay, x, y) => [mix(x, lay.unit.x, lay.unit.a), mix(y, lay.unit.y, lay.unit.a)];

const LOOK_KEY = { M: 'm', ID8: 'id8', ID8M: 'id8m', RING: 'ring', CURVE: 'curve', LENS: 'lens', AMBER: 'amber', HORIZON: 'hz', POKER: 'pk' };
/** How much of the looks' own layers (mside, hexa, rings, isport, curve; LENS's part of shift and isport; HORIZON's of rings; POKER's of bg, mgauge, temps and assist) shows: 1 in every look, and in a morph the two looks' weights add up to 1. */
const ownOf = (L) => clamp(L.ms + L.hx + L.rg + L.is + L.cv + L.ln + L.hz + L.pk, 0, 1);

/** The look of a mode: its own layers, colours, layout. */
function look(mode, cfg) {
    const base = LOOK_KEY[mode] ? mode : HOME;
    const key = LOOK_KEY[base];
    const D = designOf(cfg);
    const lay = JSON.parse(JSON.stringify(LAY[base]));
    lay.speed.wg += D.numWg; lay.gear.wg += D.numWg;
    return {
        mode: mode, base: base, key: key, th: theme(mode, cfg), design: cfg && DESIGNS[cfg.design] ? cfg.design : 'neon',
        lay: lay,
        twin: key === 'm',              // two rev counters (the M cars' own layout); no speedometer scale
        speedScale: key === 'm' || !!OWN_SCALE[key],     // the scales' numerals as text layers (M; 0.9.0: and the own-layer looks)
        ms: key === 'm' ? 1 : 0,        // 0.6.0: the mside layer (M's rev counters, screens, text layers), in place of the shaders' readings' numerals and the temperature rows
        // 0.9.0: the hexa layer (ID8), the isport layer (ID8 SPORT, the mode ID8M) or the rings layer (WHITE RING: the dials rg), as ms
        hx: key === 'id8' ? 1 : 0, is: key === 'id8m' ? 1 : 0, cv: key === 'curve' ? 1 : 0,     // 0.10.0: the curve layer (CURVE)
        ln: lnG(key) ? 1 : 0,           // 0.11.0: LENS (its dials in the shift layer, its road in the isport layer); 0.12.0: AMBER too
        la: key === 'amber' ? 1 : 0,    // 0.12.0: AMBER's own outline, scales, bezel and light in LENS's (between LENS and AMBER: blended)
        hz: key === 'hz' ? 1 : 0,       // 0.15.0: HORIZON (its sky, horizon, light, ticks and bars in the rings layer)
        pk: key === 'pk' ? 1 : 0,       // 0.16.0: POKER (its table in bg, its chips in mgauge and temps, its cards in assist)
        rg: RG[key] ? 1 : 0, dials: RG[key] ? RG[key].map((d) => (d ? d.slice(0, 4) : [0, 0, 0, 0])) : null,
        wr: key === 'ring' ? 1 : 0,     // WHITE RING's scales (layer wring) over the rings layer's dials
        bars: LOOK_BARS[key] || null,       // the temperature bars (M has arcs since Dec 5 2026: none)
        nums: OWN_SCALE[key] ? OWN_SCALE[key].set : 'sq',     // the numerals and readings in the squared set or the plain one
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
/** The rings layer's dials between two looks (0.9.0): a dial in both moves and changes its kind half way; one in only one of them stays where
 *  that look has it (it comes or goes with the layer's alpha and the kind). */
function blendDials(a, b, t) {
    if (!a || !b) return b || a;
    const k = stagger(t, 0.1, 0.9);
    return b.map((d, i) => {
        const c = a[i];
        if (!c[3]) return d.slice();
        if (!d[3]) return t < 0.5 ? c.slice() : d.slice();
        return [mix(c[0], d[0], k), mix(c[1], d[1], k), mix(c[2], d[2], k), t < 0.5 ? c[3] : d[3]];
    });
}

/** The look between two looks (or a snapshot of one mid-morph): one look's own layers give way as the other's come up (with the same
 *  stagger, so their weights add up to 1), colours and layout blend. */
function blendLook(f, o, t) {
    return {
        mode: o.mode, base: o.base, key: o.key, design: o.design, twin: o.twin, speedScale: o.speedScale,
        ms: mix(f.ms, o.ms, stagger(t, 0.15, 0.85)),
        hx: mix(f.hx, o.hx, stagger(t, 0.15, 0.85)), rg: mix(f.rg, o.rg, stagger(t, 0.15, 0.85)), is: mix(f.is, o.is, stagger(t, 0.15, 0.85)),
        cv: mix(f.cv, o.cv, stagger(t, 0.15, 0.85)), ln: mix(f.ln, o.ln, stagger(t, 0.15, 0.85)), la: mix(f.la, o.la, stagger(t, 0.15, 0.85)),
        wr: mix(f.wr, o.wr, stagger(t, 0.15, 0.85)), hz: mix(f.hz, o.hz, stagger(t, 0.15, 0.85)), pk: mix(f.pk, o.pk, stagger(t, 0.15, 0.85)),
        dials: blendDials(f.dials, o.dials, t),
        bars: o.bars || f.bars, nums: o.nums,           // WHITE RING has no bars: the other look's stay put while they fade
        th: lerpTree(f.th, o.th, stagger(t, 0.05, 0.85)),
        lay: lerpTree(f.lay, o.lay, stagger(t, 0.2, 1.0)),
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
// 9 Eco pro individual, 10 Adaptive; names SPORT_DYNAMIC, SPORT_EXPERT, ECO_PRO_EFFICIENT. Since 0.7.0 (the owner): Sport and Sport+ give SPORT
// (since Dec 7 2026, SPORT gone, M),
// everything else (Comfort, every Individual, Eco Pro, Adaptive) COMFORT; since Dec 5 2026 (COMFORT gone, the owner's pick) ID8M, which
// without text layers shows M (chosenMode). The name the car's own mode has is shown on every look (DRIVE_NAMES, the drive label).
// 0.9.8: this car sends the mode by name: `COMFORT` (Dec 7 2026, the log: "drive mode COMFORT"; the label showed a dash and AUTO kept the
// manual look). The other names (SPORT, SPORT_PLUS, ..._INDIVIDUAL, ECO_PRO..., ADAPTIVE) are the same modes spelled the same way, not seen
// yet; a name not in the table is still a dash and the manual look, and the raw value is logged once (`drive mode value:`).
const DRIVE_MODES = {
    1: 'M', SPORT_DYNAMIC: 'M', 2: 'M', SPORT_EXPERT: 'M', 3: 'ID8M',
    4: 'ID8M', 5: 'ID8M', 6: 'ID8M', 7: 'ID8M', ECO_PRO_EFFICIENT: 'ID8M', 8: 'ID8M', 9: 'ID8M', 10: 'ID8M',
    SPORT: 'M', SPORT_PLUS: 'M', SPORT_INDIVIDUAL: 'ID8M', COMFORT: 'ID8M', COMFORT_PLUS: 'ID8M', COMFORT_INDIVIDUAL: 'ID8M', INDIVIDUAL: 'ID8M',
    ECO_PRO: 'ID8M', ECO_PRO_PLUS: 'ID8M', ECO_PRO_INDIVIDUAL: 'ID8M', ADAPTIVE: 'ID8M',
};
const DRIVE_NAMES = {
    1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'SPORT PLUS', SPORT_EXPERT: 'SPORT PLUS', 3: 'INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT PLUS',
    6: 'INDIVIDUAL', 7: 'ECO PRO', ECO_PRO_EFFICIENT: 'ECO PRO', 8: 'ECO PRO PLUS', 9: 'INDIVIDUAL', 10: 'ADAPTIVE',
    SPORT: 'SPORT', SPORT_PLUS: 'SPORT PLUS', SPORT_INDIVIDUAL: 'INDIVIDUAL', COMFORT: 'COMFORT', COMFORT_PLUS: 'COMFORT PLUS', COMFORT_INDIVIDUAL: 'INDIVIDUAL',
    INDIVIDUAL: 'INDIVIDUAL', ECO_PRO: 'ECO PRO', ECO_PRO_PLUS: 'ECO PRO PLUS', ECO_PRO_INDIVIDUAL: 'INDIVIDUAL', ADAPTIVE: 'ADAPTIVE',
};
// the widest drive label ID8 SPORT's box has to hold (by isTextW): a name with the gearbox's programme
const IS_DRV_WIDEST = Object.keys(DRIVE_NAMES).map((k) => DRIVE_NAMES[k] + '  \u00b7  S').reduce((a, b) => (isTextW(b) > isTextW(a) ? b : a));
const own = (t, k) => (Object.prototype.hasOwnProperty.call(t, k) ? t[k] : null);     // not an Object.prototype name ('constructor')
/** The name of the car's drive mode as the car calls it, null when it is not one we know. */
function driveName(raw) { return raw === null || raw === undefined ? null : own(DRIVE_NAMES, raw); }
/** The Neskuchno mode for a drive-mode value from the car, or null when it is not one we know (then the manual mode is used). */
function modeFromDrive(raw) {
    if (raw === null || raw === undefined) return null;
    return own(DRIVE_MODES, raw);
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
    modeSource: 'auto', manualMode: HOME, predictive: true, info: true,
    warmup: true,                   // 0.8.0: the warm-up / turbo cool-down line and the oil bar's warm mark
    design: 'neon',                 // the owner's pick since 0.6.0 (Bold before, Dec 2 2026); the others stay in the settings
};
// 0.9.11, BMW's words in the tachometer (the G05 owner's manual: OFF in standby, READY while Auto Start/Stop has the engine stopped and is ready to
// start it again): in the rev counter's unit text (ID8: under its gear). OFF at vehicle state 7 (ignition on), READY at 10 (drive-ready), each only
// with a valid rpm under `rpm` (a stale or missing rpm shows no word); READY only once that has held `holdMs` (the 0 while the engine cranks is not
// READY). Neither state has been seen with the engine stopped on this car: the engine logs each word with the state and the rpm.
const ENGINE_WORD = { rpm: 300, holdMs: 800, off: 7, ready: 10 };
const MORPH_MS = 1100;
const STARTUP_MS = 2600;

// 0.16.2 (the owner: "the tachometer's and the speedometer's runners are not smooth"; "smooth both"): the car sends the rpm and the speed when
// they change, every few dozen to a few hundred ms, and the bars stood on each value until the next one came (the speed's set at once, the rpm's
// reached in about 60 ms): a stop and go. A Follow runs a bar through the car's own samples instead: each new sample starts a straight run from
// where the bar is at the sample's arrival to the sample, as long as the samples' usual interval times k (min..max ms; the interval a running
// average of the gaps under 400 ms, as a car at a steady speed sends nothing), and a TAU ms approach on top takes out the frames' own beat.
// The bar never goes past the newest sample nor outside the values it runs between; no value: no bar, and the next value shows at once (never a
// last value). A sample's time is its arrival (the signals' age, `rpmAge` / `speedAge` in the input), or the frame it was first seen on where
// no age is given (the demo, the previews). The speed's numeral stays the car's own value, rounded (SAFETY.md rule 7).
const FOLLOW = { k: 1.25, min: 50, max: 300, gap0: 100, tau: 30 };
class Follow {
    constructor() { this.at = null; this.x = null; this.gap = FOLLOW.gap0; this.from = 0; this.to = 0; this.t0 = 0; this.len = FOLLOW.min; this.v = null; }
    _run(t) { return this.from + (this.to - this.from) * clamp((t - this.t0) / this.len, 0, 1); }
    /** t: the model's ms, dt: this frame's; x: the car's value (null: none); age: ms since the car sent it (not a number: not known). The bar. */
    step(t, dt, x, age) {
        if (!isNum(x)) { this.at = null; this.v = null; return null; }
        const at = isNum(age) ? t - Math.max(0, age) : t;
        if (this.at === null) { this.at = this.t0 = at; this.x = this.from = this.to = this.v = x; return x; }
        // another value is a new sample whatever its time says (0.19.1: the model's clock stands while Neskuchno is hidden and runs at most 250 ms a
        // frame, so after a stall a new sample looked older than the last one and the bar stood on that); 1.5 ms: a frame's 1 ms floor (the
        // engine's) is not a new sample
        if (x !== this.x || (isNum(age) && at > this.at + 1.5)) {
            const g = at - this.at, s = Math.max(at, this.at + 1);
            if (g > 5 && g < 400) this.gap += (g - this.gap) * 0.25;
            this.from = this._run(s); this.to = x; this.t0 = this.at = s; this.x = x;
            this.len = clamp(this.gap * FOLLOW.k, FOLLOW.min, FOLLOW.max);
        }
        const r = this._run(t);
        this.v += (r - this.v) * (1 - Math.exp(-dt / FOLLOW.tau));
        if (Math.abs(r - this.v) < 1e-6) this.v = r;              // there: exactly the car's value (0 is 0)
        return this.v;
    }
}
const FACTORY = { bottom: 652 };      // factory zone constant the layers rely on (shared/visible.js has the full set)
const RPM_TOP = 8000;       // 0.19.1: the rpm is shown up to here, each look's bar up to its own scale's end (the setting's 6000 stopped every bar at 6000, whatever the scale)
const COOLANT_RANGE = [40, 130], OIL_RANGE = [40, 150], COOLANT_HOT = 115, OIL_HOT = 125;
const rect4 = (x0, y0, x1, y1) => { const a = Math.max(0, Math.floor(x0)), b = Math.max(0, Math.floor(y0)), c = Math.min(1920, Math.ceil(x1)), d = Math.min(FACTORY.bottom, Math.ceil(y1)); return [a, b, c - a, d - b]; };
const grow = (b, d) => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
const unionOf = (a, b) => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b);

class NskModel {
    constructor(meta, config) {
        this.meta = meta;
        this.cfg = Object.assign({}, DEFAULTS, config || {});
        this.clock = 0;
        this.mode = HOME;
        this.look = look(HOME, this.cfg);
        this.from = null;               // the shape a morph started from (a snapshot of whatever was on screen)
        this.textLayers = true;         // the service draws text layers (the engine sets it from the hello; the previews have them)
        this.to = this.look;
        this.morphT = 1;
        this.rpmDisp = 0;
        this.ms = 0;                    // 0.16.2: the model's own time (the Follows' clock)
        this.rpmF = new Follow();       // 0.16.2: the rpm's and the speed's bars run through the car's samples
        this.speedF = new Follow();
        this.speedBar = null;
        this.sweepWas = false;
        this.rpmEase = 0;
        this.in = { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null,
            boost: null, torque: null, gearbox: null, tyres: null, tyreTemps: null, tUnit: null, pUnit: null, range: null, fuel: null, cons: null, consUnit: null, avgSpeed: null, speedUnit: null, tripKm: null, tripMin: null,
            title: null, artist: null, cruise: null, limitSign: null, lane: null, route: null,       // route (0.9.10): { active, turn } from shared/nsk_route.js
            vstate: null };                 // 0.9.11: the car's vehicle state (the last known, a number; null when not known), for OFF / READY
        this.lowRpmMs = 0;                  // 0.9.11: how long a valid rpm under ENGINE_WORD.rpm has held (READY)
        this.bst = null; this.bstAge = 0;   // 0.19.1: the boost as its number shows it, held likewise
        this.fit = null;                    // 0.19.1: shared/nsk_fit.js, the engine sets it (makes titles and streets fit their layers)
        this.pw = null; this.pwAge = 0;     // 0.14.0: ID8 SPORT's power and torque numbers as shown ({ ps, nm }), held IS_PW.hold ms
        this.dayLevel = 1;
        this.shiftPhase = 0;
        this.mapOn = false;             // 0.19.0: HORIZON's map window is open (the engine decides, mapWindow())
        this.giving = false;            // a BMW pop-up is showing: every layer of ours turns transparent (the engine decides, giveWay())
        this.vis = 1;                   // 1 - how far we have given way (0.12 s each way)
        this.startup = { on: false, t: 0, sweep: false };
        this.reveal = 0;
        this.view = {};
        this.warm = new Warmup();
        this.warmState = { phase: 'none', text: '', tone: 'ink' };
        this.pages = parsePages(this.cfg.bcPage);       // 0.9.4: each widget's page (the BC button), as saved
        this.pageAge = 1e9;                             // ms since the last page change: the page dots show a moment after it
        this._pickMode(true);
    }

    /** The oil temperature the warm-up ends at, for the ceiling set (cached). */
    oilReady() {
        if (!this._oilReady || this._oilReady[0] !== this.cfg.ceiling) this._oilReady = [this.cfg.ceiling, oilReadyAt(this.cfg.ceiling)];
        return this._oilReady[1];
    }
    _warmOn() { return this.cfg.warmup !== false; }

    configure(config) {
        const before = this.cfg.design, max = this.cfg.rpmMax;
        this.cfg = Object.assign({}, this.cfg, config || {});
        if (this.cfg.rpmMax !== max) [this.look, this.to, this.from].forEach((l) => { if (l) l._scale = null; });       // 0.19.1: M's and ID8 SPORT's numerals move with their scale's top
        if (config && config.bcPage !== undefined && config.bcPage !== this.pagesText()) this.pages = parsePages(config.bcPage);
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
        if (!this.textLayers && NEEDS_TEXT.indexOf(m) >= 0) m = HOME;       // 0.9.0: their numerals and readings are text layers
        return MODES.indexOf(m) >= 0 ? m : HOME;
    }

    _night() {
        const c = this.cfg;
        if (c.dayNight === 'night') return true;
        if (c.dayNight === 'day') return false;
        return this.in.dayNight === 2;
    }

    _pickMode(first) {
        const m = this.chosenMode();
        if (!first && m === this.mode) return;          // (0.19.1: the look was built and thrown away every frame)
        const l = look(m, this.cfg);
        if (first) { this.mode = m; this.look = l; this.to = l; this.from = null; this.morphT = 1; this.view = {}; return; }
        this.from = this._frame();      // from wherever the blend is now
        this.to = l;
        this.mode = m;
        this.morphT = 0;
    }

    /** A pop-up of BMW's own is showing (true) or gone (false): the layers turn transparent while it shows, the slot stays ours. */
    giveWay(on) { this.giving = !!on; }
    /** 0.19.0, HORIZON's map window (shared/nsk_map.js decides): open, the left card gives its place to the phone's map, drawn under our layers. */
    mapWindow(on) { this.mapOn = !!on; }
    /** Whether the look shown now has a place for it: HORIZON, chosen and settled, its start-up over, its widgets on. */
    mapFits() { return this.to.key === 'hz' && this.chosenMode() === 'HORIZON' && this._settled() && !this.startup.on && !!this._widgetGroup('hz'); }
    _settled() { return !this.from || this.morphT >= 1; }
    _mapOpen() { return this.mapOn && this.mapFits(); }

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
        this.ms += dt;
        this.in = Object.assign({}, this.in, input || {});
        this.lowRpmMs = isNum(this.in.rpm) && this.in.rpm < ENGINE_WORD.rpm ? Math.min(1e9, this.lowRpmMs + dt) : 0;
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
        // the rpm's and the speed's bars (0.16.2: Follow, through the car's samples; the rpm's a 60 ms approach before); the start-up sweep
        // drives the rpm's at once, and the rpm's bar comes down to 0 without a value (it shows nothing then), the speed's has none
        const rpmF = this.rpmF.step(this.ms, dt, this.in.rpm, this.in.rpmAge), sweep = this.startup.on && this.startup.sweep;
        if (this.sweepWas && !sweep) this.rpmEase = 250;          // from the sweep's end to the car's rpm: the 60 ms approach, as before
        this.sweepWas = sweep;
        this.rpmEase = Math.max(0, this.rpmEase - dt);
        const rpmShown = sweep ? this._rpmTarget() : rpmF === null ? 0 : clamp(rpmF, 0, RPM_TOP);
        this.rpmDisp += (rpmShown - this.rpmDisp) * (sweep || (rpmF !== null && this.rpmEase <= 0) ? 1 : 1 - Math.exp(-dt / 60));
        this.rpmDisp = clamp(this.rpmDisp, 0, RPM_TOP);
        this.speedBar = this.speedF.step(this.ms, dt, this.in.speed, this.in.speedAge);
        this.shiftPhase = (this.shiftPhase + dt / 1000 * 6) % 1;
        this.pageAge = Math.min(1e9, this.pageAge + dt);
        // 0.14.0: the power and torque numbers a few times a second (the bars follow the car at once); without the torque none at once
        this.pwAge = Math.min(1e9, this.pwAge + dt);
        if (!isNum(this.in.torque)) this.pw = null;
        else if (!this.pw || this.pwAge >= IS_PW.hold) { this.pwAge = 0; this.pw = { ps: psOf(this.in.torque, this.in.rpm), nm: this.in.torque }; }
        this.bstAge = Math.min(1e9, this.bstAge + dt);            // 0.19.1: the boost's number likewise (it flickered on a rounding edge)
        if (!isNum(this.in.boost)) this.bst = null;
        else if (this.bst === null || this.bstAge >= IS_PW.hold) { this.bstAge = 0; this.bst = this.in.boost; }
        this.vis = clamp(this.vis + (this.giving ? -1 : 1) * dt / 120, 0, 1);
        const ws = this.warm.step(dt, this.in, this.oilReady());          // tracked even with the line off, so turning it on shows the truth
        this.warmState = this._warmOn() ? ws : { phase: 'none', text: '', tone: 'ink' };
        this.view = this._view();
    }

    /** The boost as its number shows it, in bar (never '-0.0'). */
    _boost() { const b = isNum(this.bst) ? this.bst : this.in.boost, s = b.toFixed(1); return s === '-0.0' ? '0.0' : s; }

    /** 0.19.1: Neskuchno shows again after awayMs hidden (the model stood still): the bars take the car's next values at once, the warm-up line
     *  starts from what the car says now, the turbo has cooled meanwhile. */
    wake(awayMs) {
        this.rpmF = new Follow(); this.speedF = new Follow();
        this.speedBar = null; this.pw = null; this.bst = null; this.lowRpmMs = 0;
        this.warm.away(awayMs);
    }

    _rpmTarget() {
        const s = this.startup;
        if (s.on && s.sweep) {
            // 0 -> 92 % -> 0 between 38 % and 92 % of the animation: a sweep that leaves the rpm needle on the real value
            const k = clamp((s.t - 0.38) / 0.54, 0, 1);
            const up = k < 0.5 ? ease(k * 2) : ease(2 - k * 2);
            return up * this.cfg.rpmMax * 0.92;
        }
        return isNum(this.in.rpm) ? clamp(this.in.rpm, 0, RPM_TOP) : 0;
    }

    /** The blended look for this frame (the destination once the morph is over). */
    _frame() {
        return !this.from || this.morphT >= 1 ? this.to : blendLook(this.from, this.to, this.morphT);
    }

    _view() {
        const c = this.cfg, i = this.in;
        const L = this._frame();
        const rpmOk = isNum(i.rpm);
        const speedOk = isNum(i.speed);
        let redl = c.predictive ? predictRedline(i.oil, c.ceiling) : { rpm: c.ceiling, reason: 'none' };
        if (redl.reason === 'cold' && this.warm.oilWarm) redl = { rpm: c.ceiling, reason: 'none' };       // 0.19.1: warm once, a degree or two back is no cold oil (the chip blinked)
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
            speedInt: speedOk ? clamp(Math.round(i.speed), 0, 399) : null,       // the numeral: the car's own value, rounded
            speedBar: speedOk && isNum(this.speedBar) ? Math.max(0, this.speedBar) : null,        // 0.16.2: the bars' (Follow)
            coolOk: isNum(i.coolant), oilOk: isNum(i.oil),
        };
    }

    // -------------------------------------------------------------------------------------------- layers
    /** The layer rectangles. Every layer stops at y 652 (the bottom strip is never painted). */
    rect(layer) {
        // 0.19.1: whole pixels (ID8's card was 270.2 wide), and never over the strip, whatever a look asks for
        const r = this._rect(layer).map(Math.round), over = r[1] + r[3] - FACTORY.bottom;
        return over > 0 ? [r[0], r[1], r[2], r[3] - over] : r;
    }
    _rect(layer) {
        switch (layer) {
        case 'bg': return [0, 0, 1920, FACTORY.bottom];
        case 'mside': return this._settledOff('ms') ? [0, 0, 1, 1] : M_RECT.slice();
        case 'mgauge': return this._either('ms', MG_RECT, 'pk', PK_DIAL);      // 0.16.0: POKER's (0.18.0: its dials; with M's arcs in a change between them)
        case 'hexa': return this._either('hx', HX_RECT, 'pk', PK_TICK);        // 0.18.0: POKER's dials' ticks and needles (with ID8's chevrons in a change)
        case 'rings': {                        // 0.15.0: HORIZON's light, ticks and row (with WHITE RING's dials in a change between them)
            const a = !this._settledOff('rg'), b = !this._settledOff('hz');
            if (!a || !b) return a ? RG_RECT.slice() : b ? HZ_RECT.slice() : [0, 0, 1, 1];
            return rect4(0, Math.min(RG_RECT[1], HZ_RECT[1]), 1920, FACTORY.bottom);
        }
        case 'wring': return this._settledOff('wr') ? [0, 0, 1, 1] : WR_RECT.slice();
        case 'isport': {                       // ID8 SPORT's plate; 0.11.0: LENS's road and car (both in a change between them); 0.18.0: POKER's car
            const r = ['is', 'ln', 'pk'].map((k, j) => (this._settledOff(k) ? null : [IS_RECT, LN_ROAD, PK_CAR][j])).filter((x) => x)
                .reduce((u, x) => unionOf(u, [x[0], x[1], x[0] + x[2], x[1] + x[3]]), null);
            return r ? rect4(r[0], r[1], r[2], r[3]) : [0, 0, 1, 1];
        }
        case 'isrev': return this._settledOff('is') ? [0, 0, 1, 1] : IR_RECT.slice();
        case 'curve': return this._settledOff('cv') ? [0, 0, 1, 1] : CV_RECT.slice();
        case 'assist': return this._assistRect();
        case 'route': return this._routeRect();
        case 'read': return this._layerRect('read', 16);           // the numeral's weight, shadow and glow, the labels' soft edges
        case 'gear': return this._layerRect('gear', 12);
        case 'temps': return this._layerRect('temps', 10);
        case 'shift': return this._settledOff('ln') ? this._layerRect('shift', 18) : LN_RECT.slice();     // 0.11.0: LENS's dials and the row under them
        case 'info': {                         // 4 px of room round the cards: nothing on the rect's own edge; the page dots while they show (0.9.4)
            const r = this._infoLayout(this.to.key).rect, d = this._dotsOn(this.to.key) > 0 ? this._dotsBox(this.to.key) : null;
            if (!d) return r.slice();
            const b = grow(unionOf(r[2] > 1 ? [r[0], r[1], r[0] + r[2], r[1] + r[3]] : null, d), 4);
            return rect4(b[0], b[1], b[2], b[3]);
        }
        default: return [0, 0, 1920, FACTORY.bottom];
        }
    }

    /** Settled in a look without this own layer (k: ms, hx, rg, is, cv, ln), or in a morph between two looks without it: it draws nothing and gets a 1 px rectangle. */
    _settledOff(k) { return !this.to[k] && (!this.from || this.morphT >= 1 || !this.from[k]); }
    /** A layer two looks share (a: one look's alpha key and rectangle, b: the other's): the rectangle of what shows, both's in a change between them. */
    _either(a, ra, b, rb) {
        const x = !this._settledOff(a), y = !this._settledOff(b);
        if (!x || !y) return x ? ra.slice() : y ? rb.slice() : [0, 0, 1, 1];
        return rect4(Math.min(ra[0], rb[0]), Math.min(ra[1], rb[1]), Math.max(ra[0] + ra[2], rb[0] + rb[2]), Math.max(ra[1] + ra[3], rb[1] + rb[3]));
    }

    /** How much the M font's text layers stand in for the shaders' readings: the look's ms, 0 without text layers (a service whose hello has no
     *  `text`: then M keeps the shaders' gear, speed and temperature rows). */
    _mt(L) { return this.textLayers ? ownOf(L) : 0; }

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
        // a look's own layer (mside, mgauge, hexa, rings, wring, isport) keeps its own look's colours while it fades in a mode change (the blend would
        // cost a message per colour per tick and not be seen); in a change between two looks that both have it, the blend
        const ownTh = (f) => {
            const a = this.to, b = this.from && this.morphT < 1 ? this.from : null;
            return b && a[f] >= 1 && b[f] >= 1 ? th : a[f] >= 1 ? a.th : b && b[f] >= 1 ? b.th : th;
        };
        // likewise a shared layer seen at one end of the change only (vis: whether a look shows it)
        const seenTh = (vis) => {
            const a = this.to, b = this.from && this.morphT < 1 ? this.from : null;
            if (!b) return th;
            const va = vis(a), vb = vis(b);
            return va && !vb ? a.th : vb && !va ? b.th : th;
        };
        if (layer === 'bg') {
            u.u_c0 = c4(scaleC(th.bg0, bgF * D.floor), 0.12);
            u.u_c1 = c4(scaleC(th.bg1, bgF * D.floor), 0.62);
            u.u_c2 = c4(th.accent, clamp(0.16 * th.spot * D.spot, 0, 0.6));
            u.u_c3 = c4(th.ambient, 0.85 * clamp(1 - L.ms - L.ln - L.pk, 0, 1));   // the rim lights; M (Dec 5 2026), LENS and POKER have none
            const sc = this.startup.on ? clamp(this.startup.t / 0.5, 0, 1) : 1;
            u.u_w = [sc * 2100 - 90, this.startup.on && sc < 1 ? 0.26 * (1 - sc * 0.5) : 0, mix(0.6, 0.3, kNight), 0];
            u.u_mp = this._mapOpen() ? HZ_MAP.slice() : [0, 0, 0, 0];      // 0.19.0: HORIZON's map window, see-through
            u.u_mw = [L.ms, L.ms, L.hz, L.pk];                 // M's wings and road; 0.15.0: HORIZON's sky and floor; 0.16.0: POKER's table
        } else if (layer === 'mside') {
            // M's rev counters (Dec 5 2026, after the ID7 Sport picture): the measured edges, the rpm along the rim, the red end and the amber under it.
            // Hidden (another look, settled): nothing that changes is sent, alpha 0, as the 0.9.0 looks' own layers
            const S = M_SIDE, mx = mMax(this.cfg);
            if (this._settledOff('ms')) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_ky: [mx / 1000, 0, S.top, S.cut] };
            u.u_kr = S.rim.slice(0, 4); u.u_ki = S.inn.slice(0, 4);
            u.u_ke = [S.rim[4], S.inn[4], M_LEN, S.innMax];
            u.u_kf = M_F.slice();
            u.u_ky = [mx / 1000, L.ms, S.top, S.cut];
            const sweep = this.startup.on && this.startup.sweep, red = clamp(this.cfg.ceiling / mx, 0, 1);
            u.u_st = [V.rpmOk || sweep ? clamp(V.rpm / mx, 0, 1) : -1, red, Math.min(clamp(V.redl.rpm / mx, 0, 1), red - 500 / mx), V.shift >= 1 ? 1 : 0];
            const T = ownTh('ms');
            u.u_c0 = c4(T.ink, 1);
            u.u_c1 = c4(T.accent, 1);
            u.u_c2 = c4(T.accent3, 1);
            u.u_c3 = c4([0.176, 0.169, 0.192], 1);             // the fibre's crest, as in the picture
        } else if (layer === 'mgauge') {
            // M's corner arcs, the car and the bars (Dec 5 2026). Hidden: nothing that changes is sent, alpha 0
            const cs = Math.cos(MG.ph), sn = Math.sin(MG.ph);
            if (this._settledOff('ms') && this._settledOff('pk')) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_gb: [MG.n, cs, sn, 0], u_pr: [0, -1, 1, -1] };
            // 0.18.0, POKER's dials: its alpha, the rpm's share of its scale (-1 none; the start-up sweep too), the predicted limit's, the speed's
            const P = this._pkShares();
            u.u_pr = [L.pk, P[0], P[1], P[2]];
            const i = this.in;              // no start-up sweep here (the rev counters have it): the arcs come up with their values, no message a tick
            const fr = (v, r, ok) => (ok && isNum(v) ? clamp((v - r[0]) / (r[1] - r[0]), 0, 1) : -1);
            const info = this._infoShown() ? 1 : 0, cu = mConsMax(i.consUnit);
            u.u_ga = [MG.c[0], MG.c[1], MG.A, MG.B];
            u.u_gb = [MG.n, cs, sn, L.ms];
            u.u_gv = [fr(i.coolant, MG.cool, V.coolOk), fr(i.oil, MG.oil, V.oilOk), fr(COOLANT_HOT, MG.cool, true), fr(OIL_HOT, MG.oil, true)];
            u.u_gc = [MG.car[0], MG.car[1], info, this._warmOn() ? fr(this.oilReady(), MG.oil, true) : -1];
            const bar = (b, v, max) => [b.x, b.y, b.w, max && isNum(v) ? clamp(v / max, 0, 1) : -1];
            const avg = this._page('m') === null || this._page('m') === 'avg';                 // 0.9.4: the bars only on the averages' page (else far off the panel)
            u.u_r0 = avg ? bar(MG.bars[0], i.cons, cu) : [4000, MG.bars[0].y, MG.bars[0].w, -1];
            u.u_r1 = avg ? bar(MG.bars[1], i.avgSpeed, MG.bars[1].max) : [4000, MG.bars[1].y, MG.bars[1].w, -1];
            u.u_c0 = c4(ownTh('ms').ink, 1);
            u.u_c1 = c4(ownTh('ms').accent, 1);
            u.u_c2 = c4(MG_BLUE, 1);                           // the car's colours are shaders/car.glsl's own (every look's car, Dec 6 2026)
        } else if (layer === 'isport' || layer === 'isrev') {
            // ID8 SPORT (Dec 6 2026, after the owner's picture): the plate with the car, the tyres' lines and the drive box (isport); the rev bar, the
            // hairline and the gauges (isrev). Hidden: nothing that changes is sent, alpha 0 (as the other own layers). In a mode change only the
            // alpha changes a tick (and the rpm with it).
            const own = L.is, rev = layer === 'isrev', i = this.in;
            const pkc = L.pk > L.ln;                    // 0.18.0: POKER's car (in a change between LENS and POKER the one shown more)
            if (!rev) u.u_lv = [L.ln + L.pk, clamp(L.la || 0, 0, 1), pkc ? PK.road.car[2] : 0, pkc ? PK.road.car[1] : 0];         // 0.11.0: LENS's road and car between its dials, in the same layer; 0.12.1: the horizon too, AMBER's warm
            if (!own && !rev && (L.ln || L.pk)) return { u_box: u.u_box, u_t: u.u_t, u_ia: [0, 0, 0, 0], u_lv: u.u_lv };
            if (!own) return rev ? { u_box: u.u_box, u_t: [0, 0, 0, 0], u_ra: [0, -1, 1, 0], u_pw: [-1, -1, 0, 0] } : { u_box: u.u_box, u_t: [0, 0, 0, 0], u_ia: [0, 0, 0, 0], u_lv: [0, 0, 0, 0] };
            const T = ownTh('is');
            u.u_c0 = c4(T.ink, 1);
            u.u_c1 = c4(T.accent, 1);
            if (rev) {
                const top = mMax(this.cfg), sweep = this.startup.on && this.startup.sweep;
                const fr = (v, r, ok) => (ok && isNum(v) ? clamp((v - r[0]) / (r[1] - r[0]), 0, 1) : -1);
                const g = (j, f) => [IS.gauge[j][0], IS.gauge[j][1], IS.gauge[j][2], f];
                u.u_ra = [own, V.rpmOk || sweep ? clamp(V.rpm / top, 0, 1) : -1, clamp(Math.min(V.redl.rpm, this.cfg.ceiling) / top, 0, 1), V.shift];     // the predicted limit (lower on cold oil); the cue: 0.8 from the shift point, the flash at the limit
                u.u_rb = [IS.rev[0], IS.rev[1], IS.rev[2], IS.lean];
                u.u_rc = [IS.scale[0], IS.scale[1], top / 1000, IS.hair[0]];
                u.u_g0 = g(0, isSeg(isCoolF(i.coolant, V.coolOk)));
                u.u_g1 = g(1, isSeg(fr(i.fuel, [0, WR.tank], true)));
                u.u_gz = [Math.round(isCoolF(COOLANT_HOT, true) * 7) / 7, IS.gw, IS.hair[1], IS.hair[2]];     // red from the segment the hot mark is in (lit from about 117 degC)
                // 0.14.0: the power's and the torque's bars: their shares of the most (in hundredths, live; -1: no value: the empty track), their middles' y
                const sh = (v, top) => (isNum(v) ? Math.round(clamp(v / top, 0, 1) * 100) / 100 : -1);
                u.u_pw = [sh(psOf(i.torque, i.rpm), IS_PW.hp), sh(i.torque, IS_PW.nm), IS_PW.bar[0], IS_PW.bar[1]];
            } else {
                const dl = this._drvLabel();         // 0.14.0: the car (its wheels) on the widget's tyres page only (0.9.12 to 0.13.0: on every page)
                u.u_ia = [own, this._infoShown() ? 1 : 0, dl ? isBoxHalf(dl) : 0, IS.box[0]];
                u.u_pa = [IS.L[0], IS.L[1], IS.R[0], IS.R[1]];
                u.u_pb = [IS.top, IS.bot, IS.tl, IS.bl];
                u.u_pc = [IS.tr, IS.br, IS.g1, IS.g2];
                u.u_pd = [IS.band[0], IS.band[1], IS.lean, IS.stripe];
                u.u_ic = [IS.car[0], IS.car[1], IS.box[1], this._page('id8m') === 'tyres' ? 1 : 0];
                u.u_c3 = c4(T.zoneA, 1);                             // the edges' light blue
                u.u_c4 = c4(scaleC(T.plate, bgF), 1);                // the plate's deep blue (the car: shaders/car.glsl's own colours)
            }
        } else if (layer === 'curve') {
            // 0.10.0, CURVE (after the owner's picture): both chevrons (the speed on the left, the rpm on the right, lit from the foot to the value,
            // the rpm's red end from the ceiling), the drive box, the song's cover. Hidden: nothing that changes is sent, alpha 0 (as the other own layers)
            if (!L.cv) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_gv: [-1, -1, 0, 0] };
            const i = this.in, top = mMax(this.cfg), sweep = this.startup.on && this.startup.sweep, sw = clamp(V.rpm / this.cfg.rpmMax, 0, 1);
            const dl = this._cvDrv(), bx = dl ? cvBox(dl) : null, far = -1e4;
            // 0.10.2: at the picture's size (the layer scales the chevrons itself, CV_K round CV_A)
            u.u_ga = [cvBx(CV.outer[0]), cvBy(CV.outer[1]), cvBx(CV.inner[0]), cvBy(CV.inner[1])];
            u.u_gb = [cvBx(CV.edge[0]), cvBy(CV.edge[1]), cvBy(CV.top), cvBy(CV.bot)];
            u.u_gv = [sweep ? cvBy(cvSpeedY(sw * CV.speed[7])) : V.speedBar !== null ? cvBy(cvSpeedY(V.speedBar)) : -1, V.rpmOk || sweep ? cvBy(cvRpmY(V.rpm, top)) : -1, cvBy(CV.ry[0]), L.cv];
            u.u_gr = [cvBy(cvRpmY(this.cfg.ceiling, top)), bx ? bx[2] * CV_NL / CV_K : 0, cvBy(CV.ry[0] + CV.box), 0];
            u.u_tl = CV.sy.slice(1, 5).map(cvBy);
            u.u_tm = [cvBy(CV.sy[5]), cvBy(CV.sy[6]), far, far];
            u.u_tr = [cvBy(CV.ry[1]), cvBy(CV.ry[2]), cvBy(CV.ry[3]), far];
            u.u_cc = CV.cover.concat([this._cvCover() ? 1 : 0]);
        } else if (layer === 'hexa' || layer === 'rings') {
            // 0.9.0: ID8 (hexa) and WHITE RING (rings). Hidden: nothing that changes is sent, and the layer's alpha is 0 (a
            // layer keeps its last uniforms: without it, the next morph that gives it its whole rectangle would show whatever it drew last)
            const own = layer === 'hexa' ? L.hx : L.rg, hz = layer === 'rings' ? L.hz : 0;      // 0.15.0: HORIZON's part of the rings layer
            const pk = layer === 'hexa' ? L.pk : 0;     // 0.18.0: POKER's ticks and needles in the hexa layer
            if (!own && !hz && !pk) {
                const ut = [0, 0, 0, 0];                // nothing shows: the start-up reveal and the give-way need not reach it (no traffic)
                return layer === 'hexa' ? { u_box: u.u_box, u_t: ut, u_hv: [0, 0, 0, 0.28], u_pv: [0, -1, -1, 0] } : { u_box: u.u_box, u_t: ut, u_rv: [0, 0, rad(RG_SWEEP), 0], u_hz: [0, -1, 1, 0] };
            }
            if (layer === 'hexa') { const P = this._pkShares(); u.u_pv = [pk, P[0], P[2], 0]; }      // (POKER: its alpha, the rpm's share, the speed's)
            const maxR = 7000, sweep = this.startup.on && this.startup.sweep;        // ID8's numerals: 0..7 (0.19.1; the setting's maximum moved the bar off them)
            const rpmF = V.rpmOk || sweep ? clamp(V.rpm / maxR, 0, 1) : -1;
            const spF = sweep ? clamp(V.rpm / maxR, 0, 1) : V.speedBar !== null ? clamp(V.speedBar / this.cfg.speedMax, 0, 1) : -1;     // 0.16.2: through the car's samples
            const T = ownTh(layer === 'hexa' ? 'hx' : 'rg');      // its own look's colours
            u.u_c0 = c4(T.ink, 1);
            u.u_c1 = c4(T.accent, V.shift >= 1 ? 1 : 0);
            u.u_c2 = c4(T.accent3, 1);
            u.u_c3 = c4(T.zoneA, 1);
            u.u_c4 = c4(scaleC(T.plate, bgF), 1);
            const ceil = clamp(this.cfg.ceiling / maxR, 0, 1), pred = clamp(V.redl.rpm / maxR, 0, 1);
            if (layer === 'hexa') {
                const bars = L.bars || HX_BARS;
                const bar = (b, v, ok) => [b.x, b.y, b.w, ok ? clamp((v - b.lo) / (b.hi - b.lo), 0, 1) : -1];
                const hot = (b, t) => clamp((t - b.lo) / (b.hi - b.lo), 0, 1);
                u.u_b0 = bar(bars[0], this.in.coolant, V.coolOk);
                u.u_b1 = bar(bars[1], this.in.oil, V.oilOk);
                u.u_bz = [hot(bars[0], COOLANT_HOT), hot(bars[1], OIL_HOT), this.textLayers ? 1 : 0, this._warmOn() ? hot(bars[1], this.oilReady()) : -1];
                u.u_hg = [HX.T[0], HX.T[1], HX.V[0], HX.V[1]];
                u.u_hb = [HX.B[0], HX.B[1], HX.inner, HX.fv];
                u.u_hv = [HX.ext, own, 0, 0.28];      // (0.13.0: the glass and the edge past the scale's ends)
                u.u_fl = [spF, rpmF, ceil, pred];
                u.u_c5 = c4(T.zoneA, 1);                             // the rpm's light, as the speed's
            } else {
                const D = L.dials, ring = L.wr >= 0.5;       // WHITE RING (from half way into it): the speed in digits and its mark, the rpm to 8000
                const rpmW = V.rpmOk || sweep ? clamp(V.rpm / WR.rpmMax, 0, 1) : -1;
                const val = (i) => (i === 1 ? (ring ? -1 : spF) : i === 2 ? (ring ? rpmW : rpmF) : -1);
                for (let i = 0; i < 5; i++) u['u_d' + i] = own && D ? [D[i][0], D[i][1], D[i][2], val(i)] : [0, 0, 0, -1];
                u.u_kt = own && D ? [D[0][3], D[1][3], D[2][3], D[3][3]] : [0, 0, 0, 0];
                u.u_rv = [own && D ? D[4][3] : 0, own, rad(RG_SWEEP), V.shift >= 1 ? 1 : 0];
                u.u_st = [0, 0, 0, ring ? 1.8 : 2.6];      // WHITE RING's thin rim (the rest went with FIVE DIAL's needle dials: nothing that changes is sent)
                // 0.15.0, HORIZON: its alpha, the rpm's share of HZ.rpmMax (the light's half width; -1 none), where the red ends start (the
                // predicted limit); the row's bars (the coolant, the oil, the power, the torque: each 0..1, -1 none)
                const pw = this.pw, R = HZ.row, f = (v, j, ok) => (ok && isNum(v) ? clamp((v - R.lo[j]) / (R.hi[j] - R.lo[j]), 0, 1) : -1);
                u.u_mp = this._mapOpen() ? HZ_MAP.slice() : [0, 0, 0, 0];      // 0.19.0: the dawn's glow stays off the map
                u.u_hz = [hz, V.rpmOk || sweep ? clamp(V.rpm / HZ.rpmMax, 0, 1) : -1, clamp(V.redl.rpm / HZ.rpmMax, 0, 1), 0];
                u.u_hb = [f(this.in.coolant, 0, V.coolOk), f(this.in.oil, 1, V.oilOk), f(pw && Math.max(pw.ps, 0), 2, !!pw), f(pw && Math.max(pw.nm, 0), 3, !!pw)];
            }
        } else if (layer === 'wring') {
            // WHITE RING's scales (Dec 5 2026). Hidden: nothing that changes is sent, alpha 0 (as the other own layers)
            if (!L.wr) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_we: [0, 0, 1, 0] };
            const G = RG.ring, i = this.in, sweep = this.startup.on && this.startup.sweep, A = this._assist();
            const fr = (v, r, ok) => (ok && isNum(v) ? clamp((v - r[0]) / (r[1] - r[0]), 0, 1) : -1);      // a share of a range, -1 without the value
            const sw = clamp(V.rpm / WR.rpmMax, 0, 1);                                                    // the start-up sweep moves every mark
            const dial = (k, w) => [G[k][0], G[k][1], G[k][2], sweep ? sw : w];
            const boostOn = this._ringPage() === 'boost';       // 0.9.12: the right dial is the widget; off its boost page its scale goes (-2); fuel always
            u.u_wa = dial(0, fr(i.fuel, [0, WR.tank], true));
            u.u_wb = dial(1, fr(V.speedBar, [0, WR.speedMax], V.speedBar !== null));
            u.u_wc = [G[2][0], G[2][1], G[2][2], A.cc && isNum(A.cc.speed) ? fr(A.cc.speed, [0, WR.speedMax], true) : -1];
            u.u_wd = boostOn ? dial(3, fr(i.boost, WR.boost, true)) : [G[3][0], G[3][1], G[3][2], -2];
            u.u_we = [G[4][0], G[4][1], G[4][2], L.wr];
            u.u_wf = [sweep ? sw : fr(i.coolant, WR.cool, V.coolOk), sweep ? sw : fr(i.oil, WR.oil, V.oilOk), fr(COOLANT_HOT, WR.cool, true), fr(OIL_HOT, WR.oil, true)];
            const red = clamp(this.cfg.ceiling / WR.rpmMax, 0, 1);
            u.u_wg = [Math.min(clamp(V.redl.rpm / WR.rpmMax, 0, 1), red - WR.amber / WR.rpmMax), red, WR.rpmMax / 1000, fr(this.oilReady(), WR.oil, true)];
            const T = ownTh('wr');
            u.u_c0 = c4(T.ink, 1);
            u.u_c1 = c4(T.accent, 1);
            u.u_c2 = c4(T.accent3, 1);
            u.u_c3 = c4(WR_GREEN, 1);
            u.u_c4 = c4(WR_BLUE, 1);
        } else if (layer === 'assist') {
            // 0.9.0: the cruise control's symbol (green: it holds the speed; grey: standby) and the speed limit sign; nothing shown: nothing that
            // changes is sent (no start-up traffic), alphas 0
            const A = this._assist(), a = assistAt(L.key), pk = this._settledOff('pk') ? 0 : L.pk;
            if (!A.cc && A.sign === null && !A.lane && !pk) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_sa: [0, 0, 1, 0], u_ca: [0, 0, 1, 0], u_la: [0, 0, 1, 0], u_pk: [0, 0, 0, 0] };
            // 0.18.0, POKER: its chips, box, separators and icons' alpha; its cards' icons on the gauges' page
            u.u_pk = [pk, this._page('pk') === null || this._page('pk') === 'gauges' ? 1 : 0, 0, 0];
            u.u_sa = a.sl ? [a.sl[0], a.sl[1], a.sl[2], A.sign !== null ? 1 : 0] : [0, 0, 1, 0];
            u.u_ca = [a.cc[0], a.cc[1], a.cc[2] * 0.6, A.cc ? 1 : 0];
            const gr = a.g || CC_GREEN;                         // a look's own green (WHITE RING: the picture's lime)
            u.u_cc = c4(ccColour(A.cc, a.g), A.cc && A.cc.lim ? 1 : 0);
            const lk = A.lane, line = (o) => (o ? c4(o.green ? gr : CC_GREY, o.dashed ? 1 : 0) : [0, 0, 0, -1]);
            u.u_la = [a.lk[0], a.lk[1], a.lk[2], lk ? 1 : 0];
            u.u_lc = line(lk && lk.left);
            u.u_rc = line(lk && lk.right);
            u.u_wc = c4(lk && lk.wheel === 'green' ? gr : CC_GREY, lk && lk.wheel ? 1 : 0);
        } else if (layer === 'read') {
            const sp = lay.speed;
            const txt = V.speedInt === null ? '--' : String(V.speedInt);
            const ns = numStyle(sp.wg, sp.wd, sp.h);
            const ly = layoutSlots(txt, sp.h, ns.xs);
            const sc = sp.h / 199;
            u.u_ls = [sp.x, sp.y, sp.h, V.speedOk ? ns.w : ns.w - 3.0];
            u.u_sd = [ly.g[0], ly.g[1], ly.g[2], V.speedOk ? 1 : 0];
            u.u_so = [ly.o[0], ly.o[1], ly.o[2], ns.xs];
            const frac = V.speedBar !== null ? clamp(V.speedBar / this.cfg.speedMax, 0, 1) : 0;
            const top = sp.y + sp.h / 2 + 22 * sc + Math.max(ns.w, 0);      // a heavier numeral pushes the shelf down
            const unitMin = lay.shelf.a > 0.01 ? 0 : 0.8;
            const ky = lay.shelf.a > 0.01 ? top + 25 * sc + 4 * (D.lbl - 1) : sp.y + sp.h / 2 + 10 * sc + Math.max(ns.w, 0) + 6 + 17 * LBL.kmh * D.lbl * Math.max(sc, unitMin);
            u.u_rb = [sp.x, top, sc, frac];
            const un = unitAt(lay, sp.x, ky);                                  // M: on the right of the numeral
            u.u_ul = [un[0], un[1], LBL.kmh * D.lbl * Math.max(sc, unitMin), 1];   // without the shelf the unit sits closer, and not smaller than unitMin
            u.u_nv = [1 - this._mt(L)];                         // the numeral and its unit: in M the M font's text layers (NO DATA stays)
            const ms = this.meta.sprites[this.mode] || this.meta.sprites.NSK;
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
            // one line, centred on lim.x: LIMIT, the four digits (LIM_PITCH digit heights apart), the reason; 7 px between the pieces
            const pw = LIM_PITCH * lh, total = lw + 7 + 4 * pw + 7 + cw;
            u.u_lp = [lay.lim.x - total / 2 + lw + 7 + 2 * pw, lay.lim.y, lh, showLim ? 1 : 0];
            u.u_lr = [cs.x, cs.y, cs.w, cs.h];
            u.u_c0 = c4(th.ink, V.tint);
            // the alphas carry the palette's zoneB (the limit chip and the shift chevrons) as r, g, b
            u.u_c1 = c4(th.accent, th.zoneB[0]);
            u.u_c2 = c4(th.label, th.zoneB[1]);
            u.u_c3 = c4(th.zoneC, th.zoneB[2]);
        } else if (layer === 'shift') {
            // M's rail between the gear and the speed (the layer's name: COMFORT's shift lights, until Dec 5 2026; their code went in 0.19.1)
            const sb = lay.shift, i = this.in;
            u.u_sb = [sb.x, sb.y, sb.w, sb.h];
            u.u_sl = [0, 0, sb.a, 0];
            const T = seenTh((k) => k.lay.shift.a > 0.01);
            u.u_c2 = c4(mixC(scaleC(T.plateHi, 0.9), T.ink, clamp(sb.line, 0, 1)), 1);
            // 0.11.0, LENS's dials in the same layer (M's rail fades with its alpha, sb.a): the speed's and the rpm's places on their scales (knots;
            // -1: no value), where the red end starts, the outline's series, the knots' angles and 1 / their spans, the bars' shares
            if (!L.ln) { u.u_la = [-1, -1, 0, 0]; return u; }
            // 0.12.0, AMBER: its own outline, knots, rpm scale, ticks, bezel and light (u_lc), blended with LENS's by L.la in a change between them
            const sweep = this.startup.on && this.startup.sweep, sw = clamp(V.rpm / this.cfg.rpmMax, 0, 1), q = clamp(L.la || 0, 0, 1);
            const mq = (x, y) => (q <= 0 ? x : q >= 1 ? y : mix(x, y, q));     // each look's own numbers exactly, a blend between them
            const mx = (f) => { const a = f(LN), b = f(LNA); return Array.isArray(a) ? a.map((v, j) => mq(v, b[j])) : mq(a, b); };
            const D2 = q < 0.5 ? LN : LNA, K = mx((G) => G.K);
            const fr = (v, lo, hi, ok) => (ok && isNum(v) ? clamp((v - lo) / (hi - lo), 0, 1) : -1);
            u.u_la = [sweep ? sw * 8 : V.speedBar !== null ? mx((G) => lnSpeedU(V.speedBar, G)) : -1, V.rpmOk || sweep ? mx((G) => lnRpmU(V.rpm, G)) : -1, mx((G) => lnRpmU(this.cfg.ceiling, G)), L.ln];
            u.u_lb = [fr(i.fuel, 0, WR.tank, true), fr(i.coolant, 40, 120, V.coolOk), D2.ticks[1] * LN.rpmTop / 1000 / D2.rpmU, mx((G) => lnA(G.rpmU, G, true))];
            u.u_lf = mx((G) => G.cs.slice(0, 4)); u.u_lg = mx((G) => G.sn.slice(0, 4)); u.u_lh = mx((G) => [G.c0, G.cs[4], G.cs[5], G.sn[4]]);
            u.u_lc = [D2.ticks[0], D2.ticks[1], 0, mx((G) => G.warm)];      // (0.13.0: no bezel; AMBER's light only)
            const RK = mx((G) => G.RK), sp = (k, j) => 1 / (k[j + 1] - k[j]);
            u.u_k0 = K.slice(0, 4); u.u_k1 = K.slice(4, 8);
            u.u_s0 = [0, 1, 2, 3].map((j) => sp(K, j)); u.u_s1 = [4, 5, 6, 7].map((j) => sp(K, j));
            u.u_r0 = RK.slice(0, 4); u.u_r1 = RK.slice(4, 8);       // 0.12.1: the right dial's own knots (LENS: the left's)
            u.u_q0 = [0, 1, 2, 3].map((j) => sp(RK, j)); u.u_q1 = [4, 5, 6, 7].map((j) => sp(RK, j));
        } else if (layer === 'info') {
            // the info block's cards, the car outline, the ring and the hairline of its layout, in the plates' colour
            const IL = this._infoLayout(this.to.key), g = this._pageGroup(this.to.key), dA = g ? this._dotsOn(this.to.key) : 0;
            if (IL.rect[2] <= 1 && !(dA > 0)) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_i1: [10, 0, 0, 0] };      // nothing to draw: nothing that changes is sent
            const neon = D.rim > 1.5;
            u.u_c0 = c4(scaleC(th.card, bgF), 0.55 * mix(0.45, 1, th.spot) * (neon ? 0.8 : 1));       // fainter with a weak spot
            u.u_c1 = c4(this.to.key === 'ring' ? th.ink : this.to.key === 'hz' || this.to.key === 'pk' ? th.zoneC : th.accent, 0.9);         // WHITE RING: its own white (the boost dial's dots are white); HORIZON its blue
            u.u_r0 = IL.cards[0].slice(); u.u_r1 = IL.cards[1].slice(); u.u_r2 = IL.cards[2].slice();
            u.u_ik = IL.car.slice(); u.u_io = IL.ring.slice(); u.u_ps = [IL.ds || 1, 0, 0, 0];
            u.u_i1 = [10, this._infoShown() ? 1 : 0, D.rim, dA];
            const dk = g ? this._dotsOf(g) : null;
            u.u_pg = g ? [IL.dots[0], IL.dots[1], dk.n, dk.k] : [0, 0, 1, 0];
        } else if (layer === 'route') {
            // 0.9.10, the route card's arrow and bar (shaders/route.glsl): white, the dim parts faint; the bar in the look's accent (WHITE RING: its white)
            const R = this._routeShown();
            if (!R) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_ra: [0, 0, 1, 0] };      // nothing to draw: nothing that changes is sent
            const A = R.at.arrow, B = R.at.bar, t = R.turn;
            u.u_ra = [A[0], A[1], A[2], t || R.trip ? 1 : 0];
            u.u_rk = R.trip ? [7, 0, 0, 1] : routeDraw(t);          // (0.17.3: HORIZON's trip card: a road)
            u.u_rc = c4(th.ink, 0.38);
            u.u_rh = c4(this.to.key === 'ring' ? th.ink : this.to.key === 'hz' ? th.zoneC : th.accent, 0.95);     // (0.15.0: HORIZON's blue; 0.18.0: POKER's red, its accent)
            u.u_rb = [B[0], B[1], R.trip ? 0 : B[2], t && isNum(t.metres) ? Math.round(clamp(t.metres / ROUTE_M, 0, 1) * 100) / 100 : 0];     // (the trip card: no bar)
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
            const T = seenTh((k) => k.lay.cool.a * (1 - (this.textLayers ? ownOf(k) : 0)) > 0.01);
            u.u_c0 = c4(T.zoneA, a.a);
            u.u_c1 = c4(T.zoneB, b.a);
            u.u_c2 = c4(T.ink, 1);
            u.u_c3 = c4(T.label, 0.85);
            // 0.18.0, POKER's cards: the oil's, the boost's and the coolant's share of their bars, the fuel's of the tank (-1 none); its alpha, its
            // three cards (the gauges' page) or one wide card
            const C = PK.cards, i = this.in, f = (v, j, ok) => (ok && isNum(v) ? clamp((v - C.lo[j]) / (C.hi[j] - C.lo[j]), 0, 1) : -1);
            u.u_ps = [f(i.oil, 0, V.oilOk), f(i.boost, 1, isNum(i.boost)), f(i.coolant, 2, V.coolOk), isNum(i.fuel) ? clamp(i.fuel / WR.tank, 0, 1) : -1];
            u.u_wm[2] = this._settledOff('pk') ? 0 : L.pk;
            u.u_wm[3] = u.u_wm[2] > 0 && (this._page('pk') || 'gauges') === 'gauges' ? 1 : 0;       // (0 while POKER is not shown: nothing changes)
        }
        return u;
    }

    _infoShown() { return this.cfg.info !== false; }

    // ---- 0.9.4, the BC button's pages
    /** The widget group whose pages the look shows (info, m, id8m, ring), or null: no pages without the info block, the text layers or the
     *  BC button's setting (each widget then shows its first page). */
    _pageGroup(key) { return this.textLayers && this._infoShown() && this.cfg.bcButton !== false ? PAGE_GROUP[key] || null : null; }
    /** 0.9.10: the widget group a look has (info, m, id8m, ring), whatever the BC button's setting: the route card needs the text layers and the
     *  info block only. */
    _widgetGroup(key) { return this.textLayers && this._infoShown() ? PAGE_GROUP[key] || null : null; }
    /** 0.9.10: a route runs and its turns can be read (shared/nsk_route.js), the setting wants the card and the widgets can show it. */
    _routeActive() { return this.cfg.route !== false && !!(this.in.route && this.in.route.active) && this.textLayers && this._infoShown(); }
    /** Whether a look shows the route card now: in its own place while a route runs (0.12.2 LENS's and AMBER's; 0.17.0 every look's). */
    _routeCard(key) { return !!this._widgetGroup(key) && this._routeActive() && !this._mapOpen(); }      // (0.19.0: the map in its place)
    /** 0.17.3: HORIZON's trip card on the left (0.17.2's range card's places): its widget shown and no route card in its place. */
    _hzTripCard() { return this.to.key === 'hz' && !!this._widgetGroup('hz') && !this._routeActive() && !this._mapOpen(); }
    /** The page a look's widget shows, or null (no pages: the look's own layout). */
    _page(key) {
        const g = this._pageGroup(key);
        return g ? this.pages[g] : null;
    }
    /** 0.9.10: the route card shown now: { at (its layout), turn (null: not known now, dashes) }, or null. */
    _routeShown() {
        const k = this.to.key;
        if (this._hzTripCard()) return { at: this._infoLayout(k), turn: null, trip: true };      // 0.17.3: HORIZON's trip card, in the route card's places
        return this._routeCard(k) ? { at: this._infoLayout(k), turn: this.in.route.turn || null } : null;
    }
    /** The route layer's rectangle: round the arrow (its shadow) and the bar; a 1 px rectangle without the card. */
    _routeRect() {
        const R = this._routeShown();
        if (!R) return [0, 0, 1, 1];
        const A = R.at.arrow, B = R.at.bar, r = A[2] * 1.05 + 20, a = [A[0] - r, A[1] - r, A[0] + r, A[1] + r];
        const b = R.trip ? a : unionOf(a, [B[0] - 2, B[1] - 4, B[0] + B[2] + 2, B[1] + 4]);
        return rect4(b[0], b[1], b[2], b[3]);
    }
    /** The page dots of a widget group: how many, and the one lit (the route card has none since 0.17.0: it is no page). */
    _dotsOf(g) { return { n: PAGES[g].length, k: PAGES[g].indexOf(this.pages[g]) }; }
    /** The info layout of a look on its page. */
    _infoLayout(key) { return infoLayout(this.cfg, key, this._page(key)); }
    /** A short BC press: the widget of the look shown turns to its next page. { group, index, n, name }, or null when the look has none. */
    nextPage() {
        const g = this._pageGroup(this.to.key);
        if (!g) return null;
        const P = PAGES[g], n = P.length, k = P.indexOf(this.pages[g]);
        this.pageAge = 0;
        this.pages[g] = P[(k + 1) % n];
        return { group: g, index: (k + 1) % n, n: n, name: P[(k + 1) % n] };
    }
    /** The pages as the settings keep them. */
    pagesText() { return Object.keys(PAGES).map((g) => g + ':' + this.pages[g]).join(' '); }
    /** The page dots' alpha: 1 a moment after a page change, then fading out (in tenths: a message a tenth). */
    _dotsA() { const a = this.pageAge - DOTS.ms; return a < 0 ? 1 : a < DOTS.fade ? Math.round((1 - a / DOTS.fade) * 10) / 10 : 0; }
    /** A look's page dots' alpha: WHITE RING's always (0.9.12: where boost's five dots were in the owner's picture), the others' a moment. */
    _dotsOn(key) { return key === 'ring' ? 1 : this._dotsA(); }
    /** The page dots' box [x0, y0, x1, y1] for a look (none: null); ds: the layout's dots' scale (WHITE RING's twice as large). */
    _dotsBox(key) {
        const g = this._pageGroup(key);
        if (!g) return null;
        const IL = this._infoLayout(key), d = IL.dots, k = IL.ds || 1, hw = ((this._dotsOf(g).n - 1) / 2 * DOTS.gap + 3.6) * k;
        return [d[0] - hw, d[1] - 3.6 * k, d[0] + hw, d[1] + 3.6 * k];
    }
    /** WHITE RING's widget page (the right dial): boost without pages. */
    _ringPage() { return this._page('ring') || 'boost'; }

    /** 0.10.0, CURVE's drive box: the car's drive mode by its name (PLUS as +; a dash without it), nothing during a mode change. */
    _cvDrv() { const n = driveName(this.in.driveMode); return !this.from || this.morphT >= 1 ? CV_SHORT[n] || n || DASH : ''; }
    /** 0.11.0, LENS's coolant under its dials: the number in the light set, a dash without it (the range too until 0.17.3). */
    _lnCool(F) { return this.view && this.view.coolOk ? F(String(Math.round(this.in.coolant))) : DASH; }
    /** 0.10.0, CURVE's song cover: on its now playing page while a song plays (the info block on). */
    _cvCover() { const p = this._page('curve'); return this._infoShown() && (p === null || p === 'media') && typeof this.in.title === 'string' && !!this.in.title; }

    /** The text layers: the info block's in the look's layout (the same twelve keys in every layout), then the scales' numerals (the look's
     *  own places), M's text keys, the drive label's, the assistants' and WHITE RING's (M, ID8 SPORT: theirs). */
    slots() {
        const k = this.to.key, m = k === 'm';
        const cv = k === 'curve', V = this.view;
        let own = m && this._gearPair() ? M_SLOTS.map((sl) => (sl.key === 'mGear' ? M_GEAR_PAIR : sl)) : mSlots(this._textKey()), x = xSlots(k);
        if (cv) {        // 0.10.0, CURVE: its speed's unit after the number; the drive box as wide as the name needs
            const sp = V && V.L && V.speedInt !== null ? String(V.speedInt) : '--', d = cvBox(this._cvDrv());
            own = own.map((sl) => (sl.key === 'mUnit' ? Object.assign({}, sl, { x: Math.round(CV.speed0 + cvSpeedW(sp) + 10) }) : sl));
            x = x.map((sl) => (sl.key === 'drv' ? SLM('drv', d[0] - (d[2] - 14) / 2, d[1], d[2] - 14, CV.dcap, 'center', 'tx', 'zoneC') : sl));
        }
        const G = lnG(k);
        if (G && V && V.L) {       // 0.11.0, LENS (0.12.0: and AMBER): °C after the coolant (the unit follows its number; km after the range until 0.17.3)
            const w = (str) => fW(G.fN, str, G.rcap);       // (the plain strings: their set's advances)
            own = own.map((sl) => (sl.key === 'mCoolL' ? Object.assign({}, sl, { x: Math.round(G.cool[0] + w(this._lnCool(String)) + 5) }) : sl));
        }
        if (k === 'hz') {          // 0.15.0, HORIZON: the gear's number after its letter
            const gx = Math.round(HZ.gear[0] + fW('lt', this._hzGear()[0], HZ.gear[2]) + 6);
            x = x.map((sl) => (sl.key === 'bstV' ? Object.assign({}, sl, { x: gx }) : sl));
        }
        return this._infoLayout(k).slots.map((sl) => (sl.max === KEY_MAX[sl.key] ? sl : Object.assign({}, sl, { max: KEY_MAX[sl.key] }))).concat(this._scaleSlots(this.to), own, x, aSlots(k), m ? M_WR : k === 'id8m' ? IS_WR : cv ? CV_WR : G ? LN_WR[k] : k === 'hz' ? HZ_WR : k === 'pk' ? PK_WR : k === 'id8' ? ID8_WR : wrSlots(WR_KEYS));
    }

    /** 0.18.0, POKER's dials: [the rpm's share of its scale (-1 none; the start-up sweep too), the predicted limit's, the speed's (-1 none; the
     *  start-up sweep's rpm's)]. */
    _pkShares() {
        const V = this.view, swp = this.startup.on && this.startup.sweep, r = clamp(V.rpm / PK.rp.max, 0, 1);
        return [V.rpmOk || swp ? r : -1, clamp(V.redl.rpm / PK.rp.max, 0, 1), swp ? r : V.speedBar !== null ? pkSpeedU(V.speedBar) : -1];     // 0.16.2: through the car's samples
    }

    /** 0.15.0, HORIZON's gear: [its letter (D, S or M in D; P, R, N; a dash without it), its number (in D, with a gear; else '')]. */
    _hzGear() {
        const i = this.in, V = this.view;
        if (!V || !V.gearOk) return ['-', ''];
        if (i.stage !== 'D') return [i.stage === 'P' || i.stage === 'R' || i.stage === 'N' ? i.stage : '-', ''];
        return [i.program === 'S' || i.program === 'M' ? i.program : 'D', isNum(i.gear) && i.gear >= 1 && i.gear <= 9 ? String(i.gear) : ''];
    }

    /** Whose places and strings M's text keys (mGear, mSpeed, mUnit, the temperatures) have: the look's own (M's in M). Until SPORT went
     *  (Dec 7 2026, it had no places of its own) a look going out into it kept its places; every look has its own now. */
    _textKey() { return this.to.key; }

    /** The drive label (0.7.0): the car's drive mode by its own name, and the gearbox's programme in D (S sport, M manual); a dash without the
     *  mode; nothing during a mode change. */
    _drvLabel() {
        const i = this.in, prog = i.stage === 'D' && (i.program === 'S' || i.program === 'M') ? '  \u00b7  ' + i.program : '';
        return !this.from || this.morphT >= 1 ? (driveName(i.driveMode) || DASH) + prog : '';
    }

    /** 0.9.11, BMW's word in the tachometer: 'OFF' (ignition on, the engine not running), 'READY' (drive-ready, the engine stopped by Auto
     *  Start/Stop) or null. Only with a valid rpm under ENGINE_WORD.rpm (READY once it has held ENGINE_WORD.holdMs) and a known state; nothing
     *  during a mode change or the start-up sweep. */
    engineWord() {
        const i = this.in, W = ENGINE_WORD;
        if ((this.from && this.morphT < 1) || this.startup.on || !isNum(i.rpm) || i.rpm >= W.rpm || !isNum(i.vstate)) return null;
        if (i.vstate === W.off) return 'OFF';
        return i.vstate === W.ready && this.lowRpmMs >= W.holdMs ? 'READY' : null;
    }

    /** M (Dec 5 2026): in D with a gear, its number and the letter side by side (6D); otherwise the letter alone in the middle. */
    _gearPair() { const i = this.in; return i.stage === 'D' && isNum(i.gear) && i.gear >= 1 && i.gear <= 9; }

    /** 0.9.0, the assistants shown (only once the look has settled; nothing during a morph): the cruise control { state, speed, lim } or null, the
     *  speed limit sign's number or null, the lane keeping { wheel, left, right } or null. */
    _assist() {
        const settled = !this.from || this.morphT >= 1, i = this.in;
        const cc = settled && i.cruise && (i.cruise.state === 'on' || i.cruise.state === 'standby') ? i.cruise : null;
        const lane = settled && i.lane && (i.lane.wheel || i.lane.left || i.lane.right) ? i.lane : null;
        const signed = !!assistAt(this.to.key).sl;          // WHITE RING has no sign (Dec 6 2026)
        return { cc: cc, sign: settled && signed && isNum(i.limitSign) && i.limitSign > 0 ? i.limitSign : null, lane: lane };
    }

    /** The assist layer's rectangle: round the sign and the symbol shown (their shadow and glow), a 1 px rectangle with neither. */
    _assistRect() {
        const A = this._assist(), a = assistAt(this.to.key);
        let u = null;
        if (A.sign !== null) { const r = a.sl[2] + 13; u = unionOf(u, [a.sl[0] - r, a.sl[1] - r, a.sl[0] + r, a.sl[1] + r]); }     // the sign's shadow is faint by then
        if (A.cc) { const r = a.cc[2] * 0.6 + 4; u = unionOf(u, [a.cc[0] - r, a.cc[1] - r, a.cc[0] + r, a.cc[1] + r]); }
        if (A.lane) { const h = a.lk[2] + 4, w = a.lk[2] * LK_W + 4; u = unionOf(u, [a.lk[0] - w, a.lk[1] - h, a.lk[0] + w, a.lk[1] + h]); }
        if (!this._settledOff('pk')) u = unionOf(u, [PK_CHIP[0], PK_CHIP[1], PK_CHIP[0] + PK_CHIP[2], PK_CHIP[1] + PK_CHIP[3]]);       // 0.18.0: POKER's chips, box, separators and icons
        return u ? rect4(u[0], u[1], u[2], u[3]) : [0, 0, 1, 1];
    }

    _scaleSlots(L) {
        if (!L._scale) L._scale = L.key === 'm' ? this._mScaleSlots() : L.key === 'curve' ? cvScaleSlots() : lnG(L.key) ? lnScaleSlots(lnG(L.key)) : L.key === 'hz' ? hzScaleSlots() : L.key === 'pk' ? pkScaleSlots() : this._ownScaleSlots(L);      // SPORT's along its arch went Dec 7 2026
        return L._scale;
    }

    /** The own-layer looks' scale keys (0.9.0): the speed's numerals (sn) along the left scale, the rpm's (rn) along the right one, OWN_SCALE's
     *  offset from the chevron's edge (ID8), right of the rev bar (ID8 SPORT: only the rpm's) (WHITE RING: wrSlots). */
    _ownScaleSlots(L) {
        if (L.key === 'ring') return wrSlots(SCALE_KEYS);           // WHITE RING (Dec 5 2026): its own scales, the speedometer's to 260
        const g = OWN_SCALE[L.key];
        return SCALE_KEYS.map((key, n) => {
            const k = n % SCALE.n, right = n >= SCALE.n, f = k / (SCALE.n - 1);
            let x, y, cap = g.cap, w = g.w, tn = 'ink';
            if (g.bar) {                       // ID8 SPORT (Dec 6 2026): the rev bar's numerals right of its stripe (isKey), the gauges' labels left of them
                const nk = isKey(key, this.cfg);
                if (nk.lab) return SLM(key, nk.lab[0] - 60, nk.lab[1], 60, 17, 'right', 'tx', 'ink');
                if (nk.k === null) return SLM(key, 40, 180, 20, 10, 'left', 'tx', 'ink');      // not used
                const q = isAt(nk.k * 1000 / mMax(this.cfg));
                x = q[0] + IS.num; y = q[1];
            } else {
                // ID8 (0.13.0): inside the chevron, each numeral level with its tick and g.dx across from it (the left ones' left end, the right
                // ones' right end), so they stand a step apart down the panel (71 px) even round the vertex (along the normal, in the vertex's
                // angle, 160 / 120 / 80 ran into each other: the owner)
                const a = hxAt(f), x0 = a[0] + g.dx;
                return right ? SLM(key, 1920 - x0 - w, a[1], w, cap, 'right', g.set, tn) : SLM(key, x0, a[1], w, cap, 'left', g.set, tn);
            }
            return SLM(key, x - w / 2, y, w, cap, 'center', g.set, tn);
        });
    }

    /** M's scale keys (Dec 5 2026, after the ID7 Sport picture): the rev counters' numerals 0 2 4 6 and the scale's top (sn7, rn7) right of the
     *  left band's inner edge (left of the right one's), as the picture has them: 16 px from it at 0 and 6, 22 at 2 and 4, on their tick (2, 4) or
     *  7 px over it; the top's ends 3 px short of the cowl. At the odd keys (1, 3, 5) the right wing's bars' scales (the consumption: sn, the
     *  average speed: rn) under their start, middle and end. */
    _mScaleSlots() {
        const S = M_SIDE, N = S.num, top = mMax(this.cfg) / 1000;
        return SCALE_KEYS.map((key, n) => {
            const k = n % SCALE.n, right = n >= SCALE.n;
            if (k % 2 === 1 && k < SCALE.n - 1) {
                const b = MG.bars[right ? 1 : 0], j = (k - 1) / 2, x = b.x + j * b.w / 2 + [1, 2, -3][j];
                return SLM(key, x - 30, b.y + (right ? 29.5 : 26.7), 60, right ? 16.6 : 17.7, 'center', 'tx', 'ink');
            }
            const kk = k === SCALE.n - 1 ? top : k, f = clamp(kk / top, 0, 1), mid = kk === 2 || kk === 4;
            const y = mY(f) - (mid ? 0 : 7), x = Math.min(hyp(S.inn, y) + (mid ? 22 : 16), COWL_X - 3 - 44);
            const end = x + 44 >= COWL_X - 3 - 1;          // the top: its slot ends at the cowl, the numeral against that end
            return SLM(key, right ? 1920 - x - 44 : x, y, 44, N.cap, right !== end ? 'right' : 'left', 'sq', 'ink');
        });
    }

    /**
     * The info block's strings and colours, one per INFO_SLOTS entry: { key: { text, color: [r, g, b, a] } }. Nothing valid gives a dash,
     * never a last value. Colours follow the palette, the brightness and the start-up reveal (quantised, so they change rarely).
     * slots (0.19.1): this frame's slots(), when the caller has them.
     */
    info(slots) {
        const V = this.view, i = this.in;
        const out = {};
        let road = '';                    // the route card's street
        if (!V || !V.L) return out;
        const th = V.L.th;
        const shown = this._infoShown();
        const lvl = clamp(this.dayLevel * (this.cfg.brightness / 100), 0.2, 1);
        const q = (x) => Math.round(x * 20) / 20;
        const tone = (k) => { const c = th[k] || th.ink; return [q(c[0] * lvl), q(c[1] * lvl), q(c[2] * lvl), shown ? q(this.reveal * this.vis) : 0]; };
        const num = (v, d) => (isNum(v) ? v.toFixed(d) : null);
        const t = {};
        const cons = isNum(i.cons) ? '\u00d8 ' + num(i.cons, 1) + (i.consUnit ? ' ' + i.consUnit : '') : '\u00d8 ' + DASH;
        // column 0: the average consumption (the range and the fuel until 0.17.3: BMW's strip under the panel shows the range)
        t.lbl0 = ''; t.val0 = ''; t.unit0 = '';
        t.sub0 = cons;
        // column 1: tyre pressures in the car's unit (bar with a decimal, psi and kPa whole)
        const pu = i.pUnit;
        const tyreLbl = 'TYRES' + (pu ? ' \u00b7 ' + pu.toUpperCase() : '');
        t.lbl1 = tyreLbl;
        const tyres = i.tyres || {};
        const pres = (c) => { const v = tyres[c]; return isNum(v) ? (pu === 'bar' || (!pu && v < 10) ? v.toFixed(1) : String(Math.round(v))) : DASH; };
        ['FL', 'FR', 'RL', 'RR'].forEach((c) => { t['t' + c] = pres(c); });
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
        // 0.9.4, the BC button's pages: what each page shows (a dash for what the car does not send, never a last value)
        const pg = this._page(this.to.key);
        const clear = (keys) => keys.forEach((k) => { t[k] = ''; });
        const tripKm = isNum(i.tripKm) ? String(Math.round(i.tripKm)) : DASH;
        const tripTm = isNum(i.tripMin) ? Math.floor(i.tripMin / 60) + ':' + ('0' + Math.round(i.tripMin % 60)).slice(-2) : DASH;
        const spU = i.speedUnit || 'km/h', coU = i.consUnit || 'l/100km';
        const avgS = isNum(i.avgSpeed) ? String(Math.round(i.avgSpeed)) : DASH, avgC = isNum(i.cons) ? num(i.cons, 1) : DASH;
        const song = title || DASH, singer = title && typeof i.artist === 'string' ? i.artist : '';
        const tTemp = (c) => { const v = (i.tyreTemps || {})[c], f = i.tUnit === 'F'; return (isNum(v) ? String(Math.round(f ? v * 9 / 5 + 32 : v)) : DASH) + (f ? '\u00b0F' : '\u00b0C'); };
        let id8Wr = null;                             // 0.17.0: ID8's trip's units (the M font's wr keys)
        if (this.to.key === 'id8') {      // 0.9.12, ID8's card in the right chevron: one page at a time (the trip without pages; the range until 0.17.3)
            const p8 = pg || 'trip';
            clear(INFO_KEYS);
            // (0.17.0: val0 and unit0 are the route card's: the trip's units in wr0..wr3, the tyres' front temperatures in lbl0 and lbl2)
            if (p8 === 'trip') {                 // four rows: the trip, its time, the average speed, the average consumption, each with its unit
                t.lbl0 = 'TRIP'; t.lbl1 = 'TIME'; t.lbl2 = '\u00d8 SPEED'; t.sub0 = '\u00d8 CONS.';
                t.tFL = tripKm; t.tFR = tripTm; t.tRL = avgS; t.tRR = avgC;
                id8Wr = { wr0: 'km', wr1: 'h', wr2: spU, wr3: coU };
            } else if (p8 === 'tyres') {              // the pressures round the car, their temperatures under them
                t.lbl1 = tyreLbl;
                ['FL', 'FR', 'RL', 'RR'].forEach((c) => { t['t' + c] = pres(c); });
                t.lbl0 = tTemp('FL'); t.lbl2 = tTemp('FR'); t.ln2a = tTemp('RL'); t.ln2b = tTemp('RR');
            } else if (pg === 'media') {
                t.lbl2 = 'NOW PLAYING'; t.ln2a = song; t.ln2b = singer;
            }                                         // off: nothing
        }
        const cvOn = this.to.key === 'curve', hzOn = this.to.key === 'hz', pkOn = this.to.key === 'pk';
        if (cvOn) {               // 0.10.0, CURVE's widget in the middle: now playing (as the picture: no label, in capitals) first
            const pc = pg || 'media';
            clear(INFO_KEYS);
            if (pc === 'media') { t.ln2a = title ? song.toUpperCase() : 'NOW PLAYING'; t.ln2b = title ? singer.toUpperCase() : DASH; }     // nothing playing: the page's name and a dash
            else if (pc === 'trip') { t.lbl2 = 'TRIP'; t.val0 = tripKm + ' km'; t.ln2a = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.ln2b = '\u00d8 ' + avgC + ' ' + coU; }
            else if (pc === 'tyres') {
                t.lbl2 = tyreLbl;
                ['FL', 'FR', 'RL', 'RR'].forEach((c) => { t['t' + c] = pres(c); });
                t.val0 = tTemp('FL'); t.unit0 = tTemp('FR'); t.ln2a = tTemp('RL'); t.ln2b = tTemp('RR');
            }
        }
        const lnGeo = lnG(this.to.key), lnOn = !!lnGeo;
        if (lnOn || hzOn) {     // 0.11.0, LENS's widget (0.12.2: in the right dial over the gear): the tyres (as the picture) first (0.12.0: AMBER's too; 0.15.0: HORIZON's, now playing first)
            const pl = pg || (hzOn ? 'media' : 'tyres');
            clear(INFO_KEYS);
            if (pl === 'tyres') {                     // (0.12.2: each temperature under its pressure, as every other look's)
                t.lbl2 = tyreLbl;
                ['FL', 'FR', 'RL', 'RR'].forEach((c) => { t['t' + c] = pres(c); });
                t.val0 = tTemp('FL'); t.unit0 = tTemp('FR'); t.ln2a = tTemp('RL'); t.ln2b = tTemp('RR');
            } else if (pl === 'media') { t.lbl2 = 'NOW PLAYING'; t.ln2a = song; t.ln2b = singer; }     // (0.12.2: with its label, as ID8's)
            else if (pl === 'trip') { t.lbl2 = 'TRIP'; t.val0 = tripKm + ' km'; t.ln2a = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.ln2b = '\u00d8 ' + avgC + ' ' + coU; }
        }
        const pkG = pkOn && (!pg || pg === 'gauges');     // 0.18.0: POKER's gauges' page (its first; the only one without the info block)
        if (pkOn) {                                 // 0.18.0, POKER: its widget between the dials (the gauges' units first, now playing, the trip), the tyres always
            const pl = pg || 'gauges';
            clear(INFO_KEYS);
            if (pl === 'gauges') { t.unit0 = '\u00b0C'; t.val0 = 'bar'; t.lbl2 = '\u00b0C'; }      // (the oil's, the boost's, the coolant's: shown whatever the info setting)
            else if (pl === 'media') { t.lbl2 = 'NOW PLAYING'; t.ln2a = song; t.ln2b = singer; }
            else if (pl === 'trip') { t.lbl2 = 'TRIP'; t.val0 = tripKm + ' km'; t.ln2a = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.ln2b = '\u00d8 ' + avgC + ' ' + coU; }
            ['FL', 'FR', 'RL', 'RR'].forEach((c) => { t['t' + c] = pres(c); });
        }
        // WHITE RING (Dec 5 2026): the twelve keys carry its dials' words instead (fuel's share of the tank and E / F, boost's numerals and
        // PRESS BAR, the coolant's C / H, the rev counter's plate). 0.9.12: the right dial is the widget (the range under fuel's share until 0.17.3): boost
        // on its first page, its other pages in the keys boost's words free (and in boost's value, bstV, below)
        const ringOn = this.to.key === 'ring', rp = ringOn ? this._ringPage() : null;
        let ringHC = false;
        const word = this.engineWord();              // 0.9.11: OFF / READY in the rev counter's unit text (ID8: under its gear)
        if (ringOn) {
            t.lbl0 = word || 'x1000 r/min';
            t.val0 = isNum(i.fuel) ? Math.round(clamp(i.fuel / WR.tank, 0, 1) * 100) + '%' : DASH + '%';
            t.tRL = '';
            t.lbl1 = 'E'; t.tRR = 'F';
            ringHC = true;                            // (0.17.0: H and C in mCoolL and mOilL, the M font; ln2a and ln2b are the route card's)
            clear(['unit0', 'sub0', 'tFL', 'tFR', 'lbl2', 'ln2a', 'ln2b']);
            if (rp === 'boost') { t.tFL = '-1.0'; t.tFR = '0'; t.unit0 = '1.0'; t.lbl2 = 'PRESS BAR'; }
            else if (rp === 'trip') { t.tFL = 'TRIP KM'; t.sub0 = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.lbl2 = '\u00d8 ' + avgC + ' ' + coU; }
            else if (rp === 'tyres') { t.lbl2 = tyreLbl; t.tFL = pres('FL'); t.tFR = pres('FR'); t.unit0 = pres('RL'); t.sub0 = pres('RR'); }
            else if (rp === 'media') { t.lbl2 = 'NOW PLAYING'; t.sub0 = song; t.unit0 = singer; }
        }
        // the scales' numerals (M and the own-layer looks), once the look has settled (they do not travel with a morph)
        const scaleOn = !!this.to.speedScale && (!this.from || this.morphT >= 1);
        const sa = q(this.reveal * this.vis);
        const red = this.cfg.ceiling / 1000;
        const twin = !!this.to.twin;
        const mScale = this.to.key === 'm', maxK = Math.floor(this.cfg.rpmMax / 1000), mTop = mMax(this.cfg) / 1000;
        const fmt = FSET[this.to.nums] || sq;      // 0.9.0: ID8 and WHITE RING in the plain numerals; CURVE light; LENS, AMBER their own (0.12.1)
        const isBar = this.to.key === 'id8m';
        SCALE_KEYS.forEach((key, n) => {
            const k = n % SCALE.n, rev = n >= SCALE.n || twin;           // a rev counter's numeral (M: both scales)
            if (mScale && k % 2 === 1 && k < SCALE.n - 1) {               // M: the right wing's bars' scales (0, half, all; 0.9.4: on the averages' page)
                const max = n >= SCALE.n ? MG.bars[1].max : mConsMax(i.consUnit);
                t[key] = !scaleOn || (pg && pg !== 'avg') ? '' : String(Math.round(max * (k - 1) / 4));
                return;
            }
            if (mScale) {                                                  // M: the even thousands under the scale's top, and the top (sn7, rn7)
                t[key] = !scaleOn ? '' : k === SCALE.n - 1 ? sq(String(mTop)) : k % 2 === 0 && k < mTop ? sq(String(k)) : '';
                return;
            }
            if (lnOn) {                                                    // LENS (0.11.0): 0, 20 ... 220 km/h (260: wr0); the rpm's 0..7 (AMBER: 0, 30 ...)
                t[key] = !scaleOn ? '' : FSET[lnGeo.fN](String(n < SCALE.n ? lnGeo.speed[k] : k));
                return;
            }
            if (hzOn) {                                                    // HORIZON (0.15.0): the rpm's 1..7 either side of the middle
                t[key] = !scaleOn || !k ? '' : lt(String(k));
                return;
            }
            if (pkOn) {                                                    // POKER (0.18.0): the speedometer's 0..140, the rev counter's 0..7
                t[key] = !scaleOn ? '' : mt(String(n >= SCALE.n ? k : PK_SPEED[k]));
                return;
            }
            if (cvOn) {                                                    // CURVE (0.10.0): 0, 30 ... 220 km/h; the rpm scale's quarters
                const v = k * mTop / 4;
                t[key] = !scaleOn ? '' : n < SCALE.n ? lt(CV.speed[k]) : k <= 4 ? lt(v % 1 ? v.toFixed(1) : String(v)) : '';
                return;
            }
            if (isBar) {                                                   // ID8 SPORT (Dec 6 2026): the rev bar's thousands, the gauges' labels
                const nk = isKey(key, this.cfg);
                t[key] = !scaleOn ? '' : nk.lab ? nk.text : nk.k !== null ? fmt(String(nk.k)) : '';
                return;
            }
            const on = mScale ? k <= maxK && k % 2 === 0 : true;     // M: the even thousands (an odd top, 7, would crowd the 6)
            t[key] = !scaleOn || !on ? '' : fmt(!rev ? String(Math.round(k * this.cfg.speedMax / (SCALE.n - 1))) : String(k));
        });
        // WHITE RING's own scales: the speedometer's 0..260 every 20 (sn0..sn7, wr0..wr5), the rev counter's 0..8 (rn0..rn7, wr6)
        SCALE_KEYS.concat(WR_KEYS).forEach((key) => {
            if (!ringOn) { if (WR_KEYS.indexOf(key) >= 0) t[key] = ''; return; }      // M's are set below
            const w = wrNum(key);
            t[key] = scaleOn ? String(w.rpm ? w.k : w.k * WR.speedMax / 13) : '';
        });
        if (cvOn) t.wr0 = '';            // CURVE: no unit after the scale's 220 (0.10.2, the owner: "remove km/h and 1/min x 1000 from CURVE")
        if (id8Wr) Object.assign(t, id8Wr);
        const lnF = lnOn ? FSET[lnGeo.fN] : lt;
        if (lnOn) t.wr0 = scaleOn ? lnF('260') : '';     // LENS: the speed's last numeral
        // M's own text layers (0.6.0): the gear and the speed as the shaders would show them (a dash / dashes without data), the temperatures
        const tk = this._textKey(), tRing = tk === 'ring';               // the look whose places they have 
        const gn = isNum(i.gear) && i.gear >= 1 && i.gear <= 9 ? String(i.gear) : '';
        const dGear = tk === 'curve' || tk === 'pk' || lnG(tk) ? (i.program === 'S' || i.program === 'M' ? i.program + gn : 'D') : tk === 'id8m' || tRing ? 'D' + gn : gn || 'D';     // ID8 SPORT: D6; CURVE: D, S6, M6
        const g = V.gearOk ? (i.stage === 'D' ? dGear : i.stage === 'P' || i.stage === 'R' || i.stage === 'N' ? i.stage : '-') : '-';
        const pair = mScale && this._gearPair();                          // M: 6D, the number in bstV left of the letter
        const tG = lnG(tk), fS = tG ? FSET[tG.fS] : fmt, fN = tG ? FSET[tG.fN] : lt;      // 0.12.1: LENS's and AMBER's own sets
        t.mGear = fS(pair ? 'D' : g);
        t.mSpeed = fS(V.speedInt === null ? '--' : String(V.speedInt));
        t.mUnit = V.speedOk ? (tG ? fS('km/h') : tk === 'curve' ? lt('km/h') : tk === 'pk' ? mt('km/h') : tk === 'hz' ? 'KM/H' : 'km/h') : '';      // NO DATA (the read layer's) instead; CURVE light
        const deg = tRing ? '\u00b0C' : ' \u00b0C';                     // WHITE RING: no words, 90°C
        t.mCoolL = tRing ? (ringHC ? 'H' : '') : 'COOLANT'; t.mOilL = tRing ? (ringHC ? 'C' : '') : 'OIL';      // (WHITE RING: the temperatures' dial's H and C, 0.17.0)
        t.mCoolV = (V.coolOk ? String(Math.round(i.coolant)) : DASH) + deg;
        t.mOilV = (V.oilOk ? String(Math.round(i.oil)) : DASH) + deg;
        if (!OWN_SLOTS[tk]) {                         // M (Dec 5 2026): the value over its unit inside the corner arc, the word over the arc's top (wr4, wr5)
                                                      // fades M's out in M's places: their strings as M's, never a word cut by its slot
            t.mCoolL = t.mOilL = '\u00b0C';
            t.mCoolV = V.coolOk ? String(Math.round(i.coolant)) : DASH;
            t.mOilV = V.oilOk ? String(Math.round(i.oil)) : DASH;
        }
        if (tk === 'id8m' || tk === 'curve') t.mCoolL = t.mCoolV = t.mOilL = t.mOilV = '';      // ID8 SPORT: the gauges' labels are scale keys; CURVE: none
        if (tk === 'id8m') {                          // 0.14.0: ID8 SPORT's power (PS) and torque (Nm), whole, from 0 (none while the engine brakes); a dash without
            // (or past 999, more than this engine gives either way: the torque's raw limit, 1500 Nm, times a high rpm could make one)
            const pw = this.pw, n = (v) => (isNum(v) && v < 999.5 ? sq(String(Math.max(0, Math.round(v)))) : DASH);
            t.mCoolL = 'POWER \u00b7 hp'; t.mCoolV = n(pw && pw.ps);
            t.mOilL = 'TORQUE \u00b7 Nm'; t.mOilV = n(pw && pw.nm);
        }
        if (lnG(tk)) {                                // LENS (0.11.0; 0.12.0: AMBER): under the dials the fuel's bar (no number: the range, in the oil's keys
            t.mOilV = ''; t.mOilL = '';               // until 0.17.3, is BMW's strip's) and the coolant
            t.mCoolV = this._lnCool(fN); t.mCoolL = fN('\u00b0C');
        }
        if (tk === 'hz') {                            // 0.15.0, HORIZON: the gear's letter (its number: bstV); the row, each word with its unit and its number (a dash without it)
            const pw = this.pw, n = (v, ok, lo) => (ok && isNum(v) && v < 999.5 ? lt(String(Math.max(lo, Math.round(v)))) : DASH);
            t.mGear = lt(this._hzGear()[0]);
            t.mCoolL = 'COOLANT \u00b7 \u00b0C'; t.mCoolV = n(i.coolant, V.coolOk, -99);
            t.mOilL = 'OIL \u00b7 \u00b0C'; t.mOilV = n(i.oil, V.oilOk, -99);
            t.wr0 = scaleOn ? 'POWER \u00b7 hp' : ''; t.wr1 = scaleOn ? n(pw && pw.ps, !!pw, 0) : '';        // (none while the engine brakes: 0)
            t.wr2 = scaleOn ? 'TORQUE \u00b7 Nm' : ''; t.wr3 = scaleOn ? n(pw && pw.nm, !!pw, 0) : '';
        }
        if (tk === 'pk') {                            // 0.18.0, POKER: the oil's and the coolant's cards (on the gauges' page; a dash without them), the
            const n = (v, ok) => (ok && isNum(v) ? mt(String(Math.round(v))) : DASH);      // speedometer's 170..260, the boost's word, the tyres' unit
            const tv = Object.keys(tyres).map((c) => tyres[c]).filter(isNum);
            t.mOilL = pkG ? mt('Oil Temp') : ''; t.mOilV = pkG ? n(i.oil, V.oilOk) : '';
            t.mCoolL = pkG ? mt('Coolant') : ''; t.mCoolV = pkG ? n(i.coolant, V.coolOk) : '';
            [0, 1, 2, 3].forEach((j) => { t['wr' + j] = scaleOn ? mt(String(PK_SPEED[8 + j])) : ''; });
            t.wr5 = scaleOn && pkG ? mt('Boost') : '';
            t.wr6 = scaleOn ? mt(pu || (tv.some((v) => v >= 10) ? '' : 'bar')) : '';      // (pres(): no unit and 10 or more is not bar)
        }
        if (!this._mt(V.L)) M_KEYS.forEach((key) => { t[key] = ''; });      // nothing to send while they cannot be seen
        // the drive label (0.7.0): the car's drive mode by its own name, and the gearbox's programme in D (S sport, M manual); a dash without it
        const settled = !this.from || this.morphT >= 1;
        // the assistants (0.9.0): the set speed (a dash while the cruise control is on without one) and the sign's number
        const AS = this._assist();
        t.ccV = AS.cc ? (isNum(AS.cc.speed) ? String(Math.round(AS.cc.speed)) : DASH) : '';
        t.slV = AS.sign !== null ? String(AS.sign) : '';
        t.drv = this._drvLabel();
        // the warm-up / turbo cool-down line (0.8.0): its text and its colour come from the warm-up's state; nothing during a morph
        const W = this.warmState;
        t.wrm = settled ? W.text : '';
        const boostOn = settled && rp === 'boost';  // WHITE RING: the boost dial's word and value (in bar, as its scale; SPORT's bar's until Dec 7 2026)
        t.bstL = boostOn ? 'BOOST' : '';
        t.bstV = !boostOn ? (rp === 'trip' ? tripKm : '') : isNum(i.boost) ? this._boost() : DASH;      // 0.9.12: the trip's length on its page
        if (mScale) {                                 // M: the rev counters' unit at the right one's foot (the M font has no ×), the gear's number
            t.bstL = settled ? word || '1/min x 1000' : '';
            t.bstV = pair ? sq(String(i.gear)) : '';
            // the info keys: the averages over their bars (right), the tyres round the car (left); their temperatures in wr0..wr3, in the car's unit
            const tt = i.tyreTemps || {}, tF = i.tUnit === 'F';
            t.lbl0 = '\u00d8 ' + String(i.consUnit || 'l/100km').replace('100km', '100 km');
            t.val0 = isNum(i.cons) ? num(i.cons, 1) : DASH;
            t.unit0 = t.sub0 = '';                    // 0.10.2: the units in the label (TYRES \u00b7 BAR) and after each temperature
            t.lbl1 = tyreLbl;
            t.lbl2 = '\u00d8 ' + (i.speedUnit || 'km/h');
            t.ln2a = isNum(i.avgSpeed) ? String(Math.round(i.avgSpeed)) : DASH;
            t.ln2b = '';
            ['FL', 'FR', 'RL', 'RR'].forEach((c, j) => { const v = tt[c]; t['wr' + j] = !scaleOn ? '' : (isNum(v) ? String(Math.round(tF ? v * 9 / 5 + 32 : v)) : DASH) + '\u00b0' + (tF ? 'F' : 'C'); });
            t.wr4 = scaleOn ? 'COOLANT' : ''; t.wr5 = scaleOn ? 'OIL' : ''; t.wr6 = '';
            if (pg === 'trip') { t.lbl0 = 'TRIP'; t.val0 = tripKm + ' km'; t.lbl2 = 'TIME'; t.ln2a = tripTm + ' h'; }       // 0.9.4: the right wing's pages
            else if (pg === 'media') { t.lbl0 = 'NOW PLAYING'; t.val0 = t.lbl2 = ''; t.ln2a = song; t.ln2b = singer; }
        }
        if (isBar) {                                  // ID8 SPORT (Dec 6 2026): the widget (0.14.0: in the plate; the tyres one of its pages), RPM x 1000
            const tt = i.tyreTemps || {}, tF = i.tUnit === 'F', deg = tF ? '\u00b0F' : '\u00b0C';
            const pi = pg || 'trip', ty = pi === 'tyres';         // (the trip without pages)
            t.lbl0 = t.unit0 = t.sub0 = t.lbl2 = '';
            t.val0 = t.ln2a = t.ln2b = '';
            t.lbl1 = ty ? tyreLbl : '';
            if (!ty) t.tFL = t.tFR = t.tRL = t.tRR = '';
            ['FL', 'FR', 'RL', 'RR'].forEach((c, j) => { const v = tt[c]; t['wr' + j] = !scaleOn || !ty ? '' : (isNum(v) ? String(Math.round(tF ? v * 9 / 5 + 32 : v)) : DASH) + deg; });
            t.wr4 = t.wr5 = t.wr6 = '';                // (wr4 the range by the fuel gauge from 0.14.0 to 0.17.2: BMW's strip shows it)
            t.bstL = settled ? word || 'RPM x 1000' : ''; t.bstV = '';
            if (pi === 'trip') { t.lbl1 = 'TRIP'; t.val0 = tripKm + ' km'; t.ln2a = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.ln2b = '\u00d8 ' + avgC + ' ' + coU; }
            else if (pi === 'media') { t.lbl1 = 'NOW PLAYING'; t.ln2a = song; t.ln2b = singer; }
        }
        if (this.to.key === 'id8') t.bstL = word || '';     // 0.9.11: ID8 has no unit text: the word alone, under its gear
        if (cvOn) { t.bstL = settled ? lt(word || '') : ''; t.bstV = ''; t.drv = this._cvDrv(); }
        if (lnOn) { t.bstL = settled ? FSET[lnGeo.fN](word || '1/min x 1000') : ''; t.bstV = ''; t.drv = FSET[lnGeo.fS](this._cvDrv()); }     // 0.11.0: LENS's unit, READY / OFF; the drive mode by its name     // 0.10.0: CURVE's READY / OFF (0.10.2: no 1/min x 1000), its drive box
        if (hzOn) { t.bstL = settled ? word || 'RPM x 1000' : ''; t.bstV = lt(this._hzGear()[1]); }
        if (hzOn && this._hzTripCard()) {          // 0.17.3: HORIZON's trip card in the route card's keys while no route runs (0.17.2: the range)
            const rk = ROUTE_KEYS.hz;
            t[rk[0]] = 'TRIP  \u00b7  ' + tripTm + ' h'; t[rk[1]] = tripKm; t[rk[2]] = lt('km');
            t[rk[3]] = '\u00d8 ' + avgS + ' ' + spU + '  \u00b7  \u00d8 ' + avgC + ' ' + coU;
        }
        if (pkOn) { t.bstL = settled ? mt(word || 'x1000 rpm') : ''; t.bstV = pkG ? (isNum(i.boost) ? mt(this._boost()) : DASH) : ''; t.drv = mt(this._cvDrv()); }     // 0.16.0: POKER's rpm unit, the card's corner letter, the drive mode      // 0.15.0: HORIZON's rpm unit, READY / OFF; the gear's number
        if (this._routeCard(this.to.key)) {           // 0.9.10, the route card: the turn in its four keys, none of them a page's (0.17.0: in every look)
            const wg = this._widgetGroup(this.to.key), rk = ROUTE_KEYS[wg], tn = (i.route && i.route.turn) || null;
            const cut = (k, x) => Array.from(String(x || '')).slice(0, KEY_MAX[k] || 16).join('');
            const dist = tn && tn.dist ? tn.dist : null;
            t[rk[0]] = cut(rk[0], tn ? tn.say : 'ROUTE');
            t[rk[1]] = cut(rk[1], dist ? (wg === 'm' ? sq(dist) : dist) + (rk[2] ? '' : ' ' + tn.unit) : DASH);      // (0.17.0, M: the speed's squared numerals)
            const inSet = (x) => { const w = lnOn ? FSET[lnGeo.fN](x) : pkOn ? mt(x) : hzOn || cvOn ? lt(x) : x; return /[ -~]/.test(w) ? x : w; };      // LENS's unit in its numerals' set where the set has every letter (0.15.0: HORIZON's light set; 0.17.0: CURVE's)
            if (rk[2]) t[rk[2]] = dist ? inSet(cut(rk[2], tn.unit)) : '';
            road = tn && typeof tn.road === 'string' ? tn.road : '';
            t[rk[3]] = this.fit ? road : cut(rk[3], road);
        }
        const ma = q(this.reveal * this.vis * this._mt(V.L));
        const words = this.fit ? [title, singer, road].concat(cvOn ? [title.toUpperCase(), singer.toUpperCase()] : []).filter(Boolean) : [];       // 0.19.1: the free words, made to fit their layers
        (slots || this.slots()).forEach((sl) => {
            if (words.length && words.indexOf(t[sl.key]) >= 0) t[sl.key] = this.fit.fit(t[sl.key], sl) || (t[sl.key] === singer || t[sl.key] === road ? '' : DASH);
            const n = SCALE_KEYS.indexOf(sl.key);
            const band = OWN_SCALE[this.to.key] && OWN_SCALE[this.to.key].rpm && OWN_SCALE[this.to.key].rpm.band && n >= SCALE.n;    // white on the band's red end
            const nkC = isBar && n >= 0 ? isKey(sl.key, this.cfg) : null;      // ID8 SPORT: its thousands at the ceiling and past it in the accent, the one at the rpm bright, the rest grey
            const c = pkOn && n >= SCALE.n ? tone(n % SCALE.n * 1000 >= V.redl.rpm - 1 ? 'accent' : sl.tone)     // 0.16.0: POKER's rev counter's numerals red from the predicted limit
                : hzOn && n >= 0 ? tone(n % SCALE.n * 1000 >= V.redl.rpm - 1 ? 'accent' : sl.tone)      // 0.15.0: HORIZON's from the predicted limit red, as its ticks
                : cvOn && n >= 0 ? tone(n >= SCALE.n && n % SCALE.n * mTop / 4 >= red ? 'accent' : sl.tone)        // CURVE: the rpm's numerals from the ceiling in the accent
                : nkC ? tone(nkC.k === null ? sl.tone : nkC.k >= red ? 'accent' : V.rpmOk && nkC.k === Math.round(V.rpm / 1000) ? 'ink' : 'inkDim')
                : n >= 0 && !mScale && !ringOn && !lnOn && (n >= SCALE.n || twin) && n % SCALE.n >= red ? tone(band ? 'ink' : 'accent') : tone(sl.key === 'wrm' ? W.tone : sl.tone);     // the rev counter's numerals at the ceiling and past it in the accent (ID8, ID8 SPORT; WHITE RING: dark on the white band all the way)
            if (A_KEYS.indexOf(sl.key) >= 0 && !(ringOn && sl.key === 'slV')) {           // readings, whatever the info block's setting: green / grey, the sign's dark ink (0.17.0: WHITE RING's slV is the route card's distance, an info key's)
                const k = sl.key === 'slV' ? SIGN_INK : ccColour(AS.cc, assistAt(this.to.key).g);
                c[0] = q(k[0] * lvl); c[1] = q(k[1] * lvl); c[2] = q(k[2] * lvl); c[3] = t[sl.key] ? sa : 0;
            }
            if (n >= 0 || (WR_KEYS.indexOf(sl.key) >= 0 && this.to.key !== 'id8')) c[3] = scaleOn && t[sl.key] ? sa : 0;      // (0.17.0: ID8's are its trip's units and the route card's: the info block's)
            if (pkOn && sl.key === 'wr6' && !shown) c[3] = 0;      // 0.18.0: POKER's tyres' unit follows the info block's setting (the tyres do)
            if (pkG && PK_UNITS.indexOf(sl.key) >= 0) c[3] = t[sl.key] ? ma : 0;      // its gauges' units: readings, whatever the info setting
            if (mScale && (M_INFOISH.indexOf(sl.key) >= 0 || (n >= 0 && n % 2 === 1 && n % SCALE.n < SCALE.n - 1)) && !shown) c[3] = 0;     // M: the tyres' temperatures and the bars' scales follow the info block's setting
            if (isBar && M_INFOISH.indexOf(sl.key) >= 0 && !shown) c[3] = 0;          // ID8 SPORT: the tyres' temperatures likewise
            if (ringOn && INFO_KEYS.indexOf(sl.key) >= 0) c[3] = t[sl.key] ? ma : 0;      // WHITE RING's words: part of its dials, whatever the info setting
            if (M_KEYS.indexOf(sl.key) >= 0) c[3] = t[sl.key] ? ma : 0;  // whatever the info block's setting: these are readings
            if (X_KEYS.indexOf(sl.key) >= 0) c[3] = t[sl.key] ? sa : 0;
            out[sl.key] = { text: t[sl.key], color: c };
        });
        return out;
    }

    /**
     * Where everything is drawn in this frame, for the layout test (test/layout.test.js) and the layer rectangles: the boxes
     * [x0, y0, x1, y1] (panel px) of what the reading layers draw, each for the widest thing it can show (a three-digit speed, a
     * four-digit rpm, three-digit temperatures, the limit line, NO DATA), and each line the looks' own layers draw (points with their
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
        const key = this.cfg.design + (this.textLayers ? ' text' : '') + ' ' + this._page(L.key) + (this._pageGroup(L.key) ? ' dots' : '') + (this._routeCard(L.key) ? ' route' : '') + (this._mapOpen() ? ' map' : '');      // 0.9.4: and its page (0.12.2: and a route card in its own place)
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
            add('mode', 'read', lbl(meta.sprites[L.mode] ? L.mode : 'NSK', 960, lay.tray.y + 21, 0.61 * Math.min(D.lbl, 1.2)), this.textLayers);   // the drive label instead (0.7.0)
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
        const lh = lay.lim.h, ls = LBL.lim, cs = meta.sprites.COLDOIL, pw = LIM_PITCH * lh;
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
        if (ownOf(L) >= 1 && L.bars) {
            const ln = L.ms >= 1 ? 'mside' : L.hx >= 1 ? 'hexa' : L.is >= 1 ? 'isport' : 'rings';
            const lo = L.ms >= 1 ? 9 : 6;                               // M's bars have their start marks and slanted ends; the others a warm mark
            L.bars.forEach((b, j) => add(['coolantBar', 'oilBar'][j], ln, [b.x - lo, b.y - lo, b.x + b.w + 3, b.y + (L.ms >= 1 ? 4 : 6)], !mt));
        }
        if (L.is >= 1) {             // ID8 SPORT (Dec 6 2026): the car, the drive box (isport; 0.10.2: the tyres' leaders and lines went); the rev bar's foot
            const c = IS.car;        // and top lines, the hairline and the gauges' icons (isrev); the rev bar and the gauges lean: they are ribbons (_isRibbons)
            const k = IS_K;          // the shader's car in the picture's px, IS_K times as large (Dec 7 2026)
            if (this._page('id8m') === 'tyres') add('car', 'isport', [c[0] - 62 * k, c[1] - 113 * k, c[0] + 62 * k, c[1] + 129 * k]);      // every look's car (Dec 6 2026) at 1.4, 7.8 px down (0.14.0: on the tyres' page)
            IS_PW.bar.forEach((y, j) => add(['powerBar', 'torqueBar'][j], 'isrev', [isW(y + 3), y - 3.5, IS.hair[2], y + 3.5]));      // 0.14.0
            const bh = isBoxHalf(IS_DRV_WIDEST) + 16.5 * IS.lean;
            add('plateFoot', 'isport', [IS.bl, IS.bot - 1, IS.br, IS.bot + 1]);      // 0.19.1: the plate's bottom edge: the sign stood on it
            add('drvBox', 'isport', [IS.box[0] - bh - 1, IS.box[1] - 17.5, IS.box[0] + bh + 1, IS.box[1] + 17.5]);
            add('revFoot', 'isrev', [IS.rev[0] - 20, IS.rev[1] - 1.2, IS.rev[0] + 200, IS.rev[1] + 16]);
            const xr = isX(IS.rev[2]) + 175;
            add('revTop', 'isrev', [xr - 370, IS.rev[2] - 5, xr, IS.rev[2] - 2]);
            add('hairline', 'isrev', [IS.hair[1], IS.hair[0] - 1, IS.hair[2], IS.hair[0] + 1]);
            IS.gauge.forEach((g, j) => {
                const ix = isGx(j, g[1] - 50) - 46, iy = g[1] - 50;      // the shader draws them 1.25 times their own size
                add(['thermometer', 'fuelPump'][j], 'isrev', j ? [ix - 14, iy - 15, ix + 14, iy + 15] : [ix - 20, iy - 20, ix + 20, iy + 26]);
            });
        }
        if (L.ms >= 1) {             // M (Dec 5 2026): the triangles beside the gear (shift layer); the car and the bars (mgauge, text layers only; 0.10.2: no tyres' lines)
            const sh = lay.shift, ty = sh.y - 64.2;
            add('triangleL', 'shift', [sh.x - sh.w / 2 + 26.2, ty - 10.9, sh.x - sh.w / 2 + 39.6, ty + 10.9]);
            add('triangleR', 'shift', [sh.x + sh.w / 2 - 39.6, ty - 10.9, sh.x + sh.w / 2 - 26.2, ty + 10.9]);
            const c = MG.car, nt = !this.textLayers;
            add('car', 'mgauge', [c[0] - 44, c[1] - 94, c[0] + 44, c[1] + 94], nt);
            const offA = this._page('m') !== null && this._page('m') !== 'avg';            // 0.9.4: the bars on the averages' page
            MG.bars.forEach((b, j) => add(['consBar', 'speedBar'][j], 'mgauge', [b.x - 1, b.y - 5, b.x + b.w + 1, b.y + (j ? 11.5 : 5)], nt || offA));
        }
        if (L.cv >= 1) {             // CURVE (0.10.0): the drive box (the widest name's: a parallelogram, its bounding box) and the song's cover on its page
            const w = cvBox('INDIVIDUAL')[2], y0 = CV.ry[0] + CV.box, y1 = CV.bot - 3;
            add('drvBox', 'curve', [1920 - cvAt(CV.outer, y1) - w, y0, 1920 - cvAt(CV.outer, y0), y1]);
            const p = this._page('curve'), c = CV.cover;
            if (p === null || p === 'media') add('cover', 'curve', [c[0], c[1], c[0] + c[2], c[1] + c[2]]);
        }
        if (L.ln >= 1) {             // LENS (0.11.0): under the dials the bars and their icons (shift layer); the car between the dials (isport)
            const G = L.la >= 0.5 ? LNA : LN, P = G.icons[0], T = G.icons[1];         // (AMBER's row lower, 0.12.1)
            add('fuelBar', 'shift', [G.fuel[0], G.bar - 3, G.fuel[1], G.bar + 3]);
            add('coolantBar', 'shift', [G.cool[0], G.bar - 3, G.cool[1], G.bar + 3]);
            add('fuelPump', 'shift', [P[0] - 13.2, P[1] - 13.2, P[0] + 14.2, P[1] + 15.2]);
            add('thermometer', 'shift', [T[0] - 14, T[1] - 18.6, T[0] + 14, T[1] + 15.5]);
            add('roadCar', 'isport', [960 - 121, lnY(364), 960 + 121, lnY(565)]);       // with its shadow
        }
        if (L.pk >= 1) {             // POKER (0.18.0): the drive mode's box, the row's pump and separators (assist), the cards and the fuel's bar (temps),
            const C = PK.cards, B = PK.box, T = PK.tyres, P = PK.pump, rc = PK.road.car;      // the car (isport), the wheels (info); the dials: _pkRibbons
            const pg = this._page('pk');
            if (pg === null || pg === 'gauges') C.x.forEach((x, j) => add('pkCard' + j, 'temps', [x - C.hw - 1, C.y - C.hh - 1, x + C.hw + 1, C.y + C.hh + 1]));
            else add('pkWide', 'temps', [960 - C.wide - 1, C.y - C.hh - 1, 960 + C.wide + 1, C.y + C.hh + 1]);
            add('pkBox', 'assist', [B[0] - B[3] - 8, B[1] - B[2] - 8, B[0] + B[3] + 8, B[1] + B[2] + 8]);       // (with its glow)
            [-1, 1].forEach((sg, j) => add('pkLine' + j, 'assist', sg < 0 ? [B[0] - PK.lines[2], PK.lines[0] - 2, B[0] - PK.lines[1], PK.lines[0] + 2]
                : [B[0] + PK.lines[1], PK.lines[0] - 2, B[0] + PK.lines[2], PK.lines[0] + 2]));
            add('pkFuel', 'temps', [PK.fuel[0] - 1, PK.row - 5, PK.fuel[1] + 4, PK.row + 5]);
            add('pkPump', 'assist', [P[0] - 12, P[1] - 13, P[0] + 12, P[1] + 13]);
            PK.sep.forEach((x, j) => add('pkSep' + j, 'assist', [x - 1, PK.row - 16, x + 1, PK.row + 16]));
            add('pkCar', 'isport', [rc[0] - 120 * rc[2], rc[1] - 100 * rc[2], rc[0] + 120 * rc[2], rc[1] + 104 * rc[2]]);       // (with its shadow)
        }
        if (L.hz >= 1) {             // HORIZON (0.15.0): the row's bars (rings layer)
            const R = HZ.row;
            R.x.forEach((x, j) => add('hzBar' + j, 'rings', [x, R.bar - R.bh - 1, x + R.w, R.bar + R.bh + 1]));
        }
        if (L.wr >= 1) {             // WHITE RING's icons (wring layer), in fractions of their dial's radius: x0, y0, x1, y1 from its middle
            const G = RG.ring, ic = (id, d, b) => add(id, 'wring', [d[0] + b[0] * d[2], d[1] + b[1] * d[2], d[0] + b[2] * d[2], d[1] + b[3] * d[2]]);
            ic('fuelPump', G[0], [-0.13, -0.47, 0.03, -0.31]);
            ic('thermometer', G[4], [-0.6, -0.17, -0.31, 0.15]);
            if (this._ringPage() === 'boost') {     // 0.9.12: boost's icons on its page of the widget (its five dots are the page dots now)
                ic('turbo', G[3], [-0.18, -0.33, -0.08, -0.23]);
                ic('boostMinus', G[3], [-0.51, 0.45, -0.44, 0.47]);
                ic('boostPlus', G[3], [0.44, 0.425, 0.51, 0.495]);
                ic('boostLine', G[3], [-0.08, 0.2, 0.08, 0.22]);
            }
            ic('rpmPlate', G[2], [-0.33, 0.26, 0.33, 0.36]);
        }
        // the info block's car between the four tyre pressures (info layer; Dec 6 2026, the one car of every look; text layers only)
        const IL = this._infoLayout(L.key), ca = IL.car, io = IL.ring, dots = this._dotsBox(L.key);
        if (ca[3] > 0) add('infoCar', 'info', [ca[0] - 43.75 * ca[2], ca[1] - 86 * ca[2], ca[0] + 43.75 * ca[2], ca[1] + 86 * ca[2]], !this.textLayers);
        if (io[3] > 0) add('infoRing', 'info', [io[0] - io[2] - 2, io[1] - io[2] - 2, io[0] + io[2] + 2, io[1] + io[2] + 2], !this.textLayers);     // the ring before now playing
        if (dots) add('pageDots', 'info', dots);                       // 0.9.4: the page dots (a moment after a BC press)
        const tripCard = L.key === 'hz' && this._hzTripCard();
        if ((this._routeCard(L.key) || tripCard) && IL.arrow) {      // 0.9.10: the route card's arrow (its widest turn) and bar (0.17.3: HORIZON's trip card's road, no bar)
            const a = IL.arrow, r = a[2] * 1.05, b = IL.bar;
            add('routeArrow', 'route', [a[0] - r, a[1] - r, a[0] + r, a[1] + r]);
            if (!tripCard) add('routeBar', 'route', [b[0], b[1] - 2, b[0] + b[2], b[1] + 2]);
        }
        // the assistants (0.9.0): the sign (its red ring) and the cruise control's symbol, wherever they may show (text layers only)
        const A = assistAt(L.key);
        if (A.sl) add('assistSign', 'assist', [A.sl[0] - A.sl[2] - 1, A.sl[1] - A.sl[2] - 1, A.sl[0] + A.sl[2] + 1, A.sl[1] + A.sl[2] + 1], !this.textLayers);
        add(A.chip ? 'assistChip' : 'assistIcon', 'assist', [A.cc[0] - A.cc[2] * 0.6 - 2, A.cc[1] - A.cc[2] * 0.6 - 2, A.cc[0] + A.cc[2] * 0.6 + 2, A.cc[1] + A.cc[2] * 0.6 + 2], !this.textLayers);
        add('assistLane', 'assist', [A.lk[0] - A.lk[2] * LK_W - 2, A.lk[1] - A.lk[2] - 2, A.lk[0] + A.lk[2] * LK_W + 2, A.lk[1] + A.lk[2] + 2], !this.textLayers);
        L._boxes = B; L._boxesFor = key;
        return B;
    }

    /** The lines the looks' own layers draw (points: x, y, the outward normal, idx), each with how far its paint reaches on either side, for the
     *  layout test: M's mside and mgauge, ID8's hexa, WHITE RING's rings and wring, ID8 SPORT's isport and isrev; in a morph both looks'. (The
     *  ribbons, shaders/dial.glsl, were drawn here until 0.9.6; no look drew them after SPORT went, Dec 7 2026.) */
    _ribbonsOf(L) {
        const out = [];
        if (L.ms > 0) out.push.apply(out, this._mRibbons());
        if (L.hx > 0) out.push.apply(out, this._hxRibbons());
        if (L.rg > 0) out.push.apply(out, this._rgRibbons(L));
        if (L.is > 0) out.push.apply(out, this._isRibbons());
        if (L.cv > 0) out.push.apply(out, this._cvRibbons());
        if (L.ln > 0) out.push.apply(out, this._lnRibbons(L.la >= 0.5 ? LNA : LN));
        if (L.hz > 0) out.push.apply(out, this._hzRibbons());
        if (L.pk > 0) out.push.apply(out, this._pkRibbons());
        return out;
    }

    /** POKER for the layout (0.18.0): each dial's bronze ring all round, its normal out, reaching in over the ticks and out over the band, the
     *  chips and their shadows. */
    _pkRibbons() {
        if (this._pkRib) return this._pkRib;
        this._pkRib = [PK.dl, PK.dr].map((c, j) => {
            const pts = [], m = 180;
            for (let i = 0; i <= m; i++) {
                const a = 2 * Math.PI * i / m, sn = Math.sin(a), cs = Math.cos(a);
                pts.push([c[0] + PK.ring * sn, c[1] - PK.ring * cs, sn, -cs, i]);
            }
            return { name: j ? 'pkRev' : 'pkSpeed', path: pts, inner: PK.ring - PK.ticks[0], outer: PK.R + 10 - PK.ring, numerals: [] };
        });
        return this._pkRib;
    }

    /** HORIZON for the layout (0.15.0): the horizon's line from the 7 to the 7, its normal up, reaching down over the ticks (to 16 px under
     *  it) and up over the beam's bright core. */
    _hzRibbons() {
        if (this._hzRib) return this._hzRib;
        const pts = [], m = Math.ceil(2 * HZ.half / 8);
        for (let i = 0; i <= m; i++) {
            const x = 960 - HZ.half + i * 2 * HZ.half / m, d = hzY(x + 0.5) - hzY(x - 0.5), l = Math.hypot(d, 1);
            pts.push([x, hzY(x), d / l, -1 / l, i]);
        }
        this._hzRib = [{ name: 'rings', path: pts, inner: 17, outer: 4, numerals: [] }];
        return this._hzRib;
    }

    /** LENS for the layout (0.11.0): each dial's outline, its normal outwards, reaching inwards over the scale's band, ticks, red end and the
     *  value's line where the scale runs (and outwards over the lit glass's glow), 3 px elsewhere; the top's notch and line round the cowl (the
     *  260's tick on it), the bottom's edge, the line of the box under the road (to BMW's strip). In the picture's px pressed as the shader.
     *  (AMBER since 0.13.0 the same: LENS's shapes, its own light.) */
    _lnRibbons(G) {
        this._lnRib = this._lnRib || {};
        if (this._lnRib[G.id]) return this._lnRib[G.id];
        const out = [], K = G.K, R = (path, inner, outer) => out.push({ name: 'shift', path: path, inner: inner, outer: outer, numerals: [] });
        const mir = (P) => P.map((p) => [1920 - p[0], p[1], -p[2], p[3], p[4]]);
        const rim = (a0, a1) => {
            const pts = [], m = Math.ceil((a1 - a0) / rad(0.5));
            for (let i = 0; i <= m; i++) {
                const rr = (x) => lnRo(x, G) - 0.6, a = mix(a0, a1, i / m), r = rr(a), dr = (rr(a + 1e-3) - rr(a - 1e-3)) / 2e-3;
                const q = [LN.c[0] - Math.cos(a) * r, lnY(LN.c[1] - Math.sin(a) * r)];
                const tx = -dr * Math.cos(a) + r * Math.sin(a), ty = (-dr * Math.sin(a) - r * Math.cos(a)) * LN.ky, l = Math.hypot(tx, ty);
                pts.push([q[0], q[1], ty / l, -tx / l, i]);
            }
            return pts;
        };
        // a line y = f(x) (picture px) from x0 to x1, its normal up (or down)
        const graph = (x0, x1, f, down) => {
            const pts = [], m = Math.ceil((x1 - x0) / 4);
            for (let i = 0; i <= m; i++) {
                const x = mix(x0, x1, i / m), y = lnY(f(x)), d = (lnY(f(x + 0.5)) - lnY(f(x - 0.5))), l = Math.hypot(d, 1);
                if (y <= 650) pts.push(down ? [x, y, -d / l, 1 / l, i] : [x, y, d / l, -1 / l, i]);
            }
            return pts;
        };
        const notch = (x) => 53.5 + G.notch[0] * sstep(G.notch[1], G.notch[1] + 145, x), ra = lnA(G.rpmU, G, true), top = rad(120.5);
        const box = (x) => G.box[0] + G.box[1] * sstep(G.box[2], G.box[3], 960 - x), bz = 4;
        const both = (P, inner, outer) => { R(P, inner, outer); R(mir(P), inner, outer); };
        // the scale's run: over the band (28 px)
        const run = (a0, a1, mir2) => R(mir2 ? mir(rim(a0, a1)) : rim(a0, a1), 28, 7);
        run(K[0], top); R(graph(589, 615, notch), 28, bz);         // the speed's scale, to the 260 on the notch
        run(G.RK[0], ra, true); R(mir(rim(ra, top)), 3, bz); R(mir(graph(589, 615, notch)), 3, bz);     // the rpm's, to the 7
        R(rim(rad(-100), K[0]), 3, 4); R(mir(rim(rad(-100), G.RK[0])), 3, 4);
        both(graph(615, 960, notch), 3, bz);
        both(graph(470, 565, () => G.bot, true), 2, 2); both(graph(660, 960, box, true), 2, 2);
        this._lnRib[G.id] = out;
        return out;
    }

    /** CURVE for the layout (0.10.0): each chevron's outer edge, its normal outwards (to the panel's edge), reaching inwards over the band (its
     *  light, ticks and the value's line) and outwards over the silver edge; the inner line, the glass's right edge (the glass is a plate: readings
     *  may sit on it), the top and bottom lines. On the right the drive box covers the band's foot: there the outer edge reaches only over its
     *  silver line and the inner line stops at the box. */
    _cvRibbons() {
        if (this._cvRib) return this._cvRib;
        // the band across: over the vertex (at the top, the widest) and under it (both lower arms are parallel)
        const out = [], yb = CV.ry[0] + CV.box - 3, bandU = (cvAt(CV.inner, CV.top) - cvAt(CV.outer, CV.top)) * CV_NU + 1, bandL = CV_BAND * CV_NL + 1, ov = CV.outer[1];
        const nrm = (v, y) => (y < v[1] ? [-CV_NU, CV_KU * CV_NU] : [-CV_NL, CV_KL * CV_NL]);
        const line = (v, y0, y1) => {
            const pts = [], m = Math.ceil((y1 - y0) / 5);
            for (let i = 0; i <= m; i++) { const y = mix(y0, y1, i / m), q = nrm(v, y); pts.push([cvAt(v, y), y, q[0], q[1], i]); }
            return pts;
        };
        const flat = (y, ny) => { const x0 = cvAt(CV.outer, y), x1 = cvAt(CV.edge, y), pts = []; for (let i = 0; i <= 40; i++) pts.push([mix(x0, x1, i / 40), y, 0, ny, i]); return pts; };
        const mir = (P) => P.map((p) => [1920 - p[0], p[1], -p[2], p[3], p[4]]);
        const R = (path, inner, outer) => out.push({ name: 'curve', path: path, inner: inner, outer: outer, numerals: [] });
        // the glass's outer edge from 48 px under the top (0.10.1: 40, the units grew with the numerals): over the cut the glass is dark, a corner
        // the scale's units sit over (the picture's km/h crosses the edge there); the cut's dark
        // line from the edge's vertex down along the upper arm, until it is 72 px (at the picture's size) off the inner line (the shader fades it
        // in from there; 0.10.1: 60 before, the larger numerals' 90 reached it)
        const ge = CV.top + 48, cy = (CV.edge[0] - CV.inner[0] + CV_KL * CV.inner[1] - CV_KU * CV.edge[1] - 72 * CV_K / CV_NL) / (CV_KL - CV_KU);
        const cut = []; for (let i = 0; i <= 20; i++) { const y = mix(CV.edge[1], cy, i / 20); cut.push([CV.edge[0] + CV_KU * (y - CV.edge[1]), y, -CV_NU, CV_KU * CV_NU, i]); }
        R(line(CV.outer, CV.top, ov), bandU, 4); R(line(CV.outer, ov, CV.bot), bandL, 4); R(line(CV.inner, CV.top, CV.bot), 3, 3); R(line(CV.edge, ge, CV.bot), 2, 2); R(cut, 2, 2);
        R(mir(line(CV.outer, CV.top, ov)), bandU, 4); R(mir(line(CV.outer, ov, yb)), bandL, 4); R(mir(line(CV.outer, yb, CV.bot)), 4, 4); R(mir(line(CV.inner, CV.top, yb)), 3, 3); R(mir(line(CV.edge, ge, CV.bot)), 2, 2); R(mir(cut), 2, 2);
        [[CV.top, -1], [CV.bot, 1]].forEach((f) => { R(flat(f[0], f[1]), 2, 2); R(mir(flat(f[0], f[1])), 2, 2); });
        this._cvRib = out;
        return out;
    }

    /** M for the layout (0.6.0; Dec 5 2026). The rev counters: a path along the band's inner edge from the top cap to the dark end (its outward
     *  normal towards the screen), reaching 3 px inwards (the edge's bright line and the housing's lip) and outwards over the band and the rim;
     *  cut in pieces of 8 px or so of height, each reaching as far as the band is wide there (narrow at the ends, wide at the bend). The corner
     *  arcs (with text layers): the rim's outer edge, reaching 12 px outwards (the glass line) and 20 inwards (to the inner line), and the line
     *  32 px inside it, reaching 14 px either way: the needle's sweep (to 45 px in) and the glow's bright part. The housing outside the rim and
     *  the wings are plates (readings may sit on them). */
    _mRibbons() {
        const key = this.textLayers ? 'text' : '';
        if (this._mRib && this._mRibFor === key) return this._mRib;
        const S = M_SIDE, pts = [], reach = [];
        for (let i = 0; i <= 88; i++) {
            const y = mix(S.top - 2, S.cut + 12, i / 88), xr = hyp(S.rim, y), xi = Math.min(hyp(S.inn, y), S.innMax);
            const sl = xi >= S.innMax ? 0 : hypSlope(S.inn, y), c = 1 / Math.sqrt(1 + sl * sl);
            pts.push([xi, y, -c, sl * c, i]);
            reach.push((xi - (xr - S.rimW / 2)) * c + 2);
        }
        const mirror = (P) => P.map((p) => [1920 - p[0], p[1], -p[2], p[3], p[4]]);
        const R = [];
        for (let i = 0; i < 88; i += 8) {
            const path = pts.slice(i, i + 9), outer = Math.max.apply(null, reach.slice(i, i + 9));
            R.push({ name: 'mside_l', path: path, inner: 3, outer: outer, numerals: [] }, { name: 'mside_r', path: mirror(path), inner: 3, outer: outer, numerals: [] });
        }
        if (this.textLayers) {
            const rim = [], ndl = [], p0 = MG.psi[0], ps = MG.psi[1] - MG.psi[0];
            for (let i = 0; i <= 60; i++) {
                const a = mgAt(mix(p0 - 0.21 * ps, p0 + 1.02 * ps, i / 60));
                rim.push([a[0], a[1], a[2], a[3], i]);
                if (i >= 12) ndl.push([a[0] - 32 * a[2], a[1] - 32 * a[3], a[2], a[3], i]);      // from the cold end (v 0) up
            }
            R.push({ name: 'mgauge_l', path: rim, inner: 20, outer: 12, numerals: [] }, { name: 'mgauge_r', path: mirror(rim), inner: 20, outer: 12, numerals: [] },
                { name: 'mgauge_l', path: ndl, inner: 14, outer: 14, numerals: [] }, { name: 'mgauge_r', path: mirror(ndl), inner: 14, outer: 14, numerals: [] });
        }
        this._mRib = R; this._mRibFor = key;
        return R;
    }

    /** ID8 for the layout (0.9.0): each chevron's edge, its normal outwards, reaching inwards over its ticks (and the light strip), outwards
     *  only the edge's line. The glass wedge is a plate (readings may sit on it). */
    _hxRibbons() {
        if (this._hxRib) return this._hxRib;
        // (0.13.0: the edge's line past the scale's ends too, HX.ext px up and down: hxAt carries on along each arm)
        const pts = [], lo = -HX.fv * HX.ext / (HX.B[1] - HX.V[1]), hi = 1 + (1 - HX.fv) * HX.ext / (HX.V[1] - HX.T[1]);
        for (let i = 0; i <= 70; i++) {
            const a = hxAt(mix(lo, hi, i / 70)), l = Math.hypot(a[2], a[3]);
            pts.push([a[0], a[1], -a[2] / l, -a[3] / l, i]);
        }
        const mirror = pts.map((p) => [1920 - p[0], p[1], -p[2], p[3], p[4]]);
        this._hxRib = [{ name: 'hexa_l', path: pts, inner: 22, outer: 3, numerals: [] }, { name: 'hexa_r', path: mirror, inner: 22, outer: 3, numerals: [] }];
        return this._hxRib;
    }

    /** ID8 SPORT for the layout (Dec 6 2026): the rev bar and the two gauges lean and end flat, so each is a row of thin leaning ribbons side by
     *  side (their normal to the right), together as wide as it paints: the bar from its outer line's glow (9 px left of it) to its red stripe
     *  (182 px right), each gauge 1 px past its edges. Thin, so their round ends stay close to the flat ends drawn. The plate's gaps too: no
     *  reading sits on one or on its line. */
    _isRibbons() {
        if (this._isRib) return this._isRib;
        const nk = 1 / Math.sqrt(1 + IS.lean * IS.lean), out = [];
        const rib = (x0, y0, y1, u0, u1) => {
            const m = Math.ceil((u1 - u0) / 12), du = (u1 - u0) / m, n = Math.ceil((y0 - y1) / 6);
            for (let k = 0; k < m; k++) {
                const pts = [], um = u0 + (k + 0.5) * du;
                for (let i = 0; i <= n; i++) { const y = mix(y0, y1, i / n); pts.push([x0 + (y0 - y) * IS.lean + um, y, nk, IS.lean * nk, i]); }
                out.push({ name: 'isrev', path: pts, inner: du / 2 * nk + 0.5, outer: du / 2 * nk + 0.5, numerals: [] });
            }
        };
        rib(IS.rev[0], IS.rev[1], IS.rev[2], -9, 182);
        IS.gauge.forEach((g) => rib(g[0], g[1], g[2], -1, IS.gw + 1));
        // the plate's two gaps with the light line right of each (isport): from 5 px left of the first to 6.3 right of it, 3.5 / 4.7 for the second;
        // each from where it enters the plate (the second is right of the plate's top right corner at the top: it enters through the right edge)
        const er = (IS.R[0] - IS.tr) / (IS.R[1] - IS.top);       // the top right edge: px right per px down
        [[IS.g1, -5, 6.3], [IS.g2, -3.5, 4.7]].forEach((g) => {
            const c = (g[1] + g[2]) / 2, r = (g[2] - g[1]) / 2, pts = [], y0 = IS.top + Math.max(0, (g[0] - IS.tr) / (IS.lean + er)), n = Math.ceil((IS.bot - y0) / 4);
            for (let i = 0; i <= n; i++) { const y = mix(y0, IS.bot, i / n); pts.push([g[0] - (y - IS.top) * IS.lean + c / nk, y, nk, IS.lean * nk, i]); }
            out.push({ name: 'isport', path: pts, inner: r, outer: r, numerals: [] });
        });
        this._isRib = out;
        return out;
    }

    /** The rings layer for the layout (0.9.0): WHITE RING's scales (FIVE DIAL's needle dials went Dec 6 2026). */
    _rgRibbons(L) { return this._wrRibbons(L); }

    /** WHITE RING for the layout (Dec 5 2026): the wring layer's scales as arcs (their middle radius and how far in and out their paint
     *  reaches: ticks, marks, the amber / red zone), the rev counter's thin circle, each face's bezel. Fractions of the radius. */
    _wrRibbons(L) {
        const out = [], G = RG.ring;
        const arc = (d, name, r, inner, outer, a0, a1) => {           // a0, a1: degrees from the top, clockwise
            const pts = [];
            for (let j = 0; j <= 70; j++) {
                const a = rad(mix(a0, a1, j / 70));
                pts.push([d[0] + d[2] * r * Math.sin(a), d[1] - d[2] * r * Math.cos(a), Math.sin(a), -Math.cos(a), j]);
            }
            out.push({ name: name, path: pts, inner: d[2] * inner, outer: d[2] * outer, numerals: [] });
        };
        arc(G[1], 'wring_speed', 0.82, 0.075, 0.14, -WR.sweep, WR.sweep);         // ticks and the red mark from 0.745, the green to 0.96
        arc(G[2], 'wring_rpm', 0.8, 0.0, 0.08, -RG_SWEEP, RG_SWEEP);              // the thin circle and its ticks to 0.88
        const z0 = Math.min(predictRedline(-100, this.cfg.ceiling).rpm, this.cfg.ceiling - WR.amber) / WR.rpmMax;     // the lowest the amber can start (a cold engine)
        arc(G[2], 'wring_zone', 0.726, 0.036, 0.036, (z0 * 2 - 1) * RG_SWEEP, RG_SWEEP);      // the amber and red end on the band's outer edge
        arc(G[0], 'wring_fuel', 0.78, 0.06, 0.06, 149, 27);      // E (bottom right) up to F (top right); ticks 0.735..0.83, the pointer 0.72..0.84
        arc(G[4], 'wring_cool', 0.78, 0.09, 0.08, -70, 70);                       // the coolant over the top; the pointer 0.69..0.86
        arc(G[4], 'wring_oil', 0.78, 0.09, 0.08, -110, -250);                     // the oil round the bottom
        if (this._ringPage() === 'boost') arc(G[3], 'wring_boost', 0.78, 0.025, 0.1, -WR.sweep, WR.sweep);      // ticks from 0.76; the dashes, the red arc and the pointer to 0.88 (0.9.12: on its page)
        G.forEach((d, i) => {
            const pts = [];
            for (let j = 0; j <= 90; j++) { const a = j / 90 * 2 * Math.PI; pts.push([d[0] + d[2] * Math.sin(a), d[1] - d[2] * Math.cos(a), Math.sin(a), -Math.cos(a), j]); }
            out.push({ name: 'rings_' + i + '_bezel', path: pts, inner: 4, outer: 3, numerals: [] });
        });
        return out;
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

}

module.exports = {
    PAGES, PAGE_GROUP, parsePages, KEY_MAX, ROUTE_KEYS, ROUTE_M, routeDraw,
    NskModel, MODES, DEFAULTS, MORPH_MS, STARTUP_MS, LAY, THEMES, INFO, INFO_SLOTS, INFO_LAYOUTS, DESIGNS,
    SCALE, SCALE_KEYS, M_KEYS, X_KEYS, A_KEYS, WR_KEYS, WR, ASSIST_AT, BOOST, M_SIDE, M_F, MFONT, sq, lt, mt, ax, LT_ADV, MT_ADV, AX_ADV, mY, CV_K, CV_A, LN, LNA, lnR, lnRo,
    LIM_PITCH, IS_PW, psOf, HZ, hzY, HZ_RC, HZ_RU, HZ_MAP, PK, PK_RC, PK_RU, PK_SPEED, pkAt, pkSpeedU,
    modeFromDrive, driveName, predictRedline, oilReadyAt, layoutText, layoutTab, layoutTemp, layoutNum, layoutSlots, numStyle, lerpTree, look, GLYPH, blendLook,
};
