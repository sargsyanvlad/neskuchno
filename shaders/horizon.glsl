// Neskuchno HORIZON (0.15.0): the rpm as dawn on a horizon, its scale's ticks and the row's bars, in Neskuchno's own drawing. Its sky and floor
// are the bg layer's, its numerals and words text layers. Until 0.19.3 (WHITE RING taken out) it was a part of WHITE RING's layer, rings.
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_mp;   // 0.19.0: the map window (x, y, w, h; w 0: none): the glow stays off it
uniform vec4 u_hz;   // its alpha, the rpm's share of 7000 (-1: none), where the red ends start (a share of 7000), -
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

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    if (u_hz.x > 0.0) acc = horizon(p) * u_hz.x * outOf(u_mp, p);
    finish(acc, u_t.y);
}
