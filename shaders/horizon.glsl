// Neskuchno HORIZON (0.15.0): the rpm as dawn on a horizon, its scale's ticks and the row's bars, in Neskuchno's own drawing. Its sky and floor
// are the bg layer's, its numerals and words text layers. Until 0.19.3 (WHITE RING taken out) it was a part of WHITE RING's layer, rings.
// 0.21.0: the gauges in M's left wing in this layer too (after the owner's photo of an M car's cluster): the oil temperature's and the boost's
// bars (their numbers are text layers, their icons the shift layer's); 0.22.0: a third one in the right wing, the current consumption's. One of the three looks shows this layer at a time (a change fades one
// into the other).
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_mp;   // 0.19.0: the map window (x, y, w, h; w 0: none): the glow stays off it
uniform vec4 u_hz;   // its alpha, the rpm's share of 7000 (-1: none), where the red ends start (a share of 7000), -
uniform vec4 u_lv;   // AMBER's road (0.20.0: here from isport): its alpha, -
uniform vec4 u_wa;   // M's bars: their alpha, the consumption's bar: its share, its mark at the average (-1: none), 1 while its page shows
uniform vec4 u_wb;   // the oil's and the boost's shares of their bars (-1: none), the oil's hot mark, its warm mark (-1: none)
uniform vec4 u_hb;   // the row: the coolant's, the oil's, the power's and the torque's bars, each 0..1 (-1: none)

// The numbers are shared/nsk_model.js's HZ (test/model.test.js holds them to it). The rpm as dawn on the horizon's line,
// y = 468 + 16 ((x - 960) / 860)²: the line lit from the middle both ways (its half width 860 px at 7000 rpm; red past the predicted limit), its glow over and under it, its reflection; the red ends from that limit to the 7; the ticks under the line (a thousand
// every 860 / 7 px from the 1, lit by the dawn, red from the limit; quarters between); the row's four bars (0.17.2: 210 px, spread out). The
// numerals, the speed and every word are text layers.
vec4 horizon(vec2 p) {
    vec4 a = vec4(0.0);
    float dx = p.x - 960.0, ax = abs(dx) / 860.0, dy = p.y - 468.0 - 16.0 * ax * ax, lit = u_hz.y, on = clamp(lit * 12.0, 0.0, 1.0), e = step(ax, 1.003);     // (the light fades out under 600 rpm)
    // the dawn: its glow round the line's middle and its reflection, as wide as the rpm
    float rx = max(lit, 0.002) * 860.0, r = length(vec2(dx / (rx * 1.35), (p.y - 468.0) / 150.0));
    vec3 gc = mix(vec3(0.812, 0.918, 1.0), vec3(0.247, 0.663, 1.0), sstep(0.0, 0.35, r));
    put(a, mix(gc, vec3(0.039, 0.227, 0.541), sstep(0.35, 1.0, r)), mix(0.55, 0.3, clamp(r / 0.35, 0.0, 1.0)) * (1.0 - sstep(0.35, 1.0, r)) * on);
    put(a, vec3(0.486, 0.769, 1.0), 0.28 * clamp(1.0 - length(vec2(dx / (rx * 1.2), (p.y - 470.0) / 70.0)), 0.0, 1.0) * on);
    // the line, its red ends, the beam (white in the middle, blue and fading to its ends) with its glow
    put(a, vec3(0.165, 0.239, 0.361), cov(abs(dy) - 1.0) * e);
    put(a, vec3(1.0, 0.231, 0.188), cov(abs(dy) - 1.5) * step(u_hz.z, ax) * e * 0.75);
    float u = ax / max(lit, 0.002);
    vec3 bc = mix(mix(vec3(1.0), vec3(0.486, 0.784, 1.0), sstep(0.0, 0.5, u)), vec3(1.0, 0.231, 0.188), step(u_hz.z, ax));      // red past the limit
    put(a, bc, (cov(abs(dy) - 1.5) + 0.5 * exp(-abs(dy) / 4.0)) * (1.0 - sstep(0.5, 1.0, u)) * on);
    // the ticks: the thousands from the 1 (4..16 px under the line), the halves and the quarters between them (to 11 and 8 px)
    float q = ax * 7.0, tq = abs(fract(q + 0.5) - 0.5), hl = step(abs(fract(q * 2.0 + 0.5) - 0.5), 0.1);
    float tk = cov(tq * 122.857 - 1.0) * step(4.0, dy) * step(dy, 16.0) * step(0.5, q) * e;
    float tm = cov(abs(fract(q * 4.0 + 0.5) - 0.5) * 30.714 - 0.75) * step(4.0, dy) * step(dy, mix(8.0, 11.0, hl)) * step(0.2, tq) * e;
    vec3 tc = mix(vec3(0.49, 0.553, 0.651), vec3(0.812, 0.918, 1.0), step(q, lit * 7.0) * on);
    put(a, mix(tc, vec3(1.0, 0.353, 0.31), step(u_hz.z * 7.0 - 0.01, q)), tk);
    put(a, vec3(0.255, 0.314, 0.416), tm * 0.9);
    // the row's bars: the coolant's and the oil's (blue) on the left, the power's and the torque's (white) on the right
    float rt = step(960.0, p.x), bx = mix(mix(150.0, 420.0, step(390.0, p.x)), mix(1290.0, 1560.0, step(1530.0, p.x)), rt);
    float bv = mix(mix(u_hb.x, u_hb.y, step(390.0, p.x)), mix(u_hb.z, u_hb.w, step(1530.0, p.x)), rt);
    put(a, vec3(0.106, 0.149, 0.22), cov(sdBox(p - vec2(bx + 105.0, 633.5), vec2(105.0, 1.5), 1.5)));
    put(a, mix(vec3(0.373, 0.714, 1.0), vec3(0.875, 0.91, 0.961), rt), cov(sdBox(p - vec2(bx + 105.0 * bv, 633.5), vec2(105.0 * bv, 1.5), 1.5)) * step(0.01, bv));
    return a;
}

