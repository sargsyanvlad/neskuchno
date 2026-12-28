// Neskuchno M rev counters (0.6.0; redrawn Dec 5 2026 after the owner's ID7 Sport picture): the M look's two rev counters, the right one the
// mirror image of the left (x -> 1920 - x). Each a "boomerang": a band of brushed fibre between two hyperbola-branch edges
// (x = a + b d + c (sqrt(d^2 + r^2) - r), d = y - e), narrow at its ends and wide at its bend, in a white rim, in a dark housing.
//   ticks: horizontal, from the rim into the band: long at the even thousands, shorter at the odd ones and 0, twelve small ones between
//   the rpm: the band lit from 0 up to it (brightest just under it), a red bar across the band at it, a red glow fading above it
//   the red end: a red stripe in the band from the ceiling up to the scale's top, a bar across it there; amber under it from the predicted
//   limit (cold oil), at least 500 rpm under the ceiling (the model's u_st.z); the rim splits in two lines beside it and beside the lit part
// The rpm runs evenly along the rim's length (the model fits f(y) on the rim's own terms: u_kf). The numerals are text layers.
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_kr;   // the rim's middle line: a, b, c, r (the rim is 6.1 px wide; the band starts at its inner side)
uniform vec4 u_ki;   // the band's inner edge (its bright line)
uniform vec4 u_ke;   // e of the rim and of the inner edge; the rim's length from 0 to the top (px); the inner edge's largest x (it stands upright at the top)
uniform vec4 u_kf;   // the rpm fraction f = k0 + k1 y + k2 q + k3 d / q, the rim's d = y - e and q = sqrt(d^2 + r^2) (fitted to its length)
uniform vec4 u_ky;   // the number of 1000 rpm steps, the rev counters' alpha, the top cap's y (at x 647), the cut's y under 0 rpm
uniform vec4 u_st;   // the rpm fraction (-1: no rpm), the red end's start, the amber's start, the shift flash 0..1
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c2;   // amber (rgb), -
uniform vec4 u_c3;   // the fibre's crest (rgb), -

// an edge at y: its x, the cosine of its slant, the sine (signed as dx / dy)
vec3 edge(vec4 k, float d) {
    float q = sqrt(d * d + k.w * k.w), s = k.y + k.z * d / q, c = inversesqrt(1.0 + s * s);
    return vec3(k.x + k.y * d + k.z * (q - k.w), c, s * c);
}

