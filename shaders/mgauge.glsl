// Neskuchno M gauges (Dec 5 2026, after the owner's ID7 Sport picture; 0.21.0 after the owner's photo of an M car's cluster): the M look's corner
// arcs: the fuel's in the bottom left corner and the coolant's, its mirror image, in the bottom right one (the coolant's and the oil's until
// 0.20.0; the bg layer draws a pump and a thermometer beside them), and in the right wing, the widget, the hairlines and its page's icons
// (0.22.0: one page at a time). Their numbers and words are text layers.
//   an arc: its rim's outer edge is a superellipse |X / A|^n + |Y / B|^n = 1 round the arc's middle, turned; a value runs along its angle
//   psi = atan(Y / B, X / A) from the low end (at the bottom, a red mark for the fuel's empty, a blue one for the coolant's cold) to the high end
//   (at the top; the coolant's red from the hot mark): a white rim, a
//   dark track with ticks, an inner line lit from the cold end up to the value with a glow inside it, a red needle across them at the value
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
uniform vec4 u_wp;   // the right wing: its alpha (the info block's setting), its page (0 the trip, 1 now playing, 2 the consumption, 3 the tyres), -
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
    vec2 q = p - vec2(mix(1527.0, 393.0, s), 334.0);
    float l = length(q), u = (atan(q.x, -q.y) - mix(-2.2689, -2.9671, s)) / mix(4.5379, 4.7997, s), inS = step(0.0, u) * step(u, 1.0);
    float lit = step(u, f) * step(0.0, f) * inS;
    float red = max(s, step(u_pr.z, u)) * inS;      // the speedometer's band all red, the rev counter's from the predicted limit
    put(acc, vec3(0.93, 0.1, 0.07), exp((259.0 - l) / 6.0) * step(259.0, l) * lit * red * 0.55);      // the lit red's glow outside the band
    put(acc, mix(vec3(0.008), vec3(0.055, 0.052, 0.056), sstep(126.0, 212.0, l)), cov(l - 213.0));
    put(acc, mix(mix(vec3(0.085, 0.085, 0.095), vec3(0.3, 0.025, 0.02), red), mix(vec3(0.36, 0.25, 0.17), vec3(0.93, 0.1, 0.07), red), lit) * (0.7 + 0.4 * sstep(214.0, 256.0, l)), cov(abs(l - 236.0) - 23.0));
    put(acc, vec3(0.78, 0.55, 0.36), cov(abs(l - 207.0) - 0.8) * mix(0.45, 1.0, lit) + cov(abs(l - 126.0) - 0.8) * 0.9);
    return acc;
}

// M's right wing (0.21.0; the numbers: shared/nsk_model.js's MW): the hairlines (grey, a brighter slanted piece at the end and two slashes) under
// the header and under the page, and the page's icons (0.22.0): the trip's two lines (a dot, an arrow and a stop: the distance; a gauge: the
// average speed), now playing (a note), the consumption (a drop): how much of p they cover, and how bright
vec2 widget(vec2 p) {
    float dn = step(376.0, p.y), w = floor((p.y - 323.0) / 54.0), k = u_wp.y < 0.5 ? w + 9.0 * step(1.5, w) : u_wp.y + 1.0 + 9.0 * abs(w);      // k: the icon at p (0 .. 3)
    vec2 e = vec2(mix(1783.0, 1738.0, dn) - p.x, p.y - mix(300.0, 452.0, dn)), o = p - vec2(1494.0, 350.0 + 54.0 * w), n = o - vec2(3.6, 1.6 * step(o.x, 3.6));
    float u = e.x - e.y * 0.8, r = length(o), ic;
    if (k < 0.5) ic = min(min(length(o + vec2(14.0, 0.0)) - 2.6, max(abs(o.x + 2.5) - 6.0, abs(o.y) - 1.2)), min(max(3.0 - o.x, abs(o.y) * 0.8 + (o.x - 11.5) * 0.6), max(abs(o.x - 14.5) - 1.0, abs(o.y) - 8.0)));
    else if (k < 1.5) ic = min(max(abs(r - 12.0) - 1.2, o.y - 7.0), max(abs(o.x * 0.88 - o.y * 0.47 + 0.3) - 1.2, abs(o.y + 2.0) - 4.5));
    else if (k < 2.5) ic = min(min(length(vec2(abs(n.x) - 6.0, n.y - 7.0) + vec2(2.4, 0.0)) - 3.6, max(abs(abs(n.x) - 6.0) - 1.0, abs(n.y + 1.0) - 8.0)), max(abs(o.y + 8.3 + 0.2 * o.x) - 2.2, abs(n.x) - 7.0));
    else ic = abs(mix(length(o - vec2(0.0, 3.5)) - 8.0, abs(o.x) * 0.87 - (o.y + 12.5) * 0.5, step(o.y, -0.5))) - 1.1;
    ic = cov(ic) * step(0.0, k) * step(k, 3.5);
    float l = cov(abs(e.y) - 1.0) * cov(1447.0 - p.x) * cov(52.0 - u);
    float s = cov(abs(e.y) - 2.6) * cov(min(abs(u - 32.0) - 17.0, min(abs(u - 9.5) - 1.2, abs(u - 4.0) - 1.0)) * 0.8);
    return vec2(max(max(l, s), ic), mix(mix(0.42, 0.78, s), 0.87, ic));
}

