// Neskuchno M gauges (Dec 5 2026, after the owner's ID7 Sport picture; 0.21.0 after the owner's photo of an M car's cluster): the M look's corner
// arcs: the fuel in the bottom left corner (0, 1/2, 1; a pump and the filler's side beside it) and the coolant, its mirror image, in the
// bottom right one (a thermometer beside it); until 0.20.0 they were the coolant and the oil. Their numerals are text layers.
//   an arc: its rim's outer edge is a superellipse |X / A|^n + |Y / B|^n = 1 round the arc's middle, turned; a value runs along its angle
//   psi = atan(Y / B, X / A) from its low end (at the bottom) to its high one (at the top): a thin glass line, a white rim with a spike at the
//   half and at the top, small ticks at the quarters, dark glass inside it, lit up to the value behind an inner line, a red needle at the
//   value. The low end is red on the fuel's (empty), blue on the coolant's (cold), with a step past the 0; the coolant's top red from the hot
//   mark. Without a value: no needle, nothing lit.
// POKER (0.18.0, redrawn after the owner's picture, Dec 12 2026; a ring of chips round the speed from 0.16.0 to 0.17.3): its two dials in
// this layer too, each part skipped while its alpha is 0 (in a change between M and POKER both show): the speedometer on the left, the rev
// counter on the right (shared/nsk_model.js's PK), each a near-black face, a band of chips (its chips, ivory with a club, are the assist
// layer's) over a shadow, a thin bronze ring inside the band, the ticks inside that (every other one longer), an inner disc with a bronze rim
// and a needle: a glare from the disc to the ring at the value. The speedometer's band dark red, lit up to the speed, its needle red; the rev
// counter's graphite, red from the predicted limit, its ring lit bronze up to the rpm, its needle bronze; both graphite past their scales.
// The numerals, the speed and the gear are text layers.
// Small and without a loop or a texture read; every other look gives it a 1 px rectangle. Only with text layers (its words are text).
uniform vec4 u_ga;   // the left arc's middle x, y, A, B
uniform vec4 u_gb;   // n, the cosine and the sine of its turn, the layer's alpha
uniform vec4 u_gv;   // the fuel's share of the tank (-1: none), the coolant's of its range, the coolant's hot mark, -
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c2;   // blue (rgb), -
uniform vec4 u_pr;   // POKER (0.18.0): its alpha, the rpm's share of 7000 (-1: none), the predicted limit's share, the speed's share of its scale (-1: none)

const float P0 = 0.5236, PS = 2.2689;      // the cold end's psi (30 degrees) and the span to the hot end's (160 degrees)

// POKER: the dial nearer p (s 1: the speedometer, its scale from a0 over sp, rad clockwise from the top; f: the value's share of the scale,
// -1 none; the red's from u_pr.z, the rev counter's): its face, its band, its bronze rings (the ticks and the needle: the hexa layer's)
vec4 dial(vec2 p) {
    vec4 acc = vec4(0.0);
    float s = step(p.x, 960.0), f = mix(u_pr.y, u_pr.w, s);
    vec2 q = p - vec2(mix(1549.0, 371.0, s), 334.0);
    float l = length(q), u = (atan(q.x, -q.y) - mix(-2.2689, -2.9671, s)) / mix(4.5379, 4.7997, s), inS = step(0.0, u) * step(u, 1.0);
    float lit = step(u, f) * step(0.0, f) * inS;
    float red = max(s, step(u_pr.z, u)) * inS;      // the speedometer's band all red, the rev counter's from the predicted limit
    put(acc, vec3(0.93, 0.1, 0.07), exp((259.0 - l) / 6.0) * step(259.0, l) * lit * red * 0.55);      // the lit red's glow outside the band
    put(acc, mix(vec3(0.008), vec3(0.055, 0.052, 0.056), sstep(126.0, 212.0, l)), cov(l - 213.0));
    put(acc, mix(mix(vec3(0.085, 0.085, 0.095), vec3(0.3, 0.025, 0.02), red), mix(vec3(0.36, 0.25, 0.17), vec3(0.93, 0.1, 0.07), red), lit) * (0.7 + 0.4 * sstep(214.0, 256.0, l)), cov(abs(l - 236.0) - 23.0));
    put(acc, vec3(0.78, 0.55, 0.36), cov(abs(l - 207.0) - 0.8) * mix(0.45, 1.0, lit) + cov(abs(l - 126.0) - 0.8) * 0.9);
    return acc;
}