void main() {
    vec2 p = at(u_box.xy + v_uv * u_box.zw);
    float x = mix(p.x, 1920.0 - p.x, step(960.0, p.x)), y = p.y;
    vec3 R = edge(u_kr, y - u_ke.x), I = edge(u_ki, y - u_ke.y);
    I.x = min(I.x, u_ke.w);
    float xo = R.x - 3.05, xb = R.x + 3.05;                                          // the rim's outer edge; the band's
    float hw = 14.0 + 13.0 * sstep(300.0, 130.0, y);                                 // the housing outside the rim, wider at the top
    if (x > I.x + 8.0 || x < xo - hw - 14.0) { gl_FragColor = vec4(0.0); return; }   // the middle and the wings: nothing of this layer
    vec4 acc = vec4(0.0);
    float top = u_ky.z - 0.11 * (x - 647.0), cut = u_ky.w, n = u_ky.x;
    float dr = y - u_ke.x, qr = sqrt(dr * dr + u_kr.w * u_kr.w), t = dr / qr;
    float f = u_kf.x + u_kf.y * y + u_kf.z * qr + u_kf.w * t;
    float fy = -(u_kf.y + u_kf.z * t + u_kf.w * u_kr.w * u_kr.w / (qr * qr * qr));  // f per px upwards
    float fn = u_st.x, dn = (f - fn) / fy;                                           // px above the rpm
    float lit = step(0.0, fn) * step(dn, 0.0), redz = step(u_st.y, f);
    vec3 red = mix(u_c1.rgb, vec3(1.0), u_st.w * 0.6);
    // the housing: dark glass outside the rim and a little past the band's ends, a faint line on its outside, red beside the red end
    float dH = max(max((xo - hw - x) * R.y, x - I.x - 1.0), max(top - 8.0 - y, y - cut - 24.0));
    put(acc, vec3(0.094, 0.098, 0.114), cov(dH) * 0.96);
    put(acc, vec3(0.15, 0.16, 0.18), cov(abs(dH + 0.8) - 0.6) * step(x, xo));
    put(acc, red * 0.5, redz * exp(-max(xo - x, 0.0) / 6.0) * cov(dH) * step(x, xo + 10.0) * 0.45);
    // the band: brushed fibre, its strands across it (4.3 px apart, a little wavy), brighter towards the bottom and the inner side; lit up to the rpm
    float dE = max(y - cut, top - y);
    float dB = max(max((xb - x) * R.y, (x - I.x) * I.y), dE);
    float s = clamp((x - xb) / max(I.x - xb, 1.0), 0.0, 1.0);
    float fib = 0.5 + 0.5 * sin(6.2832 * (f * u_ke.z - (x - R.x) * R.z) / 4.3 + 0.6 * sin((x - xb) * 0.35));
    vec3 c = u_c3.rgb * mix(0.31, 1.0, fib) * mix(0.62, 0.95, sstep(150.0, 600.0, y)) * (1.0 + 0.15 * s);
    c = mix(c, vec3(0.85, 0.9, 1.0) * (0.15 + 0.3 * exp(dn / 55.0)) * mix(0.62, 1.3, fib) * (1.0 + 0.1 * s), lit);
    put(acc, c, cov(dB));
    put(acc, vec3(0.24, 0.25, 0.28), exp(-max(I.x - x, 0.0) * I.y / 3.0) * cov(dB) * 0.8);          // the inner edge's glow
    put(acc, mix(vec3(0.86), vec3(0.2), s), cov(abs(y - top) - 1.0) * cov(max((xo - x) * R.y, (x - I.x) * I.y)));   // the top cap
    float end = cov(max(max((xb - x) * R.y, (x - I.x) * I.y), max(cut - y, y - cut - 9.5)));
    put(acc, vec3(0.08, 0.05, 0.047), end);                                          // the dark end under 0 rpm, a red mark at its bottom
    put(acc, u_c1.rgb, end * cov(abs(y - cut - 8.2) - 1.05) * step(xb + 7.0, x));
    // the rpm: a red bar across the band, its top edge lighter; a red glow fading above it
    float band = cov(max(max((xb + 3.2 - x) * R.y, (x - I.x - 1.8) * I.y), dE)) * step(0.0, fn);
    put(acc, mix(red, vec3(0.92, 0.17, 0.19), step(1.8, dn)), band * cov(abs(dn) - 2.8));
    put(acc, red, band * step(2.8, dn) * 0.9 * exp((2.8 - dn) / 18.5));
    // the red end and the amber under it: a stripe 10 to 19 px in from the rim's outer edge, a 3 px gap between them; the red's bar at the top
    float lane = cov(abs(x - xo - 14.45) - 4.45) * cov(dE);
    put(acc, red, lane * redz);
    put(acc, u_c2.rgb, lane * step(u_st.z, f) * step((f - u_st.y) / fy, -3.3));
    put(acc, red, cov(abs((f - 1.0) / fy + 1.6) - 1.65) * cov(abs(x - xo - 14.45) - 10.55));
    // the ticks (the band's, under the red end's start): long at the even thousands, shorter at the odd ones and 0; twelve small ones between
    float k = floor(f * n + 0.5), dk = (f - k / n) / fy, W = I.x - xo;
    float tl = mix(0.36, 0.51, (1.0 - mod(k, 2.0)) * step(0.5, k)) * W;
    float m = floor(f * n * 13.0 + 0.5), dm = (f - m / (n * 13.0)) / fy;
    float below = step(f, u_st.z - 0.006) * cov(dE);
    put(acc, vec3(0.93), cov(abs(dk) - 1.65) * step(xo + 9.7, x) * step(x, xo + tl) * below);
    put(acc, vec3(mix(0.85, 0.94, lit)), cov(abs(dm) - 1.1) * step(0.5, mod(m, 13.0)) * step(xo + 16.1 - lit, x) * step(x, xo + 24.5 - 3.4 * lit) * below);
    // the rim, white; beside the lit part and the red end two lines: the outer one white, a groove, the inner one grey (pink at the red end)
    float split = max(lit * step(0.0, fn), redz), inner = step(xo + 3.3, x) * split;
    float dR = max(abs(x - R.x) * R.y - 3.05, max(top - y, y - cut - 11.0));
    put(acc, mix(u_c0.rgb, mix(vec3(0.5), vec3(0.89, 0.8, 0.8), redz), inner), cov(dR));
    put(acc, vec3(0.12), cov(abs(x - xo - 2.75) - 0.55) * split * cov(dR));
    put(acc, vec3(0.93, 0.95, 0.94), cov(abs(x - I.x) * I.y - 1.5) * cov(max(top - y, y - cut - 9.5)));    // the inner edge's line
    finish(acc * u_ky.y, u_t.y);
}
