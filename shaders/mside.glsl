// Neskuchno M rev counters (0.6.0; redrawn Dec 5 2026 after the owner's ID7 Sport picture, 0.21.0 after the owner's photo of an M car's
// cluster): the M look's two rev counters, the right one the mirror image of the left (x -> 1920 - x). Each a "boomerang": a smooth dark band
// between two hyperbola-branch edges (x = a + b d + c (sqrt(d^2 + r^2) - r), d = y - e), narrow at its ends and wide at its bend, behind a
// black gap in a white rim.
//   ticks: one at each thousand, a spike out of the rim across the gap into the band, longer at the even ones, the rim cut just over it
//   the rpm: a red bar across the band at it, finely hatched; over it a red glow with a fine grid, stronger on the rim's side; under it a grey
//   plate down to 0 with a light edge
//   the red end: a red stripe at the band's outer side from the ceiling up to the scale's top; amber under it from the predicted limit (cold
//   oil), at least 500 rpm under the ceiling (the model's u_st.z)
// The rpm runs evenly along the rim's length (the model fits f(y) on the rim's own terms: u_kf). The numerals are text layers.
// Until 0.20.0 the band was brushed fibre with twelve small ticks a thousand, in a dark housing (the picture's).
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_kr;   // the rim's middle line: a, b, c, r (the rim is 6.1 px wide)
uniform vec4 u_ki;   // the band's inner edge (its bright line)
uniform vec4 u_ke;   // e of the rim and of the inner edge; -; the inner edge's largest x (it stands upright at the top)
uniform vec4 u_kf;   // the rpm fraction f = k0 + k1 y + k2 q + k3 d / q, the rim's d = y - e and q = sqrt(d^2 + r^2) (fitted to its length)
uniform vec4 u_ky;   // the number of 1000 rpm steps, the rev counters' alpha, the top cap's y (at x 647), the cut's y under 0 rpm
uniform vec4 u_st;   // the rpm fraction (-1: no rpm), the red end's start, the amber's start, the shift flash 0..1
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c2;   // amber (rgb), -
uniform vec4 u_c3;   // the band (rgb), -