// M's arcs and their icons
vec4 mgauge(vec2 p) {
    float right = step(960.0, p.x);
    vec2 h = vec2(mix(p.x, 1920.0 - p.x, right), p.y);
    if (h.x > 230.0) return vec4(0.0);                                            // nothing of M's
    vec4 acc = vec4(0.0);
    // the arc: px from the rim's outer edge (+ outwards), the value's fraction along it, px along it from the value
    vec2 q = h - u_ga.xy;
    vec2 r = vec2(q.x * u_gb.y + q.y * u_gb.z, q.y * u_gb.y - q.x * u_gb.z) / u_ga.zw;
    vec2 a = abs(r) + 0.0001, pw = pow(a, vec2(u_gb.x));
    float S = pw.x + pw.y, Rr = pow(S, 1.0 / u_gb.x);
    float d = (Rr - 1.0) / length(Rr / S * pw / a / u_ga.zw), i = max(-d, 0.0);
    float L = length(q) * PS, v = (atan(r.y, r.x) - P0) / PS;
    float val = mix(u_gv.x, u_gv.y, right), on = step(0.0, val), lit = on * step(v, val), inA = step(0.0, v) * step(v, 1.0);
    vec3 low = mix(u_c1.rgb, u_c2.rgb, right), rim = mix(u_c0.rgb, low, step(v, 0.11));
    rim = mix(rim, u_c1.rgb, right * step(u_gv.z, v));
    // the glass: its outer line, the dark inside, the lit part behind its inner line
    put(acc, vec3(0.32), cov(abs(d - 5.5) - 0.7) * step(-0.05, v) * step(v, 1.03));
    put(acc, vec3(0.2, 0.2, 0.215), inA * step(3.5, i) * (1.0 - lit) * exp((3.5 - i) / 15.0));
    put(acc, vec3(0.095), inA * cov(3.5 - i) * cov(i - 19.0) * lit);
    put(acc, vec3(0.66, 0.65, 0.68), inA * lit * step(19.0, i) * exp((19.0 - i) / 10.0) * 0.85);
    put(acc, vec3(0.93), inA * lit * cov(abs(i - 19.6) - 1.1));
    // past the low end: a step in from the rim, the end's colour fading away along the arc
    put(acc, low, cov(abs(i - 9.0) - 5.0) * step(v, 0.0) * sstep(-0.21, -0.02, v) + cov(abs(v) * L - 1.3) * cov(i - 14.0) * cov(d));
    // the rim; the quarters' ticks, the half's and the top's spikes, a line fading in from the top's
    float k = floor(v * 4.0 + 0.5), dt = abs(v - k * 0.25) * L, big = step(abs(abs(k - 3.0) - 1.0), 0.1);
    put(acc, rim, cov(abs(i - 1.8) - 1.7) * step(d, 0.5) * inA);
    put(acc, rim, step(d, 0.0) * step(0.5, k) * step(k, 4.5) * cov(i - mix(8.0, 16.0, big)) * cov(dt - mix(1.0, mix(3.2, 1.0, i / 16.0), big)));
    put(acc, mix(u_c0.rgb, u_c1.rgb, right), cov(abs(p.y - 468.0) - 0.9) * step(50.0, h.x) * sstep(96.0, 54.0, h.x));
    // the needle, narrower inwards
    put(acc, u_c1.rgb, cov(abs(v - val) * L - mix(4.3, 1.6, i / 36.0)) * cov(3.0 - i) * cov(i - 36.0) * on);
    // the icons outside the arcs: the fuel's pump with the filler's side, the coolant's thermometer over two waves
    vec2 o = h - vec2(30.5, 613.0);
    float ic;
    if (right < 0.5) {
        vec2 b = o + vec2(3.0, 0.0);
        ic = min(max(sdBox(b, vec2(7.5, 11.5), 1.5), 0.6 - sdBox(b + vec2(0.0, 5.2), vec2(4.8, 3.6), 0.8)), sdBox(b - vec2(0.0, 12.0), vec2(9.5, 1.3), 0.5));
        ic = min(ic, max(abs(sdBox(o - vec2(7.0, 1.0), vec2(4.0, 8.0), 3.0)) - 0.9, 5.0 - o.x));
        ic = min(ic, max(16.0 - o.x, abs(o.y - 1.0) * 0.8 + (o.x - 24.0) * 0.6));
    } else {
        o.x = -o.x;
        float wy = o.y - 1.5 * sin(o.x * 0.62);
        ic = min(sdBox(o + vec2(0.0, 5.0), vec2(1.9, 10.5), 1.9), length(o - vec2(0.0, 6.0)) - 4.2);
        ic = min(ic, max(max(abs(o.x - 4.6) - 3.2, abs(mod(o.y + 15.0, 5.0) - 1.2) - 0.9), abs(o.y + 7.5) - 8.0));
        ic = min(ic, max(max(min(abs(wy - 8.0), abs(wy - 13.0)) - 0.95, abs(o.x) - 15.5), step(wy, 10.5) * (6.5 - abs(o.x))));
    }
    put(acc, vec3(0.8, 0.8, 0.83), cov(ic));
    return acc;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0), k = vec4(0.0);
    if (u_gb.w > 0.0) acc = mgauge(p) * u_gb.w;
    if (u_pr.x > 0.0) k = dial(p) * u_pr.x;
    finish(k + acc * (1.0 - k.a), u_t.y);
}
