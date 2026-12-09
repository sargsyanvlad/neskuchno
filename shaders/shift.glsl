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

const vec2 LC = vec2(430.0, 328.0);
const float LW = 1.3846154, KY = 0.97, AY = 52.0, LL = 126.0;    // the series' frequency (360 / 260), the height, its anchor, px per knot (LN)
const vec3 GLW = vec3(0.86, 0.92, 1.0);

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
        // bottom's edge, fading inwards; the box under the road (cut where BMW's strip starts)
        float w = clamp((q.x - 581.0) / 145.0, 0.0, 1.0), m = smoothstep(584.0, 596.0, q.x), X = 960.0 - q.x;
        float t = mix(R - r, (q.y - 53.5 - 72.0 * w * w * (3.0 - 2.0 * w)) * inversesqrt(1.0 + 8.88 * w * w * (1.0 - w) * (1.0 - w)), m);
        float lobe = smoothstep(-1.76, -1.74, a) * max(smoothstep(2.1, 2.07, a), m), yb = 601.5 + 78.0 * smoothstep(195.0, 305.0, X), fx = smoothstep(560.0, 380.0, X);
        // the horizon between the dials (the road and the car are the isport layer's): a blue haze, the hills dark against it
        put(l, vec3(0.18, 0.25, 0.34), exp((q.y - 296.0) / 36.0) * step(q.y, 298.0) * fx);
        put(l, vec3(0.03, 0.045, 0.065), cov(300.0 - 32.0 * exp(-(X - 280.0) * (X - 280.0) / 14000.0) - q.y) * step(q.y, 298.0) * fx);
        float ln = cov(abs(t - 0.6) - 0.7) * lobe + (cov(abs(q.y - 603.5) - 0.7) * smoothstep(470.0, 482.0, q.x) * smoothstep(565.0, 450.0, q.x)
            + cov(abs(q.y - yb) - 0.7) * step(X, 300.0) * 0.6);
        // the scale along the outline: its place in knots, where it runs (to the 260, to the 7), the value's
        float u = dot(clamp((a - u_k0) * u_s0, 0.0, 1.0), vec4(1.0)) + dot(clamp((a - u_k1) * u_s1, 0.0, 1.0), vec4(1.0));
        float on = step(u_k0.x - 0.02, a) * step(a, mix(u_k1.w + 1.0 / u_s1.w, u_lb.w, rt) + 0.02) * lobe;
        float v = mix(u_la.x, u_la.y, rt), sv = step(0.0, v) * on, lit = sv * step(u, v), e = (u - v) * LL;
        float band = smoothstep(-1.0, 1.0, t) * smoothstep(30.0, 26.0, t) * on;
        put(l, vec3(0.66, 0.7, 0.78), min(ln + band * 0.14, 1.0) * step(p.y, 650.0));
        put(l, vec3(0.95, 0.1, 0.12), (cov(abs(t - 4.0) - 4.0) * 0.9 + exp(-abs(t) / 5.0) * 0.5) * rt * on * step(u_la.z, u));        // the rpm's red end
        // the lit glass: the band (brightest at the outline), a long glow inwards, stronger near the value; the flare on the outline, a
        // white line across the band, a beam into the dial (sharp on the scale's unlit side)
        float g = t > 0.0 ? smoothstep(30.0, 24.0, t) * (0.3 + 0.5 * exp(-t / 6.0)) + exp(-t / 80.0) * 0.75 * (0.15 + 0.85 * exp(e / 130.0))
            : exp(t / 3.0) * 0.95, eb = e * r / R * mix(1.0, 4.0, step(0.0, e));
        put(l, GLW, g * lit + (exp(-e * e / 50.0 - abs(t) / 12.0) + cov(abs(e) - 1.0) * step(-2.0, t) * smoothstep(30.0, 26.0, t)
            + exp(-eb * eb / (64.0 + t * t * 0.02) - t / 90.0) * step(0.0, t) * 0.3) * sv);
        // ticks under the outline: one per half knot on the left, per half thousand on the right; the knots' longer
        float n = mix(2.0, u_lb.z, rt), f = u * n, mj = mix(5.0, 8.0, 1.0 - mod(floor(f + 0.5), 2.0));
        put(l, mix(vec3(mj * 0.06 + 0.42), vec3(0.22, 0.27, 0.36), lit), cov(abs(fract(f + 0.5) - 0.5) * LL / n - 0.9) * cov(abs(t - 7.0 - mj) - mj) * on);
        // under the dials: the bar (its track, lit to the share) and the icon: the fuel's pump on the left, the coolant's thermometer on the right
        float sh = mix(u_lb.x, u_lb.y, rt), hw = mix(137.5, 69.5, rt);
        vec2 bp = p - mix(vec2(294.5, 641.0), vec2(1805.5, 641.0), rt), ip = p - mix(vec2(103.0, 622.0), vec2(1677.0, 622.0), rt);
        float bt = length(vec2(max(abs(bp.x) - hw + 3.0, 0.0), bp.y)) - 3.0;
        put(l, vec3(0.2, 0.22, 0.25), cov(bt));
        float ic = rt > 0.5 ? min(min(length(ip - vec2(0.0, 5.0)) - 4.5, length(vec2(ip.x, max(abs(ip.y + 7.0) - 9.0, 0.0))) - 1.6),
                abs(ip.y - 13.0 - 1.5 * sin(ip.x * 0.7)) - 1.0 + step(13.0, abs(ip.x)) * 9.0 + step(abs(ip.x), 4.5) * 9.0)
            : min(min(abs(sdBox(ip - vec2(-4.0, 1.0), vec2(8.0, 13.0), 2.0)) - 1.2, max(abs(ip.x + 4.0) - 5.0, abs(ip.y + 5.0) - 3.5)),
                abs(length(ip - vec2(8.0, 2.0)) - 5.0) - 1.2 + step(ip.x, 8.0) * 9.0);
        put(l, vec3(0.88, 0.9, 0.94), max(cov(max(bt, bp.x + hw - 2.0 * hw * max(sh, 0.0))) * step(0.0, sh), cov(ic)));
        l *= u_la.w;
    }
    finish(l + acc * (1.0 - l.a), u_t.y);
}
