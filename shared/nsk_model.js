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
 * metal plates, ticks and numerals. The looks (sport and m; COMFORT until Dec 5 2026; the own-layer ones since 0.9.0) differ in the line and a table of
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
// 0.9.0 (the owner, Dec 5 2026: "all the designs"): four more looks by hand, each drawn by a layer of its own as M is: ID8 (the curved-display
// clusters' chevrons, layer hexa), ID8 SPORT (the mode ID8M: an arrow of tiles with the car, a slanted rev bar, layer isport), WHITE RING and
// FIVE DIAL (round dials, layer rings). M is the iDrive 7 M cars' own already.
// Dec 6 2026 (the owner: "remove the 5 dial theme"): FIVE DIAL is gone; a saved choice of it shows M. The rings layer is WHITE RING's alone.
// They need the service's text layers (their numerals and readings are text): without them the mode shows M.
// Dec 5 2026 (the owner: "remove the comfort theme"): COMFORT is gone. The car's Comfort, Individual, Eco Pro and Adaptive show ID8M (the
// owner's pick; M without text layers); M (an M car's cluster) is the default, a saved choice that is gone, and the four looks without text layers.
const MODES = ['SPORT', 'M', 'ID8', 'ID8M', 'RING'];
const HOME = 'M';
const NEEDS_TEXT = ['ID8', 'ID8M', 'RING'];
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
    // SPORT since 0.4.0: MOTORSPORT's layout (the arch, the big gear, the speed bar) in harder colours: a black-red floor, electric blue, violet, red
    SPORT: { accent: '#ff1f2d', accent2: '#ffffff', accent3: '#ff5a1f', zoneA: '#1f7bff', zoneB: '#7a2cff', zoneC: '#ff1f2d', bg0: '#1a0609', bg1: '#030102', plate: '#1c0d12', plateHi: '#3a1621', ink: '#ffffff', inkDim: '#c7b3b8', label: '#b07f88', sync: 0, dim: 1 },
    // M since 0.5.0 (the owner's pick, Dec 2 2026): the M cars' own layout (F90 M5, F92 M8): black, two rev counters with a white rim and a red fill,
    // a big gear over the speed. The rim is the ribbons' plate colour (light here); the info block's cards keep a dark colour of their own (card)
    M: { accent: '#f40806', accent2: '#ffffff', accent3: '#f4a805', zoneA: '#c0211a', zoneB: '#ff3b24', zoneC: '#ff1a12', bg0: '#0b0b0e', bg1: '#000000', plate: '#3a3a40', plateHi: '#d6d7dc', card: '#1b1b20', ink: '#f8f8f8', inkDim: '#a2a5ad', label: '#8b8f97', sync: 0, dim: 1 },
    // 0.9.0. ID8: the curved display's road view: dark blue-grey glass wedges, a cool white light strip warming at its foot, a silver edge
    ID8: { accent: '#ff3b30', accent2: '#ffffff', accent3: '#ffb050', zoneA: '#eef5ff', zoneB: '#ffc27a', zoneC: '#ff3b30', bg0: '#0a0e14', bg1: '#000000', plate: '#1b2533', plateHi: '#2c3a4e', card: '#121a26', ink: '#f3f7fc', inkDim: '#a8b4c2', label: '#7d8999', sync: 0, dim: 1 },
    // ID8 SPORT (the mode ID8M; Dec 6 2026 after the owner's picture): the plate's deep blue, its light blue edges (zoneA), the red rev bar (accent); its car
    // was blue (zoneC) until the owner asked for the same car in every look (Dec 6 2026: shaders/car.glsl's grey)
    ID8M: { accent: '#ff1a1f', accent2: '#ffffff', accent3: '#ff8a1a', zoneA: '#4f9ff0', zoneB: '#ff1f2d', zoneC: '#0a70dc', bg0: '#02040a', bg1: '#000000', plate: '#02182d', plateHi: '#1f3d80', card: '#0c1430', ink: '#ffffff', inkDim: '#aab6d2', label: '#7b88a8', sync: 0, dim: 1 },
    // WHITE RING (Dec 5 2026, after the owner's detailed picture): black dials, the rev counter's white ring, white scales, pure red marks
    RING: { accent: '#f50f14', accent2: '#ffffff', accent3: '#f5ae12', zoneA: '#f0f0f2', zoneB: '#f50f14', zoneC: '#e3241b', bg0: '#0a0a0c', bg1: '#000000', plate: '#000000', plateHi: '#2c2c33', card: '#000000', ink: '#ffffff', inkDim: '#c8c8cc', label: '#8a8a91', sync: 0, dim: 1 },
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
        if (mode === 'SPORT') c.zoneA = mixC(c.zoneA, AMBIENT, sync * 0.5);
    }
    const dim = T.dim;
    ['accent', 'accent2', 'accent3', 'zoneA', 'zoneB', 'zoneC', 'ink', 'inkDim', 'label'].forEach((k) => { c[k] = scaleC(c[k], dim); });
    c.ambient = AMBIENT.slice();
    c.spot = mode === 'SPORT' ? 1.6 : mode === 'ID8' ? 0.6 : mode === 'M' || mode === 'ID8M' ? 0 : 0.25;     // M (Dec 5 2026), ID8 SPORT (Dec 6): no glow behind the speed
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
const rad = (d) => d * Math.PI / 180;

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
const flat = (k) => { const o = []; k.forEach((p) => { o.push(p[0], p[1]); }); return o; };

// MOTORSPORT's arch and speed bar; SPORT has them too (0.4.0)
const MOTOR_ARCH = () => (idx) => { const t = idx / 70; return [300 + t * 1320, 112 + MOTOR_DY + 20 * Math.sin(Math.PI * t)]; };
const MOTOR_BAR = () => polyFn([[1800, 620], [1800, 304]]);      // shortened: the top of the prototype's bar is in the right-edge lamps' place
const MOTOR_DY = 80;   // the arch of MOTORSPORT sits 80 px lower than in the prototype: its plates would be in the top cowl
// M (0.5.0, 0.6.0; redrawn Dec 5 2026 after the owner's ID7 Sport picture): two rev counters, mirror images either side of the middle, in panel
// px of the left one: the middle line of its white rim (6.1 px wide; the band's outer edge 3.06 px in from it) and the band's inner edge (its
// bright line). Each is a branch of a hyperbola, x = a + b d + c (sqrt(d^2 + r^2) - r), d = y - e: nearly straight below, bending in towards the
// middle above and never the other way, fitted to the picture within 0.6 and 0.7 px rms. The picture was scaled 1.11 into the panel and its
// height then pressed 0.935 about the top so that 8000 sits at y 118, not 82 (0.7.0, the owner: the top was too high under the hood). The band
// runs from y 612 (0 rpm) up to 118 (the scale's top, mMax) and is 43 px wide at its top, 88 at its bend (y 323) and 59 at its foot: a
// boomerang. The thousands sit evenly along the rim (M_F). The mside layer draws all of it (shaders/mside.glsl); the ribbons only carry the
// morph into M and out of it (their line is the middle of the band), fading as the mside layer comes up.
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
function mStick(mirror) {
    const pts = [];
    for (let i = 0; i <= 120; i++) {
        const y = mY(i / 120), x = (hyp(M_SIDE.rim, y) + M_SIDE.rimW + hyp(M_SIDE.inn, y)) / 2;
        pts.push(mirror ? [1920 - x, y] : [x, y]);
    }
    return polyFn(pts);
}
// The M look's text layers in the M font (shared/nsk_textfont_m.js, 0.6.0): its line height and the cap height and top of its two sets (atlas px;
// test/model.test.js checks them against the baked font). sq(): a string in the squared numerals (U+E000 + the ASCII code).
const MFONT = { line: 88, sq: { cap: 40.25, capTop: 23.75 }, tx: { cap: 38.5, capTop: 25.5 } };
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
const sq = (str) => String(str).replace(/[0-9PRNDSM-]/g, (c) => String.fromCharCode(0xE000 + c.charCodeAt(0)));
/** A text slot in the M font whose cap (of the squared set or the words) is `cap` px high with its middle at cy: x is the slot's left. */
const SLM = (key, x, cy, w, cap, align, set, tone) => {
    const m = MFONT[set], s = cap / m.cap, h = Math.round(MFONT.line * s);
    return Object.assign(SL(key, Math.round(x), Math.round(cy - (m.capTop + m.cap / 2) * s), w, h, align, 0, set === 'sq' ? 4 : 16, tone), { font: 'm' });
};
// 0.9.0: ID8 (layer hexa, shaders/hexa.glsl). The left scale (the speed) is a chevron: from its bottom point B up to the vertex V
// (towards the panel's edge) and on to its top point T, both edges at the same slant (42.5 degrees from the vertical) and the vertex at a
// numeral (3 of the 7 steps below it, so the numerals either side of it stay apart); the right scale (the rpm) is its mirror image; a
// glass wedge inside each chevron, out to `inner`. Dec 6 2026 (the owner: "small, make it as big as the screen"): 1.15 times as tall
// (y 105..605, was 141..580), the vertex 45 px nearer the panel's edge, the wedges to x 540 (the info block's cards are larger too)
const HX = { T: [412, 105], V: [150, 391], B: [346, 605], inner: 540, fv: 3 / 7 };
const HX_RECT = [140, 97, 1640, 518];
/** A point of the left chevron at a fraction f of its scale (0 at B), with the inward normal there (at the vertex: the bisector, scaled so an
 *  offset d along it is d from both edges). */