// M's arcs and its right wing's lines
vec4 mgauge(vec2 p) {
    float right = step(960.0, p.x);
    vec2 h = vec2(mix(p.x, 1920.0 - p.x, right), p.y);
    vec4 acc = vec4(0.0);
    if (p.x > 1440.0 && u_wp.x > 0.0) {
        vec2 t = widget(p);
        put(acc, vec3(1.0, 1.0, 1.035) * t.y, t.x * u_wp.x);
    }
    if (h.x > 260.0) return acc;                                                  // no arc there
    // the arc: px from the rim's outer edge (+ outwards), the value's fraction along it, px along it from the value
    vec2 q = h - u_ga.xy;
    vec2 r = vec2(q.x * u_gb.y + q.y * u_gb.z, q.y * u_gb.y - q.x * u_gb.z) / u_ga.zw;
    vec2 a = abs(r) + 0.0001, pw = pow(a, vec2(u_gb.x));
    float S = pw.x + pw.y, Rr = pow(S, 1.0 / u_gb.x);
    float d = (Rr - 1.0) / length(Rr / S * pw / a / u_ga.zw);
    float L = length(q) * PS, v = (atan(r.y, r.x) - P0) / PS;
    float val = mix(u_gv.x, u_gv.y, right), on = step(0.0, val), below = on * step(v, val);
    vec3 low = mix(u_c1.rgb, u_c2.rgb, right);
    float inA = step(-0.02, v) * step(v, 1.02), tr = cov(abs(d + 11.15) - 3.35) * inA;
    put(acc, vec3(0.22, 0.22, 0.24), cov(abs(d - 10.5) - 0.75) * inA);                                // the glass's outer edge
    put(acc, u_c0.rgb, cov(abs(d + 1.95) - 1.95) * sstep(-0.05, 0.0, v) * step(v, 1.02));             // the rim
    put(acc, vec3(0.063, 0.071, 0.078), tr * 0.9);                                                     // the track
    put(acc, vec3(0.32), cov(abs(v - floor(v * 16.0 + 0.5) / 16.0) * L - 0.8) * cov(abs(d + 11.15) - 2.0) * inA);
    put(acc, u_c0.rgb, cov(abs(v - floor(v * 4.0 + 0.5) / 4.0) * L - 1.1) * tr);                       // ticks at the quarters
    put(acc, u_c1.rgb * mix(0.7, 1.0, sstep(-14.5, -3.9, d)), cov(abs(d + 9.2) - 5.3) * step(u_gv.z, v) * right * inA);   // hot (the coolant's)
    put(acc, low, cov(abs(d + 4.8) - 2.75) * step(-0.21, v) * step(v, -0.02));                         // the low end: a mark past the rim's end, red (empty) or blue (cold)
    put(acc, mix(vec3(0.24), vec3(0.91, 0.92, 0.94), below), cov(abs(d + 17.8) - 1.1) * inA);          // the inner line, lit up to the value
    put(acc, vec3(0.95), exp((d + 18.9) / 11.0) * step(d, -18.9) * inA * mix(0.06, 0.5, below));       // and its glow inside
    put(acc, u_c1.rgb, cov(abs(v - val) * L - 3.3) * cov(max(-45.0 - d, d + 1.0)) * on);               // the needle
    return acc;
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec4 acc = vec4(0.0), k = vec4(0.0);
    if (u_gb.w > 0.0) acc = mgauge(p) * u_gb.w;
    if (u_pr.x > 0.0) k = dial(p) * u_pr.x;
    finish(k + acc * (1.0 - k.a), u_t.y * lamps(px));
}
