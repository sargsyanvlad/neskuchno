// Neskuchno M gauges (Dec 5 2026, after the owner's ID7 Sport picture): the M look's coolant arc in the bottom left corner and the oil's, its
// mirror image, in the bottom right; the car seen from above between the tyres' readings in the left wing; the average consumption's and the
// average speed's bars in the right wing. Their numbers and words are text layers.
//   an arc: its rim's outer edge is a superellipse |X / A|^n + |Y / B|^n = 1 round the arc's middle, turned; a value runs along its angle
//   psi = atan(Y / B, X / A) from the cold end (at the bottom, a blue mark) to the hot end (at the top, red from the hot mark): a white rim, a
//   dark track with ticks, an inner line lit from the cold end up to the value with a glow inside it, a red needle across them at the value
// The tyres are drawn neutral, never as a warning (the car's own tyre warning stays the car's).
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
uniform vec4 u_gv;   // the coolant's fraction of its range (-1: none), the oil's, the coolant's hot mark, the oil's
uniform vec4 u_gc;   // the car's middle x, y; the tyres' and the bars' alpha (the info block's setting); the oil's warm mark (-1: none)
uniform vec4 u_r0;   // the consumption's bar: x of its left end, y of the fill's middle, width, fill 0..1 (-1: none)
uniform vec4 u_r1;   // the average speed's bar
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

// M's arcs, car and bars
vec4 mgauge(vec2 p) {
    float right = step(960.0, p.x);
    vec2 h = vec2(mix(p.x, 1920.0 - p.x, right), p.y);
    if (h.x > 460.0) return vec4(0.0);                                            // the middle: nothing of M's
    vec4 acc = vec4(0.0);
    // the arc: px from the rim's outer edge (+ outwards), the value's fraction along it, px along it from the value
    vec2 q = h - u_ga.xy;
    vec2 r = vec2(q.x * u_gb.y + q.y * u_gb.z, q.y * u_gb.y - q.x * u_gb.z) / u_ga.zw;
    vec2 a = abs(r) + 0.0001, pw = pow(a, vec2(u_gb.x));
    float S = pw.x + pw.y, Rr = pow(S, 1.0 / u_gb.x);
    float d = (Rr - 1.0) / length(Rr / S * pw / a / u_ga.zw);
    float L = length(q) * PS, v = (atan(r.y, r.x) - P0) / PS;
    float val = mix(u_gv.x, u_gv.y, right), on = step(0.0, val), below = on * step(v, val);
    float inA = step(-0.02, v) * step(v, 1.02), tr = cov(abs(d + 11.15) - 3.35) * inA;
    put(acc, vec3(0.22, 0.22, 0.24), cov(abs(d - 10.5) - 0.75) * inA);                                // the glass's outer edge
    put(acc, u_c0.rgb, cov(abs(d + 1.95) - 1.95) * sstep(-0.05, 0.0, v) * step(v, 1.02));             // the rim
    put(acc, vec3(0.063, 0.071, 0.078), tr * 0.9);                                                     // the track
    put(acc, vec3(0.32), cov(abs(v - floor(v * 16.0 + 0.5) / 16.0) * L - 0.8) * cov(abs(d + 11.15) - 2.0) * inA);
    put(acc, u_c0.rgb, cov(abs(v - floor(v * 4.0 + 0.5) / 4.0) * L - 1.1) * tr);                       // ticks at the quarters
    put(acc, u_c1.rgb * mix(0.7, 1.0, sstep(-14.5, -3.9, d)), cov(abs(d + 9.2) - 5.3) * step(mix(u_gv.z, u_gv.w, right), v) * inA);   // hot
    put(acc, u_c2.rgb, cov(abs(d + 4.8) - 2.75) * step(-0.21, v) * step(v, -0.02));                    // cold: a blue mark past the rim's end
    put(acc, u_c0.rgb, cov(abs(v - u_gc.w) * L - 1.2) * cov(abs(d + 11.15) - 5.0) * right * step(0.0, u_gc.w));   // the oil's warm mark (0.8.0)
    put(acc, mix(vec3(0.24), vec3(0.91, 0.92, 0.94), below), cov(abs(d + 17.8) - 1.1) * inA);          // the inner line, lit up to the value
    put(acc, vec3(0.95), exp((d + 18.9) / 11.0) * step(d, -18.9) * inA * mix(0.06, 0.5, below));       // and its glow inside
    put(acc, u_c1.rgb, cov(abs(v - val) * L - 3.3) * cov(max(-45.0 - d, d + 1.0)) * on);               // the needle
    // the car seen from above (left; shaders/car.glsl, every look's since Dec 6 2026; 0.10.2: its four wheels, the tyres' lines went)
    carIcon(acc, h - u_gc.xy, 1.0, (1.0 - right) * u_gc.z);
    // the bars (right): the fill with a white top edge, a thin track to the end; the first one an end tick, the second one a scale with quarter ticks
    float two = step(abs(p.y - u_r1.y), abs(p.y - u_r0.y));
    vec4 b = mix(u_r0, u_r1, two);
    vec2 e = p - b.xy;
    float ba = right * u_gc.z, fx = max(b.w, 0.0) * b.z, inb = step(-1.0, e.x) * step(e.x, b.z + 1.0);
    put(acc, vec3(0.5, 0.51, 0.55), cov(abs(e.y + 1.0) - 1.05) * step(fx + 2.0, e.x) * step(e.x, b.z) * ba * mix(1.0, 0.6, two));
    put(acc, mix(vec3(0.52, 0.53, 0.57), vec3(1.0), step(e.y, -2.8)), cov(abs(e.y) - 4.0) * cov(e.x - fx) * step(0.0, e.x) * step(0.0, b.w) * ba);
    put(acc, vec3(0.6), cov(abs(e.x - b.z + 1.65) - 1.65) * cov(abs(e.y - 2.7) - 1.5) * (1.0 - two) * ba);
    put(acc, vec3(0.78), max(cov(abs(e.y - 6.6) - 1.05), cov(abs(e.x - floor(e.x / b.z * 4.0 + 0.5) * b.z / 4.0) - 1.0) * cov(abs(e.y - 7.1) - 3.5)) * inb * two * ba);
    return acc;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0), k = vec4(0.0);
    if (u_gb.w > 0.0) acc = mgauge(p) * u_gb.w;
    if (u_pr.x > 0.0) k = dial(p) * u_pr.x;
    finish(k + acc * (1.0 - k.a), u_t.y);
}