function hxAt(f) {
    const up = f > HX.fv + 1e-9, P = up ? HX.T : HX.B, V = HX.V;
    const L = Math.hypot(P[0] - V[0], P[1] - V[1]), ex = (P[0] - V[0]) / L, ey = (P[1] - V[1]) / L;
    const s = up ? (f - HX.fv) / (1 - HX.fv) * L : (1 - f / HX.fv) * L;
    if (Math.abs(f - HX.fv) < 1e-9) return [V[0], V[1], 1 / Math.abs(ey), 0];
    return [V[0] + ex * s, V[1] + ey * s, up ? -ey : ey, up ? ex : -ex];
}
const hxPath = (mirror) => { const p = []; for (let i = 0; i <= 140; i++) { const a = hxAt(i / 140); p.push(mirror ? [1920 - a[0], a[1]] : [a[0], a[1]]); } return polyFn(p); };
// WHITE RING (layer rings, shaders/rings.glsl): dials [x, y, radius, kind, role]: kind 1 a white-band dial with a needle, 3 a screen
// (kind 2, FIVE DIAL's needle dial, went with it Dec 6 2026); role speed / rpm / temps / info / tyres / fuel / boost. WHITE RING (0.9.0; Dec 5 2026 measured from the owner's
// detailed picture, scaled 1.222 into the panel): fuel, the speedometer (digits and a red mark, no needle), the rev counter with the white
// ring, boost, temperatures, each overlapping the next a little (the middle one in front, then the two medium ones); their scales are the
// wring layer's (shaders/wring.glsl). Slot 1 is always the speed, slot 2 the rpm (the shader puts slot 2 in front). The scales sweep RG_SWEEP
// degrees either side of the top, clockwise from the bottom left.
// Dec 6 2026 (the owner: "the small ones are small, make them larger"): fuel and the temperatures 1.13 times as large, the speedometer and
// boost 1.12 (was fuel [253, 518, 131], the speedometer [523, 385, 192], boost [1399, 384, 191], the temperatures [1672, 511, 129]), as large as
// they go with each dial's scale clear of the dial in front of it and nothing past y 649; every word and number in a dial grows with it (rgSlot).
const RG = {
    ring: [[156, 495, 148, 3, 'fuel'], [496, 395, 215, 3, 'speed'], [960, 380, 250, 1, 'rpm'], [1424, 395, 215, 3, 'boost'], [1764, 495, 148, 3, 'temps']],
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
const IS = {
    L: [174, 404], R: [1303, 338], top: 157, bot: 582, tl: 326, bl: 332, tr: 1197, br: 1166, lean: 0.563, g1: 906, g2: 1283, band: [259, 410],
    car: [495, 361], stripe: 772, box: [160, 601.5], dcap: 12.5,
    rev: [1161, 626, 123], scale: [606, 150], num: 215, hair: [293, 1582, 1833],
    gauge: [[1542.7, 608.8, 432.7], [1707.9, 608.8, 432.7]], gw: 22, cool: [50, 100, 160],
    // the tyres' text, from the car's middle (left side, right side; front, rear): the pressure's right end and middle, its unit 8.5 px after
    // it (its middle lower: the same baseline), the temperature's middle; the status lines and leaders are the shader's (a = |p - car - (0, 10)|)
    tyre: { pr: [-130, 180], py: [-110.6, 86.2], uy: [-106.4, 90.4], tx: [-146.7, 156.9], ty: [-68.1, 128.6] },
};
const IS_GEAR = [997, 342];                  // the gear's middle (D6) on the black band
const IS_RECT = [40, 147, 1275, 478];        // the plate (to x 1315), the drive box (from x 40), to y 625
const IR_RECT = [1140, 104, 700, 546];       // the rev bar, its lines and their glow, the gauges (to x 1840, y 650)
/** The rev bar's outer line's x at a height y. */
const isX = (y) => IS.rev[0] + (IS.rev[1] - y) * IS.lean;
/** The rev bar's scale at a fraction f (0 at the foot's 0): the outer line's x and the y there. */
const isAt = (f) => { const y = mix(IS.scale[0], IS.scale[1], f); return [isX(y), y]; };
/** The first gap's x at a height y. */
const isDiv = (y) => IS.g1 - (y - IS.top) * IS.lean;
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
const linePath = (a, b) => polyFn([a, b]);
const RG_RECT = [2, 124, 1916, 528];          // the dials with their shadow rings (to y 652; Dec 6 2026: larger)
// WHITE RING's scales (layer wring): the speedometer to 260 km/h (a numeral every 20, at 0.635 of the radius, 133 degrees either side of the top),
// the rev counter to 8000 rpm (its numerals on the white ring), boost from -2 to 2 bar (numerals at -1, 0 and 1), fuel as a share of the tank
// (the car sends litres; the G05 xDrive40i's tank holds 83 l), the coolant 70..130 and the oil 50..150 degC; amber 500 rpm before the ceiling
// (or from a lower predicted limit), red from it
const WR = { speedMax: 260, rpmMax: 8000, boost: [-2, 2], tank: 83, amber: 500, cool: [70, 130], oil: [50, 150], sweep: 133 };
const WR_RECT = [6, 126, 1908, 524];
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
/** A point on a dial at radius r and a fraction f of its scale. */
const rgAt = (d, r, f) => { const a = rad((f * 2 - 1) * RG_SWEEP); return [d[0] + r * Math.sin(a), d[1] - r * Math.cos(a)]; };
const rgPath = (d) => { const p = []; for (let i = 0; i <= 140; i++) p.push(rgAt(d, d[2] - 16, i / 140)); return polyFn(p); };
// the coolant and oil bars of each own-layer look: x of the bar's left end, y, width, the range shown (M has arcs since Dec 5 2026: MG)
const HX_BARS = [{ x: 262, y: 352, w: 262, lo: 70, hi: 130 }, { x: 262, y: 444, w: 262, lo: 50, hi: 150 }];      // Dec 6 2026: longer, and their words larger
const LOOK_BARS = {
    id8: HX_BARS,        // ID8 SPORT (Dec 6 2026): the coolant and fuel gauges of the isrev layer instead
};
const TACH_KNOTS = {
    sport: () => knotsOf(MOTOR_ARCH()),
    m: () => knotsOf(mStick(false)),
    id8: () => knotsOf(hxPath(false)), id8m: () => knotsOf(linePath([isDiv(IS.bot), IS.bot], [isDiv(IS.top), IS.top])),
    ring: () => knotsOf(rgPath(RG.ring[1])),
};
const AUX_KNOTS = {
    sport: () => knotsOf(MOTOR_BAR()),
    m: () => knotsOf(mStick(true)),
    id8: () => knotsOf(hxPath(true)), id8m: () => knotsOf(linePath([isAt(0)[0] + 90, isAt(0)[1]], [isAt(1)[0] + 90, isAt(1)[1]])),      // ID8 SPORT: the first gap, the rev bar's middle
    ring: () => knotsOf(rgPath(RG.ring[3])),
};

const STYLE_KEYS = ['w', 'fillF', 'gap', 'slant', 'unlit', 'chan', 'tick', 'tickLen', 'num', 'numSize', 'numOff', 'band', 'taper', 'bandOut', 'lit',
    'halo', 'glow', 'plates', 'rim'];      // the last four come from the design (DESIGNS), not from the tables below
const sk = (o) => STYLE_KEYS.map((k) => (o[k] === undefined ? 0 : o[k]));
// 0.9.0: the own-layer looks' ribbons only carry a mode change (they fade as the look's layer comes up): a thin white scale, ticks inside, no
// numerals (COMFORT's scale, Dec 5 2026 gone as a look)
const THIN = sk({ band: 0, bandOut: 1, numOff: -46, taper: 0, w: 7, fillF: 1, gap: 0, slant: 0, unlit: 0.32, chan: 0, tick: 0.85, tickLen: 13, num: 0, numSize: 26, lit: 1 });
const TACH_STYLE = {
    sport: sk({ band: 0.85, bandOut: 0.3, numOff: -50, taper: 0, w: 48, fillF: 1, gap: 0.2, slant: 11, unlit: 0.18, chan: 0.6, tick: 0, tickLen: 0, num: 0.95, numSize: 24, lit: 1.1 }),   // MOTORSPORT's arch, a little heavier
    // M: a dark channel in a light rim, thick outside and thin inside as on the M8 (the plates, kept narrow), lit red from 0 to the rpm, short ticks inside; numerals: text layers
    m: sk({ band: 0.1, bandOut: 0.8, numOff: 0, taper: 0, w: 54, fillF: 1, gap: 0, slant: 0, unlit: 0.05, chan: 1, tick: 0.85, tickLen: 9, num: 0, numSize: 30, lit: 1 }),
};
['id8', 'id8m', 'ring'].forEach((k) => { TACH_STYLE[k] = THIN; });
const AUX_STYLE = {
    sport: sk({ band: 0.85, bandOut: 0.5, numOff: -42, taper: 0, w: 38, fillF: 1, gap: 0.2, slant: 0, unlit: 0.18, chan: 0.6, tick: 0, tickLen: 0, num: 0, numSize: 20, lit: 1.1 }),   // MOTORSPORT's speed bar
    m: sk({ band: 0.1, bandOut: 0.8, numOff: 0, taper: 0, w: 54, fillF: 1, gap: 0, slant: 0, unlit: 0.05, chan: 1, tick: 0.85, tickLen: 9, num: 0, numSize: 30, lit: 1 }),   // the second rev counter
};
['id8', 'id8m', 'ring'].forEach((k) => { AUX_STYLE[k] = THIN; });
// colour-zone boundaries of the tach as a fraction of the red-zone start: A to B, B to C
const ZONES = { sport: [0.5, 0.84], m: [0.8, 0.97], id8: [0.8, 0.97], id8m: [0.8, 0.97], ring: [0.8, 0.97] };
// stagger of the morph along the line, per destination mode (the prototype's PERSONALITY; the duration is MORPH_MS for all)
const STAGGER = { SPORT: 0.35, M: 0.5, ID8: 0.5, ID8M: 0.4, RING: 0.55 };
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
    // SPORT (0.4.0): MOTORSPORT's layout (no tray: the arch runs where it would be)
    SPORT: {
        speed: { x: 960, y: 347, h: 130, wg: 500, wd: 66 }, shelf: { a: 1 }, tray: { y: 148, a: 0 }, shift: { x: 960, y: 150, w: 340, h: 14, a: 0, n: 12, line: 0 },   // no tray: the arch runs where it would be
        gear: { x: 330, y: 478, h: 200, wg: 500, wd: 66, a: 1 }, sel: { x: 466, y: 414, h: 22, a: 1 }, rpm: { x: 330, y: 276, h: 40, a: 1 }, chev: { x: 466, y: 478, s: 34, a: 1 },
        cool: { x: ROWS.x, y: ROWS.cool + 34, h: ROWS.h, a: 1 }, oil: { x: ROWS.x, y: ROWS.oil + 34, h: ROWS.h, a: 1 }, lim: { x: 330, y: 616, h: 13 }, unit: { x: 960, y: 446, a: 0 },   // 34 px lower: clear of the arch numerals; the unit (on the shelf) where it is, so a look gliding here keeps it in between
    },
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
    // ID8: the speed big in the middle, the gear in the right wedge with the LIMIT chip under it, the temperatures in the left wedge
    ID8: {
        speed: { x: 960, y: 292, h: 120, wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: 1490, y: 390, h: 124, wg: 540, wd: 90, a: 1 }, sel: { x: 1580, y: 330, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: 262, y: 330, h: ROWS.h, a: 1 }, oil: { x: 262, y: 420, h: ROWS.h, a: 1 }, lim: { x: 1490, y: 494, h: 13 }, unit: { x: 960, y: 384, a: 1 },
    },
    // ID8 SPORT (the look ID8M; Dec 6 2026 after the owner's picture): the gear (D6) on the plate's black band, the speed under it (its right end fixed) with km/h on its
    // right (NO DATA under it, left of the second gap), the LIMIT chip under the plate's middle; the shaders' temperature rows (hidden: the gauges stand in) by the gauges
    ID8M: {
        speed: { x: 1005, y: 468, h: 52, wg: 560, wd: 86 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: 997, y: 342, h: 100, wg: 560, wd: 94, a: 1 }, sel: { x: 1110, y: 300, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: 1420, y: 470, h: ROWS.h, a: 1 }, oil: { x: 1420, y: 540, h: ROWS.h, a: 1 }, lim: { x: 900, y: 606, h: 13 }, unit: { x: 985, y: 512, a: 1 },
    },
    // WHITE RING: the speed big in the speedometer's middle (Dec 6 2026: the owner took the speed limit sign out of it), the gear in the rev
    // counter's black middle over the x1000 r/min plate, the temperatures in the right dial; the LIMIT chip in the speedometer's foot (the rev
    // counter's is white), under the cruise and lane marks. In fractions of each dial's radius (rgAtF), as its text layers (Dec 6 2026)
    RING: {
        speed: { x: rgAtF(1, 0, 0)[0], y: rgAtF(1, 0, 0)[1], h: 0.22 * RG.ring[1][2], wg: 540, wd: 90 }, shelf: { a: 0 }, tray: { y: 190, a: 0 }, shift: { x: 960, y: 150, w: 300, h: 3, a: 0, n: 1, line: 1 },
        gear: { x: 960, y: 424, h: 18, wg: 540, wd: 90, a: 1 }, sel: { x: 1020, y: 430, h: 22, a: 0 }, rpm: { x: 960, y: 500, h: 26, a: 0 }, chev: { x: 960, y: 520, s: 26, a: 0 },
        cool: { x: rgAtF(4, -0.093, -0.085)[0], y: rgAtF(4, -0.093, -0.085)[1], h: 0.124 * RG.ring[4][2], a: 1 }, oil: { x: rgAtF(4, -0.093, 0.178)[0], y: rgAtF(4, -0.093, 0.178)[1], h: 0.124 * RG.ring[4][2], a: 1 },
        lim: { x: rgAtF(1, 0, 0.6406)[0], y: rgAtF(1, 0, 0.6406)[1], h: 13 }, unit: { x: rgAtF(1, 0, 0.218)[0], y: rgAtF(1, 0, 0.218)[1], a: 1 },
    },
};
// The info block (0.3.0): what BMW's own media / trip widget showed (the KOMBI takes that widget off screen while the panel is up,
// so no window can show it). Three columns under the speed, the same place in every mode, clear of every ribbon and of BMW's bottom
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
/**
 * The info block's layouts. Every layout has the same twelve text layers (the keys), so a change of design only moves them. Each: the
 * text layers (rectangle in panel px, alignment, letter spacing px, the most glyphs, which colour of the palette), the cards of the
 * plates layer (x, y, w, h; h 0: none), the car (its middle x, y, scale, alpha; shaders/car.glsl, every look's car since Dec 6 2026), the ring (x, y, r, alpha), a hairline (x, y, w, alpha),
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
            SL('tFL', ic(1) + 4, 512, 84, 46, 'right', 0, 8, 'ink'), SL('tFR', ic(1) + 140, 512, 84, 46, 'left', 0, 8, 'ink'),       // Dec 6 2026: 10 px apart
            SL('tRL', ic(1) + 4, 568, 84, 46, 'right', 0, 8, 'ink'), SL('tRR', ic(1) + 140, 568, 84, 46, 'left', 0, 8, 'ink'),       // more for the car
            SL('lbl2', ic(2) + 18, 480, 192, 22, 'left', 3, 24, 'label'), SL('ln2a', ic(2) + 16, 512, 198, 40, 'left', 0, 64, 'ink'),
            SL('ln2b', ic(2) + 18, 566, 196, 30, 'left', 0, 64, 'inkDim'),
        ],
        cards: [[ic(0), INFO.y + 4, INFO.col, INFO.plateH], [ic(1), INFO.y + 4, INFO.col, INFO.plateH], [ic(2), INFO.y + 4, INFO.col, INFO.plateH]],
        car: [ic(1) + 114, INFO.y + 95, 0.4, 1], ring: [0, 0, 1, 0], line: [0, 0, 1, 0],         // Dec 6 2026: every look's car (shaders/car.glsl) at 0.4
        rect: [INFO.x - 4, INFO.y - 4, INFO.w + 8, INFO.h + 8],
        dots: [960, 641],                     // 0.9.4: the page dots' middle (under the cards), shown a moment after a BC press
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
        car: [797, 562, 0.4, 1], ring: [1010, 564, 22, 1], line: [1440, 380, 160, 0.35],
        rect: [644, 202, 1004, 438], dots: [960, 641],
        // the bowl's widget (lbl0, val0, unit0, sub0 and the hairline) moves down where a look's ribbon runs low over the bowl
        bowlDy: { sport: 84, m: 0 }, bowlDx: {},
        bowlKeys: ['lbl0', 'val0', 'unit0', 'sub0'],
    },
    // side (M; Dec 5 2026, after the ID7 Sport picture): the tyres in the left wing round the car seen from above (the mgauge layer draws it), the
    // pressures over their lines (the temperatures under them are wr0..wr3), TYRES where the picture has the tyre lamp (no lamp of ours), the
    // pressure's unit and the temperature's beside it; the average consumption and the average speed over their bars (mgauge) in the right wing.
    // No range, no now playing (BMW's bottom strip shows the range); ln2b is not used. No plates, no car outline.
    side: {
        slots: [
            SLJ('lbl0', 1576, 262, 170, 13.5, 'left', 'label'), SLJ('val0', 1660, 258, 120, 21.8, 'right', 'ink'),
            SLJ('unit0', 369, 219, 80, 18, 'left', 'label'), SLJ('sub0', 369, 250.5, 80, 19.5, 'left', 'label'),
            SLJ('lbl1', 268, 230.5, 100, 12, 'right', 'label'),
            SLJ('tFL', 194, 302.4, 90, 21.9, 'right', 'ink'), SLJ('tFR', 441, 302.4, 90, 21.9, 'left', 'ink'),
            SLJ('tRL', 194, 392.9, 90, 21.9, 'right', 'ink'), SLJ('tRR', 441, 392.9, 90, 21.9, 'left', 'ink'),
            SLJ('lbl2', 1584, 382, 170, 13.5, 'left', 'label'), SLJ('ln2a', 1668, 377.3, 120, 21.8, 'right', 'ink'),
            SLJ('ln2b', 1620, 560, 40, 10, 'left', 'inkDim'),
        ],
        cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
        car: [0, 0, 1, 0], ring: [0, 0, 1, 0], line: [0, 0, 1, 0],
        rect: [0, 0, 1, 1], dots: [1611, 238],          // 0.9.4: the right wing's page dots, over its first row
    },
    // 0.9.0 WHITE RING (Dec 5 2026, after the owner's detailed picture): no range, tyres or now playing; the twelve keys carry the dials' own
    // words in Jost (info(): fuel's share and its E / F, boost's -1.0 / 0 / 1.0 and PRESS BAR, the coolant's C / H, x1000 r/min on the rev
    // counter's plate), shown whatever the info block's setting; unit0 and sub0 stay empty. No plates, no car outline.
    // Dec 6 2026: in fractions of each dial's radius (rgSlot), so they grow with the dials
    ring: {
        slots: [
            rgSlot('lbl0', 2, 0, 0.31, 0.52, 0.034, 'ink', 'j'), rgSlot('val0', 0, -0.0763, 0, 1.145, 0.2519, 'ink', 'j'),
            rgSlot('unit0', 0, -0.0763, 0.3511, 0.763, 0.0763, 'ink', 'j'), rgSlot('sub0', 0, -0.0763, 0.5038, 0.763, 0.0763, 'ink', 'j'),
            rgSlot('lbl1', 0, 0.2672, 0.542, 0.229, 0.0916, 'ink', 'j'),
            rgSlot('tFL', 3, -0.555, -0.2251, 0.314, 0.0628, 'ink', 'j'), rgSlot('tFR', 3, 0, -0.6021, 0.209, 0.0628, 'ink', 'j'),
            rgSlot('tRL', 3, 0.555, -0.2251, 0.314, 0.0628, 'ink', 'j'), rgSlot('tRR', 0, 0.2824, -0.5267, 0.229, 0.0916, 'ink', 'j'),
            rgSlot('lbl2', 3, 0, 0.3508, 0.681, 0.0471, 'ink', 'j'), rgSlot('ln2a', 4, 0.3837, -0.4264, 0.2326, 0.1085, 'ink', 'j'),
            rgSlot('ln2b', 4, -0.3837, -0.4264, 0.2326, 0.1085, 'ink', 'j'),
        ],
        cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
        car: [0, 0, 1, 0], ring: [0, 0, 1, 0], line: [0, 0, 1, 0],
        rect: [0, 0, 1, 1], dots: rgAtF(0, 0, 0.835),       // 0.9.4: the left dial's page dots, at its foot
    },
};
// ID8 SPORT (Dec 6 2026, after the owner's picture): only the tyres, round the car: each pressure (Jost, its right end fixed), its unit after it
// on the same baseline (lbl0 front left, unit0 front right, sub0 rear left, lbl2 rear right); their temperatures are wr0..wr3 (IS_WR). The other
// keys are empty (no range, no trip, no now playing in this look). The most glyphs per key as the bottom layout's: a text layer keeps the
// count it was made with, whichever look that was.
const isTyreSlots = () => {
    const T = IS.tyre, c = IS.car, capP = 21, capU = 14;
    const out = [];
    ['tFL', 'tFR', 'tRL', 'tRR'].forEach((key, j) => {
        const x = c[0] + T.pr[j % 2], y = c[1] + T.py[j >> 1];
        out.push(Object.assign(SLJ(key, x - 45, y, 90, capP, 'right', 'ink'), { max: 8 }));
        const uk = ['lbl0', 'unit0', 'sub0', 'lbl2'][j];
        out.push(Object.assign(SLJ(uk, x + 8.5 + 30, y + (capP - capU) / 2, 60, capU, 'left', 'inkDim'), { max: uk === 'sub0' ? 40 : uk === 'unit0' ? 16 : 24 }));
    });
    const park = (key, max) => SL(key, 40, 160, 20, 20, 'left', 0, max, 'ink');       // empty in this look
    const all = out.concat([park('val0', 16), park('lbl1', 24), park('ln2a', 64), park('ln2b', 64)]);
    return INFO_LAYOUTS.bottom.slots.map((x) => all.filter((y) => y.key === x.key)[0]);          // in the info block's own order, as every look
};
INFO_LAYOUTS.isport = {
    slots: isTyreSlots(),
    cards: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    car: [IS.car[0], IS.car[1], 1, 0], ring: [0, 0, 1, 0], line: [0, 0, 1, 0],
    rect: [0, 0, 1, 1], dots: [IS.car[0], 552],      // 0.9.4: the page dots under the tyres
};
/** An info layout s times as large round (cx, cy): its text layers (places, sizes, letter spacing), cards, car, ring, hairline, rectangle. */
function scaleInfo(IL, s, cx, cy) {
    const px = (x) => cx + (x - cx) * s, py = (y) => cy + (y - cy) * s;
    const box = (r) => (r[3] > 1 ? [px(r[0]), py(r[1]), r[2] * s, r[3] * s] : r.slice());
    const pt = (a, k) => [px(a[0]), py(a[1]), a[2] * k, a[3]];
    return Object.assign({}, IL, {
        slots: IL.slots.map((sl) => Object.assign({}, sl, { x: Math.round(px(sl.x)), y: Math.round(py(sl.y)), w: Math.round(sl.w * s), h: Math.round(sl.h * s), spacing: sl.spacing * s })),
        cards: IL.cards.map(box), car: pt(IL.car, s), ring: pt(IL.ring, s), line: pt(IL.line, s), rect: box(IL.rect), dots: [px(IL.dots[0]), py(IL.dots[1])],
    });
}
// ID8 (Dec 6 2026, as big as the screen allows): the bottom layout 1.15 times as large, its foot where it was
INFO_LAYOUTS.id8 = scaleInfo(INFO_LAYOUTS.bottom, 1.15, 960, 640);

