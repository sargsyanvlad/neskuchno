// Neskuchno WHITE RING (0.9.0): round dials, in Neskuchno's own drawing. Up to five dials in one layer; a pixel
// belongs to the dial in front: dials 0 and 4 (the small ones) the nearer, then 1 and 3, then 2 (the rev counter), each up to 6 px past its
// rim (its shadow over the dial behind it). Each dial has a dark face, a black shadow ring round it and a polished bezel (a thin bright
// rim and a faint line inside it; a wider one part-way through a mode change), and a kind:
//   1 a white-band dial (WHITE RING's rev counter, Dec 5 2026 after the owner's detailed picture): a white ring all round (0.512..0.762 of
//     the radius; the numerals sit on it: dark text layers), the red needle from behind its hub to past the ring, the hub (its ticks, the
//     amber and red ends and the plate are the wring layer's);
//   3 a screen: the face and the bezel only (WHITE RING's scales: the wring layer).
// Kind 2 (FIVE DIAL's needle dial) and the temperature bars went with FIVE DIAL (Dec 6 2026). The scales run clockwise from bottom left to
// bottom right (half the sweep each side of the top). Dial 1 is the speed, dial 2 the rpm (its needle white at the shift flash). The
// numerals, the gear, the speed and every word are text layers.
// 0.15.0: HORIZON in the same layer (its alpha u_hz.x; each part skipped while its alpha is 0): the rpm as dawn on a horizon, under WHITE
// RING's dials in a change between them (horizon() below).
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_d0;   // dial 0: x, y of its middle, radius, value 0..1 (-1: none)
uniform vec4 u_d1;   // dial 1 (the speed)
uniform vec4 u_d2;   // dial 2 (the rpm)
uniform vec4 u_d3;   // dial 3
uniform vec4 u_d4;   // dial 4
uniform vec4 u_kt;   // the kind of dials 0..3 (0: none)
uniform vec4 u_rv;   // the kind of dial 4, the layer's alpha, half the sweep (radians), the shift flash 0..1
uniform vec4 u_st;   // -, -, -, the bezel's half width (px)
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c2;   // amber (rgb), -
uniform vec4 u_c3;   // the rings' light (rgb), -
uniform vec4 u_c4;   // the faces (rgb), -
uniform vec4 u_mp;   // 0.19.0: HORIZON's map window (x, y, w, h; w 0: none): the glow stays off it
uniform vec4 u_hz;   // HORIZON (0.15.0): its alpha, the rpm's share of 7000 (-1: none), where the red ends start (a share of 7000), -
uniform vec4 u_hb;   // HORIZON's row: the coolant's, the oil's, the power's and the torque's bars, each 0..1 (-1: none)

// the distance from p to a dial's edge (+ outside), very far for a dial that is not there
float edgeOf(vec2 p, vec4 d, float k) { return length(p - d.xy) - d.z + step(k, 0.5) * 1e5; }

// 0.15.0, HORIZON (shared/nsk_model.js's HZ; test/model.test.js holds these numbers to it): its sky and floor are the bg layer's; here the
// rpm as dawn on the horizon's line, y = 468 + 16 ((x - 960) / 860)²: the line lit from the middle both ways (its half width 860 px at 7000
// rpm; red past the predicted limit), its glow over and under it, its reflection; the red ends from that limit to the 7; the ticks under the line (a thousand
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

// 0.19.0, HORIZON's map window (rect r: x, y, w, h; w 0: none): how much of a layer stays at p: nothing inside it (corners of 14 px), all outside
float outOf(vec4 r, vec2 p) { return 1.0 - cov(sdBox(p - r.xy - 0.5 * r.zw, 0.5 * r.zw, 14.0)) * step(1.0, r.z); }

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    if (u_hz.x > 0.0) acc = horizon(p) * u_hz.x * outOf(u_mp, p);
    if (u_rv.y > 0.0) {
    // the dial of this pixel
    vec4 D = u_d0;
    float K = u_kt.x, e = edgeOf(p, u_d0, u_kt.x), x;
    x = edgeOf(p, u_d4, u_rv.x); if (x < e) { e = x; D = u_d4; K = u_rv.x; }
    x = edgeOf(p, u_d1, u_kt.y); if (x < max(e, 6.0)) { e = x; D = u_d1; K = u_kt.y; }
    x = edgeOf(p, u_d3, u_kt.w); if (x < max(e, 6.0)) { e = x; D = u_d3; K = u_kt.w; }
    x = edgeOf(p, u_d2, u_kt.z); if (x < max(e, 6.0)) { e = x; D = u_d2; K = u_kt.z; }
    float rev = step(abs(D.x - u_d2.x) + abs(D.y - u_d2.y), 0.5) * step(0.5, u_kt.z);
    vec2 rel = p - D.xy;
    float r = length(rel), R = D.z, S = u_rv.z;
    float ang = atan(rel.x, -rel.y);
    float val = D.w;
    float k1 = step(abs(K - 1.0), 0.5), face = step(0.5, K);
    float thin = step(u_st.w, 2.0);                  // WHITE RING's thin rim
    vec4 dl = vec4(0.0);
    // the shadow ring, the face and the bezel (and the faint line inside WHITE RING's)
    put(dl, vec3(0.0), cov(r - R - 5.0) * face * 0.9);
    put(dl, u_c4.rgb * mix(1.35, 0.55, r / R), cov(r - R) * face * 0.96);
    put(dl, u_c0.rgb * mix(0.3, 0.95, 0.5 + 0.5 * cos(ang * 2.0 + 0.8)), cov(abs(r - R) - u_st.w) * face);
    put(dl, u_c0.rgb * 0.16 * thin, cov(abs(r - R * mix(1.0, 0.955, thin) + 5.0 * (1.0 - thin)) - 1.0) * face * mix(0.6, 1.0, thin));
    // the white band (kind 1) all round
    put(dl, u_c3.rgb, cov(abs(r - R * 0.637) - R * 0.125) * k1);
    // the needle (kind 1: from a tail behind the hub to past the band), its glow, the hub
    float av = (val * 2.0 - 1.0) * S;
    vec2 dir = vec2(sin(av), -cos(av));
    float al = dot(rel, dir), ac = abs(dot(rel, vec2(dir.y, -dir.x))), hub = R * 0.075;
    float dn = max(ac - mix(4.5, 1.2, al / R), max(-R * 0.1 - al, al - R * 0.85));
    float nd = k1 * step(0.0, val);
    put(dl, mix(u_c1.rgb, vec3(1.0), rev * u_rv.w * 0.7), (cov(dn) + 0.35 * exp(-max(dn, 0.0) / 5.0)) * nd);
    put(dl, mix(vec3(0.32), vec3(0.06), r / hub), cov(r - hub) * nd);
    put(dl, u_c0.rgb * 0.6, cov(abs(r - hub) - 1.0) * nd);
    dl *= u_rv.y;
    acc = dl + acc * (1.0 - dl.a);      // WHITE RING's dials over HORIZON's (a change between them)
    }
    finish(acc, u_t.y);
}
