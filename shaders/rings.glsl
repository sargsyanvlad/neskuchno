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

// the distance from p to a dial's edge (+ outside), very far for a dial that is not there
float edgeOf(vec2 p, vec4 d, float k) { return length(p - d.xy) - d.z + step(k, 0.5) * 1e5; }

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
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
    vec4 acc = vec4(0.0);
    // the shadow ring, the face and the bezel (and the faint line inside WHITE RING's)
    put(acc, vec3(0.0), cov(r - R - 5.0) * face * 0.9);
    put(acc, u_c4.rgb * mix(1.35, 0.55, r / R), cov(r - R) * face * 0.96);
    put(acc, u_c0.rgb * mix(0.3, 0.95, 0.5 + 0.5 * cos(ang * 2.0 + 0.8)), cov(abs(r - R) - u_st.w) * face);
    put(acc, u_c0.rgb * 0.16 * thin, cov(abs(r - R * mix(1.0, 0.955, thin) + 5.0 * (1.0 - thin)) - 1.0) * face * mix(0.6, 1.0, thin));
    // the white band (kind 1) all round
    put(acc, u_c3.rgb, cov(abs(r - R * 0.637) - R * 0.125) * k1);
    // the needle (kind 1: from a tail behind the hub to past the band), its glow, the hub
    float av = (val * 2.0 - 1.0) * S;
    vec2 dir = vec2(sin(av), -cos(av));
    float al = dot(rel, dir), ac = abs(dot(rel, vec2(dir.y, -dir.x))), hub = R * 0.075;
    float dn = max(ac - mix(4.5, 1.2, al / R), max(-R * 0.1 - al, al - R * 0.85));
    float nd = k1 * step(0.0, val);
    put(acc, mix(u_c1.rgb, vec3(1.0), rev * u_rv.w * 0.7), (cov(dn) + 0.35 * exp(-max(dn, 0.0) / 5.0)) * nd);
    put(acc, mix(vec3(0.32), vec3(0.06), r / hub), cov(r - hub) * nd);
    put(acc, u_c0.rgb * 0.6, cov(abs(r - hub) - 1.0) * nd);
    acc *= u_rv.y;
    finish(acc, u_t.y);
}