// 0.9.4, the BC button's pages (the owner, Dec 6 2026: "the widgets should change when BC is pressed"; the music added to every list; White
// Ring's left dial holds them, the fuel among them). A short press of BC (shared/nsk_bc.js) turns the widget of the look shown to its next page:
//   info  SPORT and ID8's info block: range, tyres and now playing (as before) / the trip / the tyres with their temperatures / now playing / nothing
//   m     M's right wing: the averages over their bars (as before) / the trip / now playing (the left wing's tyres stay)
//   id8m  ID8 SPORT's plate left of the first gap: the tyres round the car (as before) / the trip / the range / now playing
//   ring  WHITE RING's left dial: fuel (as before) / the range / the trip / the tyres round the car / now playing
// The pages share the twelve text layers of the info block (64 of 64 layers: nothing new): a page moves them and sets their strings, and the
// info layer draws its cards, the car, the ring before now playing and, for a moment after a press, the page dots. Each look keeps its own
// page; they are kept in the settings (bcPage), not the Show state. Without the info block or the text layers each widget keeps its first page.
const PAGES = {
    info: ['main', 'trip', 'tyres', 'media', 'off'],
    m: ['avg', 'trip', 'media'],
    id8m: ['tyres', 'trip', 'range', 'media'],
    ring: ['fuel', 'range', 'trip', 'tyres', 'media'],
};
const PAGE_GROUP = { sport: 'info', id8: 'info', m: 'm', id8m: 'id8m', ring: 'ring' };
const DOTS = { gap: 12, ms: 2600, fade: 400 };          // the page dots: px apart; shown this long after a press, then fading out
/** The pages saved in the settings ('info:trip m:avg ...') -> { group: page }; anything unknown is the group's first page. */
function parsePages(text) {
    const o = {};
    Object.keys(PAGES).forEach((g) => { o[g] = PAGES[g][0]; });
    String(text || '').split(/[\s,]+/).forEach((x) => { const m = /^(\w+):(\w+)$/.exec(x); if (m && PAGES[m[1]] && PAGES[m[1]].indexOf(m[2]) >= 0) o[m[1]] = m[2]; });
    return o;
}
// the most glyphs each info text layer holds, the same in every look and page: a text layer keeps the count it was made with, whichever look
// was shown at Show (before 0.9.4 a Show in M made now playing's lines 16 glyphs long in SPORT)
const KEY_MAX = { lbl0: 24, val0: 16, unit0: 16, sub0: 40, lbl1: 24, tFL: 8, tFR: 8, tRL: 8, tRR: 8, lbl2: 24, ln2a: 64, ln2b: 64 };
/** A page of a widget: its base layout with these text layers moved (by key) and these cards, car, ring, hairline, rectangle. */
const onPage = (base, o) => Object.assign({}, base, o, { slots: base.slots.map((sl) => (o.slots || []).filter((x) => x.key === sl.key)[0] || sl) });
const NO_CARD = [0, 0, 0, 0];
const WIDE = [INFO.x, INFO.y + 4, INFO.w, INFO.plateH];          // one card the width of the block
// the trip page's four columns (the trip, its time, the average speed, the average consumption): their left x and width
const TRIP_COLS = [[600, 172], [772, 156], [928, 172], [1100, 220]];
const INFO_PAGES = {
    trip: onPage(INFO_LAYOUTS.bottom, {
        slots: [].concat(
            ['lbl0', 'lbl1', 'lbl2', 'sub0'].map((k, j) => SL(k, TRIP_COLS[j][0] + 18, 480, TRIP_COLS[j][1] - 22, 22, 'left', 3, 24, 'label')),
            ['tFL', 'tFR', 'tRL', 'tRR'].map((k, j) => SLJ(k, TRIP_COLS[j][0] + 16 + (TRIP_COLS[j][1] - 22) / 2, 540, TRIP_COLS[j][1] - 22, 28, 'left', 'ink')),
            ['val0', 'unit0', 'ln2a', 'ln2b'].map((k, j) => SLJ(k, TRIP_COLS[j][0] + 18 + (TRIP_COLS[j][1] - 22) / 2, 596, TRIP_COLS[j][1] - 22, 13, 'left', 'inkDim'))),
        cards: [WIDE, NO_CARD, NO_CARD], car: [0, 0, 1, 0],
    }),
    // the tyres round a larger car: each pressure beside it, its temperature outside it (on the pressure's baseline)
    tyres: onPage(INFO_LAYOUTS.bottom, {
        slots: [SL('lbl1', 618, 480, 300, 22, 'left', 3, 24, 'label'),
            SLJ('tFL', 856, 536, 100, 25, 'right', 'ink'), SLJ('tRL', 856, 596, 100, 25, 'right', 'ink'),
            SLJ('tFR', 1064, 536, 100, 25, 'left', 'ink'), SLJ('tRR', 1064, 596, 100, 25, 'left', 'ink'),
            SLJ('val0', 734, 540.5, 110, 16, 'right', 'inkDim'), SLJ('ln2a', 734, 600.5, 110, 16, 'right', 'inkDim'),
            SLJ('unit0', 1186, 540.5, 110, 16, 'left', 'inkDim'), SLJ('ln2b', 1186, 600.5, 110, 16, 'left', 'inkDim')],
        cards: [WIDE, NO_CARD, NO_CARD], car: [960, 566, 0.72, 1],
    }),
    // now playing across the block, after the ring
    media: onPage(INFO_LAYOUTS.bottom, {
        slots: [SL('lbl2', 618, 480, 300, 22, 'left', 3, 24, 'label'),
            SLJ('ln2a', 1000, 542, 600, 24, 'left', 'ink'), SLJ('ln2b', 1000, 594, 600, 16.5, 'left', 'inkDim')],
        cards: [WIDE, NO_CARD, NO_CARD], car: [0, 0, 1, 0], ring: [650, 566, 26, 1],
    }),
    // nothing: the dots alone, for a moment
    off: onPage(INFO_LAYOUTS.bottom, { cards: [NO_CARD, NO_CARD, NO_CARD], car: [0, 0, 1, 0], rect: [0, 0, 1, 1] }),
};
const INFO_PAGES_ID8 = {};
Object.keys(INFO_PAGES).forEach((k) => { INFO_PAGES_ID8[k] = scaleInfo(INFO_PAGES[k], 1.15, 960, 640); });
// M's right wing (its bars hidden off the averages): the trip, its time under it; now playing
const M_PAGES = {
    trip: onPage(INFO_LAYOUTS.side, {
        slots: [SLJ('val0', 1611, 304, 240, 30, 'left', 'ink'), SLJ('lbl2', 1576, 368, 170, 13.5, 'left', 'label'), SLJ('ln2a', 1611, 410, 240, 30, 'left', 'ink')],
    }),
    media: onPage(INFO_LAYOUTS.side, { slots: [SLJ('ln2a', 1611, 304, 240, 24, 'left', 'ink'), SLJ('ln2b', 1611, 346, 240, 16.5, 'left', 'inkDim')] }),
};
// ID8 SPORT's plate (the car and its tyres' lines hidden off the tyres): round the car's place, in the dotted rings
const isC = (key, y, w, cap, tone) => SLJ(key, IS.car[0], y, w, cap, 'center', tone);
const IS_PAGES = {
    trip: onPage(INFO_LAYOUTS.isport, { slots: [isC('lbl1', 272, 300, 15, 'label'), isC('val0', 322, 380, 42, 'ink'), isC('ln2a', 390, 440, 19, 'ink'), isC('ln2b', 430, 440, 19, 'inkDim')] }),
    range: onPage(INFO_LAYOUTS.isport, { slots: [isC('lbl1', 282, 300, 15, 'label'), isC('val0', 340, 400, 52, 'ink'), isC('ln2a', 412, 440, 19, 'inkDim')] }),
    media: onPage(INFO_LAYOUTS.isport, { slots: [isC('lbl1', 292, 300, 15, 'label'), isC('ln2a', 342, 440, 28, 'ink'), isC('ln2b', 392, 440, 19, 'inkDim')] }),
};
// WHITE RING's left dial (its fuel scale and pump hidden off the fuel): its five words, in fractions of its radius
const rg0 = (key, fx, fy, fw, fc, tone) => rgSlot(key, 0, fx, fy, fw, fc, tone, 'j');
const RING_PAGES = {
    range: onPage(INFO_LAYOUTS.ring, { slots: [rg0('unit0', 0, -0.36, 0.7, 0.068, 'label'), rg0('val0', 0, -0.04, 1.2, 0.26, 'ink'), rg0('sub0', 0, 0.27, 0.7, 0.085, 'ink')] }),
    trip: onPage(INFO_LAYOUTS.ring, { slots: [rg0('unit0', 0, -0.46, 0.7, 0.064, 'label'), rg0('val0', 0, -0.19, 1.3, 0.17, 'ink'),
        rg0('sub0', 0, 0.1, 1.46, 0.074, 'ink'), rg0('lbl1', 0, 0.3, 1.3, 0.074, 'inkDim')] }),
    tyres: onPage(INFO_LAYOUTS.ring, {
        slots: [rg0('unit0', 0, -0.53, 0.9, 0.064, 'label'), rg0('val0', -0.43, -0.13, 0.4, 0.11, 'ink'), rg0('lbl1', 0.43, -0.13, 0.4, 0.11, 'ink'),
            rg0('sub0', -0.43, 0.3, 0.4, 0.11, 'ink'), rg0('tRR', 0.43, 0.3, 0.4, 0.11, 'ink')],
        car: rgAtF(0, 0, 0.085).concat([0.6, 1]), rect: [RG.ring[0][0] - 44, RG.ring[0][1] - 62, 88, 140],
    }),
    media: onPage(INFO_LAYOUTS.ring, {
        slots: [rg0('unit0', 0, -0.37, 1.0, 0.064, 'label'), rg0('sub0', 0, -0.08, 1.46, 0.11, 'ink'), rg0('lbl1', 0, 0.18, 1.3, 0.08, 'inkDim')],
        ring: rgAtF(0, 0, 0.47).concat([15, 1]), rect: [RG.ring[0][0] - 22, RG.ring[0][1] + 0.47 * RG.ring[0][2] - 22, 44, 44],
    }),
};
const PAGE_LAYOUTS = { m: M_PAGES, id8m: IS_PAGES, ring: RING_PAGES };
// a look that has an info layout of its own, whatever the design (0.9.0: the own-layer looks keep their places in every design)
const LOOK_INFO = { m: 'side', id8: 'id8', id8m: 'isport', ring: 'ring' };
const INFO_SLOTS = INFO_LAYOUTS.bottom.slots;
const INFO_KEYS = INFO_SLOTS.map((sl) => sl.key);
// the scales' numerals as text layers (M and the own-layer looks; COMFORT's until Dec 5 2026): the speedometer's (keys sn0..sn7: 0, 40 ... 280 km/h,
// speedMax / 7 apart) and the rev counter's (keys rn0..rn7: 0..7; those at or past the ceiling in the accent). Their places along a ribbon (SPORT,
// where they are not shown) or the look's own (M: _mScaleSlots, the own-layer looks: _ownScaleSlots)
const SCALE = { n: 8, off: 52, w: 76, h: 38 };
// per look: how far in from the scale's centre line (off), the text layer's size (w, h; the numeral's size follows h), and whether every
// thousand gets a numeral (odd) or, as on the M cars' rev counters, only the even ones and the last (M: 0 2 4 6 7); sport: every other look's
const SCALE_LOOK = { sport: { off: 60, w: 66, h: 34, odd: true }, m: { off: 74, w: 76, h: 72, odd: false } };
// 0.9.0, the own-layer looks' numerals: how far from the scale's line (+ inwards; ID8 SPORT: right of the rev bar's ticks), the cap height, the slot width, the set
// (squared numerals or the plain ones); WHITE RING's places are wrSlots()'s
const OWN_SCALE = {
    id8: { off: -46, cap: 25, w: 90, set: 'tx' }, id8m: { cap: 22, w: 44, set: 'sq', bar: 1 },     // ID8: outside the chevrons (inside, the vertex packs them); ID8 SPORT: right of the rev bar (isNums), the gauges' labels
    ring: { set: 'tx' },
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
// M's wr keys (Dec 5 2026): the tyres' temperatures under their pressures' lines (front left, front right, rear left, rear right) and the corner
// arcs' words; wr6 is not used
const M_WR = [
    SLM('wr0', 178, 340.9, 60, 21.8, 'right', 'tx', 'ink'), SLM('wr1', 406, 340.9, 60, 21.8, 'left', 'tx', 'ink'),
    SLM('wr2', 178, 431.8, 60, 21.8, 'right', 'tx', 'ink'), SLM('wr3', 406, 431.8, 60, 21.8, 'left', 'tx', 'ink'),
    SLM('wr4', 63, 463, 100, 11, 'center', 'tx', 'label'), SLM('wr5', 1757, 463, 100, 11, 'center', 'tx', 'label'),
    SLM('wr6', 1500, 560, 40, 10, 'left', 'tx', 'ink'),
];
// ID8 SPORT's wr keys (Dec 6 2026): the tyres' temperatures under their pressures (front left, front right, rear left, rear right); wr4..wr6 empty
const IS_WR = [0, 1, 2, 3].map((j) => SLM('wr' + j, IS.car[0] + IS.tyre.tx[j % 2] - 45, IS.car[1] + IS.tyre.ty[j >> 1], 90, 15, 'center', 'tx', 'ink'))
    .concat([4, 5, 6].map((j) => SLM('wr' + j, 40, 180, 20, 10, 'left', 'tx', 'ink')));
const M_KEYS = M_SLOTS.map((sl) => sl.key);
// 0.9.0: the same keys in the own-layer looks (their numerals: tx plain, sq squared). The temperature rows: the word left, the value right, over
// the look's bars (LOOK_BARS).
const tempSlots = (b, cap) => [
    SLM('mCoolL', b[0].x, b[0].y - 9 - cap, 150, cap, 'left', 'tx', 'label'), SLM('mCoolV', b[0].x + b[0].w - 140, b[0].y - 11 - cap, 140, cap + 5, 'right', 'tx', 'ink'),
    SLM('mOilL', b[1].x, b[1].y - 9 - cap, 150, cap, 'left', 'tx', 'label'), SLM('mOilV', b[1].x + b[1].w - 140, b[1].y - 11 - cap, 140, cap + 5, 'right', 'tx', 'ink'),
];
const OWN_SLOTS = {
    // ID8 (Dec 6 2026, as big as the screen allows): the gear and the speed about a quarter larger, the temperatures' words a fifth
    id8: [SLM('mGear', 1390, 390, 200, 90, 'center', 'tx', 'ink'), SLM('mSpeed', 720, 292, 480, 116, 'center', 'tx', 'ink'),
        SLM('mUnit', 900, 384, 120, 20, 'center', 'tx', 'inkDim')].concat(tempSlots(LOOK_BARS.id8, 18)),
    // ID8 SPORT (Dec 6 2026): D6 on the plate's black band, the speed under it, km/h on its right (both clear of the second gap and its line);
    // the temperatures' keys are empty (the gauges)
    id8m: [SLM('mGear', IS_GEAR[0] - 170, IS_GEAR[1], 340, 100, 'center', 'sq', 'ink'), Object.assign(SLM('mSpeed', 784, 468, 300, 52, 'right', 'sq', 'ink'), { spacing: 8 }),
        SLM('mUnit', 1118, 477, 90, 16, 'left', 'tx', 'inkDim')].concat(['mCoolL', 'mCoolV', 'mOilL', 'mOilV'].map((k) => SLM(k, 40, 180, 20, 10, 'left', 'tx', 'label'))),
    // WHITE RING: D5 over the plate, the speed in the speedometer's middle with km/h under it (Dec 6 2026: the sign went, the speed a tenth
    // larger), the coolant over the oil right of the thermometer (no words); in fractions of each dial's radius
    ring: [rgSlot('mGear', 2, 0, 0.176, 0.48, 0.072, 'ink'), rgSlot('mSpeed', 1, 0, 0, 0.95, 0.22, 'ink'),
        rgSlot('mUnit', 1, 0, 0.218, 0.625, 0.047, 'ink'),
        rgSlot('mCoolL', 4, 0.2946, -0.3178, 0.93, 0.0698, 'label'), rgSlot('mCoolV', 4, 0.2946, -0.0853, 0.961, 0.124, 'ink'),
        rgSlot('mOilL', 4, 0.2946, 0.4574, 0.93, 0.0698, 'label'), rgSlot('mOilV', 4, 0.2946, 0.1783, 0.961, 0.124, 'ink')],
};
const mSlots = (key) => OWN_SLOTS[key] || M_SLOTS;
// 0.7.0: on every look the car's own drive mode (as the car names it, with the gearbox's sport / manual programme: 'SPORT PLUS · S'), where the
// look has room for it; on SPORT the boost bar's word and value beside its foot. The same keys in every look (their places differ).
// 0.8.0: the warm-up / turbo cool-down line (wrm) under the LIMIT chip
const X_AT = {
    sport: { drv: [330, 352], wrm: [330, 634] },                // between the rpm number and the big gear; the line at the foot, under the chip
    m: { drv: [960, 182.4], dcap: 18, dtone: 'ink', wrm: [1616, 500], m: 1 },     // where the picture has the car's badge (no badge of ours); the line under the LIMIT chip
    id8: { drv: [960, 180], dcap: 18, wrm: [960, 425], wcap: 15 },        // 0.9.0: over the speed; under it (Dec 6 2026: larger)
    // ID8 SPORT (Dec 6 2026): the drive mode in its box at the bottom left, the line under the plate under the LIMIT chip, RPM x 1000 over the rev bar
    id8m: { drv: IS.box, dcap: IS.dcap, dtone: 'ink', dw: 290, wrm: [900, 632], rl: [1545, 104, 15] },
    // under the plate; in the speedometer's foot under the LIMIT chip; BOOST beside the turbo, its value big (Dec 6 2026: with each dial's size)
    ring: { drv: rgAtF(2, 0, 0.436), dcap: 10, wrm: rgAtF(1, 0, 0.7604), wcap: 0.0469 * RG.ring[1][2],
        bst: rgAtF(3, -0.0262, -0.2801).concat([0.0497 * RG.ring[3][2]], rgAtF(3, 0, 0.0052), [0.199 * RG.ring[3][2]]) },
};
const BOOST = { max: 2.0, x: 1746, label: 566, value: 598 };       // the bar's top in bar; the word and the value end at x, their middles at y
function xSlots(key) {
    const at = X_AT[key] || X_AT.m, d = at.drv, w = at.wrm, b = at.bst;       // bst (WHITE RING): the word's left, middle, cap; the value's middle, cap
    return [
        SLM('drv', d[0] - (at.dw || 460) / 2, d[1], at.dw || 460, at.dcap || 15, 'center', 'tx', at.dtone || 'accent'),
        // M (Dec 5 2026): bstL is the rev counters' unit at the right one's foot, bstV the gear's number left of its letter (squared, 16 glyphs at most as everywhere)
        at.m ? SLM('bstL', 1354, 613.1, 170, 14.6, 'left', 'tx', 'label') : b ? SLM('bstL', b[0], b[1], 120, b[2], 'left', 'tx', 'ink')
            : at.rl ? SLM('bstL', at.rl[0] - 80, at.rl[1], 160, at.rl[2], 'center', 'tx', 'ink') : SLM('bstL', BOOST.x - 150, BOOST.label, 150, 14, 'right', 'tx', 'label'),
        at.m ? Object.assign(SLM('bstV', 791, 355.4, 140, 65.4, 'right', 'sq', 'inkDim'), { max: 16 }) : b ? SLM('bstV', b[3] - 90, b[4], 180, b[5], 'center', 'tx', 'ink')
            : at.rl ? SLM('bstV', 40, 180, 20, 10, 'left', 'tx', 'ink')
            : SLM('bstV', BOOST.x - 180, BOOST.value, 180, 24, 'right', 'tx', 'ink'),
        SLM('wrm', w[0] - 200, w[1], 400, at.wcap || 13, 'center', 'tx', 'accent3'),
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
    sport: { sl: [590, 300, 24], cc: [648, 300, 24], lk: [532, 300, 20] },        // left of the big speed
    m: { sl: [340, 529, 40], cc: [412, 529, 22], lk: [262, 529, 19] },            // the sign as in the picture, under the tyres; the cruise control right of it, the lanes left
    id8: { sl: [1420, 252, 28], cc: [1488, 252, 28], lk: [1352, 252, 23] },      // the right wedge, over the gear (Dec 6 2026: larger)
    id8m: { sl: [316, 603, 36], cc: [392, 606, 22], lk: [500, 606, 18] },         // the sign at the plate's bottom left corner, as in the picture; the others after it
    // as in the picture: the set speed over the speed (cv: its middle, cap), the cruise and lane marks under it, lime green; no sign (sl null: the
    // owner, Dec 6 2026, "the speed limit is not needed", so the speed sits in the middle); in fractions of the speedometer's radius
    ring: { sl: null, cc: rgAtF(1, -0.1354, 0.3854).concat([0.1354 * RG.ring[1][2]]), lk: rgAtF(1, 0.1354, 0.3854).concat([0.0677 * RG.ring[1][2]]),
        cv: rgAtF(1, 0, -0.2396).concat([0.0677 * RG.ring[1][2]]), g: WR_GREEN },
};
const CC_GREEN = [0.24, 0.86, 0.36], CC_GREY = [0.62, 0.64, 0.68], CC_LIM = [0.93, 0.94, 0.96], SIGN_INK = [0.06, 0.06, 0.07];
const ccColour = (cc, g) => (cc && cc.state === 'on' ? (cc.lim ? CC_LIM : g || CC_GREEN) : CC_GREY);     // g: a look's own green
const LK_W = 0.95;      // the lane mark's half width, of its half height
const assistAt = (key) => ASSIST_AT[key] || ASSIST_AT.m;
function aSlots(key) {
    const a = assistAt(key), sl = a.sl, cc = a.cc, cv = a.cv;
    return [cv ? SLM('ccV', cv[0] - 55, cv[1], 110, cv[2], 'center', 'tx', 'ink') : SLM('ccV', cc[0] + cc[2] * 0.9, cc[1], 110, cc[2], 'left', 'tx', 'ink'),
        sl ? SLM('slV', sl[0] - sl[2], sl[1], sl[2] * 2, sl[2] * 0.58, 'center', 'tx', 'ink') : SLM('slV', 40, 180, 20, 10, 'left', 'tx', 'ink')];      // no sign: empty
}
const A_KEYS = ['ccV', 'slV'];
/** The info layout of a design, for a look (its key: sport, m, id8 ...) and the page its widget shows (0.9.4; null or the first page: the
 *  look's own layout), with the bowl's widget moved for that look. */
function infoLayout(cfg, key, page) {
    const g = PAGE_GROUP[key];
    if (g && page && page !== PAGES[g][0]) return g === 'info' ? (key === 'id8' ? INFO_PAGES_ID8 : INFO_PAGES)[page] : PAGE_LAYOUTS[g][page];
    const IL = INFO_LAYOUTS[LOOK_INFO[key] || designOf(cfg).info] || INFO_LAYOUTS.bottom;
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

const LOOK_KEY = { SPORT: 'sport', M: 'm', ID8: 'id8', ID8M: 'id8m', RING: 'ring' };
/** How much a look's own layers (mside, hexa, rings) stand in for the ribbons: 0..1. */
const ownOf = (L) => clamp(L.ms + L.hx + L.rg + L.is, 0, 1);

/** The look of a mode: knots, styles, colours, layout. */
function look(mode, cfg) {
    const base = LOOK_KEY[mode] ? mode : HOME;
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
        twin: key === 'm',              // both ribbons are rev counters (the M cars' own layout); no speedometer scale
        speedScale: key === 'm' || !!OWN_SCALE[key],     // the scales' numerals as text layers (M; 0.9.0: and the own-layer looks)
        ms: key === 'm' ? 1 : 0,        // 0.6.0: the mside layer (M's rev counters, screens, text layers) instead of the ribbons, the readings' numerals and the temperature rows
        auxBoost: key === 'sport',      // 0.7.0: SPORT's right bar is the sport display's boost, not the speed (the big numeral has the speed)
        // 0.9.0: the hexa layer (ID8), the isport layer (ID8 SPORT, the mode ID8M) or the rings layer (WHITE RING: the dials rg)
        // instead of the ribbons, as ms
        hx: key === 'id8' ? 1 : 0, is: key === 'id8m' ? 1 : 0,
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
        mode: o.mode, base: o.base, key: o.key, design: o.design, twin: o.twin, speedScale: o.speedScale,
        ms: mix(f.ms, o.ms, stagger(t, 0.15, 0.85)), auxBoost: o.auxBoost,
        hx: mix(f.hx, o.hx, stagger(t, 0.15, 0.85)), rg: mix(f.rg, o.rg, stagger(t, 0.15, 0.85)), is: mix(f.is, o.is, stagger(t, 0.15, 0.85)),
        wr: mix(f.wr, o.wr, stagger(t, 0.15, 0.85)),
        dials: blendDials(f.dials, o.dials, t),
        bars: o.bars || f.bars, nums: o.nums,           // WHITE RING has no bars: the other look's stay put while they fade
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
// everything else (Comfort, every Individual, Eco Pro, Adaptive) COMFORT; since Dec 5 2026 (COMFORT gone, the owner's pick) ID8M, which
// without text layers shows M (chosenMode). The name the car's own mode has is shown on every look (DRIVE_NAMES, the drive label).
const DRIVE_MODES = {
    1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'SPORT', SPORT_EXPERT: 'SPORT', 3: 'ID8M',
    4: 'ID8M', 5: 'ID8M', 6: 'ID8M', 7: 'ID8M', ECO_PRO_EFFICIENT: 'ID8M', 8: 'ID8M', 9: 'ID8M', 10: 'ID8M',
};
const DRIVE_NAMES = {
    1: 'SPORT', SPORT_DYNAMIC: 'SPORT', 2: 'SPORT PLUS', SPORT_EXPERT: 'SPORT PLUS', 3: 'INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT PLUS',
    6: 'INDIVIDUAL', 7: 'ECO PRO', ECO_PRO_EFFICIENT: 'ECO PRO', 8: 'ECO PRO PLUS', 9: 'INDIVIDUAL', 10: 'ADAPTIVE',
};
// the widest drive label ID8 SPORT's box has to hold (by isTextW): a name with the gearbox's programme
const IS_DRV_WIDEST = Object.keys(DRIVE_NAMES).map((k) => DRIVE_NAMES[k] + '  \u00b7  S').reduce((a, b) => (isTextW(b) > isTextW(a) ? b : a));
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
    modeSource: 'auto', manualMode: HOME, predictive: true, info: true,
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
        this.mode = HOME;
        this.look = look(HOME, this.cfg);
        this.from = null;               // the shape a morph started from (a snapshot of whatever was on screen)
        this.textLayers = true;         // the service draws text layers (the engine sets it from the hello; the previews have them)
        this.to = this.look;
        this.morphT = 1;
        this.rpmDisp = 0;
        this.in = { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, program: 'D', driveMode: null, dayNight: null,
            boost: null, torque: null, gearbox: null, tyres: null, tyreTemps: null, tUnit: null, pUnit: null, range: null, fuel: null, cons: null, consUnit: null, avgSpeed: null, speedUnit: null, tripKm: null, tripMin: null,
            title: null, artist: null, cruise: null, limitSign: null, lane: null };
        this.dayLevel = 1;
        this.shiftPhase = 0;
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
        const before = this.cfg.design;
        this.cfg = Object.assign({}, this.cfg, config || {});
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
        this.pageAge = Math.min(1e9, this.pageAge + dt);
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
        case 'dial_l': return this._settledOwn() ? [0, 0, 1, 1] : rect4.apply(null, e.t);      // in M (0.9.0: and the own-layer looks) their layer draws the scales
        case 'dial_r': return this._settledOwn() ? [0, 0, 1, 1] : rect4.apply(null, e.a);
        case 'mside': return this._settledOff('ms') ? [0, 0, 1, 1] : M_RECT.slice();
        case 'mgauge': return this._settledOff('ms') ? [0, 0, 1, 1] : MG_RECT.slice();
        case 'hexa': return this._settledOff('hx') ? [0, 0, 1, 1] : HX_RECT.slice();
        case 'rings': return this._settledOff('rg') ? [0, 0, 1, 1] : RG_RECT.slice();
        case 'wring': return this._settledOff('wr') ? [0, 0, 1, 1] : WR_RECT.slice();
        case 'isport': return this._settledOff('is') ? [0, 0, 1, 1] : IS_RECT.slice();
        case 'isrev': return this._settledOff('is') ? [0, 0, 1, 1] : IR_RECT.slice();
        case 'assist': return this._assistRect();
        case 'read': return this._layerRect('read', 16);           // the numeral's weight, shadow and glow, the labels' soft edges
        case 'gear': return this._layerRect('gear', 12);
        case 'temps': return this._layerRect('temps', 10);
        case 'shift': return this._layerRect('shift', 18);         // the lit segments' glow
        case 'info': {                         // 4 px of room round the cards: nothing on the rect's own edge; the page dots while they show (0.9.4)
            const r = this._infoLayout(this.to.key).rect, d = this._dotsA() > 0 ? this._dotsBox(this.to.key) : null;
            if (!d) return r.slice();
            const b = grow(r[2] > 1 ? unionOf([r[0], r[1], r[0] + r[2], r[1] + r[3]], d) : d, 4);
            return rect4(b[0], b[1], b[2], b[3]);
        }
        default: return [0, 0, 1920, FACTORY.bottom];
        }
    }

    /** The look has settled (no morph) with ms = v: then the ribbons (in M, v 1) or the mside layer (elsewhere, v 0) draw nothing and get a 1 px rectangle. */
    _settledMs(v) { return (!this.from || this.morphT >= 1) && this.to.ms === v; }
    /** 0.9.0: the ribbons draw nothing: in a look whose own layer (mside, hexa, rings) draws everything, and in a morph between two such
     *  looks (their own weights change with the same stagger, so their sum stays 1). */
    _settledOwn() { return ownOf(this.to) >= 1 && (!this.from || this.morphT >= 1 || ownOf(this.from) >= 1); }
    /** Settled in a look without this own layer (k: ms, hx, rg, is), or in a morph between two looks without it: it draws nothing and gets a 1 px rectangle. */
    _settledOff(k) { return !this.to[k] && (!this.from || this.morphT >= 1 || !this.from[k]); }

    /** How much the M font's text layers stand in for the shaders' readings: the look's ms, 0 without text layers (a service whose hello has no
     *  `text`: then M keeps the shaders' gear, speed and temperature rows). */
    _mt(L) { return this.textLayers ? ownOf(L) : 0; }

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
            u.u_c3 = c4(th.ambient, 0.85 * (1 - L.ms));       // the rim lights; M (Dec 5 2026) has none
            const sc = this.startup.on ? clamp(this.startup.t / 0.5, 0, 1) : 1;
            u.u_w = [sc * 2100 - 90, this.startup.on && sc < 1 ? 0.26 * (1 - sc * 0.5) : 0, mix(0.6, 0.3, kNight), 0];
            u.u_mw = [L.ms, L.ms, 0, 0];                       // M's wings and road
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
            if (this._settledOff('ms')) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_gb: [MG.n, cs, sn, 0] };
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
            if (!own) return rev ? { u_box: u.u_box, u_t: [0, 0, 0, 0], u_ra: [0, -1, 1, 0] } : { u_box: u.u_box, u_t: [0, 0, 0, 0], u_ia: [0, 0, 0, 0] };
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
            } else {
                const ty = i.tyres || {}, dl = this._drvLabel(), tyresOn = this._page('id8m') === null || this._page('id8m') === 'tyres';     // 0.9.4: the car on the tyres' page
                u.u_ia = [own, this._infoShown() && tyresOn ? 1 : 0, dl ? isBoxHalf(dl) : 0, IS.box[0]];
                u.u_pa = [IS.L[0], IS.L[1], IS.R[0], IS.R[1]];
                u.u_pb = [IS.top, IS.bot, IS.tl, IS.bl];
                u.u_pc = [IS.tr, IS.br, IS.g1, IS.g2];
                u.u_pd = [IS.band[0], IS.band[1], IS.lean, IS.stripe];
                u.u_ic = [IS.car[0], IS.car[1], IS.box[1], tyresOn ? 1 : 0];
                u.u_iv = ['FL', 'FR', 'RL', 'RR'].map((c) => (isNum(ty[c]) ? 1 : 0));
                u.u_c3 = c4(T.zoneA, 1);                             // the edges' light blue
                u.u_c4 = c4(scaleC(T.plate, bgF), 1);                // the plate's deep blue (the car: shaders/car.glsl's own colours)
            }
        } else if (layer === 'hexa' || layer === 'rings') {
            // 0.9.0: ID8 (hexa) and WHITE RING (rings). Hidden: nothing that changes is sent, and the layer's alpha is 0 (a
            // layer keeps its last uniforms: without it, the next morph that gives it its whole rectangle would show whatever it drew last)
            const own = layer === 'hexa' ? L.hx : L.rg;
            if (!own) {
                const ut = [0, 0, 0, 0];                // nothing shows: the start-up reveal and the give-way need not reach it (no traffic)
                return layer === 'hexa' ? { u_box: u.u_box, u_t: ut, u_hv: [0, 0, 0, 0.28] } : { u_box: u.u_box, u_t: ut, u_rv: [0, 0, rad(RG_SWEEP), 0] };
            }
            const maxR = this.cfg.rpmMax, sweep = this.startup.on && this.startup.sweep;
            const rpmF = V.rpmOk || sweep ? clamp(V.rpm / maxR, 0, 1) : -1;
            const spF = sweep ? clamp(V.rpm / maxR, 0, 1) : V.speedOk ? clamp(this.in.speed / this.cfg.speedMax, 0, 1) : -1;     // the car's own value, not smoothed
            const bars = L.bars || HX_BARS;
            const bar = (b, v, ok) => [b.x, b.y, b.w, ok ? clamp((v - b.lo) / (b.hi - b.lo), 0, 1) : -1];
            const hot = (b, t) => clamp((t - b.lo) / (b.hi - b.lo), 0, 1);
            u.u_b0 = bar(bars[0], this.in.coolant, V.coolOk);
            u.u_b1 = bar(bars[1], this.in.oil, V.oilOk);
            u.u_bz = [hot(bars[0], COOLANT_HOT), hot(bars[1], OIL_HOT), this.textLayers ? 1 : 0, this._warmOn() ? hot(bars[1], this.oilReady()) : -1];
            const T = ownTh(layer === 'hexa' ? 'hx' : 'rg');      // its own look's colours
            u.u_c0 = c4(T.ink, 1);
            u.u_c1 = c4(T.accent, V.shift >= 1 ? 1 : 0);
            u.u_c2 = c4(T.accent3, 1);
            u.u_c3 = c4(T.zoneA, 1);
            u.u_c4 = c4(scaleC(T.plate, bgF), 1);
            const ceil = clamp(this.cfg.ceiling / maxR, 0, 1), pred = clamp(V.redl.rpm / maxR, 0, 1);
            if (layer === 'hexa') {
                u.u_hg = [HX.T[0], HX.T[1], HX.V[0], HX.V[1]];
                u.u_hb = [HX.B[0], HX.B[1], HX.inner, HX.fv];
                u.u_hv = [0, own, 0, 0.28];
                u.u_fl = [spF, rpmF, ceil, pred];
                u.u_c5 = c4(T.zoneA, 1);                             // the rpm's light, as the speed's
            } else {
                const D = L.dials, ring = L.wr >= 0.5;       // WHITE RING (from half way into it): the speed in digits and its mark, the rpm to 8000
                const rpmW = V.rpmOk || sweep ? clamp(V.rpm / WR.rpmMax, 0, 1) : -1;
                const val = (i) => (i === 1 ? (ring ? -1 : spF) : i === 2 ? (ring ? rpmW : rpmF) : -1);
                for (let i = 0; i < 5; i++) u['u_d' + i] = [D[i][0], D[i][1], D[i][2], val(i)];
                u.u_kt = [D[0][3], D[1][3], D[2][3], D[3][3]];
                u.u_rv = [D[4][3], own, rad(RG_SWEEP), V.shift >= 1 ? 1 : 0];
                u.u_st = [0, 0, 0, ring ? 1.8 : 2.6];      // WHITE RING's thin rim (the rest went with FIVE DIAL's needle dials: nothing that changes is sent)
            }
        } else if (layer === 'wring') {
            // WHITE RING's scales (Dec 5 2026). Hidden: nothing that changes is sent, alpha 0 (as the other own layers)
            if (!L.wr) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_we: [0, 0, 1, 0] };
            const G = RG.ring, i = this.in, sweep = this.startup.on && this.startup.sweep, A = this._assist();
            const fr = (v, r, ok) => (ok && isNum(v) ? clamp((v - r[0]) / (r[1] - r[0]), 0, 1) : -1);      // a share of a range, -1 without the value
            const sw = clamp(V.rpm / WR.rpmMax, 0, 1);                                                    // the start-up sweep moves every mark
            const dial = (k, w) => [G[k][0], G[k][1], G[k][2], sweep ? sw : w];
            const fuelOn = this._page('ring') === null || this._page('ring') === 'fuel';       // 0.9.4: off the fuel page the left dial's scale and pump go (-2)
            u.u_wa = fuelOn ? dial(0, fr(i.fuel, [0, WR.tank], true)) : [G[0][0], G[0][1], G[0][2], -2];
            u.u_wb = dial(1, fr(i.speed, [0, WR.speedMax], V.speedOk));
            u.u_wc = [G[2][0], G[2][1], G[2][2], A.cc && isNum(A.cc.speed) ? fr(A.cc.speed, [0, WR.speedMax], true) : -1];
            u.u_wd = dial(3, fr(i.boost, WR.boost, true));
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
            const A = this._assist(), a = assistAt(L.key);
            if (!A.cc && A.sign === null && !A.lane) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_sa: [0, 0, 1, 0], u_ca: [0, 0, 1, 0], u_la: [0, 0, 1, 0] };
            u.u_sa = a.sl ? [a.sl[0], a.sl[1], a.sl[2], A.sign !== null ? 1 : 0] : [0, 0, 1, 0];
            u.u_ca = [a.cc[0], a.cc[1], a.cc[2] * 0.6, A.cc ? 1 : 0];
            const gr = a.g || CC_GREEN;                         // a look's own green (WHITE RING: the picture's lime)
            u.u_cc = c4(ccColour(A.cc, a.g), A.cc && A.cc.lim ? 1 : 0);
            const lk = A.lane, line = (o) => (o ? c4(o.green ? gr : CC_GREY, o.dashed ? 1 : 0) : [0, 0, 0, -1]);
            u.u_la = [a.lk[0], a.lk[1], a.lk[2], lk ? 1 : 0];
            u.u_lc = line(lk && lk.left);
            u.u_rc = line(lk && lk.right);
            u.u_wc = c4(lk && lk.wheel === 'green' ? gr : CC_GREY, lk && lk.wheel ? 1 : 0);
        } else if (layer === 'dial_l' || layer === 'dial_r') {
            // under a look's own layer (M, the 0.9.0 looks), settled: a 1 px rectangle, nothing that changes is sent, alpha 0 (Dec 5 2026: M, the
            // car's Comfort since COMFORT went, sent the hidden ribbons' rpm every frame)
            if (this._settledOwn()) return { u_box: u.u_box, u_t: [0, 0, 0, 0] };
            u.u_t[3] *= 1 - ownOf(L);                           // the ribbons give way to the mside layer in M (0.9.0: and to hexa, rings)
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
            if (L.twin || !aux) {                        // a rev counter: the left ribbon (in M both are)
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
            const T = seenTh((k) => k.lay.shift.a > 0.01);
            u.u_c0 = c4(T.accent3, 1);
            u.u_c1 = c4(T.accent, 1);
            u.u_c2 = c4(mixC(scaleC(T.plateHi, 0.9), T.ink, 1 - still), 1);
        } else if (layer === 'info') {
            // the info block's cards, the car outline, the ring and the hairline of its layout, in the plates' colour
            const IL = this._infoLayout(this.to.key), g = this._pageGroup(this.to.key), dA = g ? this._dotsA() : 0;
            if (IL.rect[2] <= 1 && !(dA > 0)) return { u_box: u.u_box, u_t: [0, 0, 0, 0], u_i1: [10, 0, 0, 0] };      // nothing to draw: nothing that changes is sent
            const neon = D.rim > 1.5;
            u.u_c0 = c4(scaleC(th.card, bgF), 0.55 * mix(0.45, 1, th.spot) * (neon ? 0.8 : 1));       // fainter with a weak spot
            u.u_c1 = c4(this.to.key === 'ring' ? th.ink : th.accent, 0.9);         // WHITE RING: its own white (the boost dial's dots are white)
            u.u_r0 = IL.cards[0].slice(); u.u_r1 = IL.cards[1].slice(); u.u_r2 = IL.cards[2].slice();
            u.u_ik = IL.car.slice(); u.u_io = IL.ring.slice(); u.u_il = IL.line.slice();
            u.u_i1 = [10, this._infoShown() ? 1 : 0, D.rim, dA];
            u.u_pg = g ? [IL.dots[0], IL.dots[1], PAGES[g].length, PAGES[g].indexOf(this.pages[g])] : [0, 0, 1, 0];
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
        }
        return u;
    }

    _infoShown() { return this.cfg.info !== false; }

    // ---- 0.9.4, the BC button's pages
    /** The widget group whose pages the look shows (info, m, id8m, ring), or null: no pages without the info block, the text layers or the
     *  BC button's setting (each widget then shows its first page). */
    _pageGroup(key) { return this.textLayers && this._infoShown() && this.cfg.bcButton !== false ? PAGE_GROUP[key] || null : null; }
    /** The page a look's widget shows: its name, or null (no pages: the look's own layout). */
    _page(key) { const g = this._pageGroup(key); return g ? this.pages[g] : null; }
    /** The info layout of a look on its page. */
    _infoLayout(key) { return infoLayout(this.cfg, key, this._page(key)); }
    /** A short BC press: the widget of the look shown turns to its next page. { group, index, n, name }, or null when the look has none. */
    nextPage() {
        const g = this._pageGroup(this.to.key);
        if (!g) return null;
        const n = PAGES[g].length, k = (PAGES[g].indexOf(this.pages[g]) + 1) % n;
        this.pages[g] = PAGES[g][k];
        this.pageAge = 0;
        return { group: g, index: k, n: n, name: PAGES[g][k] };
    }
    /** The pages as the settings keep them. */
    pagesText() { return Object.keys(PAGES).map((g) => g + ':' + this.pages[g]).join(' '); }
    /** The page dots' alpha: 1 a moment after a page change, then fading out (in tenths: a message a tenth). */
    _dotsA() { const a = this.pageAge - DOTS.ms; return a < 0 ? 1 : a < DOTS.fade ? Math.round((1 - a / DOTS.fade) * 10) / 10 : 0; }
    /** The page dots' box [x0, y0, x1, y1] for a look (none: null). */
    _dotsBox(key) {
        const g = this._pageGroup(key);
        if (!g) return null;
        const d = this._infoLayout(key).dots, hw = (PAGES[g].length - 1) / 2 * DOTS.gap + 3.6;
        return [d[0] - hw, d[1] - 3.6, d[0] + hw, d[1] + 3.6];
    }

    /** The text layers: the info block's in the current design's layout (the same twelve keys in every layout), then the speedometer's
     *  numerals (text only in SPORT; placed along the left scale of the look shown). */
    slots() {
        const k = this.to.key, m = k === 'm';
        const own = m && this._gearPair() ? M_SLOTS.map((sl) => (sl.key === 'mGear' ? M_GEAR_PAIR : sl)) : mSlots(this._textKey());
        return this._infoLayout(k).slots.map((sl) => (sl.max === KEY_MAX[sl.key] ? sl : Object.assign({}, sl, { max: KEY_MAX[sl.key] }))).concat(this._scaleSlots(this.to), own, xSlots(k), aSlots(k), m ? M_WR : k === 'id8m' ? IS_WR : wrSlots(WR_KEYS));
    }

    /** Whose places and strings M's text keys (mGear, mSpeed, mUnit, the temperatures) have: the look's own, M's in M and SPORT; while SPORT
     *  (no places of its own) comes in from a look with its own, the look going out keeps its places and its strings as they fade, never
     *  M's (Dec 6 2026: else M's corner readings flashed in the mode change and the gear and the speed jumped). */
    _textKey() {
        const k = this.to.key;
        return !OWN_SLOTS[k] && k !== 'm' && this.from && this.morphT < 1 && OWN_SLOTS[this.from.key] ? this.from.key : k;
    }

    /** The drive label (0.7.0): the car's drive mode by its own name, and the gearbox's programme in D (S sport, M manual); a dash without the
     *  mode; nothing during a mode change. */
    _drvLabel() {
        const i = this.in, prog = i.stage === 'D' && (i.program === 'S' || i.program === 'M') ? '  \u00b7  ' + i.program : '';
        return !this.from || this.morphT >= 1 ? (driveName(i.driveMode) || DASH) + prog : '';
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
        return u ? rect4(u[0], u[1], u[2], u[3]) : [0, 0, 1, 1];
    }

    _scaleSlots(L) {
        if (L._scale) return L._scale;
        if (L.key === 'm') { L._scale = this._mScaleSlots(); return L._scale; }
        if (OWN_SCALE[L.key]) { L._scale = this._ownScaleSlots(L); return L._scale; }
        const rib = this._ribbonsOf(L);
        const out = SCALE_KEYS.map((key, n) => {
            const k = n % SCALE.n, path = rib[n < SCALE.n ? 0 : 1].path;
            const want = k * 70 / (SCALE.n - 1);
            let j = 0; while (j < path.length - 2 && path[j + 1][4] < want) j++;
            const a = path[j], b = path[j + 1], f = clamp((want - a[4]) / Math.max(b[4] - a[4], 1e-6), 0, 1);
            const g = SCALE_LOOK[L.key] || SCALE_LOOK.sport;
            const x = mix(a[0], b[0], f) - mix(a[2], b[2], f) * g.off, y = mix(a[1], b[1], f) - mix(a[3], b[3], f) * g.off;
            return Object.assign(SL(key, Math.round(x - g.w / 2), Math.round(y - g.h / 2), g.w, g.h, 'center', 0, 4, 'ink'), { font: 'm' });
        });
        L._scale = out;
        return out;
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
                const a = hxAt(f);
                x = a[0] + a[2] * g.off; y = a[1] + a[3] * g.off;
                if (right) x = 1920 - x;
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
        const bowl = !!this._infoLayout(this.to.key).bowlKeys;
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
        const grp = this._pageGroup(this.to.key), pg = this._page(this.to.key);
        const clear = (keys) => keys.forEach((k) => { t[k] = ''; });
        const tripKm = isNum(i.tripKm) ? String(Math.round(i.tripKm)) : DASH;
        const tripTm = isNum(i.tripMin) ? Math.floor(i.tripMin / 60) + ':' + ('0' + Math.round(i.tripMin % 60)).slice(-2) : DASH;
        const spU = i.speedUnit || 'km/h', coU = i.consUnit || 'l/100km';
        const avgS = isNum(i.avgSpeed) ? String(Math.round(i.avgSpeed)) : DASH, avgC = isNum(i.cons) ? num(i.cons, 1) : DASH;
        const song = title || DASH, singer = title && typeof i.artist === 'string' ? i.artist : '';
        const tTemp = (c) => { const v = (i.tyreTemps || {})[c], f = i.tUnit === 'F'; return (isNum(v) ? String(Math.round(f ? v * 9 / 5 + 32 : v)) : DASH) + (f ? '\u00b0F' : '\u00b0C'); };
        if (grp === 'info' && pg !== 'main') {
            clear(INFO_KEYS);
            if (pg === 'trip') {                      // four columns: the trip, its time, the average speed, the average consumption, each over its unit
                t.lbl0 = 'TRIP'; t.lbl1 = 'TIME'; t.lbl2 = '\u00d8 SPEED'; t.sub0 = '\u00d8 CONSUMPTION';
                t.tFL = tripKm; t.tFR = tripTm; t.tRL = avgS; t.tRR = avgC;
                t.val0 = 'km'; t.unit0 = 'h'; t.ln2a = spU; t.ln2b = coU;
            } else if (pg === 'tyres') {              // the pressures round the car, their temperatures outside them
                t.lbl1 = tyreLbl;
                ['FL', 'FR', 'RL', 'RR'].forEach((c) => { t['t' + c] = pres(c); });
                t.val0 = tTemp('FL'); t.unit0 = tTemp('FR'); t.ln2a = tTemp('RL'); t.ln2b = tTemp('RR');
            } else if (pg === 'media') {
                t.lbl2 = 'NOW PLAYING'; t.ln2a = song; t.ln2b = singer;
            }                                         // off: nothing
        }
        // WHITE RING (Dec 5 2026): the twelve keys carry its dials' words instead (fuel's share of the tank and E / F, boost's numerals and
        // PRESS BAR, the coolant's C / H, the rev counter's plate)
        const ringOn = this.to.key === 'ring';
        if (ringOn) {
            t.lbl0 = 'x1000 r/min';
            t.val0 = isNum(i.fuel) ? Math.round(clamp(i.fuel / WR.tank, 0, 1) * 100) + '%' : DASH + '%';
            t.unit0 = ''; t.sub0 = '';
            t.lbl1 = 'E'; t.tRR = 'F';
            t.tFL = '-1.0'; t.tFR = '0'; t.tRL = '1.0'; t.lbl2 = 'PRESS BAR';
            t.ln2a = 'H'; t.ln2b = 'C';
            if (pg && pg !== 'fuel') {                // 0.9.4: the left dial's other pages, in its five keys
                clear(['val0', 'unit0', 'sub0', 'lbl1', 'tRR']);
                if (pg === 'range') { t.unit0 = 'RANGE'; t.val0 = isNum(i.range) ? String(Math.round(i.range)) : DASH; t.sub0 = 'km'; }
                else if (pg === 'trip') { t.unit0 = 'TRIP'; t.val0 = tripKm + ' km'; t.sub0 = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.lbl1 = '\u00d8 ' + avgC + ' ' + coU; }
                else if (pg === 'tyres') { t.unit0 = tyreLbl; t.val0 = pres('FL'); t.lbl1 = pres('FR'); t.sub0 = pres('RL'); t.tRR = pres('RR'); }
                else { t.unit0 = 'NOW PLAYING'; t.sub0 = song; t.lbl1 = singer; }
            }
        }
        // the scales' numerals (M and the own-layer looks), once the look has settled (they do not travel with a morph)
        const scaleOn = !!this.to.speedScale && (!this.from || this.morphT >= 1);
        const sa = q(this.reveal * this.vis);
        const red = this.cfg.ceiling / 1000;
        const twin = !!this.to.twin, sg = SCALE_LOOK[this.to.key] || SCALE_LOOK.sport;
        const mScale = this.to.key === 'm', maxK = Math.floor(this.cfg.rpmMax / 1000), mTop = mMax(this.cfg) / 1000;
        const fmt = this.to.nums === 'tx' ? String : sq;            // 0.9.0: ID8 and WHITE RING in the plain numerals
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
            if (isBar) {                                                   // ID8 SPORT (Dec 6 2026): the rev bar's thousands, the gauges' labels
                const nk = isKey(key, this.cfg);
                t[key] = !scaleOn ? '' : nk.lab ? nk.text : nk.k !== null ? fmt(String(nk.k)) : '';
                return;
            }
            const on = mScale ? k <= maxK && k % 2 === 0 : true;     // M: the even thousands (an odd top, 7, would crowd the 6)
            t[key] = !scaleOn || !on ? '' : fmt(!rev ? String(Math.round(k * this.cfg.speedMax / (SCALE.n - 1))) : sg.odd || k % 2 === 0 || k === SCALE.n - 1 ? String(k) : '');
        });
        // WHITE RING's own scales: the speedometer's 0..260 every 20 (sn0..sn7, wr0..wr5), the rev counter's 0..8 (rn0..rn7, wr6)
        SCALE_KEYS.concat(WR_KEYS).forEach((key) => {
            if (!ringOn) { if (WR_KEYS.indexOf(key) >= 0) t[key] = ''; return; }      // M's are set below
            const w = wrNum(key);
            t[key] = scaleOn ? String(w.rpm ? w.k : w.k * WR.speedMax / 13) : '';
        });
        // M's own text layers (0.6.0): the gear and the speed as the shaders would show them (a dash / dashes without data), the temperatures
        const tk = this._textKey(), tRing = tk === 'ring';               // the look whose places they have (a look going out into SPORT keeps its own)
        const gn = isNum(i.gear) && i.gear >= 1 && i.gear <= 9 ? String(i.gear) : '';
        const g = V.gearOk ? (i.stage === 'D' ? (tk === 'id8m' || tRing ? 'D' + gn : gn || 'D') : i.stage === 'P' || i.stage === 'R' || i.stage === 'N' ? i.stage : '-') : '-';     // ID8 SPORT: D6
        const pair = mScale && this._gearPair();                          // M: 6D, the number in bstV left of the letter
        t.mGear = fmt(pair ? 'D' : g);
        t.mSpeed = fmt(V.speedInt === null ? '--' : String(V.speedInt));
        t.mUnit = V.speedOk ? 'km/h' : '';                                // NO DATA (the read layer's) instead
        const deg = tRing ? '\u00b0C' : ' \u00b0C';                     // WHITE RING: no words, 90°C
        t.mCoolL = tRing ? '' : 'COOLANT'; t.mOilL = tRing ? '' : 'OIL';
        t.mCoolV = (V.coolOk ? String(Math.round(i.coolant)) : DASH) + deg;
        t.mOilV = (V.oilOk ? String(Math.round(i.oil)) : DASH) + deg;
        if (!OWN_SLOTS[tk]) {                         // M (Dec 5 2026): the value over its unit inside the corner arc, the word over the arc's top (wr4, wr5); M -> SPORT
                                                      // fades M's out in M's places: their strings as M's, never a word cut by its slot
            t.mCoolL = t.mOilL = '\u00b0C';
            t.mCoolV = V.coolOk ? String(Math.round(i.coolant)) : DASH;
            t.mOilV = V.oilOk ? String(Math.round(i.oil)) : DASH;
        }
        if (tk === 'id8m') t.mCoolL = t.mCoolV = t.mOilL = t.mOilV = '';      // ID8 SPORT: the gauges' labels are scale keys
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
        const boostOn = settled && (this.to.auxBoost || ringOn);          // WHITE RING: the boost dial's word and value (in bar, as its scale)
        t.bstL = boostOn ? 'BOOST' : '';
        t.bstV = !boostOn ? '' : ringOn ? (isNum(i.boost) ? i.boost.toFixed(1) : DASH) : isNum(i.boost) ? (pu === 'psi' ? Math.round(i.boost * 14.5038) + ' psi' : pu === 'kPa' ? Math.round(i.boost * 100) + ' kPa' : i.boost.toFixed(1) + ' bar')
            : DASH + (pu === 'psi' ? ' psi' : pu === 'kPa' ? ' kPa' : ' bar');
        if (mScale) {                                 // M: the rev counters' unit at the right one's foot (the M font has no ×), the gear's number
            t.bstL = settled ? '1/min x 1000' : '';
            t.bstV = pair ? sq(String(i.gear)) : '';
            // the info keys: the averages over their bars (right), the tyres round the car (left); their temperatures in wr0..wr3, in the car's unit
            const tt = i.tyreTemps || {}, tF = i.tUnit === 'F';
            t.lbl0 = '\u00d8 ' + String(i.consUnit || 'l/100km').replace('100km', '100 km');
            t.val0 = isNum(i.cons) ? num(i.cons, 1) : DASH;
            t.unit0 = pu || ''; t.sub0 = '\u00b0' + (tF ? 'F' : 'C');
            t.lbl1 = 'TYRES';
            t.lbl2 = '\u00d8 ' + (i.speedUnit || 'km/h');
            t.ln2a = isNum(i.avgSpeed) ? String(Math.round(i.avgSpeed)) : DASH;
            t.ln2b = '';
            ['FL', 'FR', 'RL', 'RR'].forEach((c, j) => { const v = tt[c]; t['wr' + j] = !scaleOn ? '' : isNum(v) ? String(Math.round(tF ? v * 9 / 5 + 32 : v)) : DASH; });
            t.wr4 = scaleOn ? 'COOLANT' : ''; t.wr5 = scaleOn ? 'OIL' : ''; t.wr6 = '';
            if (pg === 'trip') { t.lbl0 = 'TRIP'; t.val0 = tripKm + ' km'; t.lbl2 = 'TIME'; t.ln2a = tripTm + ' h'; }       // 0.9.4: the right wing's pages
            else if (pg === 'media') { t.lbl0 = 'NOW PLAYING'; t.val0 = t.lbl2 = ''; t.ln2a = song; t.ln2b = singer; }
        }
        if (isBar) {                                  // ID8 SPORT (Dec 6 2026): only the tyres (each pressure, its unit after it, its temperature), RPM x 1000
            const tt = i.tyreTemps || {}, tF = i.tUnit === 'F', deg = tF ? '\u00b0F' : '\u00b0C';
            t.lbl0 = t.unit0 = t.sub0 = t.lbl2 = pu || '';
            t.val0 = t.lbl1 = t.ln2a = t.ln2b = '';
            ['FL', 'FR', 'RL', 'RR'].forEach((c, j) => { const v = tt[c]; t['wr' + j] = !scaleOn ? '' : (isNum(v) ? String(Math.round(tF ? v * 9 / 5 + 32 : v)) : DASH) + deg; });
            t.wr4 = t.wr5 = t.wr6 = '';
            t.bstL = settled ? 'RPM x 1000' : ''; t.bstV = '';
            if (pg && pg !== 'tyres') {               // 0.9.4: the plate's other pages, round the car's place
                clear(INFO_KEYS.concat(['wr0', 'wr1', 'wr2', 'wr3']));
                if (pg === 'trip') { t.lbl1 = 'TRIP'; t.val0 = tripKm + ' km'; t.ln2a = tripTm + ' h  \u00b7  \u00d8 ' + avgS + ' ' + spU; t.ln2b = '\u00d8 ' + avgC + ' ' + coU; }
                else if (pg === 'range') { t.lbl1 = 'RANGE'; t.val0 = (isNum(i.range) ? String(Math.round(i.range)) : DASH) + ' km'; t.ln2a = 'FUEL  ' + (isNum(i.fuel) ? Math.round(i.fuel) + ' l' : DASH); }
                else { t.lbl1 = 'NOW PLAYING'; t.ln2a = song; t.ln2b = singer; }
            }
        }
        const ma = q(this.reveal * this.vis * this._mt(V.L));
        this.slots().forEach((sl) => {
            const n = SCALE_KEYS.indexOf(sl.key);
            const band = OWN_SCALE[this.to.key] && OWN_SCALE[this.to.key].rpm && OWN_SCALE[this.to.key].rpm.band && n >= SCALE.n;    // white on the band's red end
            const nkC = isBar && n >= 0 ? isKey(sl.key, this.cfg) : null;      // ID8 SPORT: its thousands at the ceiling and past it in the accent, the one at the rpm bright, the rest grey
            const c = nkC ? tone(nkC.k === null ? sl.tone : nkC.k >= red ? 'accent' : V.rpmOk && nkC.k === Math.round(V.rpm / 1000) ? 'ink' : 'inkDim')
                : n >= 0 && !mScale && !ringOn && (n >= SCALE.n || twin) && n % SCALE.n >= red ? tone(band ? 'ink' : 'accent') : tone(sl.key === 'wrm' ? W.tone : sl.tone);     // the rev counter's numerals at the ceiling and past it in the accent (ID8, ID8 SPORT; WHITE RING: dark on the white band all the way)
            if (A_KEYS.indexOf(sl.key) >= 0) {           // readings, whatever the info block's setting: green / grey, the sign's dark ink
                const k = sl.key === 'slV' ? SIGN_INK : ccColour(AS.cc, assistAt(this.to.key).g);
                c[0] = q(k[0] * lvl); c[1] = q(k[1] * lvl); c[2] = q(k[2] * lvl); c[3] = t[sl.key] ? sa : 0;
            }
            if (n >= 0 || WR_KEYS.indexOf(sl.key) >= 0) c[3] = scaleOn && t[sl.key] ? sa : 0;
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
        const key = this.cfg.design + (this.textLayers ? ' text' : '') + ' ' + this._page(L.key) + (this._pageGroup(L.key) ? ' dots' : '');      // 0.9.4: and its page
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
        if (ownOf(L) >= 1 && L.bars) {
            const ln = L.ms >= 1 ? 'mside' : L.hx >= 1 ? 'hexa' : L.is >= 1 ? 'isport' : 'rings';
            const lo = L.ms >= 1 ? 9 : 6;                               // M's bars have their start marks and slanted ends; the others a warm mark
            L.bars.forEach((b, j) => add(['coolantBar', 'oilBar'][j], ln, [b.x - lo, b.y - lo, b.x + b.w + 3, b.y + (L.ms >= 1 ? 4 : 6)], !mt));
        }
        if (L.is >= 1) {             // ID8 SPORT (Dec 6 2026): the car, the tyres' leaders and lines, the drive box (isport); the rev bar's foot and top lines,
            const c = IS.car, offT = this._page('id8m') !== null && this._page('id8m') !== 'tyres';      // the hairline and the gauges' icons (isrev); the rev bar and the gauges lean: they are ribbons (_isRibbons)
            if (!offT) add('car', 'isport', [c[0] - 62, c[1] - 113, c[0] + 62, c[1] + 129]);      // every look's car (Dec 6 2026) at 1.4, 7.8 px down (0.9.4: on the tyres' page)
            if (!offT) [-1, 1].forEach((sx) => [-1, 1].forEach((sy) => {
                const y = c[1] + 10 + sy * 98, x = (a, b) => [Math.min(c[0] + sx * a, c[0] + sx * b), Math.max(c[0] + sx * a, c[0] + sx * b)], tag = (sy < 0 ? 'F' : 'R') + (sx < 0 ? 'L' : 'R');
                const g = x(114, 195), h = x(80.5, 108), d = x(61.5, 80.5);
                add('tyreLine' + tag, 'isport', [g[0], y - 1.7, g[1], y + 1.7]);
                add('tyreLead' + tag, 'isport', [h[0], y - 1.3, h[1], y + 1.3]);          // the leader: along the line, then up (down) to the car
                add('tyreLeadD' + tag, 'isport', [d[0] - 1, Math.min(y, c[1] + 10 + sy * 74.5) - 1, d[1] + 1, Math.max(y, c[1] + 10 + sy * 74.5) + 1]);
            }));
            const bh = isBoxHalf(IS_DRV_WIDEST) + 16.5 * IS.lean;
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
        if (L.ms >= 1) {             // M (Dec 5 2026): the triangles beside the gear (shift layer); the car, its tyres' lines and the bars (mgauge, text layers only)
            const sh = lay.shift, ty = sh.y - 64.2;
            add('triangleL', 'shift', [sh.x - sh.w / 2 + 26.2, ty - 10.9, sh.x - sh.w / 2 + 39.6, ty + 10.9]);
            add('triangleR', 'shift', [sh.x + sh.w / 2 - 39.6, ty - 10.9, sh.x + sh.w / 2 - 26.2, ty + 10.9]);
            const c = MG.car, nt = !this.textLayers;
            add('car', 'mgauge', [c[0] - 44, c[1] - 94, c[0] + 44, c[1] + 94], nt);
            [[-125, -75.5, 'L'], [75.5, 125, 'R']].forEach((x) => [[-45.4, 'F'], [45.4, 'R']].forEach((y) =>
                add('tyreLine' + y[1] + x[2], 'mgauge', [c[0] + x[0], c[1] + y[0] - 2.2, c[0] + x[1], c[1] + y[0] + 2.2], nt)));
            const offA = this._page('m') !== null && this._page('m') !== 'avg';            // 0.9.4: the bars on the averages' page
            MG.bars.forEach((b, j) => add(['consBar', 'speedBar'][j], 'mgauge', [b.x - 1, b.y - 5, b.x + b.w + 1, b.y + (j ? 11.5 : 5)], nt || offA));
        }
        if (L.wr >= 1) {             // WHITE RING's icons (wring layer), in fractions of their dial's radius: x0, y0, x1, y1 from its middle
            const G = RG.ring, ic = (id, d, b) => add(id, 'wring', [d[0] + b[0] * d[2], d[1] + b[1] * d[2], d[0] + b[2] * d[2], d[1] + b[3] * d[2]]);
            if (this._page('ring') === null || this._page('ring') === 'fuel') ic('fuelPump', G[0], [-0.13, -0.47, 0.03, -0.31]);      // 0.9.4: on the fuel page
            ic('thermometer', G[4], [-0.6, -0.17, -0.31, 0.15]);
            ic('turbo', G[3], [-0.18, -0.33, -0.08, -0.23]);
            ic('boostMinus', G[3], [-0.51, 0.45, -0.44, 0.47]);
            ic('boostPlus', G[3], [0.44, 0.425, 0.51, 0.495]);
            ic('boostLine', G[3], [-0.08, 0.2, 0.08, 0.22]);
            ic('boostDots', G[3], [-0.24, 0.8, 0.24, 0.86]);
            ic('rpmPlate', G[2], [-0.33, 0.26, 0.33, 0.36]);
        }
        // the info block's car between the four tyre pressures (info layer; Dec 6 2026, the one car of every look; text layers only)
        const IL = this._infoLayout(L.key), ca = IL.car, io = IL.ring, dots = this._dotsBox(L.key);
        if (ca[3] > 0) add('infoCar', 'info', [ca[0] - 43.75 * ca[2], ca[1] - 86 * ca[2], ca[0] + 43.75 * ca[2], ca[1] + 86 * ca[2]], !this.textLayers);
        if (io[3] > 0) add('infoRing', 'info', [io[0] - io[2] - 2, io[1] - io[2] - 2, io[0] + io[2] + 2, io[1] + io[2] + 2], !this.textLayers);     // the ring before now playing
        if (dots) add('pageDots', 'info', dots);                       // 0.9.4: the page dots (a moment after a BC press)
        // the assistants (0.9.0): the sign (its red ring) and the cruise control's symbol, wherever they may show (text layers only)
        const A = assistAt(L.key);
        if (A.sl) add('assistSign', 'assist', [A.sl[0] - A.sl[2] - 1, A.sl[1] - A.sl[2] - 1, A.sl[0] + A.sl[2] + 1, A.sl[1] + A.sl[2] + 1], !this.textLayers);
        add('assistIcon', 'assist', [A.cc[0] - A.cc[2] * 0.6 - 2, A.cc[1] - A.cc[2] * 0.6 - 2, A.cc[0] + A.cc[2] * 0.6 + 2, A.cc[1] + A.cc[2] * 0.6 + 2], !this.textLayers);
        add('assistLane', 'assist', [A.lk[0] - A.lk[2] * LK_W - 2, A.lk[1] - A.lk[2] - 2, A.lk[0] + A.lk[2] * LK_W + 2, A.lk[1] + A.lk[2] + 2], !this.textLayers);
        L._boxes = B; L._boxesFor = key;
        return B;
    }

    /** Each ribbon's centre line as the shader draws it (points: x, y, the outward normal, idx) and how far its paint reaches on each side. In M the
     *  mside layer's two rev counters instead (0.6.0): the middle of the rim and the inner edge, reaching to the rim outside and the edge inside. */
    _ribbonsOf(L) {
        if (L.ms >= 1) return this._mRibbons();
        if (L.hx >= 1) return this._hxRibbons();
        if (L.rg >= 1) return this._rgRibbons(L);
        if (L.is >= 1) return this._isRibbons();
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
        const pts = [];
        for (let i = 0; i <= 70; i++) {
            const a = hxAt(i / 70), l = Math.hypot(a[2], a[3]);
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
        // the plate's two gaps with the light line right of each (isport): from 5 px left of the first to 6.3 right of it, 3.5 / 4.7 for the second
        [[IS.g1, -5, 6.3], [IS.g2, -3.5, 4.7]].forEach((g) => {
            const c = (g[1] + g[2]) / 2, r = (g[2] - g[1]) / 2, pts = [], n = Math.ceil((IS.bot - IS.top) / 4);
            for (let i = 0; i <= n; i++) { const y = mix(IS.top, IS.bot, i / n); pts.push([g[0] - (y - IS.top) * IS.lean + c / nk, y, nk, IS.lean * nk, i]); }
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
        if (this._page('ring') === null || this._page('ring') === 'fuel') arc(G[0], 'wring_fuel', 0.78, 0.06, 0.06, 149, 27);      // E (bottom right) up to F (top right); ticks 0.735..0.83, the pointer 0.72..0.84 (0.9.4: on the fuel page)
        arc(G[4], 'wring_cool', 0.78, 0.09, 0.08, -70, 70);                       // the coolant over the top; the pointer 0.69..0.86
        arc(G[4], 'wring_oil', 0.78, 0.09, 0.08, -110, -250);                     // the oil round the bottom
        arc(G[3], 'wring_boost', 0.78, 0.025, 0.1, -WR.sweep, WR.sweep);          // ticks from 0.76; the dashes, the red arc and the pointer to 0.88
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

    /** corner sharpness of a track: 1 for the polyline looks, 0 for the smooth ones, blended with the style while morphing */
    _sharp(g) {
        const gap = g.st[SI.gap];
        return clamp(gap * 3.3, 0, 1);      // sport 0.3 -> 1, motor 0.22 -> 0.73 (its line is nearly straight), the rest 0
    }
}

module.exports = {
    PAGES, PAGE_GROUP, parsePages, KEY_MAX,
    NskModel, MODES, DEFAULTS, MORPH_MS, STARTUP_MS, LAY, THEMES, STYLE_KEYS, TACH_STYLE, AUX_STYLE, ZONES, NK, INFO, INFO_SLOTS, INFO_LAYOUTS, DESIGNS,
    SCALE, SCALE_KEYS, M_KEYS, X_KEYS, A_KEYS, WR_KEYS, WR, ASSIST_AT, BOOST, M_SIDE, M_F, MFONT, sq, mY,
    modeFromDrive, driveName, predictRedline, oilReadyAt, layoutText, layoutTab, layoutTemp, layoutNum, layoutSlots, numStyle, lerpTree, look, GLYPH, blendLook,
};
