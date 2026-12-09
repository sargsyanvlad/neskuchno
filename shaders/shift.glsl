// Neskuchno's shift layer. It drew COMFORT's and SPORT's shift lights (0.4.0) until those looks went (Dec 2026); since Dec 5 2026 M's rail
// under the gear (white end pieces, a grey line between them, a full-width line under them, lighter in the middle, a grey triangle either side
// of the gear: the owner's ID7 Sport picture), never lit. 0.11.0 (Dec 9 2026, the owner: a new look after his picture of a lens-shaped
// cluster): LENS's two dials in the same layer (64 of 64 layers: no room for one of its own; M and LENS never show together, a morph fades
// one into the other; the road between the dials and the row under them are the isport layer's). In the picture's px (it is drawn for this
// panel, 1920 x 720) pressed to KY of its height about its top (room for the row under it): the two dials are one glass outline, each lobe
// about its middle (LC; the right one the left's mirror image) with a radius that is a short Fourier series of the angle (u_lf, u_lg, u_lh:
// fitted to the picture within 2.6 px); the top's notch round the cowl and the bottom's box are smooth steps. Each lobe's scale runs along its
// outline from the bottom (the speed 0 .. 260 on the left, the rpm 0 .. 7 on the right: the same knots, the right one's last at the left's
// sixth), its glass band lit from the 0 to the value with a flare and a beam into the dial, ticks under the outline, the rpm's red end;
// between them the sky over the horizon, lightest at it, and the hills either side (the road under it is the isport layer's).
// Under the dials (the panel's px): the fuel's bar and pump on the left, the coolant's bar and thermometer on the right. Numerals and
// readings are text layers. No texture read, no loop.
// 0.12.0, AMBER (the owner's second picture of the cluster, warm): the same drawing with its own outline and knots (the uniforms), more ticks
// (u_lc.xy; the knots' and the thousands' long, the even ones middling), a dark bezel outside the glass line on the sides with a polished
// band in its upper part (u_lc.z, its width), and amber where LENS is white-blue: the lit glass, the flare, the sky's glow (lower, centred) and
// the bars (u_lc.w; between the two looks a blend). 0.12.1, both 1:1 as their pictures: their own notch, bottom and box (AMBER's bezel over
// the top, its outer edge the picture's rim), the rpm on its own knots (u_r0..), the row under them lower.
uniform vec4 u_sb;   // M's rail: centre x, y, width, height px
uniform vec4 u_sl;   // M's rail: -, -, alpha, -
uniform vec4 u_c2;   // M's rail: the triangles' grey
uniform vec4 u_la;   // LENS: the speed's place on its scale (knots from the 0; -1: none), the rpm's (the left's knots), the red end's start, alpha
uniform vec4 u_lb;   // LENS: the fuel's share (-1: none), the coolant's share (-1: none), the rpm scale's ticks per knot, its end (rad)
uniform vec4 u_lf;   // the outline's radius: cos(k w a) parts, k 1..4
uniform vec4 u_lg;   // sin(k w a) parts, k 1..4
uniform vec4 u_lh;   // its constant, cos(5 w a), cos(6 w a), sin(5 w a) parts
uniform vec4 u_k0;   // the scale's knots 0..3 (rad about LC: atan(-y, -x))
uniform vec4 u_k1;   // knots 4..7
uniform vec4 u_s0;   // 1 / the spans of knots 0..3
uniform vec4 u_s1;   // 1 / the spans of knots 4..7
uniform vec4 u_lc;   // ticks per knot on the left, ticks per long tick on the right, the bezel's width px, amber (0..1)
uniform vec4 u_r0;   // the right scale's knots 0..3 (0.12.1: the rpm's own, a 1000 rpm a knot, at the picture's ticks)
uniform vec4 u_r1;   // its knots 4..7
uniform vec4 u_q0;   // 1 / their spans
uniform vec4 u_q1;

