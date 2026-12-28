// Neskuchno's shift layer. It drew COMFORT's and SPORT's shift lights (0.4.0) until those looks went (Dec 2026); since Dec 5 2026 M's rail
// under the gear (white end pieces, a grey line between them, a full-width line under them, lighter in the middle, a grey triangle either side
// of the gear: the owner's ID7 Sport picture), never lit; 0.21.0: the icons over the bars in its left wing. 0.12.0 (Dec 9 2026, the owner: a new look after a picture of a lens-shaped
// cluster, warm): AMBER's two dials in the same layer (64 of 64 layers: no room for one of its own; M and AMBER never show together, a morph
// fades one into the other; the road between the dials is the isport layer's). In the picture's px (it is drawn for this panel, 1920 x 720)
// pressed to KY of its height about its top: the two dials are one glass outline, each lobe about its middle (LC; the right one the left's
// mirror image) with a radius that is a short Fourier series of the angle (u_lf, u_lg, u_lh: fitted to the picture); the top's notch round the
// cowl and the bottom's box are smooth steps. Each lobe's scale runs along its outline from the bottom (the speed 0 .. 260 on the left, the
// rpm 0 .. 7 on the right, each on its own knots), the glass lit amber near the value with a flare and a cream beam into the dial, warm lit
// ticks under the outline, the rpm's red end.
// Under the dials (the panel's px): the fuel's bar and pump on the left, the coolant's bar and thermometer on the right. Numerals and
// readings are text layers. No texture read, no loop.
// 0.19.2 (the owner: "remove the LENS look"): LENS's white and blue light, its band along the scale and the blend between the two went
// (0.11.0 drew these dials for it; AMBER had its own outline, ticks, bezel, notch, bottom, box and bars from 0.12.0 to 0.12.1).
uniform vec4 u_sb;   // M's rail: centre x, y, width, height px
uniform vec4 u_sl;   // M: its icons (1: with their words, the text layers), -, the alpha, -
uniform vec4 u_c2;   // M's rail: the triangles' grey
uniform vec4 u_la;   // AMBER: the speed's place on its scale (knots from the 0; -1: none), the rpm's (its own knots), the red end's start, alpha
uniform vec4 u_lb;   // AMBER: the fuel's share (-1: none), the coolant's share (-1: none), -, the rpm scale's end (rad)
uniform vec4 u_lf;   // the outline's radius: cos(k w a) parts, k 1..4
uniform vec4 u_lg;   // sin(k w a) parts, k 1..4
uniform vec4 u_lh;   // its constant, cos(5 w a), cos(6 w a), sin(5 w a) parts
uniform vec4 u_k0;   // the scale's knots 0..3 (rad about LC: atan(-y, -x))
uniform vec4 u_k1;   // knots 4..7
uniform vec4 u_s0;   // 1 / the spans of knots 0..3
uniform vec4 u_s1;   // 1 / the spans of knots 4..7
uniform vec4 u_r0;   // the right scale's knots 0..3 (0.12.1: the rpm's own, a 1000 rpm a knot, at the picture's ticks)
uniform vec4 u_r1;   // its knots 4..7
uniform vec4 u_q0;   // 1 / their spans
uniform vec4 u_q1;

const vec2 LC = vec2(430.0, 328.0);
const float LW = 1.3846154, KX = 0.945, KY = 0.97, AY = 52.0, LL = 126.0;    // the series' frequency (360 / 260), the width (0.23.1), the height, its anchor, px per knot (LN)
const vec3 GLA = vec3(1.0, 0.56, 0.3), FLA = vec3(1.0, 0.86, 0.7), LIA = vec3(0.36, 0.2, 0.1), BAA = vec3(0.96, 0.87, 0.78);     // the glow, the flare and the beam, the lit ticks, the bars and icons