// an edge at y: its x, the cosine of its slant
vec2 edge(vec4 k, float d) {
    float q = sqrt(d * d + k.w * k.w), s = k.y + k.z * d / q;
    return vec2(k.x + k.y * d + k.z * (q - k.w), inversesqrt(1.0 + s * s));
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    float x = mix(p.x, 1920.0 - p.x, step(960.0, p.x)), y = p.y;
    vec2 R = edge(u_kr, y - u_ke.x), I = edge(u_ki, y - u_ke.y);
    I.x = min(I.x, u_ke.w);
    float xo = R.x - 3.05, xb = R.x + 12.0;                                          // the rim's outer edge; the band's (past the black gap)
    if (x > I.x + 6.0 || x < xo - 6.0) { gl_FragColor = vec4(0.0); return; }         // the middle and the wings: nothing of this layer
    vec4 acc = vec4(0.0);
    float top = u_ky.z - 0.11 * (x - 647.0), cut = u_ky.w, n = u_ky.x;
    float dr = y - u_ke.x, qr = sqrt(dr * dr + u_kr.w * u_kr.w), t = dr / qr;
    float f = u_kf.x + u_kf.y * y + u_kf.z * qr + u_kf.w * t;
    float fy = -(u_kf.y + u_kf.z * t + u_kf.w * u_kr.w * u_kr.w / (qr * qr * qr));  // f per px upwards
    float dn = (f - u_st.x) / fy, on = step(0.0, u_st.x);                            // px above the rpm
    float ri = (x - xo) * R.y, bi = (x - xb) * R.y, ii = (I.x - x) * I.y;            // px in from the rim's outer edge, from the band's, from its inner edge
    vec3 red = mix(u_c1.rgb, vec3(1.0), u_st.w * 0.6);
    // the ground (black in the gap), the band: lighter at its foot and towards the inner side, its edges' thin light lines
    float dE = max(y - cut, top - y), inB = cov(max(max(-bi, -ii), dE)), s = clamp(bi / max((I.x - xb) * R.y, 1.0), 0.0, 1.0);
    put(acc, vec3(0.0), cov(max(max(-ri, -ii), max(top - y, y - cut - 10.0))));
    put(acc, u_c3.rgb * mix(0.55, 1.0, sstep(150.0, 600.0, y)) * mix(0.7, 1.15, s), inB);
    put(acc, vec3(0.66, 0.66, 0.7), inB * exp(-max(bi - 0.5, 0.0) / 1.7) * 0.8);
    // under the rpm: the grey plate, brighter under the bar, its light edge on the three sides
    float pl = on * cov(max(max(1.0 - bi, 1.0 - ii), max(dn + 7.5, y - cut)));
    put(acc, vec3(0.86, 0.87, 0.92) * (0.2 + 0.24 * exp((dn + 7.5) / 110.0)) * mix(0.8, 1.12, s), pl);
    put(acc, vec3(0.88, 0.88, 0.92), pl * (cov(-dn - 9.7) + max(cov(bi - 3.8), cov(ii - 4.5)) * (0.4 + 0.6 * exp((dn + 7.5) / 90.0))));
    // over it: the red glow and its grid (9 px), fading upwards and towards the inner side
    float up = on * step(0.0, dn) * inB, gr = max(cov(abs(fract(x / 9.0) - 0.5) * 9.0 - 0.3), cov(abs(fract(dn / 9.0) - 0.5) * 9.0 - 0.3));
    put(acc, red, up * mix(0.85, 0.3, s) * exp((5.0 - dn) / 26.0));
    put(acc, mix(red, vec3(1.0), 0.25), up * gr * mix(0.55, 0.1, s) * exp((5.0 - dn) / 34.0));
    // the red end and the amber under it: a stripe along the band's outer side, a 3 px gap between them
    float lane = cov(abs(ri - 14.4) - 3.8) * cov(dE), rz = step(u_st.y, f);
    put(acc, red, lane * rz);
    put(acc, u_c2.rgb, lane * step(u_st.z, f) * step((f - u_st.y) / fy, -3.3));
    // the rpm's bar: 10 px, hatched, a lighter line along its top; black under it
    float bar = on * cov(max(max(-bi, -ii), dE));
    put(acc, vec3(0.0), bar * cov(abs(dn + 6.2) - 1.3));
    put(acc, mix(red * mix(0.72, 1.0, step(0.4, fract(x / 3.0))), mix(red, vec3(1.0), 0.45), step(3.6, dn)), bar * cov(abs(dn) - 5.0));
    // the inner edge's line, the top's, the foot: a light line at 0, dark red glass under it
    put(acc, vec3(0.7, 0.7, 0.74) * mix(0.55, 1.0, sstep(120.0, 420.0, y)), cov(abs(ii) - 1.1) * cov(max(top - y, y - cut - 9.5)));
    put(acc, vec3(0.6), cov(abs(y - top) - 0.9) * cov(max(-ri, -ii)) * mix(1.0, 0.25, s));
    float ft = cov(max(max(-ri, -ii), max(cut - y, y - cut - 9.5)));
    put(acc, vec3(0.13, 0.045, 0.05), ft);
    put(acc, vec3(0.8), cov(abs(y - cut) - 1.0) * cov(max(-ri, -ii)) + ft * cov(cut + 8.3 - y) * 0.45);
    // the rim, white, cut just over each tick; the ticks: spikes out of it
    float k = floor(f * n + 0.5), dk = (f - k / n) / fy, tl = mix(24.0, 34.0, 1.0 - mod(k, 2.0)) * mix(0.72, 1.0, step(0.5, k)), w = clamp((x - xo) / tl, 0.0, 1.0);
    put(acc, u_c0.rgb, cov(abs(ri - 2.6) - 2.2) * cov(max(top - y, y - cut - 10.0)));
    put(acc, vec3(0.0), cov(abs(dk - 4.6 + 2.0 * w) - 1.2) * step(-1.0, ri) * step(ri, 10.0));
    put(acc, u_c0.rgb, cov(abs(dk) - mix(3.4, 1.1, w)) * cov(-ri) * cov(x - xo - tl) * cov(y - cut - 4.0));
    finish(acc * u_ky.y, u_t.y);
}