// 0.19.0, the map window (rect r: x, y, w, h; w 0: none): how much of a layer stays at p: nothing inside it (corners of 14 px), all outside
float outOf(vec4 r, vec2 p) { return 1.0 - cov(sdBox(p - r.xy - 0.5 * r.zw, 0.5 * r.zw, 14.0)) * step(1.0, r.z); }

// AMBER's road at night between its dials (the shift layer's), with the horizon (0.12.0; in ID8 SPORT's layer until 0.20.0: one look at a time shows
// this layer, a morph fades one into the other): a warm glow, dark hills, dashed lane lines in perspective, in the picture's px pressed to 0.97 of
// its height about its top (as the dials). The car on it is the isgauge layer's.
vec4 road(vec2 p) {
    vec4 l = vec4(0.0);
    vec2 h = vec2(abs(p.x - 960.0), 52.0 + (p.y - 52.0) / 0.97);     // about the middle
    float dy = h.y - 252.0, fx = smoothstep(560.0, 380.0, h.x);
    // the horizon over the road (0.12.1: here from the shift layer): a warm glow in the middle, the hills dark against it
    put(l, vec3(0.5, 0.41, 0.43), exp((h.y - 296.0) / 40.0 - h.x * h.x / 70000.0) * step(h.y, 298.0) * fx);
    put(l, vec3(0.03, 0.045, 0.065), cov(300.0 - 32.0 * exp(-(h.x - 280.0) * (h.x - 280.0) / 14000.0) - h.y) * step(h.y, 298.0) * fx);
    // the road under the horizon, darker nearer; its lane lines in perspective, dashed (shorter far away), fading out at the dials' foot
    put(l, vec3(0.07, 0.1, 0.135), fx * step(298.0, h.y) * exp((298.0 - h.y) / 160.0) * smoothstep(600.0, 560.0, h.y));
    put(l, vec3(0.86, 0.89, 0.93), cov(abs(h.x - 0.95 * dy) - 0.6 - dy * 0.016) * step(fract(620.0 / max(dy, 1.0)), 0.45)
        * smoothstep(300.0, 345.0, h.y) * smoothstep(595.0, 555.0, h.y) * 0.85);
    return l;
}

// M's left wing (the numbers: shared/nsk_model.js's MW, test/model.test.js holds them): two bars as the right wing's until 0.20.0 (the average
// consumption's and speed's, their mirror image): the fill with a white top edge, a thin track to the end (the oil's red past its hot mark), a
// scale with quarter ticks under it; the oil's warm mark across its bar. The right wing's one (0.22.0, on its page) drawn the same, its mark at
// the average
vec4 wing(vec2 p) {
    vec4 a = vec4(0.0);
    float two = step(345.0, p.y), r = step(960.0, p.x), f = mix(mix(u_wb.x, u_wb.y, two), u_wa.y, r), fx = max(f, 0.0) * 217.8, m = mix(mix(u_wb.w, -1.0, two), u_wa.z, r);
    vec2 e = p - vec2(199.0 + 1285.0 * r, 286.2 + 119.2 * two - 12.4 * r);
    put(a, mix(vec3(0.5, 0.51, 0.55), vec3(0.86, 0.06, 0.09), step(u_wb.z * 217.8, e.x) * (1.0 - two)), cov(abs(e.y + 1.0) - 1.05) * step(fx + 2.0, e.x) * step(e.x, 217.8));
    put(a, mix(vec3(0.52, 0.53, 0.57), vec3(1.0), step(e.y, -2.8)), cov(abs(e.y) - 4.0) * cov(e.x - fx) * step(0.0, e.x) * step(0.0, f));
    put(a, vec3(0.78), max(cov(abs(e.y - 6.6) - 1.05), cov(abs(e.x - floor(e.x / 54.45 + 0.5) * 54.45) - 1.0) * cov(abs(e.y - 7.1) - 3.5)) * step(-1.0, e.x) * step(e.x, 218.8));
    put(a, vec3(1.0), step(0.0, m) * cov(abs(e.x - m * 217.8) - 1.2) * cov(abs(e.y + 1.0) - 7.5));
    return a * max(1.0 - r, u_wa.w * two);
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec4 acc = vec4(0.0);
    if (u_hz.x > 0.0) acc = horizon(p) * u_hz.x * outOf(u_mp, px);
    if (u_lv.x > 0.0) { vec4 l = road(p) * u_lv.x; acc = l + acc * (1.0 - l.a); }
    if (u_wa.x > 0.0) { vec4 l = wing(p) * u_wa.x; acc = l + acc * (1.0 - l.a); }
    finish(acc, u_t.y * lamps(px));
}