// M's icons over the bars in its left wing (0.21.0; the horizon layer's bars; shared/nsk_model.js's MW.icon): an oil can with a thermometer; a
// turbocharger (its housing, its outlet and inlet, eight blades)
float icons(vec2 p) {
    float two = step(317.0, p.y);
    vec2 o = p - vec2(222.0, 257.0 + 119.0 * two);
    float r = length(o), oil = min(min(abs(sdBox(o - vec2(-3.0, 7.0), vec2(12.0, 5.5), 2.0)), abs(o.y - 10.0 + 0.6 * o.x) * 0.86 + 9.0 * step(5.5, abs(o.x - 14.5))) - 1.1, max(abs(o.x + 3.0) - 1.5, abs(o.y + 5.0) - 11.0));
    oil = min(min(oil, max(max(abs(o.x - 1.0) - 2.5, abs(mod(o.y + 16.0, 5.0) - 1.0) - 0.9), abs(o.y + 9.0) - 7.0)), length(o - vec2(21.0, 5.0)) - 1.8);
    float tb = max(min(max(abs(o.x - 9.5) - 10.0, abs(o.y + 10.0) - 3.2), max(abs(o.x + 12.0) - 6.0, abs(o.y - 9.5) - 3.0)), 11.5 - r);
    tb = min(min(tb, abs(r - 11.5) - 1.6), max(max(r - 8.4, 2.2 - r), 0.8 - abs(sin(atan(o.y, o.x) * 4.0)) * r * 0.32));
    return cov(mix(oil, tb, two));
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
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
        if (p.x < 250.0) put(acc, u_c2.rgb * 0.88, icons(p) * u_sl.x);
        acc *= u_sl.z;
    }
    if (u_la.w > 0.0) {
        float rt = step(960.0, p.x);
        vec2 q = vec2(960.0 - abs(p.x - 960.0) / KX, AY + (p.y - AY) / KY), d = q - LC;      // the picture's px, on the left; about the dial's middle
        float r = length(d), a = atan(-d.y, -d.x);
        vec4 K4 = vec4(1.0, 2.0, 3.0, 4.0) * LW * a;
        float R = u_lh.x + dot(u_lf, cos(K4)) + dot(u_lg, sin(K4)) + dot(u_lh.yzw, vec3(cos(5.0 * LW * a), cos(6.0 * LW * a), sin(5.0 * LW * a)));
        // the outline: the lobe; over the top the notch round the cowl (y yt; t from it there, so the 260's tick and the band follow it); the
        // bottom's edge, fading inwards; the box under the road (cut where BMW's strip starts). 0.12.1: the picture's notch, bottom and box
        // (the model's LN .notch, bot, box); the lobe (a convex series) and the bottom's line joined by a smooth minimum, a 25 px fillet at the
        // corner (LN.fil: no wave where they meet); the lobe's flat top (within 0.8 px of y 53.5 from x 488) handed to the notch's line over
        // x 500-596. The horizon is isport's.
        float w = clamp((q.x - 581.0) / 145.0, 0.0, 1.0), m = smoothstep(500.0, 596.0, q.x), X = 960.0 - q.x, tl = 620.5 - q.y,
            hs = clamp(0.5 + 0.02 * (tl - R + r), 0.0, 1.0);
        float t = mix(mix(tl, R - r, hs) - 25.0 * hs * (1.0 - hs), (q.y - 53.5 - 73.8 * w * w * (3.0 - 2.0 * w)) * inversesqrt(1.0 + 9.33 * w * w * (1.0 - w) * (1.0 - w)), m);
        float lobe = smoothstep(-1.76, -1.74, a) * max(smoothstep(2.1, 2.07, a), m), yb = 618.7 + 78.0 * smoothstep(193.0, 312.5, X);
        float ln = max(cov(abs(t - 0.6) - 0.7) * lobe, cov(abs(tl - 0.6) - 0.7) * smoothstep(470.0, 482.0, q.x) * smoothstep(565.0, 450.0, q.x))
            + cov(abs(q.y - yb) - 0.7) * step(X, 300.0) * 0.6;
        // the scale along the outline: its place in knots, where it runs (to the 260, to the 7), the value's; the lit part, fading
        // away below the value, as the picture's (0.12.1: its edge smoothed over a pixel, no steps)
        vec4 K0 = mix(u_k0, u_r0, rt), K1 = mix(u_k1, u_r1, rt);
        float u = dot(clamp((a - K0) * mix(u_s0, u_q0, rt), 0.0, 1.0), vec4(1.0)) + dot(clamp((a - K1) * mix(u_s1, u_q1, rt), 0.0, 1.0), vec4(1.0));
        float on = step(K0.x - 0.005, a) * step(a, mix(u_k1.w + 1.0 / u_s1.w, u_lb.w, rt) + 0.005) * lobe;
        float v = mix(u_la.x, u_la.y, rt), sv = step(0.0, v) * on, e = (u - v) * LL, lit = sv * clamp(0.5 - e * r / R, 0.0, 1.0) * exp(e / 110.0);
        l = vec4(0.66, 0.7, 0.78, 1.0) * min(ln, 1.0) * step(p.y, 650.0);
        put(l, vec3(0.95, 0.1, 0.12), (cov(abs(t - 7.0) - 7.0) * 0.6 + exp(-abs(t) / 5.0) * 0.5) * rt * on * step(u_la.z, u));        // the rpm's red end
        // the lit glass: a band (brightest at the outline), a long glow inwards, stronger near the value, fading in over the scale's first
        // third of a knot (no square cut at the 0); the flare on the outline, a line across the band, a beam into the dial (sharp on the
        // scale's unlit side)
        float g = t > 0.0 ? smoothstep(30.0, 24.0, t) * (0.3 + 0.5 * exp(-t / 6.0)) + exp(-t / 80.0) * (0.1125 + 0.6375 * exp(e / 130.0))
            : exp(t / 3.0) * 0.95, eb = e * r / R * mix(1.0, 4.0, step(0.0, e));
        put(l, GLA, g * lit * min(u * 3.0, 1.0));
        put(l, FLA, (exp(-e * e / 50.0 - abs(t) / 12.0) + cov(abs(e) - 1.0) * step(-2.0, t) * smoothstep(30.0, 26.0, t)
            + exp(-eb * eb / (9.6 + t * t * 0.003) - t / 140.0) * step(0.0, t) * 0.9) * sv);
        // ticks under the outline, two a knot (a long one at each: the numerals'; per half thousand on the right), the short ones dimmer, lit warm
        float f = u * 2.0, big = step(mod(floor(f + 0.5), 2.0), 0.5), mj = mix(5.0, 8.0, big);
        put(l, mix(vec3(0.42 + 0.48 * big), LIA, lit), cov(abs(fract(f + 0.5) - 0.5) * LL / 2.0 - 0.9) * cov(abs(t - 7.0 - mj) - mj) * on);
        // under the dials: the bar (its track, lit to the share) and the icon: the fuel's pump on the left, the coolant's thermometer on the right
        // (0.12.1: the row 8 px lower, to y 652)
        float sh = mix(u_lb.x, u_lb.y, rt), hw = mix(137.5, 69.5, rt);
        vec2 bp = p - vec2(mix(294.5, 1805.5, rt), 649.0), ip = p - vec2(mix(103.0, 1677.0, rt), 630.0);
        float bt = length(vec2(max(abs(bp.x) - hw + 3.0, 0.0), bp.y)) - 3.0;
        put(l, vec3(0.2, 0.22, 0.25), cov(bt));
        float ic = rt > 0.5 ? min(min(length(ip - vec2(0.0, 5.0)) - 4.5, length(vec2(ip.x, max(abs(ip.y + 7.0) - 9.0, 0.0))) - 1.6),
                abs(ip.y - 13.0 - 1.5 * sin(ip.x * 0.7)) - 1.0 + step(13.0, abs(ip.x)) * 9.0 + step(abs(ip.x), 4.5) * 9.0)
            : min(min(abs(sdBox(ip - vec2(-4.0, 1.0), vec2(8.0, 13.0), 2.0)) - 1.2, max(abs(ip.x + 4.0) - 5.0, abs(ip.y + 5.0) - 3.5)),
                abs(length(ip - vec2(8.0, 2.0)) - 5.0) - 1.2 + step(ip.x, 8.0) * 9.0);
        put(l, BAA, max(cov(max(bt, bp.x + hw - 2.0 * hw * max(sh, 0.0))) * step(0.0, sh), cov(ic)));
        l *= u_la.w;
    }
    finish(l + acc * (1.0 - l.a), u_t.y * lamps(px));
}