const vec2 LC = vec2(430.0, 328.0);
const float LW = 1.3846154, KY = 0.97, AY = 52.0, LL = 126.0;    // the series' frequency (360 / 260), the height, its anchor, px per knot (LN)
const vec3 GLW = vec3(0.86, 0.92, 1.0), BLU = vec3(0.35, 0.6, 1.0), GLA = vec3(1.0, 0.56, 0.3), FLA = vec3(1.0, 0.86, 0.7);     // LENS's light (its glow blue where faint); AMBER's glow and flare
const vec3 LIT = vec3(0.94, 0.97, 1.0), LIA = vec3(0.36, 0.2, 0.1);     // the lit ticks (LENS: white in its glow, as its picture's)
const vec3 BAR = vec3(0.88, 0.9, 0.94), BAA = vec3(0.96, 0.87, 0.78);                                  // the bars and icons

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0), l = vec4(0.0);
    if (u_sl.z > 0.0) {                                                   // M's rail and the triangles, grey and white
        vec2 m = p - u_sb.xy;
        float h = 0.5 * u_sb.z, ax = abs(m.x);
        vec2 t = vec2(ax - h + 39.6, m.y + 64.2);
        put(acc, vec3(0.65, 0.67, 0.7), cov(max(-t.x, (abs(t.y) * 13.4 + t.x * 10.9 - 146.0) / 17.27)));
        put(acc, vec3(0.36, 0.37, 0.4), cov(abs(m.y + 1.4) - 1.05) * cov(ax - h + 65.5));
        put(acc, vec3(0.165, 0.18, 0.2), cov(abs(m.y - 0.65) - 1.05) * cov(ax - h));
        put(acc, vec3(mix(0.27, 0.52, exp(-m.x * m.x / 30000.0))), cov(abs(m.y - 2.8) - 1.1) * cov(ax - h));
        put(acc, u_c2.rgb, cov(sdBox(vec2(ax - h + 31.1, m.y + 2.55), vec2(31.1, 2.05), 0.6)));
        acc *= u_sl.z;
    }
    if (u_la.w > 0.0) {
        float rt = step(960.0, p.x);
        vec2 q = vec2(mix(p.x, 1920.0 - p.x, rt), AY + (p.y - AY) / KY), d = q - LC;      // the picture's px, on the left; about the dial's middle
        float r = length(d), a = atan(-d.y, -d.x);
        vec4 K4 = vec4(1.0, 2.0, 3.0, 4.0) * LW * a;
        float R = u_lh.x + dot(u_lf, cos(K4)) + dot(u_lg, sin(K4)) + dot(u_lh.yzw, vec3(cos(5.0 * LW * a), cos(6.0 * LW * a), sin(5.0 * LW * a)));
        // the outline: the lobe; over the top the notch round the cowl (y yt; t from it there, so the 260's tick and the band follow it); the
        // bottom's edge, fading inwards; the box under the road (cut where BMW's strip starts). 0.12.1: each look's picture's notch, bottom
        // and box (the model's LN and LNA .notch, bot, box; AMBER's later, shallower and lower); the lobe (a convex series) and the bottom's
        // line joined by a smooth minimum, a 25 px fillet at the corner (LN.fil: no wave where they meet); the lobe's flat top (within 0.8 px
        // of y 53.5 from x 488) handed to the notch's line over x 500-596, so the bezel's edge has no step there. The horizon is isport's.
        float wm = u_lc.w, w = clamp((q.x - 581.0 - 22.0 * wm) / 145.0, 0.0, 1.0), m = smoothstep(500.0, 596.0, q.x), X = 960.0 - q.x, tl = 620.5 + 4.5 * wm - q.y,
            hs = clamp(0.5 + 0.02 * (tl - R + r), 0.0, 1.0);
        float t = mix(mix(tl, R - r, hs) - 25.0 * hs * (1.0 - hs), (q.y - 53.5 - (73.8 - 5.8 * wm) * w * w * (3.0 - 2.0 * w)) * inversesqrt(1.0 + (9.33 - 1.41 * wm) * w * w * (1.0 - w) * (1.0 - w)), m);
        float lobe = smoothstep(-1.76, -1.74, a) * max(smoothstep(2.1, 2.07, a), m), yb = 618.7 + 3.3 * wm + (78.0 + 9.6 * wm) * smoothstep(193.0 + 12.0 * wm, 312.5 + 42.5 * wm, X);
        float ln = max(cov(abs(t - 0.6) - 0.7) * lobe, cov(abs(tl - 0.6) - 0.7) * smoothstep(470.0, 482.0, q.x) * smoothstep(565.0, 450.0, q.x))
            + cov(abs(q.y - yb) - 0.7) * step(X, 300.0) * 0.6;
        // the scale along the outline: its place in knots, where it runs (to the 260, to the 7), the value's; the lit part (AMBER: fading
        // away below the value, as the picture's; 0.12.1: its edge smoothed over a pixel, no steps); LENS's band fading out before the notch
        vec4 K0 = mix(u_k0, u_r0, rt), K1 = mix(u_k1, u_r1, rt);
        float u = dot(clamp((a - K0) * mix(u_s0, u_q0, rt), 0.0, 1.0), vec4(1.0)) + dot(clamp((a - K1) * mix(u_s1, u_q1, rt), 0.0, 1.0), vec4(1.0));
        float on = step(K0.x - 0.005, a) * step(a, mix(u_k1.w + 1.0 / u_s1.w, u_lb.w, rt) + 0.005) * lobe;
        float v = mix(u_la.x, u_la.y, rt), sv = step(0.0, v) * on, e = (u - v) * LL, lit = sv * clamp(0.5 - e * r / R, 0.0, 1.0) * mix(1.0, exp(e / 110.0), wm);
        float band = smoothstep(-1.0, 1.0, t) * smoothstep(30.0, 26.0, t) * on * smoothstep(600.0, 480.0, q.x);
        // AMBER's bezel outside the glass line (0.12.1: the picture's, 40 px on the sides, 14 over the top and round the notch: the model's
        // lnBezel): dark, its outer edge polished (from the vertex up); the glass line under the polished part dim
        float bw = u_lc.z * smoothstep(-1.15, -0.79, a) * (0.34 + 0.66 * exp(-max(a, 0.0) / 0.42)), tb = t + bw, hb = step(1.0, bw) * smoothstep(-0.35, 0.2, a);
        float hd = tb - 2.0, hh = exp(-hd * hd / 4.0) * 0.85 * hb;
        put(l, mix(vec3(0.06, 0.062, 0.07), vec3(0.75, 0.78, 0.84), hh), max(cov(max(-tb, t)) * step(1.0, bw), hh));
        put(l, vec3(0.66, 0.7, 0.78), min(ln * (1.0 - 0.8 * hb * smoothstep(0.1, 0.35, a)) + band * 0.14 * (1.0 - wm), 1.0) * step(p.y, 650.0));
        put(l, vec3(0.95, 0.1, 0.12), (cov(abs(t - 4.0 - 3.0 * wm) - 4.0 - 3.0 * wm) * (0.9 - 0.3 * wm) + exp(-abs(t) / 5.0) * 0.5) * rt * on * step(u_la.z, u));        // the rpm's red end (AMBER: deeper, dimmer)
        // the lit glass: AMBER's band (brightest at the outline), a long glow inwards, stronger near the value; LENS's (0.12.1, its picture's)
        // a glow along the outline, thin far below the value and widening to it, white where bright and blue where faint, the glow inwards
        // only near the value; both fading in over the scale's first third of a knot (no square cut at the 0); the flare on the outline, a
        // white line across the band, a beam into the dial (sharp on the scale's unlit side)
        float s = exp(e / 130.0), g = t > 0.0 ? mix(1.8 * exp(-t / (3.0 + 18.0 * s)), smoothstep(30.0, 24.0, t) * (0.3 + 0.5 * exp(-t / 6.0)), wm)
                + exp(-t / 80.0) * (1.2 * s + wm * (0.1125 - 0.5625 * s))
            : exp(t / 3.0) * 0.95, eb = e * r / R * mix(1.0, 4.0, step(0.0, e));
        put(l, mix(mix(BLU, GLW, min(g, 1.0)), GLA, wm), g * lit * min(u * 3.0, 1.0));
        put(l, mix(GLW, FLA, wm), (exp(-e * e / 50.0 - abs(t) / 12.0) + cov(abs(e) - 1.0) * step(-2.0, t) * smoothstep(30.0, 26.0, t)
            + exp(-eb * eb / ((64.0 + t * t * 0.02) * (1.0 - 0.85 * wm)) - t / (90.0 + 50.0 * wm)) * step(0.0, t) * (0.3 + 0.6 * wm)) * sv);
        // ticks under the outline: u_lc.x per knot on the left, u_lb.z on the right (a long one every u_lc.y: the thousands); LENS: per half
        // knot, per half thousand; AMBER: the long ones longer (shorter in the upper part, clear of the numerals there: the model's lnTick),
        // the even ones middling, the rest short, all but the long ones dim
        float n = mix(u_lc.x, u_lb.z, rt), f = u * n, k = floor(f + 0.5), big = step(mod(k, mix(u_lc.x, u_lc.y, rt)), 0.5),
            mj = mix(mix(5.0, 3.0 + 3.0 * step(mod(k, 2.0), 0.5), wm), 8.0 + wm * (6.5 - 7.0 * smoothstep(0.5, 1.45, a)), big), t0 = 7.0 - 4.0 * wm;
        put(l, mix(vec3(0.42 + mix(mj * 0.06, 0.48 * big, wm)), mix(LIT, LIA, wm), lit), cov(abs(fract(f + 0.5) - 0.5) * LL / n - 0.9) * cov(abs(t - t0 - mj) - mj) * on);
        // under the dials: the bar (its track, lit to the share) and the icon: the fuel's pump on the left, the coolant's thermometer on the right
        // (0.12.1: the row 8 px lower in both, to y 652; AMBER's bars the picture's)
        float sh = mix(u_lb.x, u_lb.y, rt), hw = mix(137.5 + 27.5 * wm, 69.5 + 7.0 * wm, rt);
        p.y -= 8.0;
        vec2 bp = p - mix(vec2(294.5 + 23.5 * wm, 641.0), vec2(1805.5 - 2.0 * wm, 641.0), rt), ip = p - mix(vec2(103.0, 622.0), vec2(1677.0, 622.0), rt);
        float bt = length(vec2(max(abs(bp.x) - hw + 3.0, 0.0), bp.y)) - 3.0;
        put(l, vec3(0.2, 0.22, 0.25), cov(bt));
        float ic = rt > 0.5 ? min(min(length(ip - vec2(0.0, 5.0)) - 4.5, length(vec2(ip.x, max(abs(ip.y + 7.0) - 9.0, 0.0))) - 1.6),
                abs(ip.y - 13.0 - 1.5 * sin(ip.x * 0.7)) - 1.0 + step(13.0, abs(ip.x)) * 9.0 + step(abs(ip.x), 4.5) * 9.0)
            : min(min(abs(sdBox(ip - vec2(-4.0, 1.0), vec2(8.0, 13.0), 2.0)) - 1.2, max(abs(ip.x + 4.0) - 5.0, abs(ip.y + 5.0) - 3.5)),
                abs(length(ip - vec2(8.0, 2.0)) - 5.0) - 1.2 + step(ip.x, 8.0) * 9.0);
        put(l, mix(BAR, BAA, wm), max(cov(max(bt, bp.x + hw - 2.0 * hw * max(sh, 0.0))) * step(0.0, sh), cov(ic)));
        l *= u_la.w;
    }
    finish(l + acc * (1.0 - l.a), u_t.y);
}
