// Neskuchno M gauges (Dec 5 2026, after the owner's ID7 Sport picture): the M look's coolant arc in the bottom left corner and the oil's, its
// mirror image, in the bottom right; the car seen from above between the tyres' readings in the left wing; the average consumption's and the
// average speed's bars in the right wing. Their numbers and words are text layers.
//   an arc: its rim's outer edge is a superellipse |X / A|^n + |Y / B|^n = 1 round the arc's middle, turned; a value runs along its angle
//   psi = atan(Y / B, X / A) from the cold end (at the bottom, a blue mark) to the hot end (at the top, red from the hot mark): a white rim, a
//   dark track with ticks, an inner line lit from the cold end up to the value with a glow inside it, a red needle across them at the value
// The tyres are drawn neutral, never as a warning (the car's own tyre warning stays the car's).
// POKER (0.16.0): its chips in this layer too, each part skipped while its alpha is 0 (in a change between M and POKER both show): the rpm
// as a ring of chips round the pot (the speed), one every 250 rpm from 0 at the bottom left to 7000 at the bottom right, ivory with blue
// spots up to the rpm, red with ivory ones past the predicted limit, the empty places printed on the felt (red past the limit). The
// numerals are text layers; the stacks are the temps layer's.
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
uniform vec4 u_pr;   // POKER (0.16.0): its alpha, the rpm's share of 7000 (-1: none), the predicted limit's share, -

const float P0 = 0.5236, PS = 2.2689;      // the cold end's psi (30 degrees) and the span to the hot end's (160 degrees)

// POKER: a casino chip (q: px from its middle, r its radius): the shadow, the body, 16 spots round its rim, the inner ring
void chip(inout vec4 acc, vec2 q, float r, vec3 c, vec3 e, float k) {
    float d = length(q) - r;
    put(acc, vec3(0.0), exp(-max(length(q - vec2(1.5, 2.5)) - r, 0.0) / 2.5) * 0.35 * k);
    put(acc, c, cov(d) * k);
    put(acc, e, (cov(abs(d + r * 0.2) - r * 0.17) * step(0.5, fract(atan(q.y, q.x) * 2.5465)) + cov(abs(d + r * 0.48) - 0.6) * 0.75) * k);
}
// POKER: the ring of chips (the nearest place to each px)
vec4 poker(vec2 p) {
    vec4 acc = vec4(0.0);
    vec3 iv = vec3(0.984, 0.973, 0.945), rd = vec3(0.784, 0.063, 0.18);
    vec2 q = p - vec2(960.0, 432.0);
    float i = clamp(floor((atan(q.x, -q.y) + 2.1817) / 0.15583 + 0.5), 0.0, 28.0), t = i * 0.15583 - 2.1817, v = i / 28.0;
    vec2 c = q - 288.0 * vec2(sin(t), -cos(t));
    float hot = step(u_pr.z, v + 0.0001), lit = clamp((u_pr.y - v) * 28.0 + 1.0, 0.0, 1.0) * step(0.03, u_pr.y);     // none under 210 rpm (READY)
    put(acc, mix(vec3(0.24, 0.6, 0.42), vec3(0.82, 0.31, 0.35), hot), cov(abs(length(c) - 14.5) - 1.0) * (1.0 - lit) * mix(0.5, 0.75, hot));
    chip(acc, c, 15.5, mix(iv, rd, hot), mix(vec3(0.17, 0.42, 0.84), iv, hot), lit);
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
    if (u_pr.x > 0.0) k = poker(p) * u_pr.x;
    finish(k + acc * (1.0 - k.a), u_t.y);
}
